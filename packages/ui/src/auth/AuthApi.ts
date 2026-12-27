import {
  KEPT_FOR_LOG_IN_SHOWN_HEADER,
  PASSKEY_LOGIN_ENDINGS,
  PROVIDER_SIGN_IN_ENDINGS,
  PasskeyAssertion,
  PasskeyCreationOptions,
  PasskeyLoginEnding,
  PasskeyRegistration,
  PasskeyRequestOptions,
  ProviderConfirmedAct,
  ProviderSheetAsk,
  ProviderSignInEnding,
  SIGN_IN_PROVIDER_KEYS,
  SignInProviderKey,
  SignupAnswer,
  UserSignup,
  VERIFY_EMAIL_KEPT,
  VerifyEmailAnswer,
  routes,
} from '@proteinjs/user';

/**
 * What the confirm route answered a page, in the route's own shape (`VerifyEmailAnswer`: its state
 * and, with a confirmation, where the sign-in returns to where the server kept a place for the
 * account), or the state `nothingKept`: the page asked with no token, for the link the route keeps
 * for this browser, and the route keeps none (its ten minutes passed, or the browser carried
 * nothing). `nothingKept` is this package's own word: it is not on the wire.
 */
export type ConfirmEmailAnswer = VerifyEmailAnswer | { state: 'nothingKept' };

/**
 * The passkey step the sign-in door answers IN PLACE OF a session, for an account that must use
 * one: `passkey` — the account has a passkey, and one of them answers `options`; `addPasskey` —
 * it has none yet, and `options` creates its first.
 */
export type SignInSecondStep =
  | { kind: 'passkey'; options: PasskeyRequestOptions }
  | { kind: 'addPasskey'; options: PasskeyCreationOptions };

/**
 * How an answer to the passkey step ended, as the door said it:
 * - `done` — the session is open;
 * - `again` — refused, with a new step to answer (`secondStep`) and the door's line for the person;
 * - `restart` — the step is over, with the door's line: back to the password.
 */
export type SignInSecondStepAnswer =
  | { status: 'done' }
  | { status: 'again'; line: string; secondStep: SignInSecondStep }
  | { status: 'restart'; line: string };

/**
 * What the door of a log-in by a passkey alone answered a begin: the options the device's sheet takes,
 * or none, with the door's own sentence when its answer carries one.
 */
export type PasskeyLoginBegin = { options: PasskeyRequestOptions } | { options?: undefined; line?: string };

/**
 * What that door answered the device's answer:
 * - `open`: the session is open;
 * - `ended`: no session, and an ending by its name, from the door's own closed list;
 * - `neither`: anything else, with the door's own sentence when the answer carries one.
 */
export type PasskeyLoginFinish =
  | { status: 'open' }
  | { status: 'ended'; ending: PasskeyLoginEnding }
  | { status: 'neither'; line?: string };

/**
 * What the door of a sign-in with a company answered a start:
 * - `go`: the company's own page for this sign-in, by the address the door answered: the browser
 *   goes there;
 * - `signedIn`: the door's own empty answer, which a browser that is already signed in gets: no
 *   sign-in began, and the page loads its landing;
 * - `neither`: anything else, with the door's own sentence when the answer carries one.
 */
export type ProviderSignInBegin =
  | { status: 'go'; address: string }
  | { status: 'signedIn' }
  | { status: 'neither'; line?: string };

/**
 * What that door answered a start that asked for a sheet of the device's own:
 * - `sheet`: what the sheet is asked with, as the door answered it (`ProviderSheetAsk`): the
 *   product's own app raises the sheet with it, and the browser goes nowhere;
 * - `signedIn`: the door's own empty answer, as a start is answered it;
 * - `neither`: anything else, with the door's own sentence when the answer carries one.
 */
export type ProviderSheetBegin =
  | { status: 'sheet'; ask: ProviderSheetAsk }
  | { status: 'signedIn' }
  | { status: 'neither'; line?: string };

