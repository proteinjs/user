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
 * - `can-create-account` — no account uses this sign-in, and an account may be made here: the page
 *   asks first, and one is made only on the person's word (the door's third body);
 * - `no-email` — the company shared no email address;
 * - `email-not-proven` — the company does not prove the email address it shared, and the sign-in
 *   does not go on as a sign-up at that address;
 * - `confirm-email` — the company does not prove the email address it shared, and the sign-in went
 *   on as a sign-up at that address, where the product asks for the email confirmation: a mail went
 *   to the address, and the page shows the confirmation's screen with it (`sentTo`). It is one
 *   answer, with the same members, whether or not an account held the address;
 * - `not-joined` — the email address has an account, and the account is not joined to this sign-in;
 * - `cancelled` — the person declined on the company's own page: a page says nothing for it;
 * - `password-first` — the account must use a passkey, and a sign-in with a company does not log
 *   it in: it logs in the way it always does;
 * - `other-account` — a sign-in that was to confirm an act of a signed-in person came back as
 *   another account of that company than the one the person's account is joined to: nothing is
 *   confirmed, and nothing else follows from it;
 * - `did-not-finish` — the try is over with no sign-in and nothing more to say of it: it took too
 *   long, it was already used, or it could not be completed.
 */
export const PROVIDER_SIGN_IN_ENDINGS = [
  'no-account',
  'can-create-account',
  'no-email',
  'email-not-proven',
  'confirm-email',
  'not-joined',
  'cancelled',
  'password-first',
  'other-account',
  ...SHARED_WITH_THE_PASSKEY_LOGIN,
] as const;
export type ProviderSignInEnding = (typeof PROVIDER_SIGN_IN_ENDINGS)[number];

/**
 * An act of a signed-in person that a sign-in with a company may confirm, by the name the act's
 * own confirmation knows it by (`PasskeyConfirmationPurpose`): `add`, the adding of a passkey;
 * `remove`, the removal of one; and `delete`, the deletion of the person's own account. Which
 * accounts may give which company for which of them is the server's alone to say
 * (`PasskeysService.list().proofs`).
 */
export type ProviderConfirmedAct = 'add' | 'remove' | 'delete';

/**
 * What a sheet of the device's own is asked with, for a sign-in that began through one (a start
 * that carries `sheet: true`): the nonce the sheet's signed answer must repeat and, where this
 * site's own client at the company is one of the ids that answer may be for, that client's id. A
 * page hands both to the product's own app, which raises the sheet.
 */
export type ProviderSheetAsk = { nonce: string; clientId?: string };

/**
 * What the route answers a start: the company's address for the page to go to; what a sheet of
 * the device's own is asked with, for a start that asked for one; `{}` for a browser that is
 * already signed in and named no act; the ending `did-not-finish` for a start that was to confirm
 * an act and is not begun; or the log-in's own sentence (too many tries).
 */
export type ProviderSignInBegun =
  | { address: string }
  | { sheet: ProviderSheetAsk }
  | Record<string, never>
  | { ending: ProviderSignInEnding }
  | { error: string };

/**
 * What the route answers a finish: `{}` once a session stands; an ending by its name; a
 * confirmation; or the log-in's own sentence (too many tries; an account that is deactivated or
 * being deleted).
 *
 * The making of an account (the door's third body, `{ create: true }`) is answered the same way,
 * and never a confirmation. Its sentence may also be the one a sign-up reads where the checks
 * before an account is made refuse it.
 *
 * An ending carries the company's key wherever the sign-in it ends was found: a finish that finds
 * no sign-in to end knows no company, and answers `did-not-finish` alone. It carries nothing of
 * an account. Where a log-in that follows can join the company's sign-in to the account the
 * person logs in to, and the company proves the email address it shared, the ending also carries
 * that address (`sharedEmail`, so named that it is not taken for the address a start answers), for
 * the page to name the company account the person came with. An address the company does not
 * prove is never carried under that name.
 *
 * The ending `confirm-email`, and no other, carries the address a mail went to (`sentTo`), in
 * lower case, as an account's address is stored: the address the company shared, for the
 * confirmation's screen to name. No other ending carries an address the company does not prove.
 *
 * A CONFIRMATION is what a sign-in that was to confirm an act of a signed-in person earned, with
 * the company's key: one value, for the page to hand on with the act itself
 * (`ProviderConfirmation`). It is answered here, in the body of this answer, and nowhere else.
 */
export type ProviderSignInFinished =
  | Record<string, never>
  | { ending: ProviderSignInEnding; provider?: string; sharedEmail?: string; sentTo?: string }
  | { confirmation: string; provider: string }
  | { error: string };
