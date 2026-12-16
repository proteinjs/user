import { PROVIDER_RETURN_MARK } from '@proteinjs/user';
import type { ProviderConfirmedAct, ProviderSignInEnding, SignInProviderKey } from '@proteinjs/user';
import { AuthApi, ProviderSignInFinish } from './AuthApi';
import { SignInEndings } from './SignInEndings';

/**
 * What the start of a sign-in with a company came to:
 * - `go`: the door answered the company's own page, and the browser goes to that address;
 * - `signedIn`: this browser is signed in already: no sign-in began, and the page loads its landing;
 * - `ended`: no sign-in began, and `sentence` is the one sentence for the page's message place.
 */
export type ProviderSignInStart =
  | { status: 'go'; address: string }
  | { status: 'signedIn' }
  | { status: 'ended'; sentence: string };

/**
 * What a sign-in with a company came to, once the company sent the browser back to the page:
 * - `open`: the session is open, and the page loads its landing anew;
 * - `kept`: no session, and a log-in that follows on this page can join the sign-in to the account
 *   it opens: `line` names the company, for the page's message place;
 * - `confirmed`: the sign-in was to confirm an act of the signed-in person, and did: `confirmation`
 *   is the one value the page hands on with that act, at once, and keeps nowhere;
 * - `ended`: no session and no confirmation: `sentence` is the one sentence for the page's message
 *   place, and there is none where the person declined on the company's own page, and none where
 *   the browser did not come back from a company at all.
 */
export type ProviderSignInReturn =
  | { status: 'open' }
  | { status: 'kept'; line: string }
  | { status: 'confirmed'; provider: SignInProviderKey; confirmation: string }
  | { status: 'ended'; sentence?: string };

/**
 * ONE SIGN-IN WITH A COMPANY, AS A PAGE RUNS IT: two halves, with the company's own page between
 * them, so each half runs on a page of its own load.
 *
 * THE START (`begin`), from a person's tap on the company's button: the door is handed the company's
 * key and the landing, and nothing else. The landing is the address of the page the tap was made on,
 * as the browser holds it: its path, its query and its fragment, so a return address in the fragment
 * rides with it. The door answers the company's own page, and the page that asked goes there.
 *
 * THE FINISH (`finish`), on the page the company sent the browser back to. The door marks that
 * page's address with one key in its query (`PROVIDER_RETURN_MARK`, `cameBackTo`). The mark comes
 * off the address the browser holds first, and only then is the door asked: a reload at any moment
 * then shows the plain page and asks nothing. So the door is asked once for a return, and a finish
 * that finds no mark on the browser's address asks nothing and says nothing. The door reads the
 * sign-in from cookies of its own, so the finish hands it nothing.
 *
 * Neither half throws, and no words of an exception reach the person. What a half ended on is one
 * sentence: the door's own where it sent one (too many tries, an account that is deactivated or
 * being deleted), the sentence of the ending the door named (`SignInEndings`), and for everything
 * else (a request that got no answer, an answer in no shape the door sends) the sentence of a try
 * that did not finish. Where the person declined on the company's own page nothing is said.
 *
 * WHERE A LOG-IN CAN FOLLOW. A sign-in that reached no account may be joined to the account a
 * log-in then opens, and the page says so in a line that names the company (`kept`,
 * `SignInEndings.keptForLogIn`). Which endings those are is read from the door's answer: an ending
 * that carries the email address the company shared is one, and the line names that address. The
 * door carries no address the company does not prove, so the one ending of such an address is one
 * by its name, and its line names the company alone.
 *
 * A SIGN-IN THAT IS TO CONFIRM AN ACT of the signed-in person is the same two halves. Its start
 * names the act (`begin`, with `act`), from a product's own page, and the company sends the
 * browser back to that page. Its finish answers the confirmation the sign-in earned (`confirmed`),
 * which the page hands on with the act itself, or how it ended: a return as another account of the
 * company has a sentence of its own (`SignInEndings`).
 */
export class ProviderSignInAttempt {
  /** The name of a sign-in whose company shared an email address it does not prove, as the door spells it. */
  private static readonly EMAIL_NOT_PROVEN: ProviderSignInEnding = 'email-not-proven';
  /** The name of a sign-in the person declined on the company's own page, as the door spells it. */
  private static readonly CANCELLED: ProviderSignInEnding = 'cancelled';

