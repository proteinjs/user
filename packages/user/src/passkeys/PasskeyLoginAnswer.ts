import type { PasskeyRequestOptions } from './PasskeyCeremonies';

/**
 * How a passkey log-in that opened no session ended, by name. The route answers the name and the
 * page that began the log-in puts it into words (a product's own words where they carry its name):
 * - `unknown-passkey` — no account uses the passkey that answered;
 * - `password-first` — the account logs in with its password first, and its passkey after;
 * - `did-not-finish` — the try is over without an answer to check: it took too long, or its step
 *   was already used.
 */
export const PASSKEY_LOGIN_ENDINGS = ['unknown-passkey', 'password-first', 'did-not-finish'] as const;
export type PasskeyLoginEnding = (typeof PASSKEY_LOGIN_ENDINGS)[number];

/** What the passkey log-in's route answers an empty body: the options for the device's sheet, or the log-in's own sentence. */
export type PasskeyLoginBegun = { options: PasskeyRequestOptions } | { error: string };

/**
 * What the passkey log-in's route answers the sheet's answer: `{}` once the session is open, an
 * ending by its name, or the log-in's own sentence (too many tries; an account that is
 * deactivated or being deleted).
 */
export type PasskeyLoginFinished = Record<string, never> | { ending: PasskeyLoginEnding } | { error: string };
