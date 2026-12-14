import { SignInProviderKey } from './providers/SignInProviders';

/**
 * What the server writes into every page at load for the sign-in pages (Log in, Sign up) to read at
 * their first paint: `proteinjs[SIGN_IN_PAGE_FACTS_SCRIPT_KEY] = { signupOpen }` (user-server
 * SignInPageFactsScript writes it; user-ui SignInPageFacts reads it). So the log-in page's line and the
 * sign-up page's closed panel render at once, never after a call. The server decides in any case: a page
 * that says open does not let anyone past the invite rule (user-server Signup.initializeSignup).
 *
 * Five facts today: whether sign-up is open; only for a session whose account waits for its email
 * address to be confirmed, that it waits and where the link was sent; only where the product has
 * passkeys on for every account, that it has; only where the product has it on, that a person who
 * has just logged in may be asked to add a passkey; and, only where at least one is on, the keys of
 * the companies a person can sign in with.
 */
export const SIGN_IN_PAGE_FACTS_SCRIPT_KEY = 'signInPageFacts';

export type SignInPageFactsCopy = {
  /** True when an account can be made without an invite: the product's invite rule, turned around. */
  signupOpen: boolean;
  /**
   * Present only for a session whose account is held back until its email address is confirmed
   * (user-server EmailConfirmation): where the link was sent. Such a session has one screen, the
   * confirmation's, whatever address of the product it opens (user-ui pageAuth).
   */
  awaitingEmailConfirmation?: { sentTo: string };
  /**
   * Present only where the product has passkeys on for every account (user-server `SignInMethods`): the
   * log-in page may show its button for a log-in by a passkey alone. It is the product's answer, the
   * same for every visitor, and says nothing of any account.
   */
  passkeysForEveryone?: true;
  /**
   * Present only where the product has the passkey prompt on (user-server `SignInMethods`): the log-in
   * page may ask a person who has just logged in to add a passkey. Whether that person is asked is the
   * server's answer for their own account (`PasskeysService.list().promptAfterLogin`).
   */
  passkeyPromptAfterLogin?: true;
  /**
   * Present only where at least one company is on (user-server `SignInMethods`): the keys of the
   * companies a person can sign in with here, in the library's order (`SIGN_IN_PROVIDER_KEYS`). Keys
   * alone, the same for every visitor.
   */
  signInProviders?: SignInProviderKey[];
};

/**
 * The library's own sentence for a sign-up without an invite where one is required: the server's
 * refusal and the closed sign-up panel's words when no product registered its own. One home, read by both.
 */
export const SIGNUP_CLOSED_SENTENCE = 'An invite is required to sign up.';

/**
 * The sentence a person reads when what they typed as their email is not an email address: the sign-up
 * form's own check and the server's refusal of the same sign-up. One home, read by both.
 */
export const NOT_AN_EMAIL_ADDRESS_SENTENCE = 'Enter a valid email address';
