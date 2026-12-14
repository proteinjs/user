import { SIGN_IN_PAGE_FACTS_SCRIPT_KEY, SIGN_IN_PROVIDER_KEYS, SignInProviderKey } from '@proteinjs/user';

declare let proteinjs: any;

/**
 * The sign-in pages' read of what the server wrote into the page at load (`@proteinjs/user`
 * signInPageFacts; user-server SignInPageFactsScript), so Log in and Sign up paint the right thing at
 * their first render and never after a call. A page that carries no fact reads as closed: the server
 * decides in any case, and a closed page only shows a way to ask for an invite. The same facts say when
 * the session's account waits for its email address to be confirmed, and where the link was sent;
 * whether the product has passkeys on for every account; whether it has the passkey prompt on; and
 * which companies a person can sign in with here.
 */
export class SignInPageFacts {
  /** True when the page says an account can be made without an invite. */
  static signupOpen(): boolean {
    const facts = SignInPageFacts.carried();
    return !!facts && typeof facts === 'object' && (facts as { signupOpen?: unknown }).signupOpen === true;
  }

  /**
   * Where the link was sent, when the page says this session's account waits for its email address to be
   * confirmed; undefined for every other session, and for a page that carries no such fact.
   */
  static awaitingEmailConfirmation(): { sentTo: string } | undefined {
    const facts = SignInPageFacts.carried();
    const awaiting =
      !!facts && typeof facts === 'object'
        ? (facts as { awaitingEmailConfirmation?: unknown }).awaitingEmailConfirmation
        : undefined;
    const sentTo = !!awaiting && typeof awaiting === 'object' ? (awaiting as { sentTo?: unknown }).sentTo : undefined;
    return typeof sentTo === 'string' && sentTo.length > 0 ? { sentTo } : undefined;
  }

  /**
   * True when the page says the product has passkeys on for every account: the log-in page may show
   * its button for a log-in by a passkey alone. A page that carries no such fact reads as off.
   */
  static passkeysForEveryone(): boolean {
    const facts = SignInPageFacts.carried();
    return (
      !!facts && typeof facts === 'object' && (facts as { passkeysForEveryone?: unknown }).passkeysForEveryone === true
    );
  }

  /**
   * True when the page says the product has the passkey prompt on: the log-in page may ask a person who
   * has just logged in to add a passkey. A page that carries no such fact reads as off.
   */
  static passkeyPromptAfterLogin(): boolean {
    const facts = SignInPageFacts.carried();
    return (
      !!facts &&
      typeof facts === 'object' &&
      (facts as { passkeyPromptAfterLogin?: unknown }).passkeyPromptAfterLogin === true
    );
  }

  /**
   * The keys of the companies the page says a person can sign in with here, in the library's own order;
   * none for a page that carries no such fact. Only keys the library knows are answered.
   */
  static signInProviders(): SignInProviderKey[] {
    const facts = SignInPageFacts.carried();
    const carried =
      !!facts && typeof facts === 'object' ? (facts as { signInProviders?: unknown }).signInProviders : undefined;
    return Array.isArray(carried) ? SIGN_IN_PROVIDER_KEYS.filter((key) => carried.includes(key)) : [];
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  /** The facts as the page carries them, or undefined when the page carries none. */
  private static carried(): unknown {
    return typeof proteinjs === 'object' && proteinjs !== null ? proteinjs[SIGN_IN_PAGE_FACTS_SCRIPT_KEY] : undefined;
  }
}
