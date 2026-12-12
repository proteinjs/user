import { User, UserAuth } from '@proteinjs/user';
import { AccountDeletion } from '../services/AccountDeletion';
import { ClientAddress } from '../throttle/ClientAddress';
import { RequestDigests } from '../throttle/RequestDigests';
import { signInThrottle } from '../throttle/SignInThrottle';
import { AccountStanding } from './AccountStanding';
import { establishSession } from './establishSession';
import { SecondFactorGate, SecondFactorRecord } from './SecondFactorGate';

/**
 * Why an account that proved itself was not signed in:
 * - `{ ending }` — an ending by its name, which the page that began the sign-in puts into words:
 *   `password-first`, the account must use a passkey as its second step, so its password comes
 *   first; `machine-account`, a declared machine account, which no person signs in;
 * - `{ error }` — the words a log-in is refused with, as the password form is told them (the
 *   account is deactivated, is being deleted, or cannot be restored right now).
 */
export type SignInRefusal = { ending: 'password-first' | 'machine-account' } | { error: string };

/**
 * THE ONE END OF EVERY SIGN-IN. Each way in proves an account its own way (a password, a passkey,
 * a step after a password) and ends here; none of them opens a session by itself, so what a
 * sign-in is asked and what it leaves behind is decided once.
 *
 * `signIn` is the end for a way in that has proven an account and nothing more. It asks, in
 * order, each of its one owner: whether this browser is already signed in (then its session
 * stands, and no session is opened over it); whether the account is a declared machine account
 * (never signed in by a person); whether the account may sign in as it stands
 * (`AccountStanding`); and whether it must use a passkey as a second step (`SecondFactorGate`),
 * in which case no session opens here, because its password comes first. Then the session opens
 * (`open`) and the try is forgiven, as a correct password's is (`SignInThrottle`).
 *
 * `open` is the end of a sign-in whose own steps are all done: the pending-deletion restore, then
 * the session. The password form's route ends here directly, with the record of the second step
 * when one was proven.
 *
 * A way in calls `signIn` once its own proof has verified, and answers the person from what
 * `signIn` resolves to.
 */
export class SignInCompletion {
  /**
   * Sign `account` in on `request`, for a way in that has just proven it. Resolves to why it was
   * not signed in, or to undefined once a session stands: the one this opened, or the one the
   * browser already had.
   */
  async signIn(request: any, account: User): Promise<SignInRefusal | undefined> {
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
    if (new SecondFactorGate().mustUse(account)) {
      return { ending: 'password-first' };
    }

    const refusal = await this.open(request, account.email);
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
   * restore, then the session — carrying the second factor's record when a passkey step proved one.
   * Resolves to the words the sign-in is refused with when the session cannot open (the restore
   * failed; the account is being purged) — the caller answers them in its own body's shape — and
   * to undefined once the session is open.
   */
  async open(request: any, email: string, secondFactor?: SecondFactorRecord): Promise<string | undefined> {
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
      return 'Unable to log in right now. Please try again.';
    }
    if (outcome === 'purging') {
      const error = 'This account is being deleted and can no longer be restored.';
      console.error(error);
      return error;
    }

    await establishSession(request, email, { secondFactor });
    return undefined;
  }
}
