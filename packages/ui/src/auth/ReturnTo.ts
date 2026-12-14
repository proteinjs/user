import { ReturnPath } from '@proteinjs/user';

/**
 * Where a successful sign-in lands.
 *
 * A page that sends a person to sign in (a link that needs a session before it can open) may
 * name the place to come back to as `#returnTo=<path>` on the login URL. The return address rides
 * the fragment, so it is in no request a browser makes for the page, and it still survives a
 * reload of the login page and the sign-in's own round trip without any state the page would have
 * to carry itself. The query string is not read for it. One way of signing in does hand it to the
 * server: a sign-in with a company comes back to the page it began on, so that page's address,
 * this fragment in it, is handed over when such a sign-in begins (`routes.providerSignIn`). The
 * server keeps the fragment as it was handed and does not judge the return address inside it: it
 * is judged here, when the page reads it, as at every sign-in.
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
}
