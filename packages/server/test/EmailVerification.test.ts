import { createHash } from 'crypto';
import moment from 'moment';

/**
 * Email verification after sign-up — the library half, outcomes only, against the Spanner
 * emulator (rows written, the context the config was handed, the mails sent, the states
 * answered):
 * - a plain sign-up's account works at once; its row stores the verification pair (the token's
 *   digest, an expiry a week out) and the welcome mail's config is handed the link that carries
 *   the token — the digest never rides the mail;
 * - an invited sign-up stores no pair and the config is handed no context: the invite mail proved
 *   the address (the regression guard on the invite road);
 * - `GET /user/verify-email?token=` spends the link once: 'confirmed' with `emailVerified` set
 *   and the pair cleared; the same token again is 'invalid' (cleared is unknown); a lapsed link
 *   is 'expired' with the flag unchanged; an unknown, malformed or missing token is 'invalid';
 *   no answer names an address;
 * - the signed-in account's re-send mints a fresh pair (the earlier link stops working) and sends
 *   one mail; inside the gap it sends nothing and the pair stands; a verified account gets no mail;
 *   each time nothing is sent the answer says why;
 * - where the product asks for the confirmation, what a session whose account waits can still reach of
 *   its own account: the re-send, the question on coming back, and the fact its page carries; and the
 *   link confirms only in the account's own session, ends no session, and sends the welcome once;
 * - a link that was answered log in first is kept by the route for that browser, for the one log-in
 *   that follows: a request with no token that carries the member is answered for it, by the link's
 *   own rule, and every other answer lets it go;
 * - where a sign-in returns to is kept for a waiting session's account, one row beside the account,
 *   and answered once by the request that confirms the address in the account's own session; what
 *   is not a path of this site, what is over the bound and what no waiting session hands keep
 *   nothing, a place that has lapsed is not answered, and a claim that fails still confirms.
 * The mail transport and the config are doubled at the module boundary (SignupRoute.test.ts
 * pattern) — the config double records every context it is handed; the db stays real.
 */

const sendEmail = jest.fn();
/** Every context `getNewUserEmailContent` was handed, in call order — `undefined` when none. */
const newUserContexts: unknown[] = [];

jest.mock('@proteinjs/email-server', () => ({
  EmailSender: jest.fn().mockImplementation(() => ({ sendEmail })),
  getDefaultInviteEmailConfigFactory: () => ({
    getConfig: () => ({ getEmailContent: () => ({ text: 'invite', html: '<p>invite</p>' }) }),
  }),
  getDefaultSignupConfirmationEmailConfigFactory: () => ({
    getConfig: () => ({
      newUserSubject: 'Welcome aboard',
      getNewUserEmailContent: (context?: { verifyEmailLink?: string }) => {
        newUserContexts.push(context);
        const confirm = context?.verifyEmailLink ? ` Confirm: https://app.test/${context.verifyEmailLink}` : '';
        return { text: `welcome${confirm}`, html: '<p>welcome</p>' };
      },
    }),
  }),
}));

import { getDbAsSystem, Reference } from '@proteinjs/db';
import { SourceRepository } from '@proteinjs/reflection';
import { Session } from '@proteinjs/server-api';
import {
  routes,
  SIGN_IN_PAGE_FACTS_SCRIPT_KEY,
  tables,
  uiRoutes,
  User,
  UserAuth,
  UserRepo,
  VERIFY_EMAIL_KEPT,
} from '@proteinjs/user';
import { RequestDigests } from '@proteinjs/util-node';
import { EmailVerificationToken } from '../src/authentication/EmailVerificationToken';
import { AuthChallenges } from '../src/authentication/passkeys/AuthChallenges';
import { userCache } from '../src/authorization/userCache';
import { verifyEmail } from '../src/routes/verifyEmail';
import { SignInPageFactsScript } from '../src/scripts/SignInPageFactsScript';
import { EMAIL_VERIFICATION_RESEND_GAP_MINUTES, Signup } from '../src/services/Signup';
import { DbTraffic } from './DbTraffic';
import { CONFIRMATION_MAIL, productAsksForConfirmation, requestFrom } from './emailConfirmationHarness';
import { LogCapture } from './LogCapture';
import { UserServerTestEnvironment } from './UserServerTestEnvironment';

const testEnv = new UserServerTestEnvironment();

type ObjectCache = { objectCache: Record<string, unknown[]> };
type RouteOutcome = { status?: number; body?: { state?: string; returnTo?: string } };
type MailedTokenInternals = { spend(...args: unknown[]): Promise<boolean> };

const TOKEN_SHAPE = /^[0-9a-f]{64}$/;
const EXPECTED_LIFETIME_DAYS = 7;
/** Tolerance for the clock advancing between the mint and the assertion. */
const CLOCK_SKEW_TOLERANCE_SECONDS = 60;

const sha256Hex = (value: string) => createHash('sha256').update(value).digest('hex');

