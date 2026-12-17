import { SIGN_IN_PROVIDER_NAMES } from '@proteinjs/user';
import type { PasskeyLoginEnding, ProviderSignInEnding, SignInProviderKey } from '@proteinjs/user';
import { AuthPageProduct, AuthPageProducts, SignInPage } from './AuthPageProduct';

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
 * A SENTENCE IS ASKED WITH THE PAGE THE TRY BEGAN ON, where the page that asks says which it is: an
 * ending may say another sentence on the sign-up page than on the log-in page, since what a person
 * can do next is not the same on the two. The product is handed that page, and the library's own
 * sentence for the sign-up page stands before its sentence for every page.
 *
 * The line a page says where a log-in can follow a sign-in with a company is here too
 * (`keptForLogIn`): at those endings it stands where the ending's sentence would. And so is the one
 * line of the question a page asks where no account uses a company's sign-in and one may be made:
 * it is that ending's sentence, and it stands under the question's title. And so is the one
 * sentence of a return whose sign-in had lapsed with no answer taken (`lapsed`): it is no ending's,
 * it is the same on every page, and the product is not asked for it.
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
  /** The name of a sign-in whose company shared an email address it does not prove, as the door spells it. */
  static readonly EMAIL_NOT_PROVEN: ProviderSignInEnding = 'email-not-proven';
  /**
   * The name of a sign-in with a company that no account uses, where one may be made, as its door
   * spells it: the page asks before one is made.
   */
  static readonly CAN_CREATE_ACCOUNT: ProviderSignInEnding = 'can-create-account';
  /**
   * The name of a sign-in with a company that went on as a sign-up at an address the company does
   * not prove, as its door spells it: the page shows the email confirmation's screen, and says no
   * sentence for it.
   */
  static readonly CONFIRM_EMAIL: ProviderSignInEnding = 'confirm-email';

  /** The library's own sentences, by an ending's name. None of them names a product. */
  private static readonly OWN = new Map<string, OwnSentence>([
    [SignInEndings.DID_NOT_FINISH, 'That didn’t work. Try again.'],
    [
      SignInEndings.PASSWORD_FIRST,
      (company) => `This account can’t log in with ${company}. Log in below the way you usually do.`,
    ],
    [SignInEndings.OTHER_ACCOUNT, (company) => `That’s not the ${company} account you use here. Try again.`],
    [SignInEndings.CAN_CREATE_ACCOUNT, (company) => `No account uses this ${company} sign-in.`],
  ]);

  /**
   * The library's own sentences for a try that began on the sign-up page, by the name of an ending
   * that says another sentence there than on every other page. None of them names a product.
   */
  private static readonly OWN_ON_SIGN_UP = new Map<string, OwnSentence>([
    [
      SignInEndings.EMAIL_NOT_PROVEN,
      (company) => `${company} didn’t confirm your email address. Sign up with your email instead.`,
    ],
  ]);

  /**
   * The library's one sentence for a return whose sign-in had lapsed with no answer taken: one fixed
   * sentence for every page and every product, which names nobody and nothing.
   */
  private static readonly LAPSED = 'That took too long. Try again.';

  constructor(private readonly product: AuthPageProduct | undefined = AuthPageProducts.registered()) {}

  /**
   * The sentence for the ending `ending` names. `provider` is the key of the company whose sign-in
   * ended so, where it was a sign-in with a company and its door named one. `page` is the page the
   * try began on, where the page that asks says which it is.
   */
  sentence(ending: string, provider?: SignInProviderKey, page?: SignInPage): string {
    return (
      this.ofTheProduct(ending, provider, page) ?? this.own(ending, provider, page) ?? this.forATryThatDidNotFinish()
    );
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

  /**
   * THE SENTENCE OF A RETURN WHOSE SIGN-IN HAD LAPSED: what a page says where a company sent the
   * browser back after the sign-in had lapsed with no answer taken. The library's own sentence, the
   * same on every page and for every product: the product is not asked for it.
   */
  lapsed(): string {
    return SignInEndings.LAPSED;
  }

  /** The product's sentence for an ending, when it handed one that says something. */
  private ofTheProduct(ending: string, provider?: SignInProviderKey, page?: SignInPage): string | undefined {
    const handed = this.product?.endingSentence?.(ending, provider, page);
    return typeof handed === 'string' && handed.trim() ? handed : undefined;
  }

  /**
   * The library's own sentence for an ending, when it has one that can be said: the one for the
   * sign-up page where the try began there and the ending has one of its own for it, else the one
   * for every page. A sentence built from a company's name is said only where the company is known.
   */
  private own(ending: string, provider?: SignInProviderKey, page?: SignInPage): string | undefined {
    const sentence =
      (page === 'sign-up' ? SignInEndings.OWN_ON_SIGN_UP.get(ending) : undefined) ?? SignInEndings.OWN.get(ending);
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
