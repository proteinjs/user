import moment from 'moment';
import { getDbAsSystem } from '@proteinjs/db';
import { Logger } from '@proteinjs/logger';
import { PasskeyLoginBegun, PasskeyLoginEnding, PasskeyLoginFinished, User, routes, tables } from '@proteinjs/user';
import { ClientAddress } from '../../throttle/ClientAddress';
import { RequestDigests } from '../../throttle/RequestDigests';
import { SignInThrottle, signInThrottle } from '../../throttle/SignInThrottle';
import { SignInMethods } from '../EnabledSignInMethods';
import { JsonBody } from '../JsonBody';
import { SignInCompletion, UNABLE_TO_LOG_IN } from '../SignInCompletion';
import { AuthChallenges } from './AuthChallenges';
import { UserPasskeys } from './UserPasskeys';
import { WebAuthnVerifier } from './WebAuthnVerifier';

/**
 * A LOG-IN BY A PASSKEY ALONE, WITH NOTHING TYPED: one request at `POST /user/passkey-login`.
 * One path, two bodies:
 * 1. an empty body BEGINS. It is answered `{ options }`: what the device's sheet takes to assert a
 *    passkey. The options name no passkey, so the device offers the ones it holds for this site.
 *    The step that remembers the options' challenge is a row of the challenge table
 *    (`AuthChallenges`), and its token is set as a cookie: the answer's body carries no token.
 * 2. `{ passkey }` FINISHES: the sheet's answer. The step the cookie names is claimed (once,
 *    inside its five minutes); the account is the one the answer itself names
 *    (`WebAuthnVerifier.accountIdOf`); the answer is checked by the passkey rows' owner as every
 *    assertion is (`UserPasskeys.asserted`: the passkey read by that account AND the credential
 *    id, verified against the declared relying party with user verification required, its use
 *    recorded); and the one end of every sign-in decides (`SignInCompletion.signIn`). It is
 *    answered `{}` once the session is open, `{ ending }` (a name from `PASSKEY_LOGIN_ENDINGS`,
 *    which the page puts into words) or `{ error }` (the log-in's own sentence).
 *
 * WHERE PASSKEYS ARE NOT ON FOR EVERY ACCOUNT (`SignInMethods`: the product's registered answer)
 * the path answers 404 to both bodies, as a path that does not exist.
 *
 * BOTH BODIES ARE READ AS JSON AND AS NOTHING ELSE (`JsonBody`), as the log-in route reads its own
 * and as a page posts them. A body that says it is anything else is answered 415 in the log-in's
 * own sentence before anything of it is read: no try is counted, no step is made or claimed, and
 * the step's cookie is neither set nor cleared.
 *
 * Both bodies are counted against the client by the log-in's own windows (`SignInThrottle`), and a
 * try over the window is told the log-in's own words. A session that opens forgives its try
 * (`SignInCompletion`). Every refusal is one "Sign-in refused" line carrying the coarse IP hash
 * and, once the answer has verified, the account's digest (`RequestDigests`) — never an address.
 *
 * THE COOKIE carries the step's token and nothing else: HttpOnly; Secure outside development (the
 * session cookie's own rule); SameSite=Strict; scoped to this route's path; cleared when its step
 * is answered.
 */
export class PasskeyLogin {
  /** The cookie that carries the step's token. */
  static readonly COOKIE = 'passkey_login_step';
  /** What the step's challenge is made for: a challenge made for anything else is not this log-in's. */
  private static readonly PURPOSE = 'passkey-login';

  private readonly logger = new Logger({ name: 'passkeyLogin' });
  private readonly digests = new RequestDigests();
  private readonly challenges = new AuthChallenges();
  private readonly passkeys = new UserPasskeys();
  private readonly ip: string;

  constructor(
    private readonly request: any,
    private readonly response: any
  ) {
    this.ip = this.digests.coarseIp(new ClientAddress().of(request));
  }