/** The same `moment().add(days, 'days')` arithmetic the mint uses, so a DST boundary inside the week cancels out. */
const secondsFromExpectedLifetime = (expiration: unknown, days: number) =>
  Math.abs(moment(expiration as moment.MomentInput).diff(moment().add(days, 'days'), 'seconds'));

const userRow = async (email: string): Promise<User> => await getDbAsSystem().get(tables.User, { email });

/** The token a verify-email link carries. */
const tokenIn = (link: string | undefined): string => {
  const token = /[?&]token=([0-9a-f]{64})$/.exec(link ?? '')?.[1];
  if (!token) {
    throw new Error('The link carries no verification token');
  }
  return token;
};

/** The link the newest welcome mail's config was handed. */
const latestLink = (): string | undefined =>
  (newUserContexts[newUserContexts.length - 1] as { verifyEmailLink?: string } | undefined)?.verifyEmailLink;

/** The token in the newest mail's text — what the account's inbox actually holds. */
const mailedToken = (): string =>
  tokenIn(/https:\/\/app\.test\/(\S+)/.exec(sendEmail.mock.lastCall?.[0]?.text ?? '')?.[1]);

/** A plain (no-invite) sign-up; answers the row and the token its welcome mail carried. */
const signUp = async (email: string): Promise<{ user: User; token: string }> => {
  const result = await new Signup().createUser({ name: 'Plain Signup', email, password: 'a password' });
  expect(result.outcome).toBe('created');
  return { user: await userRow(email), token: mailedToken() };
};

/**
 * What one browser holds of the route's cookies, as a browser holds them: each request presents
 * them, and an answer's set and its clear are applied to them. `lastSet` is the cookie the last
 * answer set, as the route handed it; none where that answer set nothing. `sentWith` is every
 * header the last answer was sent with, by its name.
 */
type Browser = {
  cookies: Record<string, string>;
  lastSet?: { value: string; options: Record<string, unknown> };
  sentWith?: Record<string, string>;
};

/** One request to the route with `query`, from `browser` where one is named and from a browser that holds nothing otherwise. */
const invokeVerify = async (
  query: Record<string, unknown>,
  browser: Browser = { cookies: {} }
): Promise<RouteOutcome> => {
  const outcome: RouteOutcome = {};
  browser.lastSet = undefined;
  const sentWith: Record<string, string> = {};
  browser.sentWith = sentWith;
  const response = {
    status(code: number) {
      outcome.status = code;
      return this;
    },
    set(name: string, value: string) {
      sentWith[name] = value;
      return this;
    },
    send(body?: unknown) {
      outcome.body = body as RouteOutcome['body'];
    },
    cookie(name: string, value: string, options: Record<string, unknown>) {
      browser.cookies[name] = value;
      browser.lastSet = { value, options };
      return this;
    },
    clearCookie(name: string) {
      delete browser.cookies[name];
      return this;
    },
  };
  await verifyEmail.onRequest({ query, cookies: { ...browser.cookies } } as never, response as never);
  return outcome;
};

/** Runs the page's script as the page runs it, against the page's `proteinjs` object, and reads the sign-in pages' facts back. */
const factsWritten = async (): Promise<unknown> => {
  const proteinjs: Record<string, unknown> = {};
  new Function('proteinjs', await new SignInPageFactsScript().script())(proteinjs);
  return proteinjs[SIGN_IN_PAGE_FACTS_SCRIPT_KEY];
};

/** Moves an account's last mint back past the re-send gap, so only the flag can refuse. */
const ageLastMint = async (user: User) => {
  await getDbAsSystem().update(tables.User, {
    id: user.id,
    emailVerificationTokenExpiration: moment()
      .add(EXPECTED_LIFETIME_DAYS, 'days')
      .subtract(EMAIL_VERIFICATION_RESEND_GAP_MINUTES + 1, 'minutes'),
  });
};

