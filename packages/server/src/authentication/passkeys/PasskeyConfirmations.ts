import { Logger } from '@proteinjs/logger';
import { RequestDigests } from '@proteinjs/util-node';
import { PasskeyConfirmationPurpose, PasskeyConfirmationStep, User } from '@proteinjs/user';
import { SignInThrottle, signInThrottle } from '../../throttle/SignInThrottle';
import { PasswordHasher } from '../PasswordHasher';
import { SecondFactorGate } from '../SecondFactorGate';
import { AuthChallenges, SessionChallengeHolder } from './AuthChallenges';
import { UserPasskeys } from './UserPasskeys';
import { WebAuthnVerifier } from './WebAuthnVerifier';

/** The account a confirmation is asked of: who its passkeys are read by, and what says whether its password is a proof. */
type ConfirmingAccount = Pick<User, 'id' | 'email' | 'roles' | 'isLoadedFromSource' | 'machine' | 'password'>;

/**
 * The ONE owner of "the person at this session has just proven it is them, for this act" — the
 * confirmation every act on passkeys asks before it runs: adding one, removing one, an admin's
 * reset of another person's. The proof is one of the account's own passkeys or, for an account
 * that need not use a passkey, before it adds a passkey or removes one, the account's password.
 * Which of the two it was handed, and whether the account may give it, is said here and nowhere
 * else.
 *
 * A confirmation is two calls. `begin` mints a challenge bound to the account, the session and
 * the act (`AuthChallenges.mintInSession`; for a removal or a reset the challenge also names the
 * passkey or the person), and answers the options one of the account's passkeys signs. `confirms`
 * claims that challenge — single use, five minutes, answered only to the same account in the same
 * session for the same act — and puts the assertion to the passkey rows' owner
 * (`UserPasskeys.asserted`: the passkey read by the account AND the credential id the assertion
 * names, verified against the declared relying party with user verification required, its use
 * recorded), as the sign-in's passkey step does. So a confirmation made for one act confirms no
 * other, one made in another session or by another account confirms nothing, and one presented
 * twice confirms once. A refusal is one line naming the account by digest and the reason from the
 * verifier's closed list; the caller answers the person.
 *
 * THE ACCOUNT'S PASSWORD is handed with the act itself, in place of a passkey's confirmation, and
 * confirms that one act: no step is begun for it and nothing of it is kept. In this order:
 * 1. An account that must use a passkey (`SecondFactorGate.mustUse`), an account that holds no
 *    password, and any act but an add or a removal are refused before the password is read: the
 *    answer is the one a missing confirmation gets, whatever was typed, the password's check is
 *    not asked and nothing is counted.
 * 2. The log-in's limit is asked for the account alone (`SignInThrottle.admitAccount`: no client
 *    is known here). At the limit the refusal is the limit's own sentence and the password is not
 *    checked.
 * 3. The password's own check (`PasswordHasher.verify`). A password that is not the account's
 *    stays counted and is refused in words (`WRONG_PASSWORD`); one that is the account's clears
 *    the account's count.
 * Each refusal of a password is one line naming the account by digest, the act and a fixed
 * reason. No line carries the password or anything of it.
 */
export class PasskeyConfirmations {
  /**
   * What the caller is told when the password handed as a proof is not the account's: the words
   * the library already answers a wrong password in where an account proves itself again
   * (`AccountDeletion`), so a page tells it from the limit's sentence and from every other refusal.
   */
  static readonly WRONG_PASSWORD = 'Password incorrect';

  private readonly logger = new Logger({ name: 'PasskeyConfirmations' });
  private readonly challenges = new AuthChallenges();
  private readonly passkeys = new UserPasskeys();
  private readonly gate = new SecondFactorGate();

  /**
   * Begin a confirmation of `purpose` by `account`, in the session `sessionId`: resolves to the
   * step one of the account's passkeys answers, or to undefined when the account has no passkey to
   * answer it with. A purpose that is not one of the three acts is refused in words.
   */
  async begin(
    account: Pick<User, 'id'>,
    sessionId: string,
    purpose: PasskeyConfirmationPurpose
  ): Promise<PasskeyConfirmationStep | undefined> {
    const holder = this.holder(account, sessionId, purpose);
    const subject = this.subjectOf(purpose);
    const passkeys = await this.passkeys.forAccount(account.id);
    if (passkeys.length === 0) {
      return undefined;
    }

    const options = await WebAuthnVerifier.forDeclaredRelyingParty().authenticationOptions(passkeys);
    const token = await this.challenges.mintInSession('webauthn_login', holder, options.challenge, { subject });
    return { token, options };
  }

