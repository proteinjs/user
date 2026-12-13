import { Logger } from '@proteinjs/logger';
import { User, UserAuth } from '@proteinjs/user';
import { AccountDeletion } from '../services/AccountDeletion';
import { ClientAddress } from '../throttle/ClientAddress';
import { RequestDigests } from '../throttle/RequestDigests';
import { signInThrottle } from '../throttle/SignInThrottle';
import { AccountStanding } from './AccountStanding';
import { WRONG_CREDENTIALS } from './authenticate';
import { establishSession } from './establishSession';
import { PasswordSession } from './PasswordSession';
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
 * proven.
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
    const refusal = await this.open(
      request,
      account.email,
      mustUsePasskey && passkey ? { by: 'secondFactor', record: passkey } : { by: 'ownProof' }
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
      return undefined;
    }

    if (making.by === 'secondFactor') {
      await establishSession(request, email, { secondFactor: making.record });
      return undefined;
    }

    // The default admin has no account row, so no password a row could stop holding: its session is made as it is.
    if (making.stored === undefined) {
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
    return undefined;
  }
}
