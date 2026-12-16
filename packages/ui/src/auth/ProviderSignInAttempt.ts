import { PROVIDER_RETURN_MARK } from '@proteinjs/user';
import type { ProviderConfirmedAct, ProviderSignInEnding, SignInProviderKey } from '@proteinjs/user';
import { AuthApi, ProviderSignInFinish } from './AuthApi';
import type { SignInPage } from './AuthPageProduct';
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
 * - `kept`: no session, and a log-in that follows can join the sign-in to the account it opens:
 *   `line` names the company, for the message place of a page a person can log in on;
 * - `canCreate`: no session, no account uses the sign-in, and one may be made: the page asks first.
 *   `question` is the one line under the question's title, which names the company. `kept` is the
 *   line of what the sign-in kept for one log-in, for the message place where the person chooses
 *   to log in another way;
 * - `confirmed`: the sign-in was to confirm an act of the signed-in person, and did: `confirmation`
 *   is the one value the page hands on with that act, at once, and keeps nowhere;
 * - `confirmEmail`: the sign-in went on as a sign-up at an email address the company does not
 *   prove, and a mail went to that address: the page shows the email confirmation's screen, which
 *   names `sentTo`, the address as the door answered it;
 * - `ended`: no session and no confirmation: `sentence` is the one sentence for the page's message
 *   place, and there is none where the person declined on the company's own page, and none where
 *   the browser did not come back from a company at all. `asksToLogIn` says that the sentence asks
 *   the person to log in the way they usually do: it is for a page a person can log in on.
 */
export type ProviderSignInReturn =
  | { status: 'open' }
  | { status: 'kept'; line: string }
  | { status: 'canCreate'; question: string; kept: string }
  | { status: 'confirmed'; provider: SignInProviderKey; confirmation: string }
  | { status: 'confirmEmail'; sentTo: string }
  | { status: 'ended'; sentence?: string; asksToLogIn?: true };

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
 * THE PAGE THE TRY BEGAN ON. A page a person can log in or sign up on says which it is as it
 * finishes (`finish`, `create`), and an ending's sentence is asked with it (`SignInEndings`). A try
 * that began on the sign-up page is a person making an account: the line of what was kept is said
 * to them only at the one ending where their email address already has an account, and at every
 * other ending that would say it on the log-in page the ending's own sentence is said instead.
 *
 * WHERE AN ACCOUNT MAY BE MADE. The door ends a finish on a name of its own where no account uses
 * the sign-in and one may be made, and the page asks before one is made (`canCreate`). One more
 * half makes it, from the person's tap (`create`): it hands the door the one word that says so,
 * the door reads the sign-in from the same cookies, and what it answers is read as a finish's is.
 *
 * WHERE THE EMAIL IS TO BE CONFIRMED. The door ends a finish, or the making of an account, on a
 * name of its own where the sign-in went on as a sign-up at an address the company does not
 * prove, and its answer carries the address a mail went to. The page then shows the email
 * confirmation's screen with that address (`confirmEmail`), and says no sentence. The address is
 * the door's answer and nothing else: an answer of that name that carries none ends as a try that
 * did not finish.
 *
 * A SIGN-IN THAT IS TO CONFIRM AN ACT of the signed-in person is the same two halves. Its start
 * names the act (`begin`, with `act`), from a product's own page, and the company sends the
 * browser back to that page. Its finish answers the confirmation the sign-in earned (`confirmed`),
 * which the page hands on with the act itself, or how it ended: a return as another account of the
 * company has a sentence of its own (`SignInEndings`).
 */
export class ProviderSignInAttempt {
  /** The name of a sign-in the person declined on the company's own page, as the door spells it. */
  private static readonly CANCELLED: ProviderSignInEnding = 'cancelled';
  /** The name of a sign-in whose email address has an account that is not joined to it, as the door spells it. */
  private static readonly NOT_JOINED: ProviderSignInEnding = 'not-joined';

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

  /**
   * Finish the sign-in the browser came back from, and resolve to what it came to. `page` is the
   * page that finishes it, where it is one a person can log in or sign up on: the page the try
   * began on.
   */
  async finish(page?: SignInPage): Promise<ProviderSignInReturn> {
    try {
      // The mark comes off the address before the door is asked. Where the address holds no mark this
      // return was finished already, and the door is asked nothing.
      if (!ProviderSignInAttempt.takeTheMarkOff()) {
        return { status: 'ended' };
      }
      return this.cameTo(await this.api.finishProviderSignIn(), page);
    } catch (error: unknown) {
      return this.endedOnAFailure(error);
    }
  }

  /**
   * Make the account a finish said may be made (`canCreate`), from a person's tap, and resolve to
   * what that came to, as a finish does. `page` is the page the question stands on, as `finish`
   * takes it.
   */
  async create(page?: SignInPage): Promise<ProviderSignInReturn> {
    try {
      return this.cameTo(await this.api.createAccountByProviderSignIn(), page);
    } catch (error: unknown) {
      return this.endedOnAFailure(error);
    }
  }

  /** What the door's answer to a finish, or to the making of an account, comes to on the page. */
  private cameTo(answered: ProviderSignInFinish, page?: SignInPage): ProviderSignInReturn {
    if (answered.status === 'open' || answered.status === 'confirmed') {
      return answered;
    }

    return answered.status === 'ended' ? this.endedBy(answered, page) : this.endedOn(answered.line);
  }

  /**
   * What an ending the door named comes to on the page: nothing said, the email confirmation's
   * screen, the question of whether an account is made, the line of what was kept, or the ending's
   * sentence.
   */
  private endedBy(ended: Extract<ProviderSignInFinish, { status: 'ended' }>, page?: SignInPage): ProviderSignInReturn {
    const { ending, provider, sharedEmail, sentTo } = ended;
    if (ending === ProviderSignInAttempt.CANCELLED) {
      return { status: 'ended' };
    }
    if (ending === SignInEndings.CONFIRM_EMAIL) {
      // The address the screen names is the door's answer and nothing else: with none, the try did not finish.
      return sentTo ? { status: 'confirmEmail', sentTo } : this.endedOn(undefined);
    }
    if (provider && ending === SignInEndings.CAN_CREATE_ACCOUNT) {
      return {
        status: 'canCreate',
        question: this.endings.sentence(ending, provider, page),
        kept: this.endings.keptForLogIn(provider, sharedEmail),
      };
    }
    if (provider && ProviderSignInAttempt.aLogInCanFollow(ended, page)) {
      return { status: 'kept', line: this.endings.keptForLogIn(provider, sharedEmail) };
    }

    const sentence = this.endings.sentence(ending, provider, page);
    return ending === SignInEndings.PASSWORD_FIRST
      ? { status: 'ended', sentence, asksToLogIn: true }
      : { status: 'ended', sentence };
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
   * Whether the page says the line of what was kept at an ending: the ending carries the email
   * address the company shared, or is the one of an address the company does not prove. For a try
   * that began on the sign-up page it is said only where that address already has an account.
   */
  private static aLogInCanFollow(
    ended: Extract<ProviderSignInFinish, { status: 'ended' }>,
    page?: SignInPage
  ): boolean {
    const kept = !!ended.sharedEmail || ended.ending === SignInEndings.EMAIL_NOT_PROVEN;
    return page === 'sign-up' ? kept && ended.ending === ProviderSignInAttempt.NOT_JOINED : kept;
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
