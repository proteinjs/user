/**
 * THE RETURN RULE: whether a value names a place on this site and no way off it. One home for the
 * rule, read where a sign-in is sent back to a page: by the page that lands a person once they are
 * signed in (user-ui `ReturnTo`), and by the server where it keeps the page a sign-in with a
 * company returns to (user-server `ProviderSignIn`). It reads nothing of a browser or a request.
 *
 * A value is honoured ONLY as a same-origin path. The rule, in full:
 *  1. the value begins with `/` (a path, not a scheme or a host);
 *  2. resolved as a URL it stays on its origin (a protocol-relative `//host`, a `\`-slashed
 *     `/\host`, a control-character smuggled `/<tab>/host`, an absolute `https://host` and a
 *     `javascript:` value all resolve elsewhere);
 *  3. the RESOLVED path is not itself protocol-relative (`/..//host` resolves on-origin to the path
 *     `//host`, which a navigation would then read as a host).
 * What is handed on is the resolved path (pathname, search, hash) — the form a browser agrees is
 * on-origin — never the raw value.
 */
export class ReturnPath {
  /**
   * The origin the value is resolved against. Any fixed origin serves: the rule is that the value
   * does not LEAVE the origin it is resolved against, whatever that origin is.
   */
  private static readonly PROBE_ORIGIN = 'https://same-origin.invalid';

  /** `value` as a same-origin path in its resolved form, or undefined when it is anything else. */
  static of(value: string): string | undefined {
    if (!value.startsWith('/')) {
      return undefined;
    }

    let resolved: URL;
    try {
      resolved = new URL(value, ReturnPath.PROBE_ORIGIN);
    } catch {
      return undefined;
    }
    if (resolved.origin !== ReturnPath.PROBE_ORIGIN) {
      return undefined;
    }

    const path = `${resolved.pathname}${resolved.search}${resolved.hash}`;
    return path.startsWith('//') ? undefined : path;
  }
}
