import { Service, serviceFactory } from '@proteinjs/service';
import { Moment } from 'moment';
import type {
  PasskeyAssertion,
  PasskeyCreationOptions,
  PasskeyRegistration,
  PasskeyRequestOptions,
} from '../passkeys/PasskeyCeremonies';

export const getPasskeysService = serviceFactory<PasskeysService>('@proteinjs/user/PasskeysService');

/** A passkey as its owner's list shows it. Never its key, never its credential id. */
export type PasskeyView = {
  id: string;
  /** The name its owner sees, and may change (`rename`). */
  name: string;
  /** When it was added. */
  created: Moment;
  /** When it last signed in or confirmed an act; null until it has. */
  lastUsedAt: Moment | null;
  /** Whether it was backed up (synced across the person's devices) when last used. */
  backedUp: boolean;
  /** Whether its owner may remove it: the last passkey of an account that must use one may not go. */
  removable: boolean;
};

/**
 * The caller's passkeys, whether the caller's account must sign in with one (`required`), whether
 * the caller may add one (`mayAdd`), and whether a page may ask the caller to add one right after a
 * log-in (`promptAfterLogin`: the product has that prompt on, and the account may add a passkey,
 * holds none and need not use one). A page shows what these say and keeps no rule of its own.
 */
export type PasskeyList = { required: boolean; mayAdd: boolean; promptAfterLogin: boolean; passkeys: PasskeyView[] };

/**
 * The act a confirmation is asked for. A confirmation made for one act — and, for a removal or a
 * reset, for one passkey or one person — confirms no other.
 */
export type PasskeyConfirmationPurpose =
  | { act: 'add' }
  | { act: 'remove'; passkeyId: string }
  | { act: 'reset'; userId: string };

/**
 * A step the device's passkey sheet answers: `options` is what the sheet takes (as JSON, in the
 * wire's own names — `PasskeyCeremonies`, the one importer of the browser library), `token` names
 * the step's challenge and is handed back with the sheet's answer. A step is good once, in
 * the session that began it, for five minutes — and until that session begins another step for
 * the same act: a session holds one open step per act, and the one a later begin replaced is over.
 */
export type PasskeyConfirmationStep = { token: string; options: PasskeyRequestOptions };
export type PasskeyAddStep = { token: string; options: PasskeyCreationOptions };

/** A confirmation: a confirmation step's token with the assertion the device's sheet answered it with. */
export type PasskeyConfirmation = { token: string; assertion: PasskeyAssertion };

/**
 * The account's password, handed as the confirmation of an add or a removal in place of a
 * passkey's: for an account that need not use a passkey. It is handed with the act itself and
 * confirms that one act; the server keeps nothing of it.
 */
export type PasswordConfirmation = { password: string };

/**
 * What begins an add, said by the page that begins it. `'promptAfterLogin'` is a page's prompt
 * right after a log-in (`PasskeyList.promptAfterLogin`): its step asks this device itself to make
 * the passkey. With no such value the add is an account page's, and any kind of authenticator may
 * answer its step. The value only narrows the step's options. It confirms nothing: an add begun
 * with it needs the same confirmation as one begun without it.
 */
export type PasskeyAddOccasion = 'promptAfterLogin';

/**
 * A person's own passkeys — the second factor an account that holds an administrative role signs
 * in with and, where the product has turned passkeys on for every account, a way any person's
 * account logs in. The account is always the session's: no method takes an account id, and none
 * reads or writes another account's passkeys. The door is any signed-in account; adding is for an
 * account that must use a passkey (`list().required`) and, where passkeys are on for every
 * account, for any person's account (`list().mayAdd` says whether the caller may), and nothing
 * here runs where the deployment declares no relying party.
 *
 * ACTS ON THE PASSKEYS ASK AGAIN. Adding a passkey when the account already has one, and removing
 * one, each need a confirmation: a fresh assertion by one of the account's own passkeys, begun
 * with `beginConfirmation` for exactly that act and answered by the device's sheet. A confirmation
 * is good once, in the session that began it, for five minutes.
 *
 * AN ACCOUNT THAT NEED NOT USE A PASSKEY confirms every add, its first passkey's too, and every
 * removal: with such a confirmation or with its password (`PasswordConfirmation`), handed with the
 * act itself. A password's tries are counted by the log-in's limit for the account. A password
 * that is not the account's is refused in the words `Password incorrect`, and at the limit the
 * refusal is the limit's own sentence. An account that must use a passkey confirms with a
 * passkey and nothing else: it is refused a password whatever was typed, and so is an account
 * that holds no password.
 *
 * Every add and every removal writes a `user_account_event` audit row (`field` 'passkeys', `value`
 * 'added' or 'removed'; the person is both actor and target) and mails the account's address.
 */
export interface PasskeysService extends Service {
  /**
   * The caller's passkeys, oldest first, each with whether it may be removed; whether the caller's
   * account must use one; whether the caller may add one; and whether a page may ask the caller to
   * add one right after a log-in.
   */
  list(): Promise<PasskeyList>;
  /**
   * Begin a confirmation for `purpose`: the step one of the caller's passkeys answers. Refused
   * when the caller has no passkey; for adding one, when the caller may not add a passkey
   * (`list().mayAdd`); and for a reset, whenever the reset itself would be refused
   * (`PasskeyAdminService`): a caller who may not reset a person's passkeys, the caller's own
   * account, a machine account. A refused begin writes no step.
   */
  beginConfirmation(purpose: PasskeyConfirmationPurpose): Promise<PasskeyConfirmationStep>;
  /**
   * Begin adding a passkey: the step the device's sheet answers by creating one. An account that
   * must use a passkey needs a confirmation made for `{ act: 'add' }` when it already has one. An
   * account that need not use one needs that confirmation or its password for every add, its
   * first too. Refused for an account that may not add one (`list().mayAdd`).
   *
   * `occasion` says what begins the add (`PasskeyAddOccasion`). It only narrows the step's
   * options and confirms nothing.
   */
  beginAdd(
    confirmation?: PasskeyConfirmation | PasswordConfirmation,
    occasion?: PasskeyAddOccasion
  ): Promise<PasskeyAddStep>;
  /** Finish adding: `token` is the add step's, `registration` the device's answer. Resolves to the new passkey. */
  finishAdd(token: string, registration: PasskeyRegistration): Promise<PasskeyView>;
  /** Name one of the caller's passkeys. A blank name is refused. */
  rename(id: string, name: string): Promise<void>;
  /**
   * Remove one of the caller's passkeys, with a confirmation made for removing exactly that one
   * or, for an account that need not use a passkey, with its password. The last passkey of an
   * account that must use one is refused. Every OTHER session of the account ends; the one that
   * removed it stays.
   */
  remove(id: string, confirmation: PasskeyConfirmation | PasswordConfirmation): Promise<void>;
}
