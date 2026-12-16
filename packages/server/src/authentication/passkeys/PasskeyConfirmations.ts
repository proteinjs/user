import { Logger } from '@proteinjs/logger';
import { RequestDigests } from '@proteinjs/util-node';
import { AccountProofs, PasskeyConfirmationPurpose, PasskeyConfirmationStep, User } from '@proteinjs/user';
import { SignInThrottle, signInThrottle } from '../../throttle/SignInThrottle';
import { PasswordHasher } from '../PasswordHasher';
import { SecondFactorGate } from '../SecondFactorGate';
import { AuthChallenges, SessionChallengeHolder } from './AuthChallenges';
import { UserPasskeys } from './UserPasskeys';
import { WebAuthnVerifier } from './WebAuthnVerifier';

/** The account a confirmation is asked of: who its passkeys are read by, and what says whether its password is a proof. */
type ConfirmingAccount = Pick<User, 'id' | 'email' | 'roles' | 'isLoadedFromSource' | 'machine' | 'password'>;

/**
 * What a check of an account's password came to: it is the account's (`right`), it is not
 * (`wrong`), or the account is at the log-in's limit of tries and the password was not checked
 * (`limit`).
 */
export type PasswordVerdict = 'right' | 'wrong' | 'limit';

/**
 * The ONE owner of "the person at this session has just proven it is them, for this act" — the
 * confirmation an act on an account's own sign-in asks before it runs: adding a passkey, removing
 * one, an admin's reset of another person's, and the deletion of the account. The proof is one of
 * the account's own passkeys or, for an account that need not use a passkey, before it adds a
 * passkey, removes one or deletes the account, the account's password. Which of the two it was
 * handed, and whether the account may give it, is said here and nowhere else.
 *
 * WHICH PROOFS AN ACCOUNT MAY GIVE FOR AN ACT is one answer (`proofs`). A signed-in page is
 * handed it for its own account (`PasskeysService.list`), and every refusal here asks it: a
 * confirmation that is not begun (`begin`) and a password that is not read (`confirms`). So what
 * a page offers and what is taken here cannot differ.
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
 * 1. A password the account may not give for the act (`proofs`: an account that must use a
 *    passkey, an account that holds no password, and any act but an add, a removal or a deletion)
 *    is refused before it is read: the answer is the one a missing confirmation gets, whatever
 *    was typed, the password's check is not asked and nothing is counted.
 * 2. The log-in's limit is asked for the account alone (`SignInThrottle.admitAccount`: no client
 *    is known here). At the limit the refusal is the limit's own sentence and the password is not
 *    checked.
 * 3. The password's own check (`PasswordHasher.verify`, as whose row it is asks:
 *    `PasswordHasher.modeOf`). A password that is not the account's
 *    stays counted and is refused in words (`WRONG_PASSWORD`); one that is the account's clears
 *    the account's count.
 * Each refusal of a password is one line naming the account by digest, the act and a fixed
 * reason. No line carries the password or anything of it.
 *
 * THE PASSWORD A CHANGE OF THE PASSWORD REPLACES is checked here too (`replacedPassword`), by
 * steps 2 and 3. It is the one act whose proof is the thing it replaces: it is asked of every
 * account that holds a password, an account that must use a passkey among them, and no passkey
 * confirms it.
 */
export class PasskeyConfirmations {
  /**
   * What the caller is told when the password handed as a proof is not the account's: the words
   * the library answers a wrong password in wherever an account proves itself again, so a page
   * tells it from the limit's sentence and from every other refusal.
   */
  static readonly WRONG_PASSWORD = 'Password incorrect';

  /** The acts the account's password is a proof of, for an account that may give it. */
  private static readonly PASSWORD_ACTS: readonly string[] = ['add', 'remove', 'delete'];
  /** What a refusal's line names a change of the password by. */
  private static readonly PASSWORD_CHANGE = 'change-password';

  private readonly logger = new Logger({ name: 'PasskeyConfirmations' });
  private readonly challenges = new AuthChallenges();
  private readonly passkeys = new UserPasskeys();
  private readonly gate = new SecondFactorGate();

  /**
   * Begin a confirmation of `purpose` by `account`, in the session `sessionId`: resolves to the
   * step one of the account's passkeys answers, or to undefined when the account may give no
   * passkey for the act (`proofs`: it holds none). A purpose that is not one of the four acts is
   * refused in words.
   */
  async begin(
    account: ConfirmingAccount,
    sessionId: string,
    purpose: PasskeyConfirmationPurpose
  ): Promise<PasskeyConfirmationStep | undefined> {
    const holder = this.holder(account, sessionId, purpose);
    const subject = this.subjectOf(purpose);
    const passkeys = await this.passkeys.forAccount(account.id);
    if (!(await this.proofs(account, purpose.act, passkeys.length)).passkey) {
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
      return this.refused(account, purpose.act, 'no open confirmation of this act in this session');
    }

    const asserted = await this.passkeys.asserted(account.id, assertion, claimed.challenge);
    if ('refused' in asserted) {
      return this.refused(account, purpose.act, asserted.refused);
    }

    return true;
  }