/**
 * What that door answered a finish, once the company has sent the browser back:
 * - `open`: the session is open;
 * - `ended`: no session, and an ending by its name, from the door's own closed list; with the
 *   company's key where the answer names one the library knows, with the email address the
 *   company shared where the answer carries one as text, and with the address a mail went to
 *   (`sentTo`) where the answer carries one as text;
 * - `confirmed`: the sign-in was to confirm an act of the signed-in person, and earned its
 *   confirmation: the one value the page hands on with the act, and the company's key;
 * - `neither`: anything else, with the door's own sentence when the answer carries one.
 */
export type ProviderSignInFinish =
  | { status: 'open' }
  | {
      status: 'ended';
      ending: ProviderSignInEnding;
      provider?: SignInProviderKey;
      sharedEmail?: string;
      sentTo?: string;
    }
  | { status: 'confirmed'; provider: SignInProviderKey; confirmation: string }
  | { status: 'neither'; line?: string };

/**
 * What that door answered the making of an account, where a finish ended on the name that says one
 * may be made: what a finish is answered, read the same way, and never a confirmation.
 */
export type ProviderAccountCreation = Exclude<ProviderSignInFinish, { status: 'confirmed' }>;

/**
 * What that door answered what a sheet of the device's own answered: what a finish is answered,
 * read the same way, and never a confirmation.
 */
export type ProviderSheetAnswered = Exclude<ProviderSignInFinish, { status: 'confirmed' }>;

/**
 * What one answer of a sign-in door says, as its one reader reads it (`AuthApi.doorSays`):
 * - `open` — the session is open;
 * - `step` — a passkey step the page can run, with the door's line when one came beside it;
 * - `neither` — anything else, with the door's line when the answer carries one, and the answer
 *   itself (`answered`) when it is a 200 whose body is a plain object: its asker reads there what it
 *   knows of its own door (the options a begin answers, a company's address, what a sheet is asked
 *   with, an ending's name).
 */
type SignInDoorAnswer =
  | { says: 'open' }
  | { says: 'step'; secondStep: SignInSecondStep; line?: string }
  | { says: 'neither'; line?: string; answered?: Record<string, unknown> };

/**
 * What a sign-up form without an invite sends for the product's check: its hidden field (`website`, which no
 * person sees or reaches) and the product's timing token when the product gives one.
 */
export type SignupCheckFields = { website: string; formToken?: string };

/**
 * The auth flows' server calls, in one place so the pages hold presentation only.
 * Methods resolve on success and throw an `Error` whose message is user-readable: the door's own
 * line when its answer carries one (`{ error }`, whatever the status — a refusal of the new
 * password by the server's rules, a reset token no longer live), the generic words only when it
 * carries none.
 */
export class AuthApi {
  /**
   * What a 429 on the sign-in, sign-up and reset doors reads as — the words the doors' own throttles
   * answer (@proteinjs/user-server `SignInThrottle.ANSWER`). A 429 there is a per-address limit in
   * front of the server (a load balancer's rate-based ban): it carries no body the form can read, and
   * over HTTP/2 no status text either, so it is named here rather than passed through.
   */
  static readonly TOO_MANY_ATTEMPTS = 'Too many attempts. Try again in a few minutes.';

  /**
   * What a sign-in reads as when the door's answer says neither that the session is open nor what
   * to do next, and carries no line of its own — whatever its status: a 200 in no shape the door
   * sends, a proxy's page for a 502. The door's own words for a sign-in that failed through nothing
   * the person did (@proteinjs/user-server `routes/login`); a status text is never shown (over
   * HTTP/2 there is none).
   */
  static readonly LOGIN_FAILED = 'Unable to log in right now. Please try again.';

  /**
   * What an answer to the passkey step reads as when the door sent no line of its own — a step
   * that failed on the server is answered by no JSON at all. The step is over either way.
   */
  static readonly STEP_OVER = 'That didn’t work. Log in again.';

  /** Whether `error` is the limit's refusal ({@link TOO_MANY_ATTEMPTS}) — a page that shows no form line asks this. */
  static isTooManyAttempts(error: unknown): boolean {
    return error instanceof Error && error.message === AuthApi.TOO_MANY_ATTEMPTS;
  }