  /**
   * Whether `confirmation`, as the client sent it, confirms `purpose` for `account` in the session
   * `sessionId`. It is a passkey's (the step's token with the assertion that answered it: the
   * challenge is spent by the asking, whatever the answer) or the account's password (an object
   * that carries one). False is a confirmation that confirms nothing, and the caller answers the
   * person. A password at the log-in's limit, and one that is not the account's, are refused
   * here, thrown in the words the person is told.
   */
  async confirms(
    account: ConfirmingAccount,
    sessionId: string,
    purpose: PasskeyConfirmationPurpose,
    confirmation: unknown
  ): Promise<boolean> {
    if (PasskeyConfirmations.handsPassword(confirmation)) {
      return await this.passwordConfirms(account, purpose, confirmation.password);
    }

    const { token, assertion } = (confirmation ?? {}) as { token?: unknown; assertion?: unknown };
    const claimed = await this.challenges.claimInSession(
      token,
      'webauthn_login',
      this.holder(account, sessionId, purpose)
    );
    if (!claimed || claimed.subject !== this.subjectOf(purpose)) {
      return this.refused(account, purpose, 'no open confirmation of this act in this session');
    }

    const asserted = await this.passkeys.asserted(account.id, assertion, claimed.challenge);
    if ('refused' in asserted) {
      return this.refused(account, purpose, asserted.refused);
    }

    return true;
  }

  /**
   * Whether the account's password, handed with the act, confirms `purpose`: the three steps of
   * the class comment, in their order. `password` is whatever the client sent under that name.
   */
  private async passwordConfirms(
    account: ConfirmingAccount,
    purpose: PasskeyConfirmationPurpose,
    password: unknown
  ): Promise<boolean> {
    const noProof = this.whyPasswordIsNoProof(account, purpose);
    if (noProof) {
      return this.refused(account, purpose, noProof);
    }

    const digest = new RequestDigests().account(account.email);
    if (await signInThrottle.admitAccount(digest)) {
      this.refused(account, purpose, 'the account is at the limit of password tries');
      throw new Error(SignInThrottle.ANSWER);
    }

    const hasher = new PasswordHasher();
    if (!(await hasher.verify(account.password, password, hasher.modeOf(account)))) {
      this.refused(account, purpose, 'the password is not the account’s');
      throw new Error(PasskeyConfirmations.WRONG_PASSWORD);
    }

    await signInThrottle.recordSuccess(digest);
    return true;
  }

  /** Why the account's password is no proof of `purpose`, whatever was typed; undefined when it is one to check. */
  private whyPasswordIsNoProof(account: ConfirmingAccount, purpose: PasskeyConfirmationPurpose): string | undefined {
    if (purpose?.act !== 'add' && purpose?.act !== 'remove') {
      return 'a password confirms an add or a removal alone';
    }
    if (this.gate.mustUse(account)) {
      return 'the account confirms with a passkey alone';
    }
    if (!account.password) {
      return 'the account holds no password';
    }

    return undefined;
  }

  /** Whether what the client sent is the account's password, an object that carries one, and not a passkey's confirmation. */
  private static handsPassword(confirmation: unknown): confirmation is { password: unknown } {
    return typeof confirmation === 'object' && confirmation !== null && 'password' in confirmation;
  }

  /** One line for a confirmation that confirmed nothing: the account by digest, the act, the reason. */
  private refused(account: Pick<User, 'email'>, purpose: PasskeyConfirmationPurpose, reason: string): false {
    this.logger.info({
      message: 'Passkey confirmation refused',
      obj: { account: new RequestDigests().account(account.email), act: purpose.act, reason },
    });
    return false;
  }

  /** Who a confirmation's challenge is for: the account, the session, and the act as a challenge's purpose. */
  private holder(
    account: Pick<User, 'id'>,
    sessionId: string,
    purpose: PasskeyConfirmationPurpose
  ): SessionChallengeHolder {
    const purposes = { add: 'confirm-add', remove: 'confirm-remove', reset: 'confirm-reset' } as const;
    const act = purposes[purpose?.act];
    if (!act) {
      throw new Error('A confirmation is for adding a passkey, removing one, or resetting a person’s.');
    }

    return { userId: account.id, sessionId, purpose: act };
  }

  /** What the act is on — the passkey a removal names, the person a reset names; an add names nothing. */
  private subjectOf(purpose: PasskeyConfirmationPurpose): string | undefined {
    const subject = purpose.act === 'remove' ? purpose.passkeyId : purpose.act === 'reset' ? purpose.userId : undefined;
    if (purpose.act !== 'add' && (typeof subject !== 'string' || subject.length === 0)) {
      throw new Error('A confirmation of a removal names the passkey, and one of a reset names the person.');
    }

    return subject;
  }
}
