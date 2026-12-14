import { getDbAsSystem } from '@proteinjs/db';
import { Logger } from '@proteinjs/logger';
import { KEPT_FOR_LOG_IN_SHOWN_HEADER, User, UserAuth, tables } from '@proteinjs/user';
import { SignInAddedEmails } from '../emails/SignInAddedEmails';
import { AccountDeletion } from '../services/AccountDeletion';
import { EmailConfirmation } from '../services/EmailConfirmation';
import { ClientAddress } from '../throttle/ClientAddress';
import { RequestDigests } from '../throttle/RequestDigests';
import { signInThrottle } from '../throttle/SignInThrottle';
import { AccountStanding } from './AccountStanding';
import { WRONG_CREDENTIALS } from './authenticate';
import { DefaultAdminCredentials } from './DefaultAdminCredentials';
import { establishSession } from './establishSession';
import { AuthChallenges, KeptForLogInPayload } from './passkeys/AuthChallenges';
import { PasswordSession } from './PasswordSession';
import { KeptForLogIn } from './providers/KeptForLogIn';
import { LinkedIdentities } from './providers/LinkedIdentities';
import { SecondFactorGate, SecondFactorRecord } from './SecondFactorGate';

/**
 * Why an account that proved itself was not signed in:
 * - `{ ending }` — an ending by its name, which the page that began the sign-in puts into words:
 *   `password-first`, the account must use a passkey and the way in proved it without one, so it
 *   logs in its own way first; `machine-account`, a declared machine account, which no person
 *   signs in;
 * - `{ error }` — the words a log-in is refused with, as the password form is told them (the
 *   account is deactivated, is being deleted, or cannot be restored right now).
 */
export type SignInRefusal = { ending: 'password-first' | 'machine-account' } | { error: string };

/** Why an account a passkey proved was not signed in: every refusal but `password-first`, which a passkey never meets. */
export type PasskeySignInRefusal = { ending: 'machine-account' } | { error: string };

/**
 * How the session of a sign-in that succeeded is made, as its body hands it to the one end of
 * every sign-in (`SignInCompletion.open`). Every caller names one, and no session is made by
 * leaving it out. One of three, and no fourth:
 * - `password` — the password step's: what the request typed, and what the judgment kept of the
 *   password as the account's row holds it. With a stored one the session is a password's own
 *   (`PasswordSession`). With none it is the session's maker as it is: the built-in default admin
 *   has no account row, so no password a row could stop holding.
 * - `secondFactor` — a passkey's: the step after a password, or the whole log-in of an account
 *   that must use a passkey (`SignInCompletion.signIn`): the session's maker with the record of
 *   the passkey that proved it.
 * - `ownProof` — a way in that proved the account by itself, with no password of this request and
 *   no second step (`SignInCompletion.signIn`): the session's maker as it is, with no record.
 *   `signIn` never names it for an account that must use a passkey.
 */
export type SessionMaking =
  | { by: 'password'; typed: string; stored: string | undefined }
  | { by: 'secondFactor'; record: SecondFactorRecord }
  | { by: 'ownProof' };

/** The one sentence a log-in reads when it could not be carried out and the reason is not the person's to know. */
export const UNABLE_TO_LOG_IN = 'Unable to log in right now. Please try again.';

/**
 * How what a sign-in at a company kept for one log-in ended at that log-in, as its line says it: a
 * closed list, written here.
 */
type KeptForLogInEnding =
  | 'tied'
  | 'nothing to claim'
  | 'no word from the page'
  | 'an account that is never tied'
  | 'the id already reaches an account';

/**
 * THE ONE END OF EVERY SIGN-IN. Each way in proves an account its own way (a password, a passkey,
 * a step after a password) and ends here; none of them opens a session by itself, so what a
 * sign-in is asked and what it leaves behind is decided once.
 *
 * `signIn` is the end for a way in that has proven an account and nothing more. It asks, in
 * order, each of its one owner: whether this browser is already signed in (then its session
 * stands, and no session is opened over it); whether the account is a declared machine account
 * (never signed in by a person); whether the account may sign in as it stands
 * (`AccountStanding`); and whether it must use a passkey (`SecondFactorGate`). An account that
 * must use one is signed in here only where the way in was that passkey itself, and its session
 * then carries the passkey's record, as the step after a password writes it. Proven any other
 * way, no session opens here: the account logs in its own way first. Then the session opens
 * (`open`) and the try is forgiven, as a correct password's is (`SignInThrottle`).
 *
 * `open` is the end of a sign-in whose own steps are all done: the pending-deletion restore, then
 * the session, made the way its caller hands in (`SessionMaking`). The password form's route ends
 * here directly, with its password's making or with the record of the second step when one was
 * proven. A log-in that ends here by `open` itself, or by a passkey handed to `signIn`, is a log-in
 * by the account's own password or passkey: once its session is open, what a sign-in at a company
 * kept for one log-in is joined to the account (`joinKeptForLogIn`), and by no other way in.
 *
 * A way in calls `signIn` once its own proof has verified, and answers the person from what
 * `signIn` resolves to.
 */
