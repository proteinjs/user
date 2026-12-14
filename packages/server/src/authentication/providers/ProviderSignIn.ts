import moment, { Moment } from 'moment';
import { getDbAsSystem } from '@proteinjs/db';
import { Logger } from '@proteinjs/logger';
import {
  PROVIDER_RETURN_MARK,
  ProviderSignInBegun,
  ProviderSignInEnding,
  ProviderSignInFinished,
  ReturnPath,
  SignInProviderKey,
  User,
  UserAuth,
  routes,
  tables,
  uiRoutes,
} from '@proteinjs/user';
import { ClientAddress } from '../../throttle/ClientAddress';
import { RequestDigests } from '../../throttle/RequestDigests';
import { SignInThrottle, signInThrottle } from '../../throttle/SignInThrottle';
import { SignInMethods, SignInProviderHere } from '../EnabledSignInMethods';
import { JsonBody } from '../JsonBody';
import { SignInCompletion, UNABLE_TO_LOG_IN } from '../SignInCompletion';
import { AnsweredProviderTry, AuthChallenges } from '../passkeys/AuthChallenges';
import { AccountLinking, AccountLinkingEnding } from './AccountLinking';
import { GoogleSignInProvider } from './GoogleSignInProvider';
import { IdTokenVerifier, SignedAnswerRefusal } from './IdTokenVerifier';
import { KeptForLogIn } from './KeptForLogIn';
import { LinkedIdentities } from './LinkedIdentities';
import { MicrosoftSignInProvider } from './MicrosoftSignInProvider';
import { ProvenIdentity, SignInProvider } from './SignInProvider';

/** The form a company's answer arrives in: in the address of a GET, or as the posted form of a POST. */
export type ProviderAnswerForm = SignInProvider['answerForm'];

/** Why a try at this door opened no session: one entry of the door's own closed list, or of the check's. */
type ProviderSignInRefusal =
  | (typeof ProviderSignIn.REFUSALS)[keyof typeof ProviderSignIn.REFUSALS]
  | SignedAnswerRefusal
  | typeof JsonBody.REFUSAL;

/** What a refusal's line names beside its reason: the company, once it is known; the account, once one was reached. */
type RefusedTry = { provider?: SignInProviderKey; account?: User; companyError?: string };

/**
 * What the callback keeps in a try's row of the company's answer: what the answer proved of the
 * person, or the name the try ends under where it proved nothing.
 */
type KeptOfAnAnswer = { proved: ProvenIdentity } | { ending: 'did-not-finish' | 'cancelled' };

/** The fields of a company's answer that this door reads, each a text under its own length, or nothing. */
type CompanyAnswer = { carried?: string; code?: string; error?: string; issuer?: string };

