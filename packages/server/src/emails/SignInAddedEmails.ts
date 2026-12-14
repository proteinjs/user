import { Logger } from '@proteinjs/logger';
import { SignInProviderKey } from '@proteinjs/user';
import { AccountNoticeSender } from './AccountNoticeSender';
import { getDefaultSignInAddedEmailConfigFactory } from './SignInAddedEmailConfig';

/**
 * Thin sender for the one mail an account is sent when a log-in joins a sign-in at a company to
 * it. No screen says that the company was joined, so the mail is how the account's owner learns
 * that the company's sign-in now logs in to the account. Content comes from the config factory
 * beside this class; the sending is the one sender's of a notice to an account
 * (`AccountNoticeSender`), which holds who the mail goes to and what is done where it cannot be
 * sent.
 *
 * The mail tells of a tie that is ALREADY written, and the log-in's answer does not wait for it:
 * the one end of every sign-in starts the telling once the tie's write has answered that it wrote
 * (`SignInCompletion`) and does not await it. Nothing awaits a telling, so nothing would catch it:
 * `tell` never rejects. The tie is not undone because the notice about it could not be handed over.
 *
 * The mail names the company, by its key, and nothing of the person's account at that company.
 */
export class SignInAddedEmails {
  private readonly logger = new Logger({ name: 'SignInAddedEmails' });

  /**
   * Tell the account `userId` that the sign-in at the company `provider` was joined to it, at the
   * address its row holds now. Resolves when the send has ended, however it ended; never rejects.
   */
  async tell(userId: string, provider: SignInProviderKey): Promise<void> {
    await new AccountNoticeSender(this.logger).tell(userId, {
      name: 'Sign-in mail',
      about: { provider },
      message: () => {
        const config = getDefaultSignInAddedEmailConfigFactory().getConfig();
        return { options: config.options, ...config.getEmailContent(provider) };
      },
    });
  }
}
