import { SignInProviderKey } from '@proteinjs/user';
import { AppleSignInProvider } from './AppleSignInProvider';
import { GoogleSignInProvider } from './GoogleSignInProvider';
import { MicrosoftSignInProvider } from './MicrosoftSignInProvider';
import { SignInProvider } from './SignInProvider';

/**
 * THE COMPANIES THE LIBRARY KNOWS, DESCRIBED: the description of each, by its key, at the
 * company's own addresses. The ONE place a company's key meets its description. It is read where
 * a product's answer is taken (whether a company is on here) and where a sign-in at a company is
 * made, so neither holds a company's name.
 */
export class SignInProviderDescriptions {
  private static readonly BY_KEY: Record<SignInProviderKey, SignInProvider> = {
    apple: new AppleSignInProvider(),
    google: new GoogleSignInProvider(),
    microsoft: new MicrosoftSignInProvider(),
  };

  /** The description of the company `key` names. */
  static of(key: SignInProviderKey): SignInProvider {
    return SignInProviderDescriptions.BY_KEY[key];
  }
}