/**
 * A SIGN-IN WITH A COMPANY, for an account that exists: a person taps a company's button, proves
 * who they are on the company's own page, and comes back. Three requests, at two paths.
 *
 * THE START, `POST /user/provider-sign-in` with `{ provider, landing }`: the company's key, and
 * the address of the page the person is on. It begins a try (a row of the challenge table,
 * `AuthChallenges.mintProviderTry`), sets the try's token as a cookie, and answers `{ address }`:
 * the company's address for this try, built whole by the company's description (`SignInProvider`).
 * The page goes there. A browser that is already signed in is handed no try and answered `{}`.
 * The landing is kept only where the return rule reads it as a path of this site (`ReturnPath`),
 * that path is a page that finishes a sign-in, and it is short enough; the try's row holds the
 * rule's resolved form of it, never the value handed. For any other the log-in page stands in its
 * place: a start is never refused for its landing.
 *
 * THE CALLBACK, `/user/provider-callback`: where the company sends the browser back, by GET for a
 * company that answers in the address and by POST for one that answers with a posted form. It
 * finds the try by the value the company carried back and by nothing else, and takes one answer
 * for a try (`AuthChallenges.answerProviderTry`). The company is the one the try's row names,
 * never one the answer or the address names, and the answer is checked with that company's
 * description alone (`IdTokenVerifier`). What the answer proved is kept in the row; an answer that
 * proved nothing is kept as the name the try ends under. The browser that carried the answer is
 * handed a second one-time value as a cookie, and is sent back to the page the try began on with
 * one mark in that page's query (`PROVIDER_RETURN_MARK`). The callback reads no session and opens
 * none, and it answers every request itself, a failure of its own included: always a 303 with no
 * body that is never stored, because a browser arrives here as a whole page and a person is never
 * left on a page with no words.
 *
 * THE FINISH, `POST /user/provider-sign-in` with an empty body, which the page posts when it
 * comes back with the mark. The try is claimed only where both cookies are presented and both
 * name it (`AuthChallenges.claimProviderTry`): nothing of the request's body is read for it. So a
 * session opens only in a browser that both began the try and carried the company's answer. What
 * the answer proved then goes to ONE place (`completed`): the joining rules say which account the
 * sign-in reaches (`AccountLinking`), and the one end of every sign-in opens the session
 * (`SignInCompletion.signIn`). The finish is answered `{}` once a session stands, `{ ending }` (a
 * name from `PROVIDER_SIGN_IN_ENDINGS`, which the page puts into words) or `{ error }` (the
 * log-in's own sentence).
 *
 * A FIRST TIE of the company's id for the person to the account is written only once the one end
 * has opened the session (`LinkedIdentities.tie`), so an account that was refused is never tied.
 * Where that write fails the session stands, and the next sign-in is joined by the email again.
 *
 * WHAT IS KEPT FOR ONE LOG-IN. Where the company's answer verified and shared an email address,
 * and the sign-in ended with no account signed in (`no-account`, `email-not-proven`,
 * `not-joined`), what the answer proved is kept as a row of its own
 * (`AuthChallenges.mintKeptForLogIn`) and its value set as a cookie on the two log-in routes
 * (`KeptForLogIn`): a log-in that follows in this browser can join the company's sign-in to the
 * account it opens. The email address is kept, and answered to the page, only where the company
 * proves it. Nothing is kept where the company shared no address, where the account must use a
 * passkey, where the person declined, or where the try did not finish.
 *
 * WHERE NO COMPANY IS ON (`SignInMethods`: the product's registered answer) the start and the
 * finish answer 404, as a path that does not exist, and the callback sends the browser to the
 * log-in page with no mark, having read nothing.
 *
 * THE START AND THE FINISH READ THEIR BODY AS JSON AND AS NOTHING ELSE (`JsonBody`), as the log-in
 * route reads its own: a body that says it is anything else is answered 415 in the log-in's own
 * sentence before anything of it is read, a try is counted or a cookie is touched. The callback
 * reads a posted form only where it says it is urlencoded and declares a length of at most
 * `FORM_MAX_BYTES`.
 *
 * Every request is counted against the client by the log-in's own window (`SignInThrottle`), and
 * a session that opens forgives its try (`SignInCompletion`). Each try that opened no session is
 * one "Sign-in refused" line: the coarse IP hash, the company's key once the try's row or the
 * product's answer has named it, a reason from a closed list, and the account's digest once the
 * answer verified and reached an account (`RequestDigests`). No line carries an address, an id at
 * a company, a value of a try or anything the request or the company sent, but for a company's
 * error word where it is one this class lists. A failure of the door's own is an error line of
 * the same fields.
 *
 * THE COOKIES all go through one member (`cookie`), so each has the same attributes: HttpOnly;
 * Secure outside development (the session cookie's own rule); SameSite=Strict; a path of its own.
 * The try's two cookies ride this door's own path and are cleared by the finish, whatever follows.
 * The first lives as long as the try may, ten minutes at most, and the second what is left of
 * that. The cookie of what is kept for one log-in rides the two log-in routes' paths, lives as
 * long as its row, and is not cleared here.
 */
