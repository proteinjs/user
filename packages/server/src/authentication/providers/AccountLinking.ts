import { ProviderSignInEnding, User } from '@proteinjs/user';
import { ProvenIdentity } from './SignInProvider';

/** The endings the joining rules give, by the names a sign-in with a company answers them under. */
export type AccountLinkingEnding = Extract<
  ProviderSignInEnding,
  'no-email' | 'email-not-proven' | 'no-account' | 'not-joined'
>;

/**
 * What the joining rules decide for what a company proved: the account the sign-in reaches, and
 * whether that account is still to be tied to the company's id for the person; or the ending.
 */
export type AccountLinkingDecision = { reached: User; tie: boolean } | { ending: AccountLinkingEnding };

/**
 * THE JOINING RULES: which account a sign-in with a company reaches, decided once, from what its
 * caller read. It reads no table and opens no session: the caller hands it the account the
 * company's id for the person already reaches (`tied`), the account that holds the email the
 * company shared (`holder`), and what the company's answer proved, and acts on what comes back.
 *
 * In order:
 * 1. an id that already reaches an account reaches it, whatever email the company shares now;
 * 2. with no email shared, nothing can be joined: `no-email`;
 * 3. an email the company does not prove joins nothing, whether or not an account holds it:
 *    `email-not-proven`;
 * 4. a proven email no account holds: `no-account`;
 * 5. a proven email whose account has not confirmed it: `not-joined`. Confirmed is the account's
 *    own `emailVerified`, and only the value true;
 * 6. otherwise the account that holds the email is reached, and is to be tied.
 *
 * Whether a reached account may be signed in at all is not asked here: that is asked where every
 * sign-in ends (`SignInCompletion`).
 */
export class AccountLinking {
  decide(proven: ProvenIdentity, accounts: { tied?: User; holder?: User }): AccountLinkingDecision {
    if (accounts.tied) {
      return { reached: accounts.tied, tie: false };
    }
    if (typeof proven.email !== 'string' || proven.email.length === 0) {
      return { ending: 'no-email' };
    }
    if (proven.emailProven !== true) {
      return { ending: 'email-not-proven' };
    }
    if (!accounts.holder) {
      return { ending: 'no-account' };
    }
    if (accounts.holder.emailVerified !== true) {
      return { ending: 'not-joined' };
    }

    return { reached: accounts.holder, tie: true };
  }
}
