import { Loadable, SourceRepository } from '@proteinjs/reflection';
import { SIGN_IN_PROVIDER_NAMES, SignInProviderKey } from '@proteinjs/user';
import { AccountNoticeOptions } from './AccountNoticeSender';

/**
 * Config-factory seam for the mail an account is sent when a log-in joins a sign-in at a company to
 * it (the PasskeyChangedEmailConfig pattern; the interface lives here because
 * @proteinjs/email-server is a registry package). The mail is a self-contained notice, so the
 * getter carries default content, in the library's own words — an app implements the factory to say
 * it in its own words and frame.
 */
export interface SignInAddedEmailConfig {
  /**
   * The message options the config may set: the app's frame. The recipient and the content are
   * never the options' to set: the mail goes to the account's address, with the content below.
   */
  options?: AccountNoticeOptions;
  /**
   * @param provider the key of the company whose sign-in was joined to the account; its name, as a
   * sentence says it, is `SIGN_IN_PROVIDER_NAMES[provider]`
   */
  getEmailContent: (provider: SignInProviderKey) => {
    subject: string;
    text: string;
    html?: string;
  };
}

export interface DefaultSignInAddedEmailConfigFactory extends Loadable {
  getConfig(): SignInAddedEmailConfig;
}

export const getDefaultSignInAddedEmailConfigFactory = (): DefaultSignInAddedEmailConfigFactory => {
  const defaultFactory: DefaultSignInAddedEmailConfigFactory = {
    getConfig: () => ({
      getEmailContent: (provider: SignInProviderKey) => ({
        subject: 'A new way to log in was added to your account',
        text:
          `You can now log in to your account with ${SIGN_IN_PROVIDER_NAMES[provider]}. If you set this up, ` +
          `there's nothing else to do. If you didn't set this up, reset your password right away.`,
      }),
    }),
  };

  const retrievedFactory = SourceRepository.get().object<DefaultSignInAddedEmailConfigFactory>(
    '@proteinjs/user-server/DefaultSignInAddedEmailConfigFactory'
  );

  return retrievedFactory || defaultFactory;
};