export class ProviderSignIn {
  /** The cookie of the browser that began a try: the try's token. */
  static readonly TRY_COOKIE = 'signin_try';
  /** The cookie of the browser that carried the company's answer: the try's second one-time value. */
  static readonly ANSWER_COOKIE = 'signin_try_answer';
  /** The most a posted form at the callback may say it holds, in bytes. */
  static readonly FORM_MAX_BYTES = 16_384;
  /** The most characters a landing may have, as it is handed and as it is kept. */
  static readonly LANDING_MAX_LENGTH = 2_048;

  /** Why a try opened no session, in the door's own words: what a refusal's line carries. */
  static readonly REFUSALS = {
    notOn: 'the company is not on here',
    notASmallForm: 'the answer is not a small urlencoded form',
    noOpenTry: 'the answer finds no open try',
    otherForm: 'the answer came in the other form than its company answers in',
    otherIssuer: 'the answer names an issuer that is not its company',
    declined: 'the person declined at the company',
    companyRefused: 'the company answered with an error',
    noCode: 'the answer carries no code',
    callbackFailed: 'the callback failed before it took a try',
    checkFailed: 'the callback failed while it checked the answer',
    notKept: 'what the answer came to could not be kept',
    nothingToClaim: 'the finish finds no try to claim',
    noEmail: 'the company shared no email address',
    emailNotProven: 'the company does not prove the email address it shared',
    noAccount: 'no account is reached',
    notJoined: 'the account that holds the email address has not confirmed it',
    passkeyOwed: 'the account must use a passkey',
    machineAccount: 'a machine account is not signed in by a company',
    refusedAtTheEnd: 'the account was not signed in',
    tieNotWritten: 'the tie could not be written',
  } as const;

  /**
   * The error words of a company's answer that a line may carry as they are: the ones the code
   * flow itself names (OAuth 2.0, RFC 6749 section 4.1.2.1; OpenID Connect Core 1.0, section
   * 3.1.2.6). Any other word is written as `other`.
   */
  private static readonly COMPANY_ERRORS: readonly string[] = [
    'invalid_request',
    'unauthorized_client',
    'access_denied',
    'unsupported_response_type',
    'invalid_scope',
    'server_error',
    'temporarily_unavailable',
    'interaction_required',
    'login_required',
    'account_selection_required',
    'consent_required',
    'invalid_request_uri',
    'invalid_request_object',
    'request_not_supported',
    'request_uri_not_supported',
    'registration_not_supported',
  ];
  /** The description of each company the library knows, by its key. */
  private static readonly DESCRIPTIONS: Record<SignInProviderKey, SignInProvider> = {
    google: new GoogleSignInProvider(),
    microsoft: new MicrosoftSignInProvider(),
  };
  /** The log-in page's own address: where a try returns to when nothing else may stand. */
  private static readonly LOG_IN_PAGE = `/${uiRoutes.auth.login}`;
  /** The pages that finish a sign-in when a browser comes back to them: the only paths a landing may name. */
  private static readonly RETURN_PAGES: readonly string[] = [ProviderSignIn.LOG_IN_PAGE];
  /** The endings at which what the company's answer proved is kept for one log-in. */
  private static readonly KEPT_FOR_LOG_IN_AT: readonly ProviderSignInEnding[] = [
    'no-account',
    'email-not-proven',
    'not-joined',
  ];
  /** The most characters each field of a company's answer may have; a longer one is read as nothing. */
  private static readonly CARRIED_MAX_LENGTH = 64;
  private static readonly CODE_MAX_LENGTH = 4_096;
  private static readonly ERROR_MAX_LENGTH = 64;
  private static readonly ISSUER_MAX_LENGTH = 255;

  private readonly logger = new Logger({ name: 'providerSignIn' });
  private readonly digests = new RequestDigests();
  private readonly methods = new SignInMethods();
  private readonly challenges = new AuthChallenges();
  private readonly ties = new LinkedIdentities();
  private coarseIp?: string;

  constructor(
    private readonly request: any,
    private readonly response: any
  ) {}

