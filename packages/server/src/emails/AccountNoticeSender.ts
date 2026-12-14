import { getDbAsSystem } from '@proteinjs/db';
import { EmailSender } from '@proteinjs/email-server';
import { Logger } from '@proteinjs/logger';
import { RequestDigests } from '@proteinjs/util-node';
import { tables } from '@proteinjs/user';

/**
 * The message options a notice's config may set — exactly what `EmailSender.sendEmail` accepts,
 * named through that door so the public declarations lean on @proteinjs/email-server (a
 * dependency) and never on the transport library's own types (a devDependency a registry copy
 * never has). The recipient and the content are never the options' to set.
 */
export type AccountNoticeOptions = Parameters<EmailSender['sendEmail']>[0];

/** One notice to tell an account of: what its lines say of it, and its message. */
export type AccountNotice = {
  /**
   * What the notice's lines call it, as its own class names it: "<name> failed to send".
   */
  name: string;
  /** What its lines say of it beside the account: what happened, and nothing personal. */
  about: Record<string, unknown>;
  /**
   * The message: the options a config set (the app's frame) and the content. Asked while the
   * notice is being sent, so a config that cannot be read is a notice that could not be sent.
   */
  message: () => { options?: AccountNoticeOptions; subject: string; text: string; html?: string };
};

/**
 * The ONE sender of a notice to an account: a mail that tells an account's owner of a change to
 * how the account is signed in to, which they may not have made themselves. Each notice's own
 * class says what it is and words it (`PasskeyEmails`, `SignInAddedEmails`); what is done with it
 * is decided here, once. Transport is the app's DefaultEmailConfigFactory SMTP config via
 * EmailSender; the lines are written through the logger of the notice's own class.
 *
 * The mail tells of a change that has ALREADY been written, and the act's answer does not wait for
 * it: the act starts the telling once its write has answered and does not await it, so a mail
 * transport that cannot be reached holds no act open for as long as its connection takes to give
 * up. Nothing awaits a telling, so nothing would catch it: `tell` never rejects. A failure to send
 * — no transport, a refused message, a config that cannot be read, an account gone since — is one
 * error line naming the account by digest: the change is not undone, and the act is not refused,
 * because the notice about it could not be handed over.
 *
 * The mail goes to the address the account's row holds at that moment and to nobody else: a
 * config's options carry the app's frame, never a recipient — whatever `to`, `cc` and `bcc` they
 * name is dropped.
 */
export class AccountNoticeSender {
  constructor(private readonly logger: Logger) {}

  /**
   * Tell the account `userId` of `notice`, at the address its row holds now. Resolves when the
   * send has ended, however it ended; never rejects.
   */
  async tell(userId: string, notice: AccountNotice): Promise<void> {
    let account: string | undefined;
    try {
      const user = await getDbAsSystem().get(tables.User, { id: userId });
      if (!user) {
        this.logger.error({
          message: `${notice.name} not sent: the account is gone`,
          obj: { user: userId, ...notice.about },
        });
        return;
      }

      account = new RequestDigests().account(user.email);
      const { options, subject, text, html } = notice.message();
      await new EmailSender().sendEmail({
        ...options,
        to: user.email,
        cc: undefined,
        bcc: undefined,
        subject,
        text,
        html,
      });
    } catch (error: unknown) {
      this.failed(userId, account, notice, error);
    }
  }

  /**
   * The one error line of a mail that was not sent. It cannot throw either: where the line itself
   * cannot be written as it must be (a process that cannot digest redacts nothing), a bare line
   * says so without the error, whose words may name an address.
   */
  private failed(userId: string, account: string | undefined, notice: AccountNotice, error: unknown): void {
    try {
      this.logger.error({
        message: `${notice.name} failed to send`,
        obj: { user: userId, account, ...notice.about },
        error: new RequestDigests().redactError(error),
      });
    } catch {
      console.error(`${notice.name} failed to send, and its error line could not be written`);
    }
  }
}
