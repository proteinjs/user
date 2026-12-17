import { Route } from '@proteinjs/server-api';
import { routes, VERIFY_EMAIL_KEPT, VerifyEmailState } from '@proteinjs/user';
import { Logger } from '@proteinjs/logger';
import { RequestDigests } from '@proteinjs/util-node';
import { EmailVerificationToken } from '../authentication/EmailVerificationToken';
import { EmailConfirmation } from '../services/EmailConfirmation';
import { Signup } from '../services/Signup';
import { KeptEmailLink } from './KeptEmailLink';

/**
 * `GET /user/verify-email?token=` — confirms an account's email address from the token in its
 * mailed link. The link lands on the app's verify page (`uiRoutes.account.verifyEmail`), which
 * calls this route with the token and follows the state it answers (`VerifyEmailState`), the way
 * the password-reset page calls its token routes: JSON, never a redirect.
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
      response.status(400).send({ state: 'invalid' satisfies VerifyEmailState });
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
      response.status(200).send({ state: 'invalid' satisfies VerifyEmailState });
      return;
    }

    const account = new RequestDigests().account(resolution.user.email);
    if (resolution.status === 'expired') {
      logger.info({ message: `Expired email verification token used`, obj: { account } });
      kept.clear();
      response.status(200).send({ state: 'expired' satisfies VerifyEmailState });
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
      response.status(200).send({ state: 'logInFirst' satisfies VerifyEmailState });
      return;
    }

    // Every answer from here on is one of the others: what was kept is kept no longer.
    kept.clear();
    const wonTheWrite = await verification.confirm(resolution.user, resolution.token);
    if (!wonTheWrite && !asked) {
      logger.info({ message: `Email verification token already spent`, obj: { account } });
      response.status(200).send({ state: 'invalid' satisfies VerifyEmailState });
      return;
    }

    logger.info({
      message: wonTheWrite ? `Email address verified` : `Email verification link used by a request at the same moment`,
      obj: { account },
    });
    response.status(200).send({ state: 'confirmed' satisfies VerifyEmailState });
    // After the answer: the page's wait is the write, never the mail.
    if (wonTheWrite && asked) {
      await new Signup().welcomeConfirmed(resolution.user.email);
    }
  },
};