  /** `POST /user/provider-sign-in`: the start or the finish, by its body. */
  async answer(): Promise<void> {
    if (!(await this.anyCompanyOn())) {
      this.response.status(404).send();
      return;
    }

    // The log-in route's first question, asked before anything of the body is read, a try is
    // counted, a row is made or claimed, or a cookie is touched.
    if (!JsonBody.sentBy(this.request)) {
      this.refused(JsonBody.REFUSAL);
      this.response.status(JsonBody.REFUSAL_STATUS).send({ error: UNABLE_TO_LOG_IN });
      return;
    }

    const body = this.request.body;
    if (typeof body === 'object' && body !== null && 'provider' in body) {
      this.response.send(await this.start(body));
      return;
    }

    this.response.send(await this.finish());
  }

  /**
   * `GET` and `POST /user/provider-callback`: the company's answer to a try, in the form it
   * arrived in. Whatever happens, the browser is sent on.
   */
  async callback(arrivedIn: ProviderAnswerForm): Promise<void> {
    let sendTo = ProviderSignIn.marked(ProviderSignIn.LOG_IN_PAGE);
    try {
      sendTo = await this.carriedBack(arrivedIn);
    } catch {
      this.failed(ProviderSignIn.REFUSALS.callbackFailed);
    } finally {
      // A 303, so the browser asks for the page with a GET whichever way it arrived here; no body; never stored.
      this.response.status(303).set('Cache-Control', 'no-store').set('Location', sendTo).end();
    }
  }

  /** The start: a try for the company the body names, its cookie, and the company's address for it. */
  private async start(body: Record<string, unknown>): Promise<ProviderSignInBegun> {
    // A browser that is already signed in is handed no try, and its request is not counted: the
    // page loads its landing.
    if (UserAuth.isLoggedIn()) {
      return {};
    }
    if (await this.throttled()) {
      return { error: SignInThrottle.ANSWER };
    }

    const here = await this.methods.provider(body.provider);
    if (!here) {
      this.refused(ProviderSignIn.REFUSALS.notOn);
      return { error: UNABLE_TO_LOG_IN };
    }

    const attempt = await this.challenges.mintProviderTry(here.key, ProviderSignIn.landingOf(body.landing));
    this.cookie(ProviderSignIn.TRY_COOKIE, routes.providerSignIn.path, {
      value: attempt.token,
      expiresAt: attempt.expiresAt,
    });
    return {
      address: ProviderSignIn.descriptionOf(here).authorizationAddress({
        clientId: here.client.clientId,
        returnAddress: ProviderSignIn.returnAddressOf(here),
        carriedValue: attempt.carried,
        nonce: attempt.nonce,
        codeVerifier: attempt.codeVerifier,
      }),
    };
  }

  /** The finish: the try the two cookies name is claimed, and what its answer proved is completed. */
  private async finish(): Promise<ProviderSignInFinished> {
    // One finish a try: both cookies go with the request that presents them, whatever follows.
    const token = this.request.cookies?.[ProviderSignIn.TRY_COOKIE];
    const second = this.request.cookies?.[ProviderSignIn.ANSWER_COOKIE];
    this.cookie(ProviderSignIn.TRY_COOKIE, routes.providerSignIn.path);
    this.cookie(ProviderSignIn.ANSWER_COOKIE, routes.providerSignIn.path);
    if (await this.throttled()) {
      return { error: SignInThrottle.ANSWER };
    }

    const claimed = await this.challenges.claimProviderTry(second, token);
    // A browser that is already signed in stays the person it was: nothing is decided for it.
    if (UserAuth.isLoggedIn()) {
      return {};
    }
    if (!claimed) {
      this.refused(ProviderSignIn.REFUSALS.nothingToClaim);
      return { ending: 'did-not-finish' };
    }

    const kept = ProviderSignIn.keptIn(claimed.kept);
    if ('ending' in kept) {
      // The callback wrote this try's line when it kept the name.
      return { ending: kept.ending, provider: claimed.provider };
    }

    return await this.completed(claimed.provider, kept.proved);
  }

