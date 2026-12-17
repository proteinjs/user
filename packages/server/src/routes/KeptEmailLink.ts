import { routes } from '@proteinjs/user';

/**
 * THE MAILED LINK THE CONFIRM ROUTE KEEPS FOR THE ONE LOG-IN THAT FOLLOWS: the one home of its
 * cookie's name and attributes. Where the route answers that a log-in comes first, the person
 * leaves the page to log in, and a log-in with a company leaves the site: the page that comes back
 * holds the link in no address and keeps nothing of its own. So the route keeps the link's value
 * for that browser, in a cookie on its own path, and a request that carries no token and the
 * member `VERIFY_EMAIL_KEPT` is answered for it.
 *
 * THE COOKIE carries the link's value and nothing else: HttpOnly, so no page reads or writes it;
 * Secure outside development (the session cookie's own rule); SameSite=Strict; the route's own
 * path, so no other request carries it; ten minutes. The attributes are the same on a set and on
 * a clear, or the clear does not match. The value is put in no line, no answer and no address.
 */
export class KeptEmailLink {
  /** The cookie's name. It says nothing of a person or an address. */
  static readonly COOKIE = 'email_link';
  /** How long the route keeps a link for a log-in: ten minutes. */
  static readonly GOOD_FOR_MS = 10 * 60 * 1000;

  constructor(
    private readonly request: any,
    private readonly response: any
  ) {}

  /** The link's value the browser presents, or none. */
  kept(): string | undefined {
    const presented = this.request.cookies?.[KeptEmailLink.COOKIE];
    return typeof presented === 'string' && presented.length > 0 ? presented : undefined;
  }

  /** The route keeps `link` for this browser from here on, for ten minutes. */
  keep(link: string): void {
    this.response.cookie(KeptEmailLink.COOKIE, link, {
      ...KeptEmailLink.standing(),
      maxAge: KeptEmailLink.GOOD_FOR_MS,
    });
  }

  /** The route keeps no link for this browser. */
  clear(): void {
    this.response.clearCookie(KeptEmailLink.COOKIE, KeptEmailLink.standing());
  }

  /** The cookie's standing attributes. */
  private static standing() {
    return {
      httpOnly: true,
      secure: !process.env.DEVELOPMENT,
      sameSite: 'strict' as const,
      path: routes.verifyEmail.path,
    };
  }
}
