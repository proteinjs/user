import { Route } from '@proteinjs/server-api';
import { routes, VERIFY_EMAIL_KEPT, VerifyEmailAnswer } from '@proteinjs/user';
import { Logger } from '@proteinjs/logger';
import { RequestDigests } from '@proteinjs/util-node';
import { EmailVerificationToken } from '../authentication/EmailVerificationToken';
import { AuthChallenges } from '../authentication/passkeys/AuthChallenges';
import { EmailConfirmation } from '../services/EmailConfirmation';
import { Signup } from '../services/Signup';
import { KeptEmailLink } from './KeptEmailLink';

/**
 * `GET /user/verify-email?token=` — confirms an account's email address from the token in its
 * mailed link. The link lands on the app's verify page (`uiRoutes.account.verifyEmail`), which
 * calls this route with the token and follows what it answers (`VerifyEmailAnswer`: a state and,
 * with 'confirmed' alone, where the sign-in returns to), the way the password-reset page calls its
 * token routes: JSON, never a redirect.
 *
 * Resolves the presented token through `EmailVerificationToken` — which refuses anything but a
 * well-formed token before any lookup — checks its expiry, and spends it: `emailVerified` is
 * written and the token cleared in one conditional update, so a link confirms once.
 *   - 'confirmed': the address is now verified and the token spent;
 *   - 'expired': the link lapsed — the flag is unchanged; a re-send mints a new one;
 *   - 'invalid': malformed, unknown, or already spent — the same word for all three, so the
 *     answer says nothing about whether a token ever existed.
 * A request with no token at all is refused (400, 'invalid'). Nothing in any answer names an
 * address, and the token itself never reaches the log.
 *
 * WHERE THE EMAIL CONFIRMATION IS ASKED OF THE LINK'S ACCOUNT (`EmailConfirmation.isAskedOf`: the product
 * asks, and the account was asked as it was made), after those answers:
 *   - the link confirms only in its account's own session: the session's address must equal the
 *     address of the account the token was issued to, or the answer is 'logInFirst' and nothing is
 *     used up;
 *   - confirming ends no session and makes none: the account's other waiting sessions answer as the
 *     account from their next request;
 *   - where the write wins, the welcome mail goes, after the answer (the sign-up's own mail only
 *     confirmed); where it finds the link already used by a request at the same moment, the answer
 *     is 'confirmed' all the same, with no second welcome.
 * An account the confirmation is not asked of (one made before the product asked) is confirmed by its
 * link alone, exactly as where no product asks.
 *
 * THE LINK IS KEPT FOR THE ONE LOG-IN THAT FOLLOWS (`KeptEmailLink`). With the answer 'logInFirst',
 * and with no other, the route keeps the link's value for that browser in a cookie of its own, for
 * ten minutes: the person then logs in, which may take them to another site and back, and the page
 * they come back to holds the link in no address. A request that carries no token and the member
 * `VERIFY_EMAIL_KEPT` is answered for the kept link, by every rule above: it confirms only in its
 * account's own session. A request with a token is answered for that token, whatever is kept. Every
 * answer but 'logInFirst' clears what is kept, the refusal of a request with neither included.
 *
 * WHERE THE SIGN-IN RETURNS TO IS ANSWERED WITH THE CONFIRMATION, ONCE (`VerifyEmailAnswer.returnTo`).
 * A session whose account waits may have a place kept for its account (`SignupService.keepReturnTo`,
 * `AuthChallenges.keepForConfirmation`). Where the confirmation is asked of the link's account, the
 * request that confirms is made in that account's own session, by the rule above: there, and nowhere
 * else, the route claims what is kept for the account, and its answer 'confirmed' carries the place.
 * The claim removes what was kept, so no later answer carries it. An account with nothing kept, and
 * an account the confirmation is not asked of, are answered 'confirmed' alone. A claim that fails is
 * written as one error line that names the account by its digest, and the answer is 'confirmed'
 * alone: the address is confirmed either way. No other state carries a place, and 'logInFirst' claims
 * nothing, so the place stays kept for the confirmation that follows the log-in. Every 'confirmed'
 * answer says it is not to be stored (`Cache-Control: no-store`).
 */
export const verifyEmail: Route = {
  path: routes.verifyEmail.path,
  method: routes.verifyEmail.method,
  onRequest: async (request, response): Promise<void> => {
    const logger = new Logger({ name: 'verifyEmail' });
    const kept = new KeptEmailLink(request, response);
    const query = request.query ?? {};
    // The token is the query's; or, for a request that carries no token and does carry the member,
    // the link the route keeps for this browser. With neither, the request is refused as ever.
    const token = query.token || (VERIFY_EMAIL_KEPT in query ? kept.kept() : undefined);
    if (!token) {
      kept.clear();
      response.status(400).send({ state: 'invalid' } satisfies VerifyEmailAnswer);
      return;
    }

    const verification = new EmailVerificationToken();
    const resolution = await verification.resolve(token);
    if (resolution.status === 'malformed' || resolution.status === 'unknown') {
      logger.info({
        message: `Invalid email verification token used`,
        obj: { reason: resolution.status, token: verification.fingerprint(token) },
      });
      kept.clear();
      response.status(200).send({ state: 'invalid' } satisfies VerifyEmailAnswer);
      return;
    }

    const digests = new RequestDigests();
    const account = digests.account(resolution.user.email);
    if (resolution.status === 'expired') {
      logger.info({ message: `Expired email verification token used`, obj: { account } });
      kept.clear();
      response.status(200).send({ state: 'expired' } satisfies VerifyEmailAnswer);
      return;
    }

    const confirmation = new EmailConfirmation();
    const asked = confirmation.isAskedOf(resolution.user);
    if (asked && confirmation.sessionAddress() !== resolution.user.email.toLowerCase()) {
      logger.info({ message: `Email verification link opened outside its account's session`, obj: { account } });
      // The one answer that keeps the link: a log-in follows, and the page that comes back asks for it. A link
      // that resolved is one well-formed text.
      if (typeof token === 'string') {
        kept.keep(token);
      }
      response.status(200).send({ state: 'logInFirst' } satisfies VerifyEmailAnswer);
      return;
    }

    // Every answer from here on is one of the others: what was kept is kept no longer.
    kept.clear();
    const wonTheWrite = await verification.confirm(resolution.user, resolution.token);
    if (!wonTheWrite && !asked) {
      logger.info({ message: `Email verification token already spent`, obj: { account } });
      response.status(200).send({ state: 'invalid' } satisfies VerifyEmailAnswer);
      return;
    }

    logger.info({
      message: wonTheWrite ? `Email address verified` : `Email verification link used by a request at the same moment`,
      obj: { account },
    });
    // Where the confirmation is asked, this request is made in the account's own session (the check
    // above): what is kept for the account of where its sign-in returns to is claimed here, once.
    // The address is confirmed whatever the claim comes to, so a claim that fails answers no place.
    let returnTo: string | undefined;
    if (asked) {
      try {
        returnTo = await new AuthChallenges().claimKeptForConfirmation(resolution.user.id);
      } catch (error: any) {
        logger.error({
          message: `What was kept of where the sign-in returns to could not be claimed`,
          obj: { account },
          error: digests.redactError(error),
        });
      }
    }
    response
      .status(200)
      .set('Cache-Control', 'no-store')
      .send(
        (returnTo === undefined ? { state: 'confirmed' } : { state: 'confirmed', returnTo }) satisfies VerifyEmailAnswer
      );
    // After the answer: the page's wait is the write, never the mail.
    if (wonTheWrite && asked) {
      await new Signup().welcomeConfirmed(resolution.user.email);
    }
  },
};