  /**
   * Signs up AND establishes the session in the same request (auto-login): on resolve the
   * caller navigates straight into the app — no bounce through the login form. Invited users
   * pass the invite `token` and no email (the invite carries it). A sign-up without an invite also
   * carries what its form holds for the product's check (`SignupCheckFields`).
   *
   * Resolves with the door's answer (`SignupAnswer`): the address the mail went to where the door names
   * one as text, and nothing else of the body.
   */
  async signup(user: UserSignup, inviteToken?: string, checkFields?: SignupCheckFields): Promise<SignupAnswer> {
    const response = await this.send(routes.signup.path, {
      method: routes.signup.method,
      body: JSON.stringify({ ...user, token: inviteToken, ...checkFields }),
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json' },
    });
    if (response.status != 200) {
      throw new Error(await this.reason(response, `Failed to sign up, error: ${response.statusText}`));
    }

    const body = await response.json();
    if (body.error) {
      throw new Error(body.error);
    }
    return typeof body?.sentTo === 'string' && body.sentTo.length > 0 ? { sentTo: body.sentTo } : {};
  }

  /**
   * The password step. Resolves with nothing when the session is open, and with the passkey step
   * when the door answers one in its place — no session exists then, and the page runs the step
   * (`answerPasskey`, `answerAddPasskey`).
   *
   * The door's answer is read by the one reader both steps share (`doorSays`), closed: an answer
   * that is neither is a sign-in that failed, and throws — the door's own line when the answer
   * carries one, else {@link LOGIN_FAILED}, whatever the status. Never the words of an exception
   * met while reading it, and never a status text.
   *
   * `keptForLogInShown` says that the page showed, as this log-in was made, what a sign-in at a
   * company kept for it: this one request then carries the header that says so (`post`).
   */
  async login(email: string, password: string, keptForLogInShown = false): Promise<SignInSecondStep | undefined> {
    const response = await this.post({ email, password }, { keptForLogInShown });
    const answer = await this.doorSays(response);
    if (answer.says === 'open') {
      return undefined;
    }
    if (answer.says === 'step') {
      return answer.secondStep;
    }

    throw new Error(answer.line ?? AuthApi.LOGIN_FAILED);
  }

  /**
   * Answer the passkey step with the assertion the device's sheet gave. `signal` cancels the
   * request when it is aborted (see `answerSecondStep`).
   */
  async answerPasskey(assertion: PasskeyAssertion, signal?: AbortSignal): Promise<SignInSecondStepAnswer> {
    return await this.answerSecondStep({ passkey: assertion }, signal);
  }

  /**
   * Answer the add step with the registration of the account's first passkey. `signal` cancels
   * the request when it is aborted (see `answerSecondStep`).
   */
  async answerAddPasskey(registration: PasskeyRegistration, signal?: AbortSignal): Promise<SignInSecondStepAnswer> {
    return await this.answerSecondStep({ addPasskey: registration }, signal);
  }

  /**
   * Begin a log-in by a passkey alone, from a person's tap: asks that log-in's own door for the options
   * the device's sheet takes. Its body is an empty object, sent as JSON as every body of a sign-in
   * door is. Resolves with the options only where the answer carries them as an object, and else with
   * the door's own sentence when it sent one. A begin's answer is never an open session, whatever it
   * holds.
   */
  async beginPasskeyLogin(): Promise<PasskeyLoginBegin> {
    const answer = await this.doorSays(await this.post({}, { door: routes.passkeyLogin }));
    const options = answer.says === 'neither' ? this.plainObjectOf(answer.answered?.options) : undefined;
    if (options) {
      return { options: options as unknown as PasskeyRequestOptions };
    }

    return { line: answer.says === 'open' ? undefined : answer.line };
  }

