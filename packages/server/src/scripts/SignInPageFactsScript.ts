import { ServerRenderedScript } from '@proteinjs/server-api';
import { SIGN_IN_PAGE_FACTS_SCRIPT_KEY, SignInPageFactsCopy } from '@proteinjs/user';
import { SignInMethods } from '../authentication/EnabledSignInMethods';
import { EmailConfirmation } from '../services/EmailConfirmation';
import { getDefaultInviteConfigFactory } from '../services/Signup';

/**
 * Writes the sign-in pages' facts into every page at load (`@proteinjs/user` signInPageFacts): whether
 * sign-up is open, which is the invite rule the product registered (`DefaultInviteConfigFactory`), turned
 * around. The same rule the server applies when an account is asked for, so the page and the server
 * never disagree; the page only decides what it paints first.
 *
 * And, for a session whose account waits for its email address to be confirmed (`EmailConfirmation`),
 * that it waits and where the link was sent. The script runs inside the request, so the session is the
 * request's own; the account's row is read only for a session that carries an address and answered as
 * nobody, so a signed-in person's page costs no read.
 *
 * And, only where the product has passkeys on for every account (`SignInMethods`: its registered
 * answer, asked here on the server), that it has: the log-in page may then show its button for a
 * log-in by a passkey alone. It is the product's answer alone and says nothing of any account.
 *
 * And, only where the product has the passkey prompt on (`SignInMethods`: its registered answer, asked
 * here on the server), that the log-in page may ask a person who has just logged in to add a passkey.
 * It is the product's answer alone and says nothing of any account.
 *
 * And, only where at least one is on, the keys of the companies a person can sign in with here
 * (`SignInMethods.providerKeys`). The keys are all this script asks for and all it is handed: what a
 * sign-in at a company is made with is never in its hands, so it cannot write it.
 *
 * The facts are written as JSON that is also safe inside the page's script element: every less-than sign
 * is written as its escape, so whatever a fact holds is read by the browser as a value and never as markup.
 */
export class SignInPageFactsScript implements ServerRenderedScript {
  async script(): Promise<string> {
    const facts: SignInPageFactsCopy = { signupOpen: !getDefaultInviteConfigFactory().getConfig().isInviteOnly };
    const waiting = await new EmailConfirmation().waitingAccount();
    if (waiting) {
      facts.awaitingEmailConfirmation = { sentTo: waiting.email };
    }
    if (await new SignInMethods().passkeysForEveryone()) {
      facts.passkeysForEveryone = true;
    }
    if (await new SignInMethods().passkeyPromptAfterLogin()) {
      facts.passkeyPromptAfterLogin = true;
    }
    const providers = await new SignInMethods().providerKeys();
    if (providers.length > 0) {
      facts.signInProviders = providers;
    }
    return `proteinjs[${JSON.stringify(SIGN_IN_PAGE_FACTS_SCRIPT_KEY)}] = ${JSON.stringify(facts).replace(/</g, '\\u003c')};`;
  }
}
