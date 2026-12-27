import { Route } from '@proteinjs/server-api';
import { Logger } from '@proteinjs/logger';
import { emailRegex } from '@proteinjs/util';
import { RequestDigests } from '@proteinjs/util-node';
import { NOT_AN_EMAIL_ADDRESS_SENTENCE, SignupAnswer, UserAuth, UserSignup, routes } from '@proteinjs/user';
import { BlankCredentials } from '../authentication/BlankCredentials';
import { JsonBody } from '../authentication/JsonBody';
import { PasswordHasher } from '../authentication/PasswordHasher';
import { PasswordSession } from '../authentication/PasswordSession';
import { EmailConfirmation } from '../services/EmailConfirmation';
import { Signup } from '../services/Signup';
import { SignupAdmission } from '../services/SignupAdmission';
import { PasswordRules } from '../authentication/PasswordRules';
import { ClientAddress } from '../throttle/ClientAddress';

const logger = new Logger({ name: 'signup' });

/**
 * The request body: `UserSignup` (+ an optional invite `token`; the invite carries the email on
 * that path), and the two fields a form may carry for the consumer's guard — read here, judged
 * by the guard, never by this route.
 */
type SignupSubmission = Partial<UserSignup> & {
  token?: string;
  /** The honeypot field — no person sees it, so a value in it is bot-shaped. */
  website?: unknown;
  /** The render-moment token a form carries when the consumer's posture mints one. */
  formToken?: unknown;
};

/**
 * `POST /user/signup` — create the account AND establish its session in the same request
 * (auto-login), so a new user lands in the app instead of being bounced to the login form to
 * re-type the credentials they just submitted. Signup lives at the route layer beside login
 * because session establishment is a request-level concern services never see; the domain flow
 * (invite validation, account creation, notification emails) stays owned by `Signup.createUser`.
 *
 * Body: `SignupSubmission`. Response: 200 with the sign-up's answer (`SignupAnswer`) on success,
 * `{ error }` with user-readable copy otherwise. Without an invite, where the product asks for the
 * email confirmation, the answer names the address the mail went to, and the page shows the waiting
 * screen for it; with an invite, or where the product does not ask, it is `{}`.
 *
 * When the email is already registered the response is byte-identical to success but NO session
 * is minted — auto-login must never hand out a session for an account the caller didn't just
 * create. Existence is reported
 * to the mailbox owner by email, never to the caller. Where the product asks for the email
 * confirmation, an address held by an account that still waits is no such case: the sign-up starts
 * that account over (`Signup.createAccount`) and its session is made as for a new account.
 *
 * The body is read as JSON and as nothing else (`JsonBody`), which is how the sign-up page sends it.
 *
 * Without an invite the email and the password are asked (the name is not: the account is made with
 * an empty name, which the person may set later), and a blank one is answered with the log-in
 * route's own sentence (`BlankCredentials`); the email must be an email address, by the same rule and
 * with the same sentence as the sign-up form's own check (`NOT_AN_EMAIL_ADDRESS_SENTENCE`). With an
 * invite the name and the password are asked, as the invite form sends them, and the address is the
 * invite's. A request that is already signed in and carries no invite makes no account and keeps its
 * session: it is answered as a success, so the page lands on Home.
 *
 * A name or a password that is not text is a blank one on either road, and without an invite a name
 * that is sent and is not text is refused though the name is not asked. The server's password rules
 * (`PasswordRules`) are asked of the password before anything else is done.
 *
 * The session is made on the password this sign-up stored (`PasswordSession`): where the account no
 * longer holds that password once the session is saved (a later sign-up for the address started the
 * account over while this one was still at work), the session is ended, so two sign-ups for one
 * address at the same moment end as two in a row. The caller is answered as ever.
 *
 * The NO-INVITE road passes the checks before any write (`SignupAdmission`, which holds the three
 * and their order: the product's invite rule asked about the address, the throwaway-mail list and
 * the consumer's registered `DefaultSignupGuard`). The route says the sign-up arrived by the form
 * and hands the form's two fields as sent. A refusal answers `{ error: sentence }`, a drop answers
 * exactly as success, and neither writes an account or mints a session; an invite rule that rejects
 * is answered as `createUser`'s failure is. The invite road passes none of them: an invited address
 * was chosen by an admin.
 */
