import type { PasskeyLoginEnding } from '@proteinjs/user';
import { AuthPageProduct, AuthPageProducts } from './AuthPageProduct';

/**
 * WHAT AN ENDING SAYS: the one home of the sentence a person reads when a try at signing in ended
 * with no session, for every way in. A door answers an ending by its name, from a closed list of its
 * own, and the page asks here for that name's sentence and shows it in its message place.
 *
 * The sentence is the product's own where the product handed one for that name
 * (`AuthPageProduct.endingSentence`: a sentence that carries a product's name comes from the product);
 * else the library's own for that name; else the library's one sentence for a try that did not finish.
 * So a name that nobody has a sentence for still says something true, and no page writes a second
 * copy of any of these.
 */
export class SignInEndings {
  /** The name of a try that is over without an answer to check, as the doors spell it. */
  static readonly DID_NOT_FINISH: PasskeyLoginEnding = 'did-not-finish';

  /** The library's own sentences, by an ending's name. None of them names a product. */
  private static readonly OWN = new Map<string, string>([
    [SignInEndings.DID_NOT_FINISH, 'That didn’t work. Try again.'],
  ]);

  constructor(private readonly product: AuthPageProduct | undefined = AuthPageProducts.registered()) {}

  /** The sentence for the ending `ending` names. */
  sentence(ending: string): string {
    return this.ofTheProduct(ending) ?? SignInEndings.OWN.get(ending) ?? this.forATryThatDidNotFinish();
  }

  /** The product's sentence for an ending, when it handed one that says something. */
  private ofTheProduct(ending: string): string | undefined {
    const handed = this.product?.endingSentence?.(ending);
    return typeof handed === 'string' && handed.trim() ? handed : undefined;
  }

  /** The library's one sentence for a try that did not finish: what any other name falls back to. */
  private forATryThatDidNotFinish(): string {
    return SignInEndings.OWN.get(SignInEndings.DID_NOT_FINISH) as string;
  }
}
