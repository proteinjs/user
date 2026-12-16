import { getDbAsSystem } from '@proteinjs/db';
import {
  EmailSender,
  getDefaultPasswordResetEmailConfigFactory as getDefaultConfigFactory,
} from '@proteinjs/email-server';
import { Logger } from '@proteinjs/logger';
import { tables, uiRoutes, User } from '@proteinjs/user';
import { RequestDigests } from '@proteinjs/util-node';
import moment from 'moment';
import { EmailConfirmation } from '../services/EmailConfirmation';
import { passwordResetThrottle } from '../throttle/PasswordResetThrottle';
import { PasswordResetToken } from './PasswordResetToken';

/** What an outcome line names its ask by: the account's digest and, where a client is known, its coarse IP hash. */
type AskFields = { account: string; ip?: string };

/**
 * THE ONE SENDER OF THE LINK THAT RESETS AN ACCOUNT'S PASSWORD, and sets one where the account
 * holds none: what happens once a link has been asked for. Two places ask, and both end here, so
 * there is one limit, one gap and one mail:
 * - the reset's door (`POST /user/initiate-password-reset`), for an address a request named
 *   (`forAddress`), after it has answered;
 * - a signed-in session, for its own account (`forOwnAccount`), from a service that read the
 *   account's row itself.
 *
 * An ask is, in this order:
 * 1. COUNTED by the door's own windows (`PasswordResetThrottle`). An address a request named is
 *    counted for its client and for the address. A session's own account is counted for the
 *    address alone, in the very window the door counts that address in: no client is known inside
 *    a session. Past a window nothing is looked up, minted or mailed.
 * 2. For an address a request named, LOOKED UP: an address with no account ends here.
 * 3. HELD where the product holds an unconfirmed account back (`EmailConfirmation`): its address
 *    gets no link.
 * 4. Held to THE GAP: an account is mailed one link in five minutes, read from the row's own
 *    token.
 * 5. MINTED (`PasswordResetToken`: the row stores only the token's digest and its expiry) and
 *    MAILED to the account's address as the reset's link, in the words of the registered
 *    `DefaultPasswordResetEmailConfigFactory`. The token is withdrawn again when the mail fails to
 *    send, so asking again is not held by the gap.
 *
 * Every ask is one outcome line that carries the account's digest and, where a client is known,
 * the coarse IP hash (`RequestDigests`): never the address, and never the token.
 */
export class PasswordResetLinks {
  /** An account is mailed one link in this many minutes. */
  private static readonly GAP_MINUTES = 5;

  private readonly logger = new Logger({ name: 'initiatePasswordReset' });
  private readonly digests = new RequestDigests();

  /**
   * A link asked for the address a request named, by the client at `clientAddress`. Nothing here
   * answers the request: the door has answered already, in its one sentence.
   */
  async forAddress(address: string, clientAddress: string): Promise<void> {
    const fields = { account: this.digests.account(address), ip: this.digests.coarseIp(clientAddress) };
    const window = await passwordResetThrottle.admit(fields.ip, fields.account);
    if (window) {
      this.logger.warn({ message: `Password reset throttled`, obj: { ...fields, window } });
      return;
    }

    const user = await getDbAsSystem().get(tables.User, { email: address.toLowerCase() });
    if (!user) {
      this.logger.info({ message: `Password reset requested for non-existent user`, obj: fields });
      return;
    }

    await this.mail(user, fields);
  }

  /**
   * A link asked by a signed-in session for its own account: `account` is the session's own row,
   * as its caller read it. The address mailed is that row's and no other.
   */
  async forOwnAccount(account: User): Promise<void> {
    const fields = { account: this.digests.account(account.email) };
    if (await passwordResetThrottle.admitAccount(fields.account)) {
      this.logger.warn({ message: `Password reset throttled`, obj: { ...fields, window: 'account' } });
      return;
    }

    await this.mail(account, fields);
  }

  /** Steps 3 to 5 for an account that an ask reached: the hold, the gap, the mint and the mail. */
  private async mail(user: User, fields: AskFields): Promise<void> {
    // Where the product holds an unconfirmed account back, its address gets no reset mail: a person
    // who forgot their password before confirming signs up again, which starts the waiting account
    // over (Signup.createAccount).
    if (new EmailConfirmation().holdsBack(user)) {
      this.logger.info({
        message: `Password reset requested for an account whose email is not confirmed`,
        obj: fields,
      });
      return;
    }

    const resetToken = new PasswordResetToken();
    const mintedAt = resetToken.mintedAt(user);
    if (mintedAt && moment().diff(mintedAt, 'minutes') < PasswordResetLinks.GAP_MINUTES) {
      this.logger.info({ message: `Password reset requested too soon for user`, obj: fields });
      return;
    }

    const emailSender = new EmailSender();
    const defaultConfigFactory = getDefaultConfigFactory();
    if (!defaultConfigFactory) {
      throw new Error(
        `Unable to find a @proteinjs/email-server/DefaultPasswordResetEmailConfigFactory implementation when initiating password reset.`
      );
    }

    // The row now holds the token's digest; the token itself goes only into the mailed link.
    const passwordResetToken = await resetToken.mint(user);
    try {
      const config = defaultConfigFactory.getConfig();
      const { text, html } = config.getEmailContent(`${uiRoutes.auth.passwordReset}?token=${passwordResetToken}`);
      await emailSender.sendEmail({
        to: user.email,
        subject: config.options?.subject || 'Reset Password',
        text,
        html,
        ...config.options,
      });
      this.logger.info({ message: `Password reset link mailed`, obj: fields });
    } catch (error: any) {
      this.logger.error({ message: `Failed to send password reset email`, obj: fields, error });
      // The link never reached the account: withdraw the token so asking again is not held by the gap.
      await resetToken.revoke(user, passwordResetToken);
    }
  }
}