export const signup: Route = {
  path: routes.signup.path,
  method: routes.signup.method,
  onRequest: async (request: any, response): Promise<void> => {
    const digests = new RequestDigests();
    if (!JsonBody.sentBy(request)) {
      logger.info({
        message: 'Signup refused',
        obj: { device: digests.coarseIp(new ClientAddress().of(request)), reason: JsonBody.REFUSAL },
      });
      response.status(JsonBody.REFUSAL_STATUS).send({ error: SIGN_UP_FAILED });
      return;
    }

    const body: SignupSubmission = request.body ?? {};
    // Text or nothing: a value of another type (a JSON number as a name or a password) is refused in
    // the same words as a blank one, never handed to the rules, the hasher or the write. Without an
    // invite the name is not asked, and one that is sent and is not text is refused before anything
    // else of the request is read.
    if (!body.token && body.name !== undefined && typeof body.name !== 'string') {
      response.send({ error: BlankCredentials.REFUSAL });
      return;
    }

    // The password is held to the rules' own test (`PasswordRules.isGiven`, the one every road's
    // check makes first); each road answers a blank one in the one sentence that names its fields.
    const email = typeof body.email === 'string' ? body.email.trim() : undefined;
    if (body.token) {
      if (typeof body.name !== 'string' || !body.name || !PasswordRules.isGiven(body.password)) {
        response.send({ error: 'Name and password cannot be blank' });
        return;
      }
    } else if (!email || !PasswordRules.isGiven(body.password)) {
      response.send({ error: BlankCredentials.REFUSAL });
      return;
    } else if (!emailRegex.test(email)) {
      response.send({ error: NOT_AN_EMAIL_ADDRESS_SENTENCE });
      return;
    }

    // The server's password rules (the shared minimum length, the common-passwords list), judged
    // before any door is knocked on: the refusal's sentence is the form's own.
    const passwordRefusal = new PasswordRules().check(body.password);
    if (passwordRefusal) {
      response.send({ error: passwordRefusal });
      return;
    }

    if (!body.token && email) {
      if (UserAuth.isLoggedIn()) {
        response.send({});
        return;
      }

      // The form's two optional fields are text or nothing, as sent; that the sign-up arrived by the
      // form is said here, and nothing of the body says how it arrived.
      const admission = await new SignupAdmission().check(request, {
        email,
        arrivedBy: 'form',
        honeypot: typeof body.website === 'string' ? body.website : undefined,
        formToken: typeof body.formToken === 'string' ? body.formToken : undefined,
      });
      if (admission.admission === 'failed') {
        answerFailure(response, digests, admission.error);
        return;
      }
      if (admission.admission === 'refused') {
        response.send({ error: admission.sentence });
        return;
      }
      if (admission.admission !== 'admitted') {
        // A drop answers exactly as success: the caller learns nothing it can iterate against. The
        // password typed is hashed once first, as on every other road of a sign-up, and set aside.
        await new PasswordHasher().hash(body.password);
        response.send(success(email));
        return;
      }
    }

    let result;
    try {
      result = await new Signup().createUserMailingAfterTheAnswer(
        { name: body.name, email, password: body.password },
        body.token
      );
    } catch (error: any) {
      answerFailure(response, digests, error);
      return;
    }

    if (result.outcome === 'created' || result.outcome === 'startedOver') {
      const session = new PasswordSession(result.email, { stored: result.stored, typed: body.password });
      if (!(await session.establish(request))) {
        logger.info({
          message: 'Signup: the account was started over by a later sign-up, so this one keeps no session',
          obj: { account: digests.account(result.email) },
        });
      }
    }

    response.send(body.token ? {} : success(result.email));

    // The making's one mail goes once the answer is sent, on every road. One that cannot be sent is
    // said in the log alone: the answer stands as it was sent.
    try {
      await result.mail();
    } catch (error: unknown) {
      logger.error({
        message: 'Signup: a mail could not be sent',
        obj: { account: digests.account(result.email) },
        error: digests.redactError(error),
      });
    }
  },
};

/**
 * The answer of a sign-up without an invite that was carried out, or dropped as success is (`SignupAnswer`): where
 * the product asks for the email confirmation, the address the mail goes to, in lower case, so the page shows the
 * waiting screen for that address; where it does not ask, `{}`.
 */
const success = (email: string): SignupAnswer =>
  new EmailConfirmation().isRequired() ? { sentTo: email.toLowerCase() } : {};

/** The one sentence a sign-up reads when it could not be carried out and the reason is not a person's to mend. */
const SIGN_UP_FAILED = 'Sign up failed.';

/**
 * A failure of `createUser` or of the invite rule: createUser throws plain-words errors deliberately
 * (invite expired / invite required / email missing); the message is the user-facing contract, same as
 * the RPC layer's. The log gets the error through the digest door: a concurrent double sign-up's
 * unique-index refusal names the address in the database's own words.
 */
const answerFailure = (response: any, digests: RequestDigests, error: unknown): void => {
  logger.error({ message: 'Signup failed', error: digests.redactError(error) });
  response.send({ error: error instanceof Error ? error.message : SIGN_UP_FAILED });
};