  constructor(
    private readonly api: AuthApi = new AuthApi(),
    private readonly endings: SignInEndings = new SignInEndings()
  ) {}

  /** Whether a page's address says the browser came back to it from a company's page: `search` is the address's query. */
  static cameBackTo(search: string): boolean {
    return ProviderSignInAttempt.partsOf(search).some(ProviderSignInAttempt.isTheMark);
  }

  /**
   * Begin a sign-in with the company `provider` names, from the page the browser stands on, and
   * resolve to what the start came to. With `act`, the sign-in is to confirm that act of the
   * signed-in person; with none it is to log a person in.
   */
  async begin(provider: SignInProviderKey, act?: ProviderConfirmedAct): Promise<ProviderSignInStart> {
    try {
      const { pathname, search, hash } = window.location;
      const begun = await this.api.beginProviderSignIn(provider, `${pathname}${search}${hash}`, act);
      return begun.status === 'neither' ? this.endedOn(begun.line) : begun;
    } catch (error: unknown) {
      return this.endedOnAFailure(error);
    }
  }

  /** Finish the sign-in the browser came back from, and resolve to what it came to. */
  async finish(): Promise<ProviderSignInReturn> {
    try {
      // The mark comes off the address before the door is asked. Where the address holds no mark this
      // return was finished already, and the door is asked nothing.
      if (!ProviderSignInAttempt.takeTheMarkOff()) {
        return { status: 'ended' };
      }
      const finished = await this.api.finishProviderSignIn();
      if (finished.status === 'open' || finished.status === 'confirmed') {
        return finished;
      }

      return finished.status === 'ended' ? this.endedBy(finished) : this.endedOn(finished.line);
    } catch (error: unknown) {
      return this.endedOnAFailure(error);
    }
  }

  /** What an ending the door named comes to on the page: nothing said, the line of what was kept, or the ending's sentence. */
  private endedBy(ended: Extract<ProviderSignInFinish, { status: 'ended' }>): ProviderSignInReturn {
    const { ending, provider, sharedEmail } = ended;
    if (ending === ProviderSignInAttempt.CANCELLED) {
      return { status: 'ended' };
    }
    if (provider && (sharedEmail || ending === ProviderSignInAttempt.EMAIL_NOT_PROVEN)) {
      return { status: 'kept', line: this.endings.keptForLogIn(provider, sharedEmail) };
    }

    return { status: 'ended', sentence: this.endings.sentence(ending, provider) };
  }

  /** A half that ended on the door's own sentence, or, where it sent none, as a try that did not finish. */
  private endedOn(line: string | undefined): { status: 'ended'; sentence: string } {
    return { status: 'ended', sentence: line ?? this.endings.sentence(SignInEndings.DID_NOT_FINISH) };
  }

  /** A half whose request failed: the limit in front of the door says the throttle's own words; a request that got no answer says none. */
  private endedOnAFailure(error: unknown): { status: 'ended'; sentence: string } {
    return this.endedOn(AuthApi.isTooManyAttempts(error) ? AuthApi.TOO_MANY_ATTEMPTS : undefined);
  }

  /**
   * Takes the mark off the address the browser holds, in place, and changes nothing else of it.
   * Answers whether the mark stood there.
   */
  private static takeTheMarkOff(): boolean {
    const { pathname, search, hash } = window.location;
    const parts = ProviderSignInAttempt.partsOf(search);
    const others = parts.filter((part) => !ProviderSignInAttempt.isTheMark(part));
    if (others.length === parts.length) {
      return false;
    }

    const query = others.length > 0 ? `?${others.join('&')}` : '';
    window.history.replaceState(window.history.state, '', `${pathname}${query}${hash}`);
    return true;
  }

  /** The parts of a query, each as it stands in the address. */
  private static partsOf(search: string): string[] {
    return search.replace(/^\?/, '').split('&');
  }

  /** Whether a part of a query is the mark: the key alone, as the door writes it, or the key with a value. */
  private static isTheMark(part: string): boolean {
    return part === PROVIDER_RETURN_MARK || part.startsWith(`${PROVIDER_RETURN_MARK}=`);
  }
}