  /**
   * WHAT FOLLOWS A PROOF, IN ONE PLACE: `proved` is what the company `provider` proved of a
   * person. The joining rules say which account the sign-in reaches, from the account the
   * company's id for the person already reaches and the account that holds the email the company
   * shared, read as every door reads an account by its address: lowercased. The one end of every
   * sign-in then opens the session or says why not. Every way a proof arrives ends here, so a
   * proof becomes a session in one place.
   */
  private async completed(provider: SignInProviderKey, proved: ProvenIdentity): Promise<ProviderSignInFinished> {
    const db = getDbAsSystem();
    const tiedTo = await this.ties.accountOf({ provider, subject: proved.personKey });
    const tied = tiedTo ? await db.get(tables.User, { id: tiedTo }) : undefined;
    const holder = !tied && proved.email ? await db.get(tables.User, { email: proved.email.toLowerCase() }) : undefined;
    const decision = new AccountLinking().decide(proved, { tied: tied ?? undefined, holder: holder ?? undefined });
    if ('ending' in decision) {
      return await this.ended(decision.ending, ProviderSignIn.reasonOf(decision.ending), provider, proved);
    }

    const account = decision.reached;
    const refusal = await new SignInCompletion().signIn(this.request, account);
    if (!refusal) {
      // The session is open, and it is this account's: only now is the company's id tied to it.
      if (decision.tie) {
        await this.tie(account, provider, proved.personKey);
      }
      return {};
    }
    if ('error' in refusal) {
      this.refused(ProviderSignIn.REFUSALS.refusedAtTheEnd, { provider, account });
      return { error: refusal.error };
    }
    if (refusal.ending === 'password-first') {
      this.refused(ProviderSignIn.REFUSALS.passkeyOwed, { provider, account });
      return { ending: 'password-first', provider };
    }

    // A declared machine account, which no person signs in: answered as an account that is not there.
    return await this.ended('no-account', ProviderSignIn.REFUSALS.machineAccount, provider, proved, account);
  }

  /**
   * A sign-in whose answer verified and that ended by name with nobody signed in: its line, and
   * its answer. Where the ending is one a log-in can follow (`KEPT_FOR_LOG_IN_AT`) and the company
   * shared an email address, what the answer proved is kept for one log-in and its value set as a
   * cookie on each of the log-in routes' paths. The address is kept, and answered, only where the
   * company proves it; the value and the company's id for the person are never answered.
   */
  private async ended(
    ending: ProviderSignInEnding,
    reason: ProviderSignInRefusal,
    provider: SignInProviderKey,
    proved: ProvenIdentity,
    account?: User
  ): Promise<ProviderSignInFinished> {
    this.refused(reason, { provider, account });
    if (!ProviderSignIn.KEPT_FOR_LOG_IN_AT.includes(ending) || !proved.email) {
      return { ending, provider };
    }

    const email = proved.emailProven === true ? proved.email : undefined;
    const kept = await this.challenges.mintKeptForLogIn({
      provider,
      subject: proved.personKey,
      ...(email ? { email } : {}),
    });
    for (const path of KeptForLogIn.PATHS) {
      this.cookie(KeptForLogIn.COOKIE, path, { value: kept.token, expiresAt: kept.expiresAt });
    }
    return { ending, provider, ...(email ? { sharedEmail: email } : {}) };
  }

  /**
   * Tie the company's id for the person to the account whose session this sign-in just opened. A
   * tie that cannot be written leaves the session standing: its failure is one error line, and
   * the next sign-in is joined by the email again.
   */
  private async tie(account: User, provider: SignInProviderKey, subject: string): Promise<void> {
    try {
      await this.ties.tie(account.id, { provider, subject });
    } catch {
      this.failed(ProviderSignIn.REFUSALS.tieNotWritten, { provider, account });
    }
  }