  /**
   * Which proofs `account` may give for `act`: THE ONE ANSWER. A signed-in page is handed it for
   * its own account (`PasskeysService.list`), and every refusal here asks it.
   * - A passkey, where the account holds one.
   * - Its password, for an add, a removal and a deletion, where the account need not use a
   *   passkey (`SecondFactorGate.mustUse`) and holds a password.
   * `held` is how many passkeys the account has, where the caller has read them; they are counted
   * here otherwise.
   */
  async proofs(
    account: ConfirmingAccount,
    act: PasskeyConfirmationPurpose['act'],
    held?: number
  ): Promise<AccountProofs> {
    return {
      passkey: (held ?? (await this.passkeys.count(account.id))) > 0,
      password:
        PasskeyConfirmations.PASSWORD_ACTS.includes(act) && !this.gate.mustUse(account) && this.holdsPassword(account),
    };
  }

  /**
   * What `password` comes to against the password `account` holds, asked where a change of the
   * password replaces it: the log-in's limit for the account, then the password's own check, as
   * for a password handed as a proof (steps 2 and 3 of the class comment). It is asked of every
   * account that holds a password, an account that must use a passkey among them. An account
   * that holds no password has none to replace: `wrong`, with nothing checked and nothing counted.
   */
  async replacedPassword(account: ConfirmingAccount, password: unknown): Promise<PasswordVerdict> {
    if (!this.holdsPassword(account)) {
      this.refused(account, PasskeyConfirmations.PASSWORD_CHANGE, 'the account holds no password');
      return 'wrong';
    }

    return await this.checked(account, PasskeyConfirmations.PASSWORD_CHANGE, password);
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
    const act = purpose?.act;
    if (!(await this.proofs(account, act)).password) {
      return this.refused(account, act, this.whyPasswordIsNoProof(account, act));
    }

    const verdict = await this.checked(account, act, password);
    if (verdict === 'limit') {
      throw new Error(SignInThrottle.ANSWER);
    }
    if (verdict === 'wrong') {
      throw new Error(PasskeyConfirmations.WRONG_PASSWORD);
    }

    return true;
  }

  /**
   * The check of the account's password, in its two steps: the log-in's limit, asked for the
   * account alone, then the password's own check. A try is counted as it arrives, and a password
   * that is the account's clears the account's count. `act` names what the password was handed
   * for, in a refusal's line.
   */
  private async checked(account: ConfirmingAccount, act: string, password: unknown): Promise<PasswordVerdict> {
    const digest = new RequestDigests().account(account.email);
    if (await signInThrottle.admitAccount(digest)) {
      this.refused(account, act, 'the account is at the limit of password tries');
      return 'limit';
    }

    const hasher = new PasswordHasher();
    if (!(await hasher.verify(account.password, password, hasher.modeOf(account)))) {
      this.refused(account, act, 'the password is not the account’s');
      return 'wrong';
    }

    await signInThrottle.recordSuccess(digest);
    return 'right';
  }

  /**
   * Why the account's password is no proof of `act`, in the fixed words a refusal's line says it
   * in: the part of the rule it met (`proofs`). Asked only of a password that is no proof.
   */
  private whyPasswordIsNoProof(account: ConfirmingAccount, act: string): string {
    if (!PasskeyConfirmations.PASSWORD_ACTS.includes(act)) {
      return 'a password confirms an add, a removal or a deletion alone';
    }
    if (this.gate.mustUse(account)) {
      return 'the account confirms with a passkey alone';
    }

    return 'the account holds no password';
  }

  /** Whether the account holds a password: the one place this class asks it. */
  private holdsPassword(account: ConfirmingAccount): boolean {
    return Boolean(account.password);
  }

  /** Whether what the client sent is the account's password, an object that carries one, and not a passkey's confirmation. */
  private static handsPassword(confirmation: unknown): confirmation is { password: unknown } {
    return typeof confirmation === 'object' && confirmation !== null && 'password' in confirmation;
  }

  /** One line for a proof that proved nothing: the account by digest, the act, the reason. */
  private refused(account: Pick<User, 'email'>, act: string, reason: string): false {
    this.logger.info({
      message: 'Passkey confirmation refused',
      obj: { account: new RequestDigests().account(account.email), act, reason },
    });
    return false;
  }

  /** Who a confirmation's challenge is for: the account, the session, and the act as a challenge's purpose. */
  private holder(
    account: Pick<User, 'id'>,
    sessionId: string,
    purpose: PasskeyConfirmationPurpose
  ): SessionChallengeHolder {
    const purposes = {
      add: 'confirm-add',
      remove: 'confirm-remove',
      reset: 'confirm-reset',
      delete: 'confirm-delete',
    } as const;
    const act = purposes[purpose?.act];
    if (!act) {
      throw new Error(
        'A confirmation is for adding a passkey, removing one, resetting a person’s, or deleting the account.'
      );
    }

    return { userId: account.id, sessionId, purpose: act };
  }

  /**
   * What the act is on — the passkey a removal names, the person a reset names; an add and the
   * deletion of the account name nothing.
   */
  private subjectOf(purpose: PasskeyConfirmationPurpose): string | undefined {
    const subject = purpose.act === 'remove' ? purpose.passkeyId : purpose.act === 'reset' ? purpose.userId : undefined;
    if (purpose.act !== 'add' && purpose.act !== 'delete' && (typeof subject !== 'string' || subject.length === 0)) {
      throw new Error('A confirmation of a removal names the passkey, and one of a reset names the person.');
    }

    return subject;
  }
}
