import { SIGN_IN_PROVIDER_NAMES } from '@proteinjs/user';
import type { PasskeyLoginEnding, ProviderSignInEnding, SignInProviderKey } from '@proteinjs/user';
import { AuthPageProduct, AuthPageProducts } from './AuthPageProduct';

/** A sentence of the library's own: one that stands as it is, or one built from a company's name as a sentence says it. */
type OwnSentence = string | ((company: string) => string);

/**
 * WHAT AN ENDING SAYS: the one home of the sentence a person reads when a try at signing in ended
 * with no session, for every way in. A door answers an ending by its name, from a closed list of its
 * own, and the page asks here for that name's sentence and shows it in its message place.
 *
 * The sentence is the product's own where the product handed one for that name
 * (`AuthPageProduct.endingSentence`: a sentence that carries a product's name comes from the product);
 * else the library's own for that name; else the library's one sentence for a try that did not finish.
 * So a name that nobody has a sentence for still says something true, and no page writes a second
 * copy of any of these. Where the try was a sign-in with a company, a sentence may name that company:
 * the product is handed its key, and the library's own is built from its name.
 *
 * The line a page says where a log-in can follow a sign-in with a company is here too
 * (`keptForLogIn`): at those endings it stands where the ending's sentence would.
 */
export class SignInEndings {
  /** The name of a try that is over without an answer to check, as the doors spell it. */
  static readonly DID_NOT_FINISH: PasskeyLoginEnding = 'did-not-finish';
  /** The name of a sign-in with a company that reached an account which must use a passkey, as its door spells it. */
  static readonly PASSWORD_FIRST: ProviderSignInEnding = 'password-first';
  /**
   * The name of a sign-in that was to confirm an act of a signed-in person and came back as another
   * account of the company than the one that person's account is joined to, as its door spells it.
   */
  static readonly OTHER_ACCOUNT: ProviderSignInEnding = 'other-account';

  /** The library's own sentences, by an ending's name. None of them names a product. */
  private static readonly OWN = new Map<string, OwnSentence>([
    [SignInEndings.DID_NOT_FINISH, 'That didn’t work. Try again.'],
    [
      SignInEndings.PASSWORD_FIRST,
      (company) => `This account can’t log in with ${company}. Log in below the way you usually do.`,
    ],
    [SignInEndings.OTHER_ACCOUNT, (company) => `That’s not the ${company} account you use here. Try again.`],
  ]);

  constructor(private readonly product: AuthPageProduct | undefined = AuthPageProducts.registered()) {}

  /**
   * The sentence for the ending `ending` names. `provider` is the key of the company whose sign-in
   * ended so, where it was a sign-in with a company and its door named one.
   */
  sentence(ending: string, provider?: SignInProviderKey): string {
    return this.ofTheProduct(ending, provider) ?? this.own(ending, provider) ?? this.forATryThatDidNotFinish();
  }

  /**
   * THE LINE OF WHAT A SIGN-IN WITH A COMPANY KEPT FOR ONE LOG-IN: what a page says above its
   * fields where such a sign-in reached no account and a log-in that follows can join it to the
   * account that log-in opens. It names the company, and the company account by the email address
   * the company shared where the door carried one, so a person sees which account it is before
   * they log in. The library's own sentence, for every product.
   */
  keptForLogIn(provider: SignInProviderKey, sharedEmail?: string): string {
    const company = SIGN_IN_PROVIDER_NAMES[provider];
    const account = sharedEmail ? `the ${company} account ${sharedEmail}` : company;
    return `To log in with ${account}, first log in with your email and password. You only need to do this once.`;
  }

  /** The product's sentence for an ending, when it handed one that says something. */
  private ofTheProduct(ending: string, provider?: SignInProviderKey): string | undefined {
    const handed = this.product?.endingSentence?.(ending, provider);
    return typeof handed === 'string' && handed.trim() ? handed : undefined;
  }

  /**
   * The library's own sentence for an ending, when it has one that can be said: a sentence built
   * from a company's name is said only where the company is known.
   */
  private own(ending: string, provider?: SignInProviderKey): string | undefined {
    const sentence = SignInEndings.OWN.get(ending);
    if (typeof sentence !== 'function') {
      return sentence;
    }

    return provider ? sentence(SIGN_IN_PROVIDER_NAMES[provider]) : undefined;
  }

  /** The library's one sentence for a try that did not finish: what any other name falls back to. */
  private forATryThatDidNotFinish(): string {
    return SignInEndings.OWN.get(SignInEndings.DID_NOT_FINISH) as string;
  }
}
