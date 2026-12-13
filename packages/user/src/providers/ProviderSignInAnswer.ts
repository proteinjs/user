import type { PasskeyLoginEnding } from '../passkeys/PasskeyLoginAnswer';

/**
 * The two endings a sign-in with a company shares with the passkey log-in, under the passkey
 * log-in's own names: one ending has one name, and a rename there fails the build here.
 */
const SHARED_WITH_THE_PASSKEY_LOGIN = [
  'password-first',
  'did-not-finish',
] as const satisfies readonly PasskeyLoginEnding[];

/**
 * How a sign-in with a company that opened no session ended, by name. The route answers the name
 * with the company's key, and the page that began the sign-in puts it into words (a product's own
 * words where they carry its name):
 * - `no-account` — no account uses this sign-in, and none holds the email the company proves;
 * - `no-email` — the company shared no email address;
 * - `email-not-proven` — the company does not prove the email address it shared;
 * - `not-joined` — the email address has an account, and the account is not joined to this sign-in;
 * - `cancelled` — the person declined on the company's own page: a page says nothing for it;
 * - `password-first` — the account logs in with its password first, and its passkey after;
 * - `did-not-finish` — the try is over with no sign-in and nothing more to say of it: it took too
 *   long, it was already used, or it could not be completed.
 */
export const PROVIDER_SIGN_IN_ENDINGS = [
  'no-account',
  'no-email',
  'email-not-proven',
  'not-joined',
  'cancelled',
  ...SHARED_WITH_THE_PASSKEY_LOGIN,
] as const;
export type ProviderSignInEnding = (typeof PROVIDER_SIGN_IN_ENDINGS)[number];

/**
 * What the route answers a start: the company's address for the page to go to; `{}` for a browser
 * that is already signed in; or the log-in's own sentence (too many tries).
 */
export type ProviderSignInBegun = { address: string } | Record<string, never> | { error: string };

/**
 * What the route answers a finish: `{}` once a session stands; an ending by its name with the
 * company's key, and nothing of an account or an address; or the log-in's own sentence (too many
 * tries; an account that is deactivated or being deleted).
 */
export type ProviderSignInFinished =
  | Record<string, never>
  | { ending: ProviderSignInEnding; provider: string }
  | { error: string };