  /**
   * Finish a log-in by a passkey alone: hands that door what the device's sheet answered, under its
   * name. The session is open on the door's own empty answer and on nothing else; a name of the door's
   * own closed list (`PASSKEY_LOGIN_ENDINGS`) is that ending; and everything else is neither, with the
   * door's own sentence when it sent one.
   *
   * `keptForLogInShown` is as the password step's (`login`): the finish is the request that logs the
   * person in, so it alone carries the header, and the begin never does.
   */
  async finishPasskeyLogin(passkey: PasskeyAssertion, keptForLogInShown = false): Promise<PasskeyLoginFinish> {
    const answer = await this.doorSays(await this.post({ passkey }, { door: routes.passkeyLogin, keptForLogInShown }));
    if (answer.says === 'open') {
      return { status: 'open' };
    }

    const ending = answer.says === 'neither' ? this.endingOf(answer.answered, PASSKEY_LOGIN_ENDINGS) : undefined;
    return ending ? { status: 'ended', ending } : { status: 'neither', line: answer.line };
  }

  /**
   * Begin a sign-in with a company, from a person's tap: asks that sign-in's door for the company's
   * own page. The body is the company's key and the landing, which is the address of the page the
   * person is on, and nothing else. Resolves with the address only where the answer carries one as
   * text, as the door answered it; on the door's own empty answer, which a browser that is already
   * signed in gets, no sign-in began; and everything else is neither, with the door's own sentence
   * when it sent one.
   *
   * With `act`, the sign-in is to confirm that act of the signed-in person, and the body carries
   * it as a third member. With none the body is the two members alone.
   *
   * With `returnsToApp`, the page runs inside the product's own app, which opens the company's
   * address in a window of the system's own: the body carries one more member, `app`, which says
   * that the sign-in returns to that app. The address the door answers is then that window's to
   * open, and the browser does not go there.
   */
  async beginProviderSignIn(
    provider: SignInProviderKey,
    landing: string,
    act?: ProviderConfirmedAct,
    returnsToApp = false
  ): Promise<ProviderSignInBegin> {
    const body = { provider, landing, ...(act ? { act } : {}), ...(returnsToApp ? { app: true } : {}) };
    const answer = await this.doorSays(await this.post(body, { door: routes.providerSignIn }));
    if (answer.says === 'open') {
      return { status: 'signedIn' };
    }

    const address = answer.says === 'neither' ? this.textOf(answer.answered?.address) : undefined;
    return address ? { status: 'go', address } : { status: 'neither', line: answer.line };
  }

  /**
   * Begin a sign-in with a company through a sheet of the device's own, from a person's tap: the
   * start, with one more member, `sheet`, which asks for what the sheet is asked with in place of
   * the company's address. Resolves with that only where the answer carries it as an object whose
   * nonce is text, with the client's id where the answer carries one as text, and with nothing else
   * of it; on the door's own empty answer no sign-in began; and everything else is neither, with
   * the door's own sentence when it sent one. An address is neither here, and so is the answer of
   * a door that hands no sheet for the company.
   */
  async beginProviderSheet(provider: SignInProviderKey, landing: string): Promise<ProviderSheetBegin> {
    const body = { provider, landing, sheet: true };
    const answer = await this.doorSays(await this.post(body, { door: routes.providerSignIn }));
    if (answer.says === 'open') {
      return { status: 'signedIn' };
    }

    const ask = answer.says === 'neither' ? this.sheetAskOf(answer.answered?.sheet) : undefined;
    return ask ? { status: 'sheet', ask } : { status: 'neither', line: answer.line };
  }

  /**
   * Finish a sign-in with a company, once the company has sent the browser back to the page: an
   * empty object, sent as JSON to that sign-in's door, which reads what it needs from cookies of its
   * own. The session is open on the door's own empty answer and on nothing else; a name of the door's
   * own closed list (`PROVIDER_SIGN_IN_ENDINGS`) is that ending; the door's own answer of a
   * confirmation is that confirmation; and everything else is neither, with the door's own sentence
   * when it sent one.
   *
   * With `handed`, the company sent a window of the system's own back to the product's own app, in
   * place of the browser to the page: the body carries that one member, which is the value the app
   * took from that window's own result, as the app handed it to the page. The door reads the rest
   * from the same cookie of its own, and its answer is read the same way.
   *
   * An ending is handed on with the company's key only where the answer names a company the library
   * knows, and with the email address the company shared, and the address a mail went to, each only
   * where the answer carries one as text: anything else under any of the three names is nothing.
   *
   * A confirmation is read only from the door's own answer of one (`confirmationOf`): the value as
   * text, the key of a company the library knows, and nothing beside the two.
   */
  async finishProviderSignIn(handed?: string): Promise<ProviderSignInFinish> {
    const body = handed === undefined ? {} : { handed };
    const answer = await this.doorSays(await this.post(body, { door: routes.providerSignIn }));
    if (answer.says === 'open') {
      return { status: 'open' };
    }

    const answered = answer.says === 'neither' ? answer.answered : undefined;
    return this.endedOf(answered) ?? this.confirmationOf(answered) ?? { status: 'neither', line: answer.line };
  }

