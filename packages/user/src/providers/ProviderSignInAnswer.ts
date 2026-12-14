import type { PasskeyLoginEnding } from '../passkeys/PasskeyLoginAnswer';

/**
 * The one ending a sign-in with a company shares with the passkey log-in, under the passkey
 * log-in's own name: that ending has one name, and a rename there fails the build here.
 */
const SHARED_WITH_THE_PASSKEY_LOGIN = ['did-not-finish'] as const satisfies readonly PasskeyLoginEnding[];

/**
 * How a sign-in with a company that opened no session ended, by name. The route answers the name
 * with the company's key, and the page that began the sign-in puts it into words (a product's own
 * words where they carry its name):
 * - `no-account` — no account uses this sign-in, and none holds the email the company proves;
 * - `no-email` — the company shared no email address;
 * - `email-not-proven` — the company does not prove the email address it shared;
 * - `not-joined` — the email address has an account, and the account is not joined to this sign-in;
 * - `cancelled` — the person declined on the company's own page: a page says nothing for it;
 * - `password-first` — the account must use a passkey, and a sign-in with a company does not log
 *   it in: it logs in the way it always does;
 * - `did-not-finish` — the try is over with no sign-in and nothing more to say of it: it took too
 *   long, it was already used, or it could not be completed.
 */
export const PROVIDER_SIGN_IN_ENDINGS = [
  'no-account',
  'no-email',
  'email-not-proven',
  'not-joined',
  'cancelled',
  'password-first',
  ...SHARED_WITH_THE_PASSKEY_LOGIN,
] as const;
export type ProviderSignInEnding = (typeof PROVIDER_SIGN_IN_ENDINGS)[number];

/**
 * What the route answers a start: the company's address for the page to go to; `{}` for a browser
 * that is already signed in; or the log-in's own sentence (too many tries).
 */
export type ProviderSignInBegun = { address: string } | Record<string, never> | { error: string };

/**
 * What the route answers a finish: `{}` once a session stands; an ending by its name; or the
 * log-in's own sentence (too many tries; an account that is deactivated or being deleted).
 *
 * An ending carries the company's key wherever the sign-in it ends was found: a finish that finds
 * no sign-in to end knows no company, and answers `did-not-finish` alone. It carries nothing of
 * an account. Where a log-in that follows can join the company's sign-in to the account the
 * person logs in to, and the company proves the email address it shared, the ending also carries
 * that address (`sharedEmail`, so named that it is not taken for the address a start answers), for
 * the page to name the company account the person came with. An address the company does not
 * prove is never carried.
 */
export type ProviderSignInFinished =
  | Record<string, never>
  | { ending: ProviderSignInEnding; provider?: string; sharedEmail?: string }
  | { error: string };
