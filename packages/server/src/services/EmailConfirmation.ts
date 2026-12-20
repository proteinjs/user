import { getDbAsSystem } from '@proteinjs/db';
import { Loadable, SourceRepository } from '@proteinjs/reflection';
import { Session } from '@proteinjs/server-api';
import { tables, User, UserAuth } from '@proteinjs/user';
import { DefaultAdminCredentials } from '../authentication/DefaultAdminCredentials';
import { SecondFactorGate } from '../authentication/SecondFactorGate';

/** What a product answers about confirming an account's email address. */
export interface EmailConfirmationConfig {
  /**
   * True where confirming the email is a mandatory step: an account made from then on with its address
   * not confirmed is held back (`EmailConfirmation.holdsBack`) until the link mailed to it is opened.
   * An account made before the product asked is never asked.
   */
  isRequired: boolean;
}

/**
 * The product's registration of its email-confirmation rule, found through the reflection graph the way
 * the invite rule is (`DefaultInviteConfigFactory`). With none registered the rule is not asked, and the
 * library behaves exactly as it does without this class.
 */
export interface DefaultEmailConfirmationConfigFactory extends Loadable {
  getConfig(): EmailConfirmationConfig;
}

/**
 * THE MANDATORY EMAIL CONFIRMATION, in one place: whether the product asks for it, which accounts it is
 * asked of, and whether an account is held back by it.
 *
 * IT IS ASKED OF AN ACCOUNT AS THE ACCOUNT IS MADE, AND OF NO OTHER. An account made unconfirmed where
 * the product asks (a sign-up without an invite) is written as asked (`asksOfNew`, the row's
 * `emailConfirmationAsked`) by the one place an account's row is made (`Signup.createAccount`), which
 * says the mark the same way where it starts a waiting account over.
 * Everything the confirmation changes reads that mark (`isAskedOf`): an account that carries none is
 * never held back, whatever its `emailVerified` says, and its link and its mails are what they are
 * where no product asks. That is every account made before the product asked, and every account made
 * confirmed (an invite's, or one a company proves the address of). So a product that begins to ask
 * changes nothing for the accounts it has, and writes nothing on them. The mark is taken off by a
 * write that takes an address's confirmation away (`unconfirmed`), and by nothing else.
 *
 * An account that is asked and whose address is not confirmed is held back: to the server its
 * session is nobody. That is applied in ONE place, the function that answers who a request is
 * (authorization/userCache), so everything that asks who the caller is through `UserAuth` or `UserRepo`
 * (every service, every table, every page) is closed to it without a line of its own.
 *
 * What such a session can still reach of its own account goes through `waitingAccount`, and through
 * nothing else: the page's fact (scripts/SignInPageFactsScript), and the re-send, the question on coming
 * back and the keep of where its sign-in returns to (services/Signup). The link's route
 * (routes/verifyEmail) reads the session's address the same way.
 *
 * WHETHER AN ACCOUNT WAITS is answered in one place too (`waits`): it is held back, and it is one a
 * sign-up may start over. Its askers are the session's own read above, the one place an account's
 * row is made, which starts such an account over (`Signup.createAccount`), and the door of a sign-in
 * with a company, which meets an address at such an account as an address no account holds
 * (`ProviderSignIn`). No other place tests it.
 */
export class EmailConfirmation {
  /** Whether the product asks for the confirmation. */
  isRequired(): boolean {
    return this.registered()?.getConfig().isRequired === true;
  }

  /**
   * Whether an account being made now is asked to confirm its address: the product asks, and the
   * account is not made confirmed. `Signup.createAccount` writes the answer on the account's row.
   */
  asksOfNew(account: Pick<User, 'emailVerified'>): boolean {
    return account.emailVerified !== true && this.isRequired();
  }

  /**
   * Whether the confirmation is asked of `account`: it was asked as it was made, and the product asks.
   * Anything but `true` is not asked (a row written before the column held a value reads null).
   */
  isAskedOf(account: Pick<User, 'emailConfirmationAsked'>): boolean {
    return account.emailConfirmationAsked === true && this.isRequired();
  }

  /**
   * Whether `account` is held back: the confirmation is asked of it, and its address is not confirmed.
   * Anything but `true` is not confirmed.
   */
  holdsBack(account: Pick<User, 'emailVerified' | 'emailConfirmationAsked'>): boolean {
    return account.emailVerified !== true && this.isAskedOf(account);
  }

  /**
   * Whether `account` waits: it is held back (`holdsBack`), and it is one a sign-up may start over.
   * All of these hold:
   * - it is held back;
   * - it is not deactivated;
   * - its address is not the built-in default admin's, which holds its address with no row
   *   (`DefaultAdminCredentials`): a row that carries that address all the same is never started over;
   * - it need not use a passkey, by the second factor's own rule (`SecondFactorGate.mustUse`).
   */
  waits(account: User): boolean {
    return (
      this.holdsBack(account) &&
      account.status !== 'deactivated' &&
      !DefaultAdminCredentials.is(account.email) &&
      !new SecondFactorGate().mustUse(account)
    );
  }

  /**
   * WHAT A WRITE THAT TAKES AN ADDRESS'S CONFIRMATION AWAY WRITES on the account's row, said in this
   * one place: the address is not confirmed, the mailed link's pair is cleared, and the account is no
   * longer asked to confirm. So an account whose confirmation an admin's act takes away (a change of
   * its address, its address marked as not confirmed: `UserAccountAdmin`) is not held back, and no
   * sign-up starts it over. It answers as its account at an address that is not confirmed, as an
   * account made before the product asked does, and it confirms again by the account page's re-send.
   */
  unconfirmed(): Pick<
    User,
    'emailVerified' | 'emailVerificationToken' | 'emailVerificationTokenExpiration' | 'emailConfirmationAsked'
  > {
    return {
      emailVerified: false,
      emailVerificationToken: null,
      emailVerificationTokenExpiration: null,
      emailConfirmationAsked: null,
    };
  }

  /**
   * The address the request's session carries, in lower case as every session is bound
   * (authentication/establishSession), or undefined for a request with no session: a visitor.
   */
  sessionAddress(): string | undefined {
    const address = Session.getData()?.user;
    return address ? address.toLowerCase() : undefined;
  }

  /**
   * THE SESSION'S WAITING ACCOUNT, READ DIRECTLY: the row of the session's address when that account
   * waits (`waits`), and nothing otherwise. Its session answers as nobody everywhere else,
   * so this is the one way its own row is reached; its readers are the four named above and no more.
   * Where no product asks for the confirmation nothing is read, the session included; a request that
   * answered as a signed-in account has no waiting account and costs no read.
   */
  async waitingAccount(): Promise<User | undefined> {
    if (!this.isRequired()) {
      return undefined;
    }

    const address = this.sessionAddress();
    if (!address || UserAuth.isLoggedIn()) {
      return undefined;
    }

    const account = await getDbAsSystem().get(tables.User, { email: address });
    return account && this.waits(account) ? account : undefined;
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  /** The product's registration, if one was made. */
  private registered(): DefaultEmailConfirmationConfigFactory | undefined {
    return SourceRepository.get().object<DefaultEmailConfirmationConfigFactory>(
      '@proteinjs/user-server/DefaultEmailConfirmationConfigFactory'
    );
  }
}
