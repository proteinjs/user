import { Logger } from '@proteinjs/logger';
import { RequestDigests } from '@proteinjs/util-node';
import { ClientAddress } from '../throttle/ClientAddress';
import { DisposableEmailDomains } from './DisposableEmailDomains';
import { Signup } from './Signup';
import { getDefaultSignupGuard, SignupArrival, SignupGuardFacts } from './SignupGuard';

/** A sign-up's own lines, under the name the sign-up route writes its lines under. */
const logger = new Logger({ name: 'signup' });

/** A sign-up that carries no invite, as the route it arrived at hands it to the checks. */
export type ArrivingSignup = {
  /** The address the account would be made for: trimmed, in the case it was given. */
  email: string;
  /** How it arrived: said by the route in its own code, and never read from the request. */
  arrivedBy: SignupArrival;
  /** The form's honeypot field as sent, when the sign-up arrived by a form that carries one. */
  honeypot?: string;
  /** The form's render-moment token as sent, when the sign-up arrived by a form that carries one. */
  formToken?: string;
};

/**
 * What the checks answer, one of four:
 * - `admitted`: the account may be made;
 * - `refused`: no account is made, and `sentence` is what the person reads, plain words in full;
 * - `dropped`: the product's guard dropped the sign-up. No account is made, and the route answers
 *   a drop in its own way (the sign-up route answers exactly as it answers success);
 * - `failed`: the product's invite rule rejected, so nothing was decided. No account is made, and
 *   the route answers `error` as it answers a failure of its own making of an account.
 */
export type SignupAdmissionAnswer =
  | { admission: 'admitted' }
  | { admission: 'refused'; sentence: string }
  | { admission: 'dropped' }
  | { admission: 'failed'; error: unknown };

/**
 * THE CHECKS BEFORE AN ACCOUNT IS MADE for a sign-up that carries no invite, however it arrived:
 * every route that makes such an account asks here first and makes the account only when the
 * answer is `admitted`. A sign-up through an invite is not asked: an invited address was chosen by
 * an admin.
 *
 * Three checks, in this order, and the first that does not let the sign-up through answers:
 * 1. the product's invite rule, asked about the address (`Signup.inviteRequiredOf`): refused with
 *    the rule's own sentence;
 * 2. the throwaway-mail list (`DisposableEmailDomains`): refused with its one sentence;
 * 3. the product's registered `DefaultSignupGuard`, handed the sign-up's facts
 *    (`SignupGuardFacts`): refused with the guard's sentence, or dropped.
 *
 * Of its own it writes one log line for a refusal or a drop, which names the account and the device
 * by their digests, and nothing else.
 */
export class SignupAdmission {
  /**
   * Whether an account may be made for this sign-up's address.
   *
   * @param request the request the sign-up arrived in, read for the client's address (kept as a
   *   digest) and for whether it carried a User-Agent header, and for nothing else
   */
  async check(request: any, signup: ArrivingSignup): Promise<SignupAdmissionAnswer> {
    const { email } = signup;
    const digests = new RequestDigests();

    let inviteRequired: string | undefined;
    try {
      inviteRequired = await new Signup().inviteRequiredOf(email.toLowerCase());
    } catch (error: unknown) {
      return { admission: 'failed', error };
    }
    if (inviteRequired) {
      logger.info({ message: 'Signup refused: an invite is required', obj: { account: digests.account(email) } });
      return { admission: 'refused', sentence: inviteRequired };
    }

    if (new DisposableEmailDomains().isDisposable(email)) {
      logger.info({ message: 'Signup refused: throwaway-mail domain', obj: { account: digests.account(email) } });
      return { admission: 'refused', sentence: DisposableEmailDomains.REFUSAL };
    }

    const facts = this.factsOf(request, signup);
    const verdict = await getDefaultSignupGuard().check(facts);
    if (verdict.verdict !== 'allow') {
      logger.info({
        message: `Signup ${verdict.verdict === 'refuse' ? 'refused' : 'dropped'} by the guard`,
        obj: { account: digests.account(email), device: facts.clientDevice },
      });
      return verdict.verdict === 'refuse'
        ? { admission: 'refused', sentence: verdict.sentence }
        : { admission: 'dropped' };
    }

    return { admission: 'admitted' };
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  /**
   * The facts the guard judges: the address lowercased, the form's two optional fields as sent, the
   * device as a digest, whether a User-Agent header came, and how the sign-up arrived.
   */
  private factsOf(request: any, signup: ArrivingSignup): SignupGuardFacts {
    return {
      email: signup.email.toLowerCase(),
      honeypot: signup.honeypot,
      formToken: signup.formToken,
      clientDevice: new RequestDigests().coarseIp(new ClientAddress().of(request)),
      hasUserAgent: Boolean(request.headers?.['user-agent']),
      arrivedBy: signup.arrivedBy,
    };
  }
}
