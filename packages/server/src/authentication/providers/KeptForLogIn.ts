import { routes } from '@proteinjs/user';

/**
 * THE COOKIE OF WHAT IS KEPT FOR ONE LOG-IN: the one home of its name and of the paths it is set
 * on. The cookie carries the value of what a company's answer proved of a person, kept for one
 * log-in (`AuthChallenges.mintKeptForLogIn`), and nothing else. What sets it and what reads it
 * both take the name and the paths from here, so the two cannot differ.
 *
 * What is kept serves one act: a log-in that joins the company's sign-in to the account it opens,
 * or the making of an account where the sign-in's door said one may be made. Either claims it.
 */
export class KeptForLogIn {
  /** The cookie's name. It says nothing of a company or a person. */
  static readonly COOKIE = 'signin_kept';
  /**
   * The paths the cookie is set on, one cookie a path: the two routes a person logs in at, with a
   * password and with a passkey, and the path of the door of a sign-in with a company, whose third
   * body makes an account from what was kept. Nothing wider.
   */
  static readonly PATHS: readonly string[] = [routes.login.path, routes.passkeyLogin.path, routes.providerSignIn.path];
}
