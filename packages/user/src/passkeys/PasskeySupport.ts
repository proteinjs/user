import { Loadable, SourceRepository } from '@proteinjs/reflection';

/**
 * A PRODUCT'S WORD ON WHETHER A PASSKEY CAN START WHERE ITS PAGES RUN. A browser answers for
 * itself whether it has WebAuthn; what it cannot know is the shell around it. A product whose pages
 * also run inside a shell of its own (a phone app's web view, say) registers this to say where a
 * ceremony cannot start, so a page offers a passkey act only where one can run.
 *
 * Where it lives and why: a registration in this package (an interface that extends Loadable, found
 * through the reflection graph), made by a class in the product's own ui package. It is read while
 * a page renders, so its answer is given at once, never awaited.
 *
 * With no registration the browser's own answer stands.
 */
export interface PasskeySupport extends Loadable {
  /** Whether a passkey ceremony may start in the shell these pages are running in. */
  canStartHere(): boolean;
}

export class PasskeySupports {
  /**
   * The product's registration, if one was made (the first found). None where the graph holds no
   * such type: a page mounted straight from its source file, with no package index loaded.
   */
  static registered(): PasskeySupport | undefined {
    try {
      return SourceRepository.get().object<PasskeySupport>('@proteinjs/user/PasskeySupport');
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Unable to find type')) {
        return undefined;
      }
      throw error;
    }
  }
}