  /**
   * Make the account a finish said may be made, from a person's tap: one member that says an account
   * is to be made, and nothing else, sent as JSON to that sign-in's door, which reads what it needs
   * from cookies of its own. It is answered as a finish is and read as one, by the class's one
   * reader: the session is open on the door's own empty answer and on nothing else; a name of the
   * door's own closed list is that ending, with the company's key and the shared email address as a
   * finish hands them on; and everything else is neither, with the door's own sentence when it sent
   * one. No answer to it is a confirmation.
   */
  async createAccountByProviderSignIn(): Promise<ProviderAccountCreation> {
    return await this.answeredAsAFinish({ create: true });
  }

  /**
   * Hand the door what a sheet of the device's own answered, for a sign-in that began through one
   * (`beginProviderSheet`): the sheet's signed answer, as text, and the two parts of the person's
   * name where the device gave them, each only where it is text. Nothing else is sent, and a name
   * with neither part is not sent at all. The door reads the sign-in from a cookie of its own. It
   * is answered as a finish is and read as one, by the class's one reader, as the making of an
   * account is. No answer to it is a confirmation.
   */
  async answerProviderSheet(
    signedAnswer: string,
    name?: { first?: string; last?: string }
  ): Promise<ProviderSheetAnswered> {
    const given = this.nameOf(name);
    return await this.answeredAsAFinish({ sheetAnswer: signedAnswer, ...(given ? { name: given } : {}) });
  }

  /**
   * Resolves with the door's answer — the one sentence it gives for every address, with an
   * account or without — for the page to show as it is.
   */
  async initiatePasswordReset(email: string): Promise<string> {
    const response = await this.send(routes.initiatePasswordReset.path, {
      method: routes.initiatePasswordReset.method,
      body: JSON.stringify({ email }),
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json' },
    });
    if (response.status != 200) {
      throw new Error(`Failed to send the reset email. Please try again.`);
    }

    const body = await response.json();
    if (body.error) {
      throw new Error(`Failed to send the reset email. Please try again.`);
    }

    return body.message;
  }

  /**
   * A valid token resolves with the account email the reset is for — the page renders it as
   * the read-only `autocomplete="username"` field so password managers can associate the
   * updated password with the stored credential. A check the limit refused throws
   * {@link TOO_MANY_ATTEMPTS}: the link was not judged, so it is no verdict on the link.
   */
  async validateResetToken(token: string): Promise<{ valid: true; email: string } | { valid: false; message: string }> {
    const response = await this.send(`${routes.validateResetToken.path}?token=${token}`, {
      method: routes.validateResetToken.method,
    });
    const body = await response.json();
    if (!body.isValid) {
      return { valid: false, message: body.message || 'Invalid or expired token' };
    }

    return { valid: true, email: body.email };
  }

  /**
   * Resolves on a reset; throws the door's own line otherwise — the route answers every refusal as
   * a 400 `{ error }` (a password the server's rules refuse, a link no longer live), and that line
   * is what the person needs to act on.
   */
  async executePasswordReset(token: string, newPassword: string): Promise<void> {
    const response = await this.send(routes.executePasswordReset.path, {
      method: routes.executePasswordReset.method,
      body: JSON.stringify({ token, newPassword }),
      headers: { 'Content-Type': 'application/json' },
    });
    if (response.status !== 200) {
      throw new Error(await this.reason(response, 'Failed to reset password'));
    }
  }

