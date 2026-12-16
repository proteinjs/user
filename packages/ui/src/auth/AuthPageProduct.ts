import type { ComponentType } from 'react';
import { Loadable, SourceRepository } from '@proteinjs/reflection';
import type { SignInProviderKey } from '@proteinjs/user';

/**
 * THE PRODUCT'S PART IN THE SIGN-IN PAGES: the one hand-in between a product and this library's Log in
 * and Sign up pages. The library is open source and carries no product's name or words, so whatever on
 * those pages is the product's own comes through here.
 *
 * Where it lives and why: a registration in user-ui (the `RoleCatalogEntry` pattern: an interface that
 * extends Loadable, found through the reflection graph), registered by a class in the product's own ui
 * package. A ui registration because the pages read it while they render in the browser, and because
 * later members are React (a sentence with two tappable words that open the product's own sheets). A
 * class the product writes in its ui package is in that package's reflection graph and is found in the
 * browser the same way a product's `RecordFormCustomization` is found by db-ui.
 *
 * Its shape: one object, members added as the pages need them, each read by the one page that shows it.
 * Today the closed state's words, the sign-up page's agreement sentence, the sign-up's timing token, the
 * mark for the word passkey, how the device a person is on unlocks, the sentence of a sign-in's ending
 * and the mark of a company's button with its size. With no registration the pages show only the library's
 * own words, no mark and no company's button, and a sign-up carries no timing token.
 */
export interface AuthPageProduct extends Loadable {
  /** The line under "Forgot password?" while sign-up is closed: its words and the address it opens. */
  signupClosedLine: { words: string; href: string };
  /** The sentence on the sign-up page's closed panel. */
  signupClosedSentence: string;
  /**
   * The sentence above the sign-up page's Sign up button (without an invite), rendered by the product so
   * that the words a person taps open the product's own pages. The page sets its type size and color;
   * with none registered there is no sentence and no space for one.
   */
  signupAgreementSentence?: ComponentType;
  /**
   * The timing token a sign-up without an invite carries for the product's check (user-server
   * `SignupGuardFacts.formToken`): the sign-up form makes one of these when it opens. With none
   * registered the sign-up carries no token.
   */
  signupFormToken?: () => SignupFormToken;
  /**
   * The product's mark for the word passkey: the mark alone, drawn before the words of a button that
   * makes or uses one. It draws at the height of the type it stands in and in that type's ink; the
   * button sets both. With none registered a button carries its words alone.
   */
  passkeyMark?: ComponentType;
  /**
   * How the device a person is on unlocks, as the product reads it. The log-in page asks twice: once
   * while it first renders, for its passkey row, and once when it makes the prompt.
   * With none registered a page draws no mark, says "this device" and promises no unlock.
   */
  deviceUnlock?: () => DeviceUnlock;
  /**
   * The sentence of a sign-in's ending, in the product's words: for an ending whose sentence carries the
   * product's name. It takes the ending's name, as the door that ended the sign-in answered it, and
   * answers nothing where the product has no sentence for that ending. The ONE member for an ending's
   * sentence, of every way in: the pages read it in one place (`SignInEndings`), which says the
   * library's own sentence where this answers nothing.
   *
   * Where the sign-in that ended was one with a company, `provider` is that company's key, for a
   * sentence that names the company; its name, as a sentence says it, is
   * `SIGN_IN_PROVIDER_NAMES[provider]` (@proteinjs/user).
   *
   * `page` is the page the try began on, where the page that asks says which it is (`SignInPage`):
   * what a person can do next is not the same on the log-in page and on the sign-up page, so an
   * ending's sentence may differ by it. One ending's sentence is not said above a page's fields: at
   * the ending where no account uses a company's sign-in and one may be made, it is the one line
   * under the title of the question the page asks first.
   */
  endingSentence?: (ending: string, provider?: SignInProviderKey, page?: SignInPage) => string | undefined;
  /**
   * The product's mark for a company's button, by the company's key, or none. None means that the
   * product offers no button for that company here: a page draws a company's button only where the
   * page's fact names the company and the product handed its mark. So a product also answers none
   * where its pages run somewhere a sign-in with a company cannot be finished (a shell of its own).
   * The mark draws at its company's own size for a button 48px tall and in its company's own colors.
   * Its seat is 24px wide and 24px tall and is the mark's center, so the marks of a column stand on
   * one line: a mark that draws larger than its seat stands whole, centered on it, and the product
   * names its size (`signInProviderMarkSize`). A page asks once, while it first renders. With none
   * registered no company's button stands.
   */
  signInProviderMark?: (provider: SignInProviderKey) => ComponentType | undefined;
  /**
   * The size, in px, that the product's mark for a company's button draws at, where the mark
   * draws larger than its seat: the width and the height of the box it stands in. At most the
   * button's own 48; a larger one is taken as 48. Where a mark of a column is larger than its seat
   * the words of every row of that column begin clear of it, on one edge. With none named a mark
   * is taken to fit its seat, and a column whose marks all fit theirs stands as it does with no
   * size named. A page asks once, while it first renders.
   */
  signInProviderMarkSize?: (provider: SignInProviderKey) => number | undefined;
}

/**
 * A page a person can begin a sign-in with a company on, by its name: the log-in page, or the sign-up
 * page. A company sends the browser back to the page the try began on, and that page finishes it.
 */
export type SignInPage = 'log-in' | 'sign-up';

/**
 * How one device unlocks, in a product's own marks and words. It is a reading of what the browser says
 * of itself: it chooses the marks, two words, whether a title may promise the unlock and, where it knows
 * the unlock's name, two whole sentences of its own, and nothing else.
 */
export interface DeviceUnlock {
  /**
   * Pictures of the ways the device unlocks, in the order they stand. Each draws at the height of the
   * type it stands in and in that type's ink; the row that seats them sets both.
   */
  marks: ComponentType[];
  /** The two words that name the device in a sentence: "this phone". */
  device: string;
  /** Whether a title may say that the device's own unlock answers. Where the product cannot be sure, no. */
  unlockAnswers: boolean;
  /**
   * The product's own whole sentences, where it knows the name of the device's own unlock: the title of
   * the offer of a faster log-in, and the words of the log-in page's passkey row. With none handed,
   * every word is the library's own.
   *
   * `logInMark` is the mark the passkey row draws before its words, so that the row's mark pictures what
   * its words name. It draws as the passkey mark draws. With none handed the row draws the product's
   * passkey mark (`AuthPageProduct.passkeyMark`).
   */
  named?: { title: string; logIn: string; logInMark?: ComponentType };
}

/**
 * The product's timing token for one sign-up form. The form asks for a token when it opens and again
 * after any refused submission (`renew`), and takes the token to send at submit (`forSubmit`), its Sign up
 * button busy while that waits. The numbers (how old a token may be, how long a person must have had the
 * form) are the product's.
 */
export interface SignupFormToken {
  renew(): void;
  forSubmit(): Promise<string>;
}

export class AuthPageProducts {
  /**
   * The product's registration, if one was made (the first found). None where the graph holds no such type:
   * a page mounted straight from its source file, with no package index loaded (a bare suite).
   */
  static registered(): AuthPageProduct | undefined {
    try {
      return SourceRepository.get().object<AuthPageProduct>('@proteinjs/user-ui/AuthPageProduct');
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Unable to find type')) {
        return undefined;
      }
      throw error;
    }
  }
}
