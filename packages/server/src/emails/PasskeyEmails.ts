import { Logger } from '@proteinjs/logger';
import { AccountNoticeSender } from './AccountNoticeSender';
import { PasskeyChange, getDefaultPasskeyChangedEmailConfigFactory } from './PasskeyChangedEmailConfig';

/**
 * Thin sender for the one mail an account is sent when its passkeys change — one added, one
 * removed, all reset by an admin. It is how an account's owner learns of a passkey they did not
 * add (a first passkey is enrolled on the password alone) and of a reset they did not ask for.
 * Content comes from the config factory beside this class; the sending is the one sender's of a
 * notice to an account (`AccountNoticeSender`), which holds who the mail goes to and what is done
 * where it cannot be sent.
 *
 * The mail tells of a change that has ALREADY committed, and the act's answer does not wait for
 * it: `UserPasskeys` starts the telling once its transaction has committed and does not await it,
 * so a mail transport that cannot be reached holds no sign-in, removal or reset open for as long
 * as its connection takes to give up. Nothing awaits a telling, so nothing would catch it: `tell`
 * never rejects. A passkey's removal is not undone, and a sign-in is not refused, because the
 * notice about it could not be handed over.
 */
export class PasskeyEmails {
  private readonly logger = new Logger({ name: 'PasskeyEmails' });

  /**
   * Tell the account `userId` of `change`, at the address its row holds now. Resolves when the
   * send has ended, however it ended; never rejects.
   */
  async tell(userId: string, change: PasskeyChange): Promise<void> {
    await new AccountNoticeSender(this.logger).tell(userId, {
      name: 'Passkey mail',
      about: { change },
      message: () => {
        const config = getDefaultPasskeyChangedEmailConfigFactory().getConfig();
        return { options: config.options, ...config.getEmailContent(change) };
      },
    });
  }
}