  /**
   * The callback's work: resolves to the address the browser is sent on to. Until a try is taken
   * nothing is written and no cookie is set. Once one is, this browser is handed the second value
   * and sent back to the page the try began on, whatever the answer came to.
   */
  private async carriedBack(arrivedIn: ProviderAnswerForm): Promise<string> {
    const logInPage = ProviderSignIn.marked(ProviderSignIn.LOG_IN_PAGE);
    if (!(await this.anyCompanyOn())) {
      return ProviderSignIn.LOG_IN_PAGE;
    }
    if (await this.throttled()) {
      return logInPage;
    }

    const answer = this.answerSent(arrivedIn);
    if (!answer) {
      this.refused(ProviderSignIn.REFUSALS.notASmallForm);
      return logInPage;
    }
    // The first thing done with an answer, before the company is asked anything: a try takes one.
    const answered = await this.challenges.answerProviderTry(answer.carried);
    if (!answered) {
      this.refused(ProviderSignIn.REFUSALS.noOpenTry);
      return logInPage;
    }

    let kept: KeptOfAnAnswer = { ending: 'did-not-finish' };
    try {
      kept = await this.judged(answered, arrivedIn, answer);
    } catch {
      this.failed(ProviderSignIn.REFUSALS.checkFailed, { provider: answered.provider });
    }
    if (!(await this.challenges.keepProviderAnswer(answered.second, kept).catch(() => false))) {
      this.failed(ProviderSignIn.REFUSALS.notKept, { provider: answered.provider });
    }

    this.cookie(ProviderSignIn.ANSWER_COOKIE, routes.providerSignIn.path, {
      value: answered.second,
      expiresAt: answered.expiresAt,
    });
    return ProviderSignIn.marked(answered.landing);
  }

  /**
   * What the answer to a taken try came to. The company is the one the try's row names, and the
   * answer is judged by that company's description alone: the form it must arrive in, the issuer
   * it may name beside its code, the word of a person who declined, and the check of the signed
   * answer its code is exchanged for.
   */
  private async judged(
    answered: AnsweredProviderTry,
    arrivedIn: ProviderAnswerForm,
    answer: CompanyAnswer
  ): Promise<KeptOfAnAnswer> {
    const provider = answered.provider;
    const here = await this.methods.provider(provider);
    if (!here) {
      return this.unfinished(ProviderSignIn.REFUSALS.notOn, { provider });
    }

    const description = ProviderSignIn.descriptionOf(here);
    if (description.answerForm !== arrivedIn) {
      return this.unfinished(ProviderSignIn.REFUSALS.otherForm, { provider });
    }
    if (answer.issuer !== undefined && !description.isIssuer(answer.issuer)) {
      return this.unfinished(ProviderSignIn.REFUSALS.otherIssuer, { provider });
    }
    if (answer.error !== undefined) {
      if (answer.error === description.cancelWord) {
        this.refused(ProviderSignIn.REFUSALS.declined, { provider });
        return { ending: 'cancelled' };
      }

      const companyError = ProviderSignIn.COMPANY_ERRORS.includes(answer.error) ? answer.error : 'other';
      return this.unfinished(ProviderSignIn.REFUSALS.companyRefused, { provider, companyError });
    }
    if (answer.code === undefined) {
      return this.unfinished(ProviderSignIn.REFUSALS.noCode, { provider });
    }

    const verdict = await new IdTokenVerifier().exchange(
      description,
      { id: here.client.clientId, secret: here.client.clientSecret },
      {
        code: answer.code,
        codeVerifier: answered.codeVerifier,
        nonce: answered.nonce,
        returnAddress: ProviderSignIn.returnAddressOf(here),
      }
    );
    return verdict.verified ? { proved: verdict.proven } : this.unfinished(verdict.reason, { provider });
  }

  /** A taken try whose answer proved nothing: its line, and the name it is kept under. */
  private unfinished(reason: ProviderSignInRefusal, about: RefusedTry = {}): KeptOfAnAnswer {
    this.refused(reason, about);
    return { ending: 'did-not-finish' };
  }