  /**
   * Asks the route to confirm the address from the token a mailed link carried, and resolves with what
   * it answered (`VerifyEmailAnswer`, the one shape the route writes) for the page to follow: the
   * state, and with a confirmation the place the sign-in returns to, where the route answered one.
   * The place is handed on as it came: the page judges it before it goes there (`ReturnTo.answered`).
   * With no token, it asks for the link the route keeps for this browser (a link that was opened
   * where a log-in came first): the request carries one member that says so and nothing of the
   * link, and the route's refusal of it means that nothing is kept (`nothingKept`).
   */
  async confirmEmail(token?: string): Promise<ConfirmEmailAnswer> {
    const asked = token ? `token=${encodeURIComponent(token)}` : `${VERIFY_EMAIL_KEPT}=1`;
    const response = await this.send(`${routes.verifyEmail.path}?${asked}`, {
      method: routes.verifyEmail.method,
    });
    if (!token && response.status === 400) {
      return { state: 'nothingKept' };
    }
    const answer: VerifyEmailAnswer = await response.json();
    return answer;
  }

  /** Ends the session. The caller decides where the person goes next. */
  async logout(): Promise<void> {
    const response = await this.send(routes.logout.path, {
      method: routes.logout.method,
      redirect: 'follow',
      headers: {
        'Content-Type': 'application/json',
      },
    });
    if (response.status != 200) {
      throw new Error(`Failed to log out`);
    }
  }

  /**
   * One answer to the passkey step, posted to the sign-in door itself — the step's cookie rides
   * the request and names its challenge; the body carries no address. The door answers one of
   * three shapes on a 200: `{}`, `{ error, secondStep }` or `{ error, restart: true }`.
   *
   * It is read by the one reader both steps share (`doorSays`), closed. The session is open
   * (`done`) on the door's own empty answer and on nothing else; an answer that carries a step the
   * page can run is that step (`again`); and everything else is the end of the step (`restart`) —
   * the door's restart, a line with nothing beside it, a 200 in no shape the door sends (nothing,
   * a list, a step of a kind this page cannot run), the limit in front of the door, a step that
   * failed on the server (answered by no JSON), a proxy's page. A request that never got an answer
   * at all (no network) is not an answer: it throws, as every other call here does, and the page
   * says so.
   *
   * `signal` is the request's own (the fetch's): aborting it cancels a request still out, which
   * then rejects as one that never got an answer does. The page aborts it when the person leaves
   * the step, so the browser drops an answer it has not received: a session opened for the account
   * they walked away from never reaches it (its cookie is not set). It does not stop the door — a
   * request the door has received is worked to its end, the session's row written — and it cannot
   * take back an answer the browser has already received.
   */
  private async answerSecondStep(body: object, signal?: AbortSignal): Promise<SignInSecondStepAnswer> {
    let response: Response;
    try {
      response = await this.post(body, { signal });
    } catch (error: unknown) {
      if (AuthApi.isTooManyAttempts(error)) {
        return { status: 'restart', line: AuthApi.TOO_MANY_ATTEMPTS };
      }
      throw error;
    }

    const answer = await this.doorSays(response);
    if (answer.says === 'open') {
      return { status: 'done' };
    }
    if (answer.says === 'step') {
      return { status: 'again', line: answer.line ?? AuthApi.STEP_OVER, secondStep: answer.secondStep };
    }

    return { status: 'restart', line: answer.line ?? AuthApi.STEP_OVER };
  }

  /**
   * One body at the door of a sign-in with a company that is answered as a finish is, and never a
   * confirmation: the making of an account, and what a sheet of the device's own answered. The
   * session is open on the door's own empty answer and on nothing else; a name of the door's own
   * closed list is that ending, as a finish hands it on (`endedOf`); and everything else is
   * neither, with the door's own sentence when it sent one.
   */
  private async answeredAsAFinish(body: object): Promise<Exclude<ProviderSignInFinish, { status: 'confirmed' }>> {
    const answer = await this.doorSays(await this.post(body, { door: routes.providerSignIn }));
    if (answer.says === 'open') {
      return { status: 'open' };
    }

    const answered = answer.says === 'neither' ? answer.answered : undefined;
    return this.endedOf(answered) ?? { status: 'neither', line: answer.line };
  }

