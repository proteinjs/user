import type { ComponentType } from 'react';
import { Loadable, SourceRepository } from '@proteinjs/reflection';
import type { ProviderSheetAsk, SignInProviderKey } from '@proteinjs/user';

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
 * Today the closed state's line, the product's own mark for the top of a page, the agreement sentence
 * beside Create account, the sign-up's timing token, the mark for the word passkey, how the device a
 * person is on unlocks, the sentence of a sign-in's ending, the mark of a company's button with its
 * size and, for a product whose pages also run inside an app of its own, the window that app opens
 * for a sign-in with a company and the sheet of the device's own it raises for one. With no
 * registration the pages show only the library's own words, no mark and no company's button, and a
 * sign-up carries no timing token.
 */
export interface AuthPageProduct extends Loadable {
  /** The line under "Forgot password?" while sign-up is closed: its words and the address it opens. */
  signupClosedLine: { words: string; href: string };
  /**
   * The product's own mark for the top of a page, or none: what every page that is drawn through the
   * pages' one layout shows above its title, in the middle of the column (`AuthLayout`). It draws at a
   * size of its own, 36px tall to stand in the room the layout keeps for it, and in colors of its own
   * for a light page and a dark one; where it moves, it is the product's to hold it still for a person
   * who asked for less motion. A page that hands pictures of its own above its title shows those in
   * its place. None means the product offers no mark here: so a product also answers none where
   * something of its own around the page already shows its mark. The layout asks once, while it first
   * renders. With none registered nothing is drawn above a title and no room is kept.
   */
  productMark?: () => ComponentType | undefined;
  /**
   * The sentence above the log-in page's Create account button, rendered by the product so that the
   * words a person taps open the product's own pages. The page sets its type size and color; with none
   * registered there is no sentence and no space for one.
   */
  signupAgreementSentence?: ComponentType;
  /**
   * The timing token a sign-up without an invite carries for the product's check (user-server
   * `SignupGuardFacts.formToken`): the log-in page's form makes one of these where it offers an
   * account, and asks for a token as its step with Create account comes up. With none registered the
   * sign-up carries no token.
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
   * The button is white on a light page and dark on a dark one, and a mark is drawn on it as it is:
   * a product hands one that can be read on both, and that brings no ground of its own to a dark one.
   * Its seat is 24px wide and 24px tall and is the mark's center, so the marks of a column stand on
   * one line: a mark that draws larger than its seat stands whole, centered on it, and the product
   * names its size (`signInProviderMarkSize`). A page asks once, while it first renders. With none
   * registered no company's button stands.
   */
  signInProviderMark?: (provider: SignInProviderKey) => ComponentType | undefined;
  /**
   * The width, in px, that the product's mark for a company's button draws at, where the mark
   * draws wider than its seat: the width of what it draws, not of a square box around it. At most
   * the button's own 48; a wider one is taken as 48. Where a mark of a column is wider than its seat
   * the words of every row of that column begin clear of it, on one edge. With none named a mark
   * is taken to fit its seat, and a column whose marks all fit theirs stands as it does with no
   * size named. A page asks once, while it first renders.
   */
  signInProviderMarkSize?: (provider: SignInProviderKey) => number | undefined;
  /**
   * The window of the system's own that a sign-in with a company runs in, where the product's pages
   * run inside an app of its own that opens one; or none. Inside such an app a page cannot take a
   * person to the company's page itself, so a company's row hands the address its start answered to
   * this window instead, and the page is never left (`SignInProviderRow`). The window answers what
   * it came to (`SignInProviderWindow`). A row asks once, while it first renders. With none handed,
   * and with none registered, the browser goes to the company's address itself.
   */
  signInProviderWindow?: () => SignInProviderWindow | undefined;
  /**
   * The sheet of the device's own for a company, by the company's key, where the device the
   * product's own app runs on has one for that company; or none. A row that logs a person in raises
   * it in place of the company's page, with what its start answered, and hands the door what the
   * sheet answered (`SignInProviderSheet`). Where a sheet is handed for a company, that company's
   * row takes it before the window. A sign-in that is to confirm an act of a signed-in person never
   * takes a sheet, and no sheet is asked for there. A row asks once, while it first renders.
   */
  signInProviderSheet?: (provider: SignInProviderKey) => SignInProviderSheet | undefined;
}

/**
 * A page a person can begin a sign-in with a company on, by its name: the log-in page, or the sign-up
 * page. A company sends the browser back to the page the try began on, and that page finishes it.
 */
export type SignInPage = 'log-in' | 'sign-up';

/**
 * A WINDOW OF THE SYSTEM'S OWN, as a product's own app opens it for one sign-in with a company. It is
 * handed the company's own page for that sign-in, by the address the start answered, and resolves
 * once the window is gone, to what it came to (`SignInProviderWindowCame`).
 */
export type SignInProviderWindow = (address: string) => Promise<SignInProviderWindowCame>;

/**
 * What a window of the system's own came to:
 * - `handed`: the company sent the window back to the app, and `value` is the one value the window's
 *   own result handed the app for the page. The page hands it to the door as it is, as the finish's
 *   one member, and reads it from no address;
 * - `closed`: the person closed the window. Nothing came back, and the page says nothing;
 * - `failed`: the window did not open, or ended in any other way. The page says what a try that did
 *   not finish says.
 * A window whose opening fails, and one that comes to nothing of these three, is read as one that
 * failed.
 */
export type SignInProviderWindowCame =
  | { status: 'handed'; value: string }
  | { status: 'closed' }
  | { status: 'failed' };

/**
 * A SHEET OF THE DEVICE'S OWN for one company, as a product's own app raises it. It is handed what
 * the start of the sign-in answered that the sheet is asked with (`ProviderSheetAsk`: a nonce and,
 * where the door answered one, this site's own client at the company), and resolves once the sheet
 * is gone, to what it came to (`SignInProviderSheetCame`).
 */
export type SignInProviderSheet = (ask: ProviderSheetAsk) => Promise<SignInProviderSheetCame>;

/**
 * What a sheet of the device's own came to:
 * - `answered`: `signedAnswer` is the sheet's signed answer, as text, and `name` the two parts of the
 *   person's name, where the device gave them. The page hands both to the door as they are;
 * - `closed`: the person closed the sheet. The page says nothing;
 * - `failed`: the sheet was not raised, or ended in any other way. The page says what a try that did
 *   not finish says.
 * A sheet whose raising fails, and one that comes to nothing of these three, is read as one that
 * failed.
 */
export type SignInProviderSheetCame =
  | { status: 'answered'; signedAnswer: string; name?: { first?: string; last?: string } }
  | { status: 'closed' }
  | { status: 'failed' };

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
 * The product's timing token for one form that makes an account. The form asks for a token as its step
 * with Create account comes up and again after any refused submission (`renew`), and takes the token to
 * send at the press (`forSubmit`), its Create account button busy while that waits. The numbers (how old a token may be, how long a person must have had the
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