describe('email verification after sign-up', () => {
  beforeAll(async () => {
    await testEnv.beforeAll();
    // Invite optional (the library's default): the no-invite road is open.
    (SourceRepository.get() as unknown as ObjectCache).objectCache[
      '@proteinjs/user-server/DefaultInviteConfigFactory'
    ] = [];
  }, 120000);

  afterAll(async () => {
    await testEnv.afterAll();
  });

  beforeEach(() => {
    sendEmail.mockClear();
    newUserContexts.length = 0;
  });

  it('a plain sign-up stores the pair — the digest, a week out — and hands the config the link carrying the token', async () => {
    const email = 'plain@test.local';

    const result = await new Signup().createUser({ name: 'Plain Signup', email, password: 'a password' });

    expect(result.outcome).toBe('created');
    const row = await userRow(email);
    expect(row.emailVerified).toBe(false);
    expect(row.emailVerificationToken).toMatch(TOKEN_SHAPE);
    expect(EmailVerificationToken.LIFETIME_DAYS).toBe(EXPECTED_LIFETIME_DAYS);
    expect(secondsFromExpectedLifetime(row.emailVerificationTokenExpiration, EXPECTED_LIFETIME_DAYS)).toBeLessThan(
      CLOCK_SKEW_TOLERANCE_SECONDS
    );

    // The context: the verify page's path carrying the token whose DIGEST the row holds.
    expect(newUserContexts).toHaveLength(1);
    const link = latestLink();
    expect(link).toMatch(new RegExp(`^${uiRoutes.account.verifyEmail}\\?token=[0-9a-f]{64}$`));
    expect(sha256Hex(tokenIn(link))).toBe(row.emailVerificationToken);
    expect(link).not.toContain(row.emailVerificationToken);

    // One mail: the welcome, under the config's new-user subject, carrying the link.
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0]).toMatchObject({ to: email, subject: 'Welcome aboard' });
    expect(sendEmail.mock.calls[0][0].text).toContain(link);
  });

  it('an invited sign-up stores no pair and the config is handed no context (the invite proved the address)', async () => {
    const inviter = await testEnv.createUser({ name: 'Inviter', email: 'inviter@test.local' });
    const email = 'invited@test.local';
    // The row holds the mailed token's digest; the link carries the token (a well-formed one).
    const inviteToken = 'd4'.repeat(32);
    await getDbAsSystem().insert(tables.Invite, {
      email,
      token: sha256Hex(inviteToken),
      tokenExpiresAt: moment().add(1, 'day'),
      invitedBy: new Reference(tables.User.name, inviter.id),
    });

    const result = await new Signup().createUser({ name: 'Invited Signup', password: 'a password' }, inviteToken);

    expect(result.outcome).toBe('created');
    const row = await userRow(email);
    expect(row.emailVerified).toBe(true);
    expect(row.emailVerificationToken ?? null).toBeNull();
    expect(row.emailVerificationTokenExpiration ?? null).toBeNull();
    expect(newUserContexts).toEqual([undefined]);
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail.mock.calls[0][0].text).not.toContain('token=');
  });

  it('the mailed token confirms the address once: emailVerified set, the pair cleared, confirmed answered; again is invalid', async () => {
    const { user, token } = await signUp('confirm@test.local');

    const first = await invokeVerify({ token });

    expect(first).toEqual({ status: 200, body: { state: 'confirmed' } });
    const confirmed = await userRow(user.email);
    expect(confirmed.emailVerified).toBe(true);
    expect(confirmed.emailVerificationToken).toBeNull();
    expect(confirmed.emailVerificationTokenExpiration).toBeNull();

    // Spent: the cleared row no longer answers to the token, so the same link reads as unknown.
    const again = await invokeVerify({ token });
    expect(again).toEqual({ status: 200, body: { state: 'invalid' } });
    expect((await userRow(user.email)).emailVerified).toBe(true);
  });

  it('a lapsed link answers expired and leaves the flag and the pair as they were', async () => {
    const { user, token } = await signUp('lapsed@test.local');
    const lapsed = moment().subtract(1, 'minute');
    await getDbAsSystem().update(tables.User, { id: user.id, emailVerificationTokenExpiration: lapsed });

    const outcome = await invokeVerify({ token });

    expect(outcome).toEqual({ status: 200, body: { state: 'expired' } });
    const row = await userRow(user.email);
    expect(row.emailVerified).toBe(false);
    expect(row.emailVerificationToken).toBe(sha256Hex(token));
    expect(moment(row.emailVerificationTokenExpiration as moment.MomentInput).isSame(lapsed)).toBe(true);
  });

  it('an unknown, malformed or missing token is invalid, and no answer names an address', async () => {
    const { user, token } = await signUp('unknown@test.local');

    const unissued = await invokeVerify({ token: sha256Hex(`never issued ${Math.random()}`) });
    const digestAsToken = await invokeVerify({ token: sha256Hex(token) });
    const malformed = await invokeVerify({ token: 'not-a-token' });
    const missing = await invokeVerify({});
    const confirmed = await invokeVerify({ token });

    expect(unissued).toEqual({ status: 200, body: { state: 'invalid' } });
    expect(digestAsToken).toEqual({ status: 200, body: { state: 'invalid' } });
    expect(malformed).toEqual({ status: 200, body: { state: 'invalid' } });
    expect(missing).toEqual({ status: 400, body: { state: 'invalid' } });
    expect(confirmed).toEqual({ status: 200, body: { state: 'confirmed' } });
    for (const outcome of [unissued, digestAsToken, malformed, missing, confirmed]) {
      expect(JSON.stringify(outcome.body)).not.toContain(user.email);
    }
  });

  it('the signed-in account re-sends: a fresh pair (the earlier link stops working) and one mail; inside the gap nothing; verified nothing', async () => {
    const { user, token: first } = await signUp('resend@test.local');
    testEnv.actAs(user);

    // Inside the gap: no mail, the pair stands.
    const tooSoon = await new Signup().resendEmailVerification();
    expect(tooSoon).toEqual({ sent: false, whyNot: 'tooSoon' });
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect((await userRow(user.email)).emailVerificationToken).toBe(sha256Hex(first));

    await ageLastMint(user);
    const resent = await new Signup().resendEmailVerification();

    expect(resent).toEqual({ sent: true });
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(sendEmail.mock.calls[1][0]).toMatchObject({ to: user.email, subject: 'Welcome aboard' });
    const second = mailedToken();
    expect(second).not.toBe(first);
    const row = await userRow(user.email);
    expect(row.emailVerificationToken).toBe(sha256Hex(second));
    expect(secondsFromExpectedLifetime(row.emailVerificationTokenExpiration, EXPECTED_LIFETIME_DAYS)).toBeLessThan(
      CLOCK_SKEW_TOLERANCE_SECONDS
    );
    expect(newUserContexts).toEqual([
      { verifyEmailLink: `${uiRoutes.account.verifyEmail}?token=${first}` },
      { verifyEmailLink: `${uiRoutes.account.verifyEmail}?token=${second}` },
    ]);

    // The earlier link is dead; the fresh one confirms.
    expect(await invokeVerify({ token: first })).toEqual({ status: 200, body: { state: 'invalid' } });
    expect(await invokeVerify({ token: second })).toEqual({ status: 200, body: { state: 'confirmed' } });

    // Verified now: the re-send sends nothing and says why.
    const verified = await new Signup().resendEmailVerification();
    expect(verified).toEqual({ sent: false, whyNot: 'alreadyConfirmed' });
    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect((await userRow(user.email)).emailVerificationToken).toBeNull();
  });

  it('a re-send whose mail fails withdraws the token, so the next tap is not held by the gap', async () => {
    const { user, token: first } = await signUp('resend-fails@test.local');
    testEnv.actAs(user);
    await ageLastMint(user);
    sendEmail.mockRejectedValueOnce(new Error('transport refused'));

    const failed = await new Signup().resendEmailVerification();

    expect(failed).toEqual({ sent: false, whyNot: 'notSent' });
    const withdrawn = await userRow(user.email);
    expect(withdrawn.emailVerificationToken).toBeNull();
    expect(withdrawn.emailVerified).toBe(false);
    expect(await invokeVerify({ token: first })).toEqual({ status: 200, body: { state: 'invalid' } });

    const retried = await new Signup().resendEmailVerification();
    expect(retried).toEqual({ sent: true });
    expect(await invokeVerify({ token: mailedToken() })).toEqual({ status: 200, body: { state: 'confirmed' } });
  });

  describe('where the product asks for the confirmation', () => {
    const REPO_KEY = '@proteinjs/user-auth/AuthenticatedUserRepo';

    beforeAll(() => {
      productAsksForConfirmation(true);
      (SourceRepository.get() as unknown as ObjectCache).objectCache[REPO_KEY] = [new UserRepo()];
    });

    afterAll(() => {
      productAsksForConfirmation(false);
      delete (SourceRepository.get() as unknown as ObjectCache).objectCache[REPO_KEY];
      Session.setData({ sessionId: 'test-session', user: 'guest', data: {} });
    });

    it("the link confirms only in the account's own session: with no session, or in another account's, it answers log in first and stays usable", async () => {
      const { user, token } = await signUp('own-session@test.local');
      const another = await testEnv.createUser({ name: 'Another', email: 'another-account@test.local' });

      await requestFrom(undefined);
      expect(await invokeVerify({ token })).toEqual({ status: 200, body: { state: 'logInFirst' } });
      await requestFrom(another.email);
      expect(await invokeVerify({ token })).toEqual({ status: 200, body: { state: 'logInFirst' } });

      // Nothing was used up, nothing marked, and no welcome went: the one mail is the sign-up's.
      const untouched = await userRow(user.email);
      expect(untouched.emailVerified).toBe(false);
      expect(untouched.emailVerificationToken).toBe(sha256Hex(token));
      expect(sendEmail).toHaveBeenCalledTimes(1);

      // A link that is unknown, or lapsed, is answered as ever, before any session is asked about.
      const { user: lapsedUser, token: lapsed } = await signUp('own-session-lapsed@test.local');
      await getDbAsSystem().update(tables.User, {
        id: lapsedUser.id,
        emailVerificationTokenExpiration: moment().subtract(1, 'minute'),
      });
      await requestFrom(undefined);
      expect(await invokeVerify({ token: sha256Hex('never issued') })).toEqual({
        status: 200,
        body: { state: 'invalid' },
      });
      expect(await invokeVerify({ token: lapsed })).toEqual({ status: 200, body: { state: 'expired' } });

      // In the account's own session the same link confirms.
      await requestFrom(user.email);
      expect(await invokeVerify({ token })).toEqual({ status: 200, body: { state: 'confirmed' } });
      expect((await userRow(user.email)).emailVerified).toBe(true);
    });

    it("a link that is answered log in first is kept by the route for that browser, for the one log-in that follows: a request with no token that carries the member confirms it once, only in its account's own session, and a request with neither is refused as ever", async () => {
      const { user, token } = await signUp('kept-for-a-log-in@test.local');
      const another = await testEnv.createUser({ name: 'Another', email: 'another-kept@test.local' });
      const asksForTheKept = { [VERIFY_EMAIL_KEPT]: '1' };
      const browser: Browser = { cookies: {} };
      const inDevelopment = process.env.DEVELOPMENT;
      delete process.env.DEVELOPMENT;

      try {
        // Nobody signed in: log in first, and the browser now holds the link, in one cookie that no
        // page reads, sent to this route alone, for ten minutes. The answer holds nothing of it.
        await requestFrom(undefined);
        expect(await invokeVerify({ token }, browser)).toEqual({ status: 200, body: { state: 'logInFirst' } });
        expect(Object.values(browser.cookies)).toEqual([token]);
        expect(browser.lastSet?.options).toEqual({
          httpOnly: true,
          secure: true,
          sameSite: 'strict',
          path: routes.verifyEmail.path,
          maxAge: 10 * 60 * 1000,
        });

        // Asked for the kept link in another account's session: log in first, and it stays kept.
        await requestFrom(another.email);
        expect(await invokeVerify(asksForTheKept, browser)).toEqual({ status: 200, body: { state: 'logInFirst' } });
        expect(Object.values(browser.cookies)).toEqual([token]);
        expect((await userRow(user.email)).emailVerified).toBe(false);

        // Asked in its account's own session: confirmed, and the route keeps it no longer.
        await requestFrom(user.email);
        expect(await invokeVerify(asksForTheKept, browser)).toEqual({ status: 200, body: { state: 'confirmed' } });
        expect((await userRow(user.email)).emailVerified).toBe(true);
        expect(browser.cookies).toEqual({});

        // Once: asked again, nothing is kept, and a request with no token is refused as ever. So is
        // one from a browser whose ten minutes have passed, which presents nothing.
        expect(await invokeVerify(asksForTheKept, browser)).toEqual({ status: 400, body: { state: 'invalid' } });
        expect(await invokeVerify(asksForTheKept)).toEqual({ status: 400, body: { state: 'invalid' } });

        // A second account's link, kept the same way. A request with no token and without the member
        // is refused as ever, in that account's own session too: nothing is confirmed, and the
        // refusal lets the kept link go.
        const { user: second, token: secondToken } = await signUp('kept-and-not-asked-for@test.local');
        await requestFrom(undefined);
        expect(await invokeVerify({ token: secondToken }, browser)).toEqual({
          status: 200,
          body: { state: 'logInFirst' },
        });
        expect(Object.values(browser.cookies)).toEqual([secondToken]);
        await requestFrom(second.email);
        expect(await invokeVerify({}, browser)).toEqual({ status: 400, body: { state: 'invalid' } });
        expect((await userRow(second.email)).emailVerified).toBe(false);
        expect(browser.cookies).toEqual({});

        // The link itself was not used up by any of it: opened again in its session, it confirms.
        expect(await invokeVerify({ token: secondToken }, browser)).toEqual({
          status: 200,
          body: { state: 'confirmed' },
        });

        // Every answer but log in first lets a kept link go: the answer for a link that is unknown, and the
        // answer for the kept link itself once it has lapsed.
        const { user: third, token: thirdToken } = await signUp('kept-and-then-lapsed@test.local');
        await requestFrom(undefined);
        await invokeVerify({ token: thirdToken }, browser);
        expect(Object.values(browser.cookies)).toEqual([thirdToken]);
        expect(await invokeVerify({ token: sha256Hex('never issued') }, browser)).toEqual({
          status: 200,
          body: { state: 'invalid' },
        });
        expect(browser.cookies).toEqual({});
        await invokeVerify({ token: thirdToken }, browser);
        expect(Object.values(browser.cookies)).toEqual([thirdToken]);
        await getDbAsSystem().update(tables.User, {
          id: third.id,
          emailVerificationTokenExpiration: moment().subtract(1, 'minute'),
        });
        expect(await invokeVerify(asksForTheKept, browser)).toEqual({ status: 200, body: { state: 'expired' } });
        expect(browser.cookies).toEqual({});
      } finally {
        if (inDevelopment !== undefined) {
          process.env.DEVELOPMENT = inDevelopment;
        }
      }
    });

    /** What is kept of where a sign-in returns to under each of the accounts named: the rows' payloads and when each lapses. */
    const keptPlacesOf = async (...accounts: User[]) =>
      (await getDbAsSystem().query(tables.AuthChallenge, {}))
        .filter((row) => row.kind === 'kept_for_confirmation' && accounts.some((account) => account.id === row.userId))
        .map((row) => ({ id: row.id, holds: row.payload, lapses: row.expiresAt }));

    it("where a waiting session's sign-in returns to is kept for its account, one row that a later keep replaces, and is answered once, by the request that confirms the address in the account's own session, which says its answer is not to be stored; outside that session the answer is log in first with no place, and the place stays kept; and an account the confirmation is not asked of is answered no place", async () => {
      const PLACE = '/document?id=42&invite=abc';
      const { user, token } = await signUp('kept-place@test.local');
      const another = await testEnv.createUser({ name: 'Another', email: 'another-kept-place@test.local' });

      // THE KEEP: the waiting session hands its place, and is answered nothing. One row stands beside
      // the account, with the place as text and nothing else, a week out.
      await requestFrom(user.email);
      expect(await new Signup().keepReturnTo(PLACE)).toBeUndefined();
      let kept = await keptPlacesOf(user);
      expect(kept.map((row) => row.holds)).toEqual([{ returnTo: PLACE }]);
      expect(secondsFromExpectedLifetime(kept[0].lapses, EXPECTED_LIFETIME_DAYS)).toBeLessThan(
        CLOCK_SKEW_TOLERANCE_SECONDS
      );
      // A later keep replaces it: the account holds one place, the last one kept.
      await new Signup().keepReturnTo('/another/place');
      await new Signup().keepReturnTo(PLACE);
      kept = await keptPlacesOf(user);
      expect(kept.map((row) => row.holds)).toEqual([{ returnTo: PLACE }]);

      // OUTSIDE THE ACCOUNT'S SESSION, with nobody signed in and in another account's: log in first,
      // with no place in the answer, and what is kept stays kept.
      const browser: Browser = { cookies: {} };
      await requestFrom(undefined);
      expect(await invokeVerify({ token }, browser)).toEqual({ status: 200, body: { state: 'logInFirst' } });
      await requestFrom(another.email);
      expect(await invokeVerify({ token }, browser)).toEqual({ status: 200, body: { state: 'logInFirst' } });
      expect(await keptPlacesOf(user)).toEqual(kept);

      // IN THE ACCOUNT'S OWN SESSION, the same link in two requests at one moment: each answers
      // confirmed and says it is not to be stored, and the place is in one answer alone. The first
      // request's write finds the link already used; it claims the place all the same.
      await requestFrom(user.email);
      const lostWrite = jest
        .spyOn(EmailVerificationToken.prototype as unknown as MailedTokenInternals, 'spend')
        .mockResolvedValueOnce(false);
      try {
        expect(await invokeVerify({ token }, browser)).toEqual({
          status: 200,
          body: { state: 'confirmed', returnTo: PLACE },
        });
      } finally {
        lostWrite.mockRestore();
      }
      expect(browser.sentWith).toEqual({ 'Cache-Control': 'no-store' });
      expect(await keptPlacesOf(user)).toEqual([]);
      expect(await invokeVerify({ token }, browser)).toEqual({ status: 200, body: { state: 'confirmed' } });
      expect(browser.sentWith).toEqual({ 'Cache-Control': 'no-store' });
      expect((await userRow(user.email)).emailVerified).toBe(true);

      // AN ACCOUNT THE CONFIRMATION IS NOT ASKED OF (one made before the product asked) is confirmed
      // by its link alone, with no session asked for: it is answered no place, whatever stands under
      // its id, and nothing is claimed.
      productAsksForConfirmation(false);
      try {
        await new Signup().createUser({ email: 'not-asked-kept-place@test.local', password: 'a password' });
      } finally {
        productAsksForConfirmation(true);
      }
      const notAsked = await userRow('not-asked-kept-place@test.local');
      const itsToken = tokenIn(latestLink());
      await new AuthChallenges().keepForConfirmation(notAsked.id, PLACE);
      await requestFrom(undefined);
      expect(await invokeVerify({ token: itsToken })).toEqual({ status: 200, body: { state: 'confirmed' } });
      expect((await keptPlacesOf(notAsked)).map((row) => row.holds)).toEqual([{ returnTo: PLACE }]);
    });

    it('the keep and its claim on their error surface: a value the return rule refuses, one that is no text, one over the bound, a visitor’s keep and a keep by an account that answers as itself each keep nothing, and each is answered the same nothing; a place that has lapsed is not answered; and a claim that fails still answers confirmed, in one error line that names the account by its digest', async () => {
      const PLACE = '/document?id=42';
      const { user, token } = await signUp('kept-place-errors@test.local');
      const confirmed = await testEnv.createUser({ name: 'Confirmed', email: 'kept-place-confirmed@test.local' });

      // WHAT IS NOT A PLACE keeps nothing, handed by a session that waits: a way off this site, a
      // path that does not begin at the root, no value, no text, and a path over the bound: one
      // character over it, one that is over it only as it is handed (it resolves to a short path),
      // and one that is over it only as it would be kept (its letters are written longer there).
      await requestFrom(user.email);
      for (const refused of [
        'https://evil.example/steal',
        '//evil.example/steal',
        '/\\evil.example/steal',
        'document?id=42',
        '',
        42,
        undefined,
        { path: PLACE },
        `/${'a'.repeat(2_048)}`,
        `/${'x/../'.repeat(500)}document`,
        `/${'é'.repeat(1_000)}`,
      ]) {
        expect(await new Signup().keepReturnTo(refused as string)).toBeUndefined();
      }
      expect(await keptPlacesOf(user)).toEqual([]);
      // A path of exactly the bound is a place.
      const atTheBound = `/${'a'.repeat(2_047)}`;
      await new Signup().keepReturnTo(atTheBound);
      expect((await keptPlacesOf(user)).map((row) => row.holds)).toEqual([{ returnTo: atTheBound }]);
      await new AuthChallenges().dropKeptForConfirmation(user.id);

      // WHO DOES NOT WAIT keeps nothing: a visitor, and an account that answers as itself.
      await requestFrom(undefined);
      expect(await new Signup().keepReturnTo(PLACE)).toBeUndefined();
      await requestFrom(confirmed.email);
      expect(await new Signup().keepReturnTo(PLACE)).toBeUndefined();
      expect(await keptPlacesOf(user, confirmed)).toEqual([]);

      // A PLACE THAT HAS LAPSED, which the sweep has not reached yet, is not answered: the address
      // is confirmed with no place, and the lapsed row is gone.
      await requestFrom(user.email);
      await new Signup().keepReturnTo(PLACE);
      const [lapsing] = await keptPlacesOf(user);
      await getDbAsSystem().update(tables.AuthChallenge, { id: lapsing.id, expiresAt: moment().subtract(1, 'minute') });
      expect(await invokeVerify({ token })).toEqual({ status: 200, body: { state: 'confirmed' } });
      expect(await keptPlacesOf(user)).toEqual([]);

      // A CLAIM THAT FAILS: the address is confirmed all the same and the answer carries no place.
      // What failed is said once, in a line that names the account by its digest and never by its address.
      const { user: second, token: secondToken } = await signUp('kept-place-claim-fails@test.local');
      await requestFrom(second.email);
      await new Signup().keepReturnTo(PLACE);
      const claim = jest
        .spyOn(AuthChallenges.prototype, 'claimKeptForConfirmation')
        .mockRejectedValueOnce(new Error('the claim was refused by the database'));
      let answered: RouteOutcome | undefined;
      const log = await LogCapture.during(async () => {
        answered = await invokeVerify({ token: secondToken });
      }).finally(() => claim.mockRestore());
      expect(answered).toEqual({ status: 200, body: { state: 'confirmed' } });
      expect((await userRow(second.email)).emailVerified).toBe(true);
      const said = log.linesContaining('the claim was refused by the database');
      expect(said.lines).toHaveLength(1);
      expect(said.text).toContain(new RequestDigests().account(second.email));
      expect(log.text).not.toContain(second.email);
    });

    it('confirming ends no session: a second waiting session of the account answers as itself after it; the welcome goes once, also when the write finds the link already used', async () => {
      const { user, token } = await signUp('two-sessions@test.local');
      const db = getDbAsSystem();
      const expires = moment().add(1, 'day').toDate();
      for (const sessionId of ['the-confirming-session', 'a-second-waiting-session']) {
        await db.insert(tables.Session, { sessionId, session: '{}', expires, userEmail: user.email });
      }
      expect((await userCache.create('a-second-waiting-session', user.email)).id).toBe('guest');
      await requestFrom(user.email);

      // The same link in two requests at once: this one's write finds the link already used. It
      // answers confirmed all the same, and sends no welcome of its own.
      const lostWrite = jest
        .spyOn(EmailVerificationToken.prototype as unknown as MailedTokenInternals, 'spend')
        .mockResolvedValueOnce(false);
      try {
        expect(await invokeVerify({ token })).toEqual({ status: 200, body: { state: 'confirmed' } });
      } finally {
        lostWrite.mockRestore();
      }
      expect(sendEmail).toHaveBeenCalledTimes(1);

      // The request whose write wins: confirmed, and the welcome goes, with no link in it.
      expect(await invokeVerify({ token })).toEqual({ status: 200, body: { state: 'confirmed' } });
      expect(sendEmail).toHaveBeenCalledTimes(2);
      expect(sendEmail.mock.lastCall?.[0]).toMatchObject({ to: user.email, subject: 'Welcome aboard' });
      expect(newUserContexts).toEqual([undefined]);

      // No session was ended or made: both stand, and the second answers as the account.
      expect(await db.query(tables.Session, { userEmail: user.email })).toHaveLength(2);
      expect((await userCache.create('a-second-waiting-session', user.email)).id).toBe(user.id);
    });

    it("a re-send says sent, too soon, or could not be sent, for the session's own account while it waits", async () => {
      const { user, token: first } = await signUp('waits-resend@test.local');
      await requestFrom(user.email);
      expect(UserAuth.isLoggedIn()).toBe(false);

      // Inside the gap: no mail, and the link in the mailbox stands.
      expect(await new Signup().resendEmailVerification()).toEqual({ sent: false, whyNot: 'tooSoon' });
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect((await userRow(user.email)).emailVerificationToken).toBe(sha256Hex(first));

      await ageLastMint(user);
      sendEmail.mockRejectedValueOnce(new Error('transport refused'));
      expect(await new Signup().resendEmailVerification()).toEqual({ sent: false, whyNot: 'notSent' });

      expect(await new Signup().resendEmailVerification()).toEqual({ sent: true });
      // The mail is the confirmation's own, never the welcome.
      expect(sendEmail.mock.lastCall?.[0]).toMatchObject({ to: user.email, subject: CONFIRMATION_MAIL.subject });
      expect((await userRow(user.email)).emailVerificationToken).toBe(sha256Hex(mailedToken()));
      expect(mailedToken()).not.toBe(first);

      // A visitor's request reaches no account: nothing is mailed.
      const mailsSoFar = sendEmail.mock.calls.length;
      await requestFrom(undefined);
      await ageLastMint(user);
      expect(await new Signup().resendEmailVerification()).toEqual({ sent: false, whyNot: 'notSent' });
      expect(sendEmail).toHaveBeenCalledTimes(mailsSoFar);
    });

    it('the question on coming back answers waiting, confirmed once the link was opened, and nobody for a session with no account to answer as', async () => {
      const { user, token } = await signUp('waits-asks@test.local');
      await requestFrom(user.email);
      expect(await new Signup().emailConfirmationState()).toEqual({ state: 'waiting' });

      expect(await invokeVerify({ token })).toEqual({ status: 200, body: { state: 'confirmed' } });
      await requestFrom(user.email);
      expect(await new Signup().emailConfirmationState()).toEqual({ state: 'confirmed' });

      // An account that waits and is deactivated has no session that answers, waiting or not.
      const { user: deactivated } = await signUp('waits-deactivated@test.local');
      await getDbAsSystem().update(tables.User, { id: deactivated.id, status: 'deactivated' });
      await requestFrom(deactivated.email);
      expect(await new Signup().emailConfirmationState()).toEqual({ state: 'nobody' });
    });

    it("a waiting session's page says that it waits and where the link was sent; once confirmed the page says neither and reads no row", async () => {
      const { user, token } = await signUp('waits-page@test.local');
      await requestFrom(user.email);
      expect(await factsWritten()).toEqual({ signupOpen: true, awaitingEmailConfirmation: { sentTo: user.email } });

      expect(await invokeVerify({ token })).toEqual({ status: 200, body: { state: 'confirmed' } });
      await requestFrom(user.email);
      const { result, traffic } = await DbTraffic.during(testEnv.spannerDriver, factsWritten);
      expect(result).toEqual({ signupOpen: true });
      expect(traffic).toEqual(DbTraffic.NONE);

      await requestFrom(undefined);
      expect(await factsWritten()).toEqual({ signupOpen: true });
    });

    it('an account made before the product asked is never shown the confirmation and never asked: its session answers as itself, its page says nothing of waiting, its row stays as it was, and its mail is the one it was', async () => {
      const db = getDbAsSystem();
      await db.insert(tables.User, {
        name: 'Made before',
        email: 'made-before@test.local',
        password: 'test',
        emailVerified: false,
        roles: [],
      });
      const madeBefore = await userRow('made-before@test.local');

      await requestFrom(madeBefore.email);
      expect(UserAuth.isLoggedIn()).toBe(true);
      expect(await factsWritten()).toEqual({ signupOpen: true });
      expect(await new Signup().emailConfirmationState()).toEqual({ state: 'confirmed' });
      expect(await userRow(madeBefore.email)).toEqual(madeBefore);
      expect(sendEmail).not.toHaveBeenCalled();

      // A link it asks for comes in the mail it came in before the product asked: the welcome's.
      expect(await new Signup().resendEmailVerification()).toEqual({ sent: true });
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendEmail.mock.lastCall?.[0]).toMatchObject({ to: madeBefore.email, subject: 'Welcome aboard' });
      expect((await userRow(madeBefore.email)).emailVerificationToken).toBe(sha256Hex(mailedToken()));
    });

    it('an account made before the product asked confirms by its link alone, as before: no session is asked for, the link works once, and no second welcome goes', async () => {
      // The account as a sign-up left it before the product asked: its welcome carried its link.
      productAsksForConfirmation(false);
      try {
        await new Signup().createUser({ email: 'made-before-with-a-link@test.local', password: 'a password' });
      } finally {
        productAsksForConfirmation(true);
      }
      const token = tokenIn(latestLink());
      expect(sendEmail).toHaveBeenCalledTimes(1);

      await requestFrom(undefined);
      expect(await invokeVerify({ token })).toEqual({ status: 200, body: { state: 'confirmed' } });
      expect((await userRow('made-before-with-a-link@test.local')).emailVerified).toBe(true);
      expect(await invokeVerify({ token })).toEqual({ status: 200, body: { state: 'invalid' } });
      expect(sendEmail).toHaveBeenCalledTimes(1);
    });

    it('a fact that holds a less-than sign is written as its escape: the script carries no less-than sign, and the page reads the same fact back', async () => {
      const address = 'a</script><b>@test.local';
      await getDbAsSystem().insert(tables.User, {
        name: '',
        email: address,
        password: 'test',
        emailVerified: false,
        emailConfirmationAsked: true,
        roles: [],
      });
      await requestFrom(address);

      expect(await new SignInPageFactsScript().script()).not.toContain('<');
      expect(await factsWritten()).toEqual({ signupOpen: true, awaitingEmailConfirmation: { sentTo: address } });
    });
  });
});