  async answer(): Promise<void> {
    if (!(await new SignInMethods().passkeysForEveryone())) {
      this.response.status(404).send();
      return;
    }

    // The log-in route's first question, asked before anything of the body is read, a try is
    // counted, a step is made or the step's cookie is touched.
    if (!JsonBody.sentBy(this.request)) {
      this.refused(JsonBody.REFUSAL);
      this.response.status(JsonBody.REFUSAL_STATUS).send({ error: UNABLE_TO_LOG_IN });
      return;
    }

    const body = this.request.body;
    if (typeof body === 'object' && body !== null && 'passkey' in body) {
      this.response.send(await this.finish(body.passkey));
      return;
    }

    this.response.send(await this.begin());
  }

  /** Body 1: begin. The options for the device's sheet, and the step's cookie. */
  private async begin(): Promise<PasskeyLoginBegun> {
    if (await this.throttled()) {
      return { error: SignInThrottle.ANSWER };
    }

    const options = await WebAuthnVerifier.forDeclaredRelyingParty().authenticationOptions([]);
    const step = await this.challenges.mintAnonymous('webauthn_login', PasskeyLogin.PURPOSE, options.challenge);
    this.response.cookie(PasskeyLogin.COOKIE, step.token, {
      ...this.cookieOptions(),
      maxAge: Math.max(0, step.expiresAt.diff(moment())),
    });
    return { options };
  }

  /** Body 2: finish. `assertion` is the sheet's answer as the page posted it. */
  private async finish(assertion: unknown): Promise<PasskeyLoginFinished> {
    // One answer a step: the cookie goes with the request that presents it, whatever follows.
    const presented = this.request.cookies?.[PasskeyLogin.COOKIE];
    this.response.clearCookie(PasskeyLogin.COOKIE, this.cookieOptions());
    if (await this.throttled()) {
      return { error: SignInThrottle.ANSWER };
    }

    const challenge = await this.challenges.claimAnonymous(presented, 'webauthn_login', PasskeyLogin.PURPOSE);
    if (!challenge) {
      return this.ended('did-not-finish', 'the passkey log-in has no open step');
    }

    const accountId = WebAuthnVerifier.accountIdOf(assertion);
    if (!accountId) {
      return this.ended('unknown-passkey', 'the response names no account');
    }
    const asserted = await this.passkeys.asserted(accountId, assertion, challenge);
    if ('refused' in asserted) {
      return this.ended('unknown-passkey', asserted.refused);
    }
    const account = await getDbAsSystem().get(tables.User, { id: accountId });
    if (!account) {
      return this.ended('unknown-passkey', 'the account the passkey names is gone');
    }

    // The answer verified with the person verified, so the end is handed the record of this
    // passkey, in the form the step after a password writes it: an account that must use a passkey
    // is logged in by it.
    const refusal = await new SignInCompletion().signIn(this.request, account, {
      method: 'passkey',
      passkeyId: asserted.passkey.id,
      at: moment().toISOString(),
    });
    if (!refusal) {
      return {};
    }
    if ('error' in refusal) {
      this.refused(refusal.error, account);
      return { error: refusal.error };
    }
    return this.ended('unknown-passkey', 'a machine account is not logged in by a passkey', account);
  }

  /** Count this try against the client; resolves to whether it is over the window, with its line written. */
  private async throttled(): Promise<boolean> {
    if (!(await signInThrottle.admit(this.ip))) {
      return false;
    }

    this.logger.warn({ message: 'Sign-in throttled', obj: { ip: this.ip, window: 'client' } });
    return true;
  }

  /** A try that ends by name: its line, and the answer. */
  private ended(ending: PasskeyLoginEnding, reason: string, account?: User): PasskeyLoginFinished {
    this.refused(reason, account);
    return { ending };
  }

  /** One line for a try that opened no session: the account by digest when the answer verified, the client, the reason. */
  private refused(reason: string, account?: User): void {
    const named = account ? { account: this.digests.account(account.email) } : {};
    this.logger.info({ message: 'Sign-in refused', obj: { ...named, ip: this.ip, reason } });
  }

  /** The cookie's standing attributes — the same on the set and on the clear, or the clear does not match. */
  private cookieOptions() {
    return {
      httpOnly: true,
      secure: !process.env.DEVELOPMENT,
      sameSite: 'strict' as const,
      path: routes.passkeyLogin.path,
    };
  }
}