  /**
   * The fields of the company's answer, read from where the form it arrived in puts them: the
   * address of a GET, or the posted form of a POST. Each is a text of at most its own length, or
   * nothing: a list or an object is nothing. Undefined for a posted form that does not say it is
   * urlencoded, or that declares no length or one over `FORM_MAX_BYTES`: nothing of it is read.
   */
  private answerSent(arrivedIn: ProviderAnswerForm): CompanyAnswer | undefined {
    if (arrivedIn === 'form_post' && !this.sentAsSmallForm()) {
      return undefined;
    }

    const sent = arrivedIn === 'form_post' ? this.request.body : this.request.query;
    const fields: Record<string, unknown> = typeof sent === 'object' && sent !== null ? sent : {};
    return {
      carried: ProviderSignIn.text(fields.state, ProviderSignIn.CARRIED_MAX_LENGTH),
      code: ProviderSignIn.text(fields.code, ProviderSignIn.CODE_MAX_LENGTH),
      error: ProviderSignIn.text(fields.error, ProviderSignIn.ERROR_MAX_LENGTH),
      issuer: ProviderSignIn.text(fields.iss, ProviderSignIn.ISSUER_MAX_LENGTH),
    };
  }

  /** Whether the request says its body is a urlencoded form and declares a length of at most `FORM_MAX_BYTES`. */
  private sentAsSmallForm(): boolean {
    const kind = this.request.headers?.['content-type'];
    const length = this.request.headers?.['content-length'];
    return (
      typeof kind === 'string' &&
      kind.split(';')[0].trim().toLowerCase() === 'application/x-www-form-urlencoded' &&
      typeof length === 'string' &&
      /^\d{1,6}$/.test(length) &&
      Number(length) <= ProviderSignIn.FORM_MAX_BYTES
    );
  }

  /** Whether the product has any company on here. It reads nothing of the request. */
  private async anyCompanyOn(): Promise<boolean> {
    return (await this.methods.providerKeys()).length > 0;
  }

  /** Count this request against the client; resolves to whether it is over the window, with its line written. */
  private async throttled(): Promise<boolean> {
    if (!(await signInThrottle.admit(this.ip()))) {
      return false;
    }

    this.logger.warn({ message: 'Sign-in throttled', obj: { ip: this.ip(), window: 'client' } });
    return true;
  }

  /** One line for a try that opened no session. */
  private refused(reason: ProviderSignInRefusal, about: RefusedTry = {}): void {
    this.logger.info({ message: 'Sign-in refused', obj: this.lineOf(reason, about) });
  }

  /** One error line for a failure of the door's own: what a refusal's line carries, and nothing of what was raised. */
  private failed(reason: ProviderSignInRefusal, about: RefusedTry = {}): void {
    this.logger.error({ message: 'Sign-in failed', obj: this.lineOf(reason, about) });
  }

  /** What a line of this door carries: the account by its digest, the client, the company's key, the reason. */
  private lineOf(reason: ProviderSignInRefusal, about: RefusedTry) {
    return {
      ...(about.account ? { account: this.digests.account(about.account.email) } : {}),
      ip: this.ip(),
      ...(about.provider ? { provider: about.provider } : {}),
      ...(about.companyError ? { companyError: about.companyError } : {}),
      reason,
    };
  }

  /** The client, as the door's window and its lines know it: the coarse IP hash. */
  private ip(): string {
    if (this.coarseIp === undefined) {
      this.coarseIp = this.digests.coarseIp(new ClientAddress().of(this.request));
    }
    return this.coarseIp;
  }

  /**
   * THE ONE MEMBER every cookie of this door is set and cleared through: `carried` sets the cookie
   * `name` on `path` with that value, for as long as is left until `expiresAt`; without it the
   * cookie on that path is cleared. The attributes are the same on a set and on a clear, or the
   * clear does not match.
   */
  private cookie(name: string, path: string, carried?: { value: string; expiresAt: Moment }): void {
    const standing = { httpOnly: true, secure: !process.env.DEVELOPMENT, sameSite: 'strict' as const, path };
    if (!carried) {
      this.response.clearCookie(name, standing);
      return;
    }

    this.response.cookie(name, carried.value, {
      ...standing,
      maxAge: Math.max(0, carried.expiresAt.diff(moment())),
    });
  }

