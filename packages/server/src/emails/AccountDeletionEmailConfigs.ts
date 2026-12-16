import { Loadable, SourceRepository } from '@proteinjs/reflection';
import { EmailSender } from '@proteinjs/email-server';
import { Moment } from 'moment';

/**
 * Config-factory seams for the two account-deletion emails (the PasswordResetEmailConfig
 * pattern; the interfaces live here because @proteinjs/email-server is a registry package).
 * Both emails are self-contained notifications, so each getter carries default content (the
 * PasswordUpdatedEmailConfig precedent) — an app implements the factory to override.
 */

/**
 * The message options a config may set — exactly what `EmailSender.sendEmail` accepts, named
 * through that door so the public declarations lean on @proteinjs/email-server (a dependency)
 * and never on the transport library's own types (a devDependency a registry copy never has).
 * @see https://nodemailer.com/message/ for the options the sender's transport takes today
 */
export type AccountDeletionEmailOptions = Parameters<EmailSender['sendEmail']>[0];

export interface AccountDeletionRequestedEmailConfig {
  options?: AccountDeletionEmailOptions;
  /**
   * @param purgeAfter when the grace window ends and the account is permanently erased
   * @param companiesNotTold the companies the account signs in with that keep a record of this
   *   site for a person and were not told that the account is going, each by its name as a
   *   sentence says it (`SIGN_IN_PROVIDER_NAMES` of @proteinjs/user); none for most accounts. A
   *   product's own content may say, for each, where the person can take this site off there.
   */
  getEmailContent: (
    purgeAfter: Moment,
    companiesNotTold: string[]
  ) => {
    text: string;
    html?: string;
  };
}

export interface DefaultAccountDeletionRequestedEmailConfigFactory extends Loadable {
  getConfig(): AccountDeletionRequestedEmailConfig;
}

export const getDefaultAccountDeletionRequestedEmailConfigFactory =
  (): DefaultAccountDeletionRequestedEmailConfigFactory => {
    const defaultFactory: DefaultAccountDeletionRequestedEmailConfigFactory = {
      getConfig: () => ({
        options: { subject: 'Your account is scheduled for deletion' },
        getEmailContent: (purgeAfter: Moment) => ({
          text:
            `Your account is scheduled for deletion. Your content is no longer visible to you or to ` +
            `anyone you shared it with. You can change your mind until ${purgeAfter.format('MMMM D, YYYY')} ` +
            `by simply logging back in — that restores everything, including shares. After that date, your ` +
            `account and everything in it are permanently removed from our systems, and we'll email you to ` +
            `confirm when it's done. If you didn't request this, log back in now to cancel.`,
        }),
      }),
    };

    const retrievedFactory = SourceRepository.get().object<DefaultAccountDeletionRequestedEmailConfigFactory>(
      '@proteinjs/user-server/DefaultAccountDeletionRequestedEmailConfigFactory'
    );

    return retrievedFactory || defaultFactory;
  };

export interface AccountDeletedEmailConfig {
  options?: AccountDeletionEmailOptions;
  getEmailContent: () => {
    text: string;
    html?: string;
  };
}

export interface DefaultAccountDeletedEmailConfigFactory extends Loadable {
  getConfig(): AccountDeletedEmailConfig;
}

export const getDefaultAccountDeletedEmailConfigFactory = (): DefaultAccountDeletedEmailConfigFactory => {
  const defaultFactory: DefaultAccountDeletedEmailConfigFactory = {
    getConfig: () => ({
      options: { subject: 'Your account has been deleted' },
      getEmailContent: () => ({
        text:
          `Your account and everything in it have been permanently removed from our systems. ` +
          `This is the confirmation you were promised when you requested deletion. Goodbye, and thank you.`,
      }),
    }),
  };

  const retrievedFactory = SourceRepository.get().object<DefaultAccountDeletedEmailConfigFactory>(
    '@proteinjs/user-server/DefaultAccountDeletedEmailConfigFactory'
  );

  return retrievedFactory || defaultFactory;
};
