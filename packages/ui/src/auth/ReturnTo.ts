import { ReturnPath, uiRoutes } from '@proteinjs/user';

/**
 * Where a successful sign-in lands: the place a person was going to when they were sent to sign in.
 *
 * A page that sends a person to sign in (a link that needs a session before it can open) may
 * name the place to come back to as `#returnTo=<path>` on the login URL. The return address rides
 * the fragment, so it is in no request a browser makes for the page, and it still survives a
 * reload of the page and the sign-in's own round trip without any state the page would have
 * to carry itself. The query string is not read for it.
 *
 * EVERY SIGN-IN PAGE OF THE LIBRARY HANDS THE PLACE ON. A link or a move from one of them to
 * another carries it (`onto`), and each of their endings lands on it (`landing`), so a person who
 * goes from the log-in page to the sign-up page, to the page that sends a reset link or to the
 * email confirmation's page is still going where they were going. No page spells the fragment
 * itself.
 *
 * Two things hand it to the server. A sign-in with a company comes back to the page it began on,
 * so that page's address, this fragment in it, is handed over when such a sign-in begins
 * (`routes.providerSignIn`); the server keeps the fragment as it was handed and does not judge the
 * return address inside it: it is judged here, when the page reads it, as at every sign-in. And
 * the screen of a session that waits for its email address to be confirmed hands the place to the
 * server once (`SignupService.keepReturnTo`): the mail's link opens in a tab, a browser or a
 * device that holds no fragment, so the server keeps the place for that account and answers it
 * once to the page that confirms the address (`answered`).
 *
 * The value is honoured ONLY as a same-origin path — the site's own address space, never a way
 * off it. The rule is `ReturnPath`'s (@proteinjs/user), the one home of it, which the server
 * reads too. Anything that fails the rule lands on `/` exactly as a sign-in with no return-to
 * does. The landing is the rule's resolved path (pathname, search, hash) — the form the browser
 * agreed is on-origin — never the raw value.
 */
export class ReturnTo {
  /** The fragment parameter a page sets on the login URL to name where the sign-in should land. */
  static readonly PARAM = 'returnTo';
  /** The landing when nothing (safe) was asked for. */
  static readonly HOME = '/';

  /** The landing for a login page whose URL carries `hash` (its `#…` fragment, the `#` optional). */
  static landing(hash: string): string {
    const value = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash).get(ReturnTo.PARAM);
    if (value === null) {
      return ReturnTo.HOME;
    }

    return ReturnPath.of(value) ?? ReturnTo.HOME;
  }

  /**
   * `to`, a sign-in page's address, carrying where a person at `from` was going: `to` with the
   * place as its fragment, `#returnTo=<the place, percent-encoded>`, the form `landing` reads.
   * `from` is an address as the router holds it.
   * - Where `from` is one of the library's own sign-in pages, the place is what its fragment
   *   names, or none: a sign-in page hands on what it was handed.
   * - Where `from` is any other page, the place is that page itself, by its path and its query: a
   *   page that sends a person to sign in names itself. Its own fragment does not ride, and is
   *   never read as handing a place on.
   * Home, and a value the rule refuses, are no place: `to` then comes back as it was.
   */
  static onto(to: string, from: { pathname: string; search: string; hash: string }): string {
    const place = ReturnTo.isASignInPage(from.pathname)
      ? ReturnTo.landing(from.hash)
      : ReturnPath.of(`${from.pathname}${from.search}`) ?? ReturnTo.HOME;
    return place === ReturnTo.HOME ? to : `${to}#${ReturnTo.PARAM}=${encodeURIComponent(place)}`;
  }

  /**
   * The landing for a place the server answered (`routes.verifyEmail`), judged as a fragment's
   * is: the place in the rule's resolved form, or Home for no place and for anything the rule
   * refuses. What the server answers is never loaded as it came.
   */
  static answered(value: unknown): string {
    return (typeof value === 'string' ? ReturnPath.of(value) : undefined) ?? ReturnTo.HOME;
  }

  /**
   * Whether `pathname` is the address of one of the library's own sign-in pages (`uiRoutes`: the
   * log-in page, the two pages of a password reset, the sign-up page and the email
   * confirmation's page), read as a router matches an address: whatever its capitals, with or
   * without a slash at its end.
   */
  private static isASignInPage(pathname: string): boolean {
    const path = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
    const { login, forgotPassword, passwordReset, signup } = uiRoutes.auth;
    return [login, forgotPassword, passwordReset, signup, uiRoutes.account.verifyEmail].some(
      (page) => page.toLowerCase() === path
    );
  }
}