  /**
   * The ONE reader of what an answer of a sign-in door says — the password step's, the passkey
   * step's, the log-in by a passkey alone and a sign-in with a company alike, so "the session is
   * open" has one meaning in this class.
   * It is read closed: the session is open on a 200 whose body is the door's own empty answer,
   * `{}`, and on nothing else; a 200 that carries a step the page can run is that step; and everything
   * else is neither — an answer that is not a 200, whatever its body; a body that is no JSON (a
   * proxy's page); nothing, a list, text; a step of a kind this page cannot run; an answer with
   * anything else in it. `line` is the door's own sentence when the answer carries one. What an answer
   * with none reads as is its asker's to say, in words of its own: nothing met while reading the answer
   * is thrown from here, so no exception's words reach the person.
   *
   * The body is read here once, so a 200 that is neither and whose body is a plain object is handed
   * on to its asker as it came (`answered`): each asker reads there what it knows of its own door,
   * and none of them reads it as an open session.
   */
  private async doorSays(response: Response): Promise<SignInDoorAnswer> {
    let answer: any;
    try {
      answer = await response.json();
    } catch {
      return { says: 'neither' };
    }
    const line = this.lineOf(answer);
    if (response.status !== 200) {
      return { says: 'neither', line };
    }
    const secondStep = this.secondStepOf(answer);
    if (secondStep) {
      return { says: 'step', secondStep, line };
    }

    return this.isEmptyAnswer(answer)
      ? { says: 'open' }
      : { says: 'neither', line, answered: this.plainObjectOf(answer) };
  }

  /** Whether `answer` is the door's own empty answer, `{}` — the one shape that says the session is open. */
  private isEmptyAnswer(answer: unknown): boolean {
    return typeof answer === 'object' && answer !== null && !Array.isArray(answer) && Object.keys(answer).length === 0;
  }

  /** `value` as a plain object, when it is one: not nothing, not a list, not text. */
  private plainObjectOf(value: unknown): Record<string, unknown> | undefined {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  }

  /**
   * The ending a door's answer names, held to that door's own closed list: a name outside the list
   * is no ending. The one reader of an ending's name, for every door that answers one.
   */
  private endingOf<Ending extends string>(
    answered: Record<string, unknown> | undefined,
    endings: readonly Ending[]
  ): Ending | undefined {
    const named = answered?.ending;
    return endings.find((ending) => ending === named);
  }

  /**
   * The ending an answer of the door of a sign-in with a company names, held to that door's own
   * closed list, as it is handed on: with the company's key only where the answer names a company
   * the library knows, and with the email address the company shared, and the address a mail went
   * to, each only where the answer carries one as text. An answer that names no ending of the list
   * is none.
   */
  private endedOf(
    answered: Record<string, unknown> | undefined
  ): Extract<ProviderSignInFinish, { status: 'ended' }> | undefined {
    const ending = this.endingOf(answered, PROVIDER_SIGN_IN_ENDINGS);
    if (!ending) {
      return undefined;
    }

    const provider = SIGN_IN_PROVIDER_KEYS.find((key) => key === answered?.provider);
    const sharedEmail = this.textOf(answered?.sharedEmail);
    const sentTo = this.textOf(answered?.sentTo);
    return {
      status: 'ended',
      ending,
      ...(provider ? { provider } : {}),
      ...(sharedEmail ? { sharedEmail } : {}),
      ...(sentTo ? { sentTo } : {}),
    };
  }