export class SignInCompletion {
  /**
   * Sign `account` in on `request`, for a way in that has just proven it. `passkey` is handed by a
   * way in whose proof was one of the account's passkeys, with the person verified: the record of
   * it. Resolves to why it was not signed in, or to undefined once a session stands: the one this
   * opened, or the one the browser already had.
   */
  async signIn(request: any, account: User, passkey: SecondFactorRecord): Promise<PasskeySignInRefusal | undefined>;
  async signIn(request: any, account: User): Promise<SignInRefusal | undefined>;
  async signIn(request: any, account: User, passkey?: SecondFactorRecord): Promise<SignInRefusal | undefined> {
    if (UserAuth.isLoggedIn()) {
      return undefined;
    }
    if (account.isLoadedFromSource === true) {
      return { ending: 'machine-account' };
    }

    const standing = new AccountStanding().refusal(account);
    if (standing) {
      return { error: standing };
    }

    const mustUsePasskey = new SecondFactorGate().mustUse(account);
    if (mustUsePasskey && !passkey) {
      return { ending: 'password-first' };
    }

    // An account that must use a passkey was proven by one: its session says so, in the record the
    // step after a password writes. Any other account's session is its own proof's, with no record.
    // A way in that handed a passkey's record is a log-in by that passkey, whichever making it is.
    const refusal = await this.opened(
      request,
      account.email,
      mustUsePasskey && passkey ? { by: 'secondFactor', record: passkey } : { by: 'ownProof' },
      passkey !== undefined
    );
    if (refusal) {
      return { error: refusal };
    }

    const digests = new RequestDigests();
    await signInThrottle.recordSuccess(
      digests.account(account.email),
      digests.coarseIp(new ClientAddress().of(request))
    );
    return undefined;
  }

  /**
   * The end of every sign-in that succeeds, whichever body finished it: the pending-deletion
   * restore, then the session, made the way its body hands in (`SessionMaking`) — a password's
   * own, or the session's maker carrying the second factor's record when a passkey proved one.
   * A way in that proved the account by itself, with no password of this request and no second
   * step (`signIn`), names a making of its own: its session is the session's maker's as it is.
   * Resolves to the words the sign-in is refused with when the session cannot open (the restore
   * failed; the account is being purged; the account no longer holds the password its session was
   * made on) — the caller answers them in its own body's shape — and to undefined once the session
   * is open.
   */
  async open(request: any, email: string, making: SessionMaking): Promise<string | undefined> {
    return await this.opened(request, email, making, true);
  }

  /**
   * What `open` does, for both of its callers: the restore, then the session, made the way
   * `making` says. `byOwnLogIn` says whether the sign-in was a log-in by the account's own
   * password or passkey: `open` called by a route itself, or `signIn` handed a passkey's record.
   * Only such a log-in, and only once its session is open, joins what a sign-in at a company kept
   * for one log-in (`joinKeptForLogIn`). A sign-in that is refused here joins nothing.
   */
  private async opened(
    request: any,
    email: string,
    making: SessionMaking,
    byOwnLogIn: boolean
  ): Promise<string | undefined> {
    // Cancel-by-login: a pending-deletion account's successful sign-in IS the cancel signal. The
    // restore runs synchronously here, BEFORE request.login, so the first authenticated paint sees
    // the fully restored account (no transient). For an account that must use a passkey this is
    // after the passkey step, never on the password alone: whoever holds only the password does
    // not get to cancel the deletion.
    let outcome: Awaited<ReturnType<AccountDeletion['cancelPendingDeletion']>>;
    try {
      outcome = await new AccountDeletion().cancelPendingDeletion(email);
    } catch (error) {
      // Security boundary: the login response never carries internal error detail — an
      // attacker probing emails must learn nothing from failure shapes (founder ruling
      // 2026-08-18 after a watcher error surfaced verbatim in the login form). The real
      // error stays loud in the server log.
      console.error('cancelPendingDeletion failed during login', error);
      return UNABLE_TO_LOG_IN;
    }
    if (outcome === 'purging') {
      const error = 'This account is being deleted and can no longer be restored.';
      console.error(error);
      return error;
    }

    if (making.by === 'ownProof') {
      await establishSession(request, email);
    } else if (making.by === 'secondFactor') {
      await establishSession(request, email, { secondFactor: making.record });
    } else if (making.stored === undefined) {
      // The default admin has no account row, so no password a row could stop holding: its session is made as it is.
      await establishSession(request, email);
    } else if (!(await new PasswordSession(email, { stored: making.stored, typed: making.typed }).establish(request))) {
      const digests = new RequestDigests();
      new Logger({ name: 'login' }).info({
        message: 'Sign-in refused',
        obj: {
          account: digests.account(email),
          ip: digests.coarseIp(new ClientAddress().of(request)),
          reason: WRONG_CREDENTIALS,
        },
      });
      return WRONG_CREDENTIALS;
    }

    // The session is open.
    if (byOwnLogIn) {
      await this.joinKeptForLogIn(request, email);
    }
    return undefined;
  }

