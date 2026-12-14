import { PasskeyCeremonies } from '@proteinjs/user';
import { AuthApi } from './AuthApi';
import { SignInEndings } from './SignInEndings';

/**
 * What one try at logging in with a passkey alone came to:
 * - `open`: the session is open, and the page loads its landing anew;
 * - `nothing`: the device's sheet came to nothing (the person closed it, it gave up waiting, or the
 *   device refused). Nothing was sent to be checked, and the page says nothing;
 * - `unavailable`: the device says no passkey can run here at all, which no second try changes;
 * - `ended`: the try is over with no session, and `sentence` is the one sentence for the page's
 *   message place.
 */
export type PasskeyLoginTry =
  | { status: 'open' }
  | { status: 'nothing' }
  | { status: 'unavailable' }
  | { status: 'ended'; sentence: string };

/**
 * ONE TRY AT LOGGING IN WITH A PASSKEY ALONE, WITH NOTHING TYPED, from a person's tap: the log-in's
 * door is asked to begin, the device's own sheet is raised with the options the door answered, and
 * the door is handed what the sheet answered.
 *
 * Between the tap and the sheet stands the one request that begins, and nothing else that waits: a
 * browser raises its passkey sheet only inside a person's own tap, so a page calls `run` from the
 * handler of the button that asks, and nothing is asked of the door before that tap.
 *
 * A try never throws, and no words of an exception reach the person. What it ended on is one
 * sentence: the door's own where it sent one (too many tries, an account that is deactivated or
 * being deleted), the sentence of the ending the door named (`SignInEndings`), and for everything
 * else (a request that got no answer, an answer in no shape the door sends) the sentence of a try
 * that did not finish.
 */
export class PasskeyLoginAttempt {
  constructor(
    private readonly api: AuthApi = new AuthApi(),
    private readonly ceremonies: PasskeyCeremonies = new PasskeyCeremonies(),
    private readonly endings: SignInEndings = new SignInEndings()
  ) {}

  /**
   * Run the try, and resolve to what it came to. `keptForLogInShown` says that the page showed, as
   * the person tapped, what a sign-in with a company kept for one log-in: the door is told so with
   * what the sheet answered (`AuthApi.finishPasskeyLogin`).
   */
  async run(keptForLogInShown = false): Promise<PasskeyLoginTry> {
    try {
      const begun = await this.api.beginPasskeyLogin();
      if (!begun.options) {
        return this.endedOn(begun.line);
      }

      const sheet = await this.ceremonies.authenticate(begun.options);
      if (sheet.status !== 'done') {
        return { status: sheet.status === 'unavailable' ? 'unavailable' : 'nothing' };
      }

      const finished = await this.api.finishPasskeyLogin(sheet.response, keptForLogInShown);
      if (finished.status === 'open') {
        return { status: 'open' };
      }

      return finished.status === 'ended'
        ? { status: 'ended', sentence: this.endings.sentence(finished.ending) }
        : this.endedOn(finished.line);
    } catch (error: unknown) {
      // The limit in front of the door says the throttle's own words; a request that got no answer says none.
      return this.endedOn(AuthApi.isTooManyAttempts(error) ? AuthApi.TOO_MANY_ATTEMPTS : undefined);
    }
  }

  /** A try that ended on the door's own sentence, or, where it sent none, as a try that did not finish. */
  private endedOn(line: string | undefined): PasskeyLoginTry {
    return { status: 'ended', sentence: line ?? this.endings.sentence(SignInEndings.DID_NOT_FINISH) };
  }
}