  /**
   * The page a try returns to, as its row keeps it: the handed landing in the return rule's
   * resolved form, where it is a text of at most `LANDING_MAX_LENGTH` characters, the rule reads
   * it as a path of this site, and that path is a page that finishes a sign-in. The log-in page
   * for anything else. What the landing's fragment names is not judged here: the page judges it
   * when it reads it.
   */
  private static landingOf(handed: unknown): string {
    if (typeof handed !== 'string' || handed.length > ProviderSignIn.LANDING_MAX_LENGTH) {
      return ProviderSignIn.LOG_IN_PAGE;
    }

    const resolved = ReturnPath.of(handed);
    if (resolved === undefined || resolved.length > ProviderSignIn.LANDING_MAX_LENGTH) {
      return ProviderSignIn.LOG_IN_PAGE;
    }

    const path = resolved.split(/[?#]/, 1)[0];
    return ProviderSignIn.RETURN_PAGES.includes(path) ? resolved : ProviderSignIn.LOG_IN_PAGE;
  }

  /** `landing` with the mark of a return added to its query, and nothing else of it changed. */
  private static marked(landing: string): string {
    const fragmentAt = landing.indexOf('#');
    const address = fragmentAt === -1 ? landing : landing.slice(0, fragmentAt);
    const fragment = fragmentAt === -1 ? '' : landing.slice(fragmentAt);
    return `${address}${address.includes('?') ? '&' : '?'}${PROVIDER_RETURN_MARK}${fragment}`;
  }

  /**
   * The description of the company a sign-in here is made with: the company's own, at the
   * addresses the product handed for it where it handed any.
   */
  private static descriptionOf(here: SignInProviderHere): SignInProvider {
    const description = ProviderSignIn.DESCRIPTIONS[here.key];
    return here.addresses ? description.at(here.addresses) : description;
  }

  /** The one address a company returns a person to: this site's own address, with the callback's path. */
  private static returnAddressOf(here: SignInProviderHere): string {
    return `${here.siteOrigin}${routes.providerCallback.path}`;
  }

  /** What a claimed try's row kept of its answer, read back; a row that kept nothing ended without finishing. */
  private static keptIn(kept: object | undefined): KeptOfAnAnswer {
    const { proved, ending } = (kept ?? {}) as { proved?: Partial<ProvenIdentity> | null; ending?: unknown };
    if (
      typeof proved === 'object' &&
      proved !== null &&
      typeof proved.personKey === 'string' &&
      proved.personKey.length > 0
    ) {
      return {
        proved: {
          personKey: proved.personKey,
          ...(typeof proved.email === 'string' && proved.email ? { email: proved.email } : {}),
          emailProven: proved.emailProven === true,
        },
      };
    }

    return { ending: ending === 'cancelled' ? 'cancelled' : 'did-not-finish' };
  }

  /** The reason a line carries for an ending the joining rules gave. */
  private static reasonOf(ending: AccountLinkingEnding): ProviderSignInRefusal {
    switch (ending) {
      case 'no-email':
        return ProviderSignIn.REFUSALS.noEmail;
      case 'email-not-proven':
        return ProviderSignIn.REFUSALS.emailNotProven;
      case 'no-account':
        return ProviderSignIn.REFUSALS.noAccount;
      default:
        return ProviderSignIn.REFUSALS.notJoined;
    }
  }

  /** A field's value when it is a text of at most `maxLength` characters and not empty; undefined for anything else. */
  private static text(value: unknown, maxLength: number): string | undefined {
    return typeof value === 'string' && value.length > 0 && value.length <= maxLength ? value : undefined;
  }
}