  /**
   * JOIN WHAT A SIGN-IN AT A COMPANY KEPT FOR ONE LOG-IN to the account that log-in opened. Called
   * once the session of a log-in by the account's own password or passkey is open (`opened`), and
   * from nowhere else.
   *
   * A request that presents nothing kept is left alone: nothing is read and nothing is written.
   * What is presented is claimed first (`AuthChallenges.claimKeptForLogIn`), so it is spent
   * whatever follows. Whether the company's id for the person is then tied to the account is
   * `tieKept`'s answer, and one line says how it ended: the account by its digest, the company's
   * key, the client's coarse address and a reason from this file's closed list, and nothing else of
   * what was kept or of what the request sent.
   *
   * The session is open by then and stands. A failure here is caught: it is one error line of the
   * same fields, with none of the failure's own words, the log-in is answered as open, and nothing
   * is tied.
   */
  private async joinKeptForLogIn(request: any, email: string): Promise<void> {
    const presented = request.cookies?.[KeptForLogIn.COOKIE];
    if (presented === undefined) {
      return;
    }

    const line: { account?: string; provider?: string; ip?: string } = {};
    let ending: KeptForLogInEnding | undefined;
    try {
      const digests = new RequestDigests();
      line.account = digests.account(email);
      line.ip = digests.coarseIp(new ClientAddress().of(request));
      const kept = await new AuthChallenges().claimKeptForLogIn(presented);
      line.provider = kept?.provider;
      ending = kept ? await this.tieKept(request, email, kept) : 'nothing to claim';
    } catch {
      ending = undefined;
    }

    this.keptLine(line, ending);
  }

  /**
   * Tie the company's id that `kept` holds to the account whose session was just opened for
   * `email`, where every one of these holds, asked in order:
   * 1. the log-in carries the page's header (`KEPT_FOR_LOG_IN_SHOWN_HEADER`): its page showed what
   *    was kept;
   * 2. the account has a row: the one of the address the session was bound to, in lower case, as
   *    the password's route reads it. The built-in default admin has none;
   * 3. the account is not a declared machine account, need not use a passkey (`SecondFactorGate`)
   *    and is not held back until its address is confirmed (`EmailConfirmation`): such an account
   *    is never tied;
   * 4. the id reaches no account yet (`LinkedIdentities.tie`).
   * The email address the company shared is a label and is not read here. Once the tie's write has
   * answered that it wrote, the account is told by mail (`SignInAddedEmails`): the telling is started
   * and not waited for, and it never rejects. Resolves to how it ended.
   */
  private async tieKept(request: any, email: string, kept: KeptForLogInPayload): Promise<KeptForLogInEnding> {
    if (request.headers?.[KEPT_FOR_LOG_IN_SHOWN_HEADER] === undefined) {
      return 'no word from the page';
    }

    const address = email.toLowerCase();
    const account = DefaultAdminCredentials.is(address)
      ? undefined
      : await getDbAsSystem().get(tables.User, { email: address });
    if (
      !account ||
      account.isLoadedFromSource === true ||
      new SecondFactorGate().mustUse(account) ||
      new EmailConfirmation().holdsBack(account)
    ) {
      return 'an account that is never tied';
    }

    if (!(await new LinkedIdentities().tie(account.id, { provider: kept.provider, subject: kept.subject }))) {
      return 'the id already reaches an account';
    }

    void new SignInAddedEmails().tell(account.id, kept.provider);
    return 'tied';
  }

  /**
   * The one line of what was kept for a log-in: that an id was tied, that what was kept tied
   * nothing, or, with no `ending`, that the join itself failed. It is written as the lines of a
   * sign-in with a company are (`ProviderSignIn`), which ties an id at its own end, and the two are
   * kept alike by hand: the same logger, and the same fields in the same order, each only where it
   * is known (the account by its digest, the client, the company's key, the reason). It cannot
   * throw: a line that cannot be written is a bare one that carries nothing.
   */
  private keptLine(line: { account?: string; provider?: string; ip?: string }, ending?: KeptForLogInEnding): void {
    try {
      const logger = new Logger({ name: 'providerSignIn' });
      const fields = {
        ...(line.account ? { account: line.account } : {}),
        ...(line.ip ? { ip: line.ip } : {}),
        ...(line.provider ? { provider: line.provider } : {}),
      };
      if (ending === undefined) {
        logger.error({ message: 'Company sign-in tie failed', obj: fields });
      } else {
        logger.info({
          message: ending === 'tied' ? 'Company sign-in tied' : 'Company sign-in not tied',
          obj: { ...fields, reason: ending },
        });
      }
    } catch {
      console.error('The line of what was kept for a log-in could not be written');
    }
  }
}
