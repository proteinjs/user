import { Service, serviceFactory } from '@proteinjs/service';
import { Moment } from 'moment';
import type { PasskeyConfirmation, PasswordConfirmation, ProviderConfirmation } from './PasskeysService';

export const getAccountDeletionService = serviceFactory<AccountDeletionService>(
  '@proteinjs/user/AccountDeletionService'
);

/**
 * In-app account deletion, archive-then-purge: the synchronous call deactivates the account
 * ("gone right away" — shares revoked both directions, sessions killed), and the background
 * purge walker erases everything after the grace window. Logging back in during grace cancels
 * (full restore, including shares — the login route runs the cancel hook, not this service).
 *
 * Acts ONLY on the session user — no target parameter, so the only authz surface beyond the
 * door is the confirmation inside the call. Door: any authenticated user (`allUsers`,
 * declared on the implementation's serviceMetadata).
 */
export interface AccountDeletionService extends Service {
  /**
   * Deactivate the session user's account and schedule the purge. Idempotent: a re-call after a
   * partial failure resumes from the stored deletion manifest (never re-enumerates). The
   * caller's sessions are killed last — the response is the last authenticated exchange.
   *
   * @param confirmation the proof that the person at the session is the account's own, for this
   *   act alone: a confirmation by one of the account's passkeys, begun with
   *   `PasskeysService.beginConfirmation({ act: 'delete' })` and answered by the device's sheet,
   *   or, for an account that need not use a passkey, its password, or the confirmation that a
   *   sign-in with a company the account is joined to earned for this act
   *   (`ProviderConfirmation`). Which of them the account may give is
   *   `PasskeysService.list().proofs.delete`. A password's tries are counted by the log-in's limit
   *   for the account: one that is not the account's is refused in the words `Password incorrect`,
   *   and at the limit the refusal is the limit's own sentence. Anything else that confirms
   *   nothing is refused, with nothing written.
   * @returns the purge date, for the UI's confirmation copy
   */
  requestDeletion(
    confirmation: PasskeyConfirmation | PasswordConfirmation | ProviderConfirmation
  ): Promise<{ purgeAfter: Moment }>;
}
