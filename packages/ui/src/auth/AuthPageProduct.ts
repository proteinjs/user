import type { ComponentType } from 'react';
import { Loadable, SourceRepository } from '@proteinjs/reflection';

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
 * mark for the word passkey, how the device a person is on unlocks and the sentence of a sign-in's
 * ending. Planned, not built here: the descriptions of the provider buttons. With no registration the
 * pages show only the library's own words and no mark, and a sign-up carries no timing token.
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
   * How the device a person is on unlocks, as the product reads it. A page asks once, while it renders.
   * With none registered a page draws no mark, says "this device" and promises no unlock.
   */
  deviceUnlock?: () => DeviceUnlock;
  /**
   * The sentence of a sign-in's ending, in the product's words: for an ending whose sentence carries the
   * product's name. It takes the ending's name, as the door that ended the sign-in answered it, and
   * answers nothing where the product has no sentence for that ending. The ONE member for an ending's
   * sentence, of every way in: the pages read it in one place (`SignInEndings`), which says the
   * library's own sentence where this answers nothing.
   */
  endingSentence?: (ending: string) => string | undefined;
}

/**
 * How one device unlocks, in a product's own marks and words. It is a reading of what the browser says
 * of itself: it chooses the marks, two words and whether a title may promise the unlock, and nothing else.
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