  /**
   * The confirmation a finish's answer carries, where the answer is the door's own answer of one:
   * exactly two members, the value as text that is not blank and the key of a company the library
   * knows. An answer with either one missing, in another shape, or with anything beside the two,
   * is no confirmation.
   */
  private confirmationOf(
    answered: Record<string, unknown> | undefined
  ): Extract<ProviderSignInFinish, { status: 'confirmed' }> | undefined {
    const confirmation = this.textOf(answered?.confirmation);
    const provider = SIGN_IN_PROVIDER_KEYS.find((key) => key === answered?.provider);
    return answered && confirmation && provider && Object.keys(answered).length === 2
      ? { status: 'confirmed', provider, confirmation }
      : undefined;
  }

  /**
   * What a sheet of the device's own is asked with, as a start's answer carries it: an object whose
   * nonce is text that is not blank, with the client's id where it carries one as text. Anything
   * else is none, and nothing else of it is handed on.
   */
  private sheetAskOf(value: unknown): ProviderSheetAsk | undefined {
    const sheet = this.plainObjectOf(value);
    const nonce = this.textOf(sheet?.nonce);
    const clientId = this.textOf(sheet?.clientId);
    return nonce ? { nonce, ...(clientId ? { clientId } : {}) } : undefined;
  }

  /**
   * The two parts of a person's name as a sheet of the device's own gave them, each only where it
   * is text that is not blank. A name with neither part is none.
   */
  private nameOf(value: unknown): { first?: string; last?: string } | undefined {
    const name = this.plainObjectOf(value);
    const first = this.textOf(name?.first);
    const last = this.textOf(name?.last);
    return first || last ? { ...(first ? { first } : {}), ...(last ? { last } : {}) } : undefined;
  }

  /** The passkey step an answer of the door carries, when it carries one in the step's shape. */
  private secondStepOf(answer: any): SignInSecondStep | undefined {
    const step = answer?.secondStep;
    const known = step?.kind === 'passkey' || step?.kind === 'addPasskey';
    return known && typeof step.options === 'object' && step.options !== null ? step : undefined;
  }

  /**
   * One request at a sign-in door, its body sent as JSON: the log-in's own door unless `asked.door`
   * names another. `asked.signal`, when given, cancels it.
   *
   * With `asked.keptForLogInShown` the request carries the one header of a log-in made where its
   * page showed what a sign-in at a company kept for it (`KEPT_FOR_LOG_IN_SHOWN_HEADER`). The header
   * holds nothing, it is there or it is not, so its value is a fixed one. No other request carries it.
   */
  private async post(
    body: object,
    asked: { signal?: AbortSignal; door?: (typeof routes)[string]; keptForLogInShown?: boolean } = {}
  ): Promise<Response> {
    const door = asked.door ?? routes.login;
    return await this.send(door.path, {
      method: door.method,
      body: JSON.stringify(body),
      redirect: 'follow',
      headers: {
        'Content-Type': 'application/json',
        ...(asked.keptForLogInShown ? { [KEPT_FOR_LOG_IN_SHOWN_HEADER]: '1' } : undefined),
      },
      signal: asked.signal,
    });
  }

  /**
   * Every door's request — the ONE fetch in this class, so no door can skip the limit's read. A 429
   * is a per-address limit in front of the door: said in the throttle's words, before any body is
   * read (the limit's answer is the load balancer's page, never the door's JSON).
   */
  private async send(path: string, init: RequestInit): Promise<Response> {
    const response = await fetch(path, { ...init, credentials: 'same-origin' });
    if (response.status === 429) {
      throw new Error(AuthApi.TOO_MANY_ATTEMPTS);
    }

    return response;
  }

  /**
   * The line a refused request is told: the door's own `error` when the answer's body carries one
   * (a route refuses in user-readable words, on a 400 as on a 200), else `generic` — a body that is
   * no JSON (a proxy's error page) or carries no line.
   */
  private async reason(response: { json(): Promise<any> }, generic: string): Promise<string> {
    try {
      return this.lineOf(await response.json()) ?? generic;
    } catch {
      return generic;
    }
  }

  /** The door's own sentence in an answer's body, when it carries one that is not blank. */
  private lineOf(answer: any): string | undefined {
    return this.textOf(answer?.error);
  }

  /** `value` as text, when it is text that is not blank: not nothing, not a number, not a list, not an object. */
  private textOf(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value : undefined;
  }
}
