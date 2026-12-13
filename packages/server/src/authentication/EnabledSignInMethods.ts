import { Loadable, SourceRepository } from '@proteinjs/reflection';

/**
 * A product's answer to which ways of signing in it has turned on for every account. The library
 * builds each way in and ships it off: a product registers one of these (a class in its own server
 * package, found through the reflection graph the way `PasskeyRelyingParty` is) to say what is on,
 * from wherever it keeps that decision. Members are added as ways in are built.
 *
 * The answer is the product's own and is asked on the server, at each place a way in is decided.
 * It is never read from a request.
 */
export interface EnabledSignInMethods extends Loadable {
  /**
   * Whether every account may hold a passkey and log in with it. Off, passkeys are only the step
   * an account that must use one signs in with.
   */
  passkeysForEveryone(): Promise<boolean>;
  /**
   * Whether a person who has just logged in may be asked to add a passkey (the passkey prompt). On,
   * a page asks only an account whose own list says to (`PasskeysService.list().promptAfterLogin`).
   * A registration that does not answer has it off.
   */
  passkeyPromptAfterLogin?(): Promise<boolean>;
}

/**
 * The ways of signing in that are on in this deployment: the registered answer, read in ONE place.
 * With no registration nothing is on.
 */
export class SignInMethods {
  /** Whether passkeys are on for every account. */
  async passkeysForEveryone(): Promise<boolean> {
    const registered = SignInMethods.registered();
    return registered ? (await registered.passkeysForEveryone()) === true : false;
  }

  /** Whether the passkey prompt after a log-in is on. */
  async passkeyPromptAfterLogin(): Promise<boolean> {
    const registered = SignInMethods.registered();
    return registered?.passkeyPromptAfterLogin ? (await registered.passkeyPromptAfterLogin()) === true : false;
  }

  /** The product's registration, or undefined when it made none. */
  private static registered(): EnabledSignInMethods | undefined {
    return SourceRepository.get().object<EnabledSignInMethods>('@proteinjs/user-server/EnabledSignInMethods');
  }
}
