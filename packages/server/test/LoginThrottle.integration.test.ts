import { createHash } from 'crypto';
import moment from 'moment';
import { Db, getDbAsSystem } from '@proteinjs/db';
import { EmailSender, MailSink } from '@proteinjs/email-server';
import { SourceRepository } from '@proteinjs/reflection';
import { Route, Session } from '@proteinjs/server-api';
import {
  KEPT_FOR_LOG_IN_SHOWN_HEADER,
  PROVIDER_APP_RETURN_MEMBER,
  PROVIDER_RETURN_LAPSED,
  PROVIDER_RETURN_MARK,
  User,
  UserAuth,
  UserRepo,
  guestUser,
  routes,
  tables,
  uiRoutes,
} from '@proteinjs/user';
import { login } from '../src/routes/login';
import { passkeyLogin } from '../src/routes/passkeyLogin';
import { providerAppReturn, providerCallback, providerCallbackByQuery } from '../src/routes/providerCallback';
import { providerSignIn } from '../src/routes/providerSignIn';
import { SignInCompletion } from '../src/authentication/SignInCompletion';
import { BlankCredentials } from '../src/authentication/BlankCredentials';
import { DefaultAdminCredentials } from '../src/authentication/DefaultAdminCredentials';
import { EmailVerificationToken } from '../src/authentication/EmailVerificationToken';
import { PasswordHasher } from '../src/authentication/PasswordHasher';
import { PasswordSession } from '../src/authentication/PasswordSession';
import { AuthChallenges } from '../src/authentication/passkeys/AuthChallenges';
import { PasskeyConfirmations } from '../src/authentication/passkeys/PasskeyConfirmations';
import { SignInSecondStep } from '../src/authentication/passkeys/SignInSecondStep';
import { UserPasskeys } from '../src/authentication/passkeys/UserPasskeys';
import { WebAuthnVerifier } from '../src/authentication/passkeys/WebAuthnVerifier';
import { IdTokenVerifier } from '../src/authentication/providers/IdTokenVerifier';
import { KeptForLogIn } from '../src/authentication/providers/KeptForLogIn';
import { LinkedIdentities } from '../src/authentication/providers/LinkedIdentities';
import { PasskeyEmails } from '../src/emails/PasskeyEmails';
import { SignInAddedEmails } from '../src/emails/SignInAddedEmails';
import { userCache } from '../src/authorization/userCache';
import { AccountDeletion } from '../src/services/AccountDeletion';
import { EmailConfirmation } from '../src/services/EmailConfirmation';
import { Passkeys } from '../src/services/Passkeys';
import { Signup } from '../src/services/Signup';
import { CONFIRMATION_MAIL, productAsksForConfirmation } from './emailConfirmationHarness';
import { createPassportRequest } from './passportSessionHarness';
import { PlayedSignInCompany } from './PlayedSignInCompany';
import { SoftwareAuthenticator } from './SoftwareAuthenticator';
import { UserServerTestEnvironment } from './UserServerTestEnvironment';
import { LogCapture } from './LogCapture';

const testEnv = new UserServerTestEnvironment();

/**
 * `POST /user/login`, end to end against the Spanner emulator, outcomes only (what the door
 * answers, whether a session was bound, what the log holds):
 * - per account: ten refused passwords in the window, then every try — the right password too —
 *   answers "Too many attempts. Try again in a few minutes." and binds no session; an address
 *   with no account walks the same steps with the same answers; a success clears the count;
 * - per client address: fifty tries that are not successes, then the same answer for any account;
 *   successes never count, however many;
 * - a blank submission counts toward the address window, never an account's;
 * - the throttled answer takes as long as a refused password, and a refusal for an address with
 *   no account takes as long as one for an account (no timing tell either way);
 * - every refusal is a "Sign-in refused" line and every throttled answer its own "Sign-in
 *   throttled" line, each carrying the account digest and the coarse IP hash — one digest for
 *   one address however it was typed — and never the address;
 * - tries in flight at the same moment cannot all pass the account's window together;
 * - a refusal for an account still in the legacy password format takes as long as any other;
 * - an account that holds no password is refused as a wrong password is and takes as long, with
 *   each try counted and nothing written to its row;
 * - a field that is not text is a blank one: the door answers, it never throws;
 * - a body that was not sent as JSON is answered 415 and nothing of it is read.
 *
 * And the door's passkey step (the second describe), with a relying party declared and real
 * ceremonies — a software authenticator's registrations and assertions, verified by the real
 * library: an account that holds an administrative role gets no session on its password alone;
 * the step's challenge is single use, bound to its account, its kind and its five minutes; the
 * first passkey is enrolled inside the sign-in, once, in one transaction; a declared machine
 * account and a deployment that declares no relying party sign in as before. A second-step body is
 * answered one of three shapes — `{}`, `{ error, secondStep }`, `{ error, restart: true }` — also
 * when the step passed and the session cannot open, and when the client is throttled; the step's
 * cookie is read as the response sets and clears it; the built-in default admin, which can hold
 * no passkey, is refused where one is required — whatever the case its username was declared or
 * typed in — and an account of its own beside it signs in as itself; its address opens on the
 * declared credentials alone, never on the password of an account row that holds the address.
 *
 * And a log-in by a passkey alone (the third describe), at `POST /user/passkey-login`, where a
 * product has turned passkeys on for every account: the tap is answered options that name no
 * passkey, the device's answer names its account, and what opened no session is answered an
 * ending by its name. What every way in is asked at its end (a browser already signed in, an
 * account's standing, an account that must use a passkey, the restore before the session) is
 * pinned here once, at the first route that ends there.
 *
 * And the rows of a sign-in at a company (the fourth describe), through their one owner and with
 * no route yet: an id at a company reaches one account, and a tie for an id that already reaches
 * one writes nothing. And the row of a try at such a sign-in, through the challenge rows' one
 * owner: it takes one answer, is claimed once and only by both of its values, lasts ten minutes
 * at most, and neither it nor a passkey's step answers the other's row. And the row of what a
 * company's answer proved of a person, kept for one log-in, through the same owner: it names no
 * account, holds the company, the id and the address and nothing else, lasts ten minutes at most,
 * is claimed once, and no other row's methods answer it, as its own answer no row of theirs.
 *
 * And the routes of such a sign-in (the describe inside the fourth), at `POST
 * /user/provider-sign-in` and `/user/provider-callback`, where a product has companies on: the
 * start, the callback in each company's own form, and the finish. Each company is played by the
 * suite at addresses of its own (`PlayedSignInCompany`), so the library's own description and its
 * real check of a signed answer run and no socket is opened. Read by what each request answers,
 * the cookies it sets and clears, the rows it writes, takes and claims, the ties as they stand,
 * and whether a session was bound. An answer that comes after its try lapsed with none taken is
 * read in five of those cases, where the try's kind is at hand: the browser is sent back to the
 * page that try began on, or to the log-in page, and the row stands as it stood.
 *
 * And, at the same routes, a sign-in that makes an account (seven cases of that describe): made at
 * once for a try that began on the sign-up page, asked first on the log-in page and made by the
 * door's third body, never made where sign-up is not open to the address or the product's check
 * does not let it through, with what was kept serving one act; and an account that waits, which
 * such a sign-in starts over. And one case more: a tie that stood is read once more after the
 * session it reached its account by is saved.
 *
 * And, at the same routes, an address the company does not prove, where the product asks for the
 * email confirmation (two cases of that describe): the sign-in goes on as a sign-up at that address
 * and is answered one ending, whatever the address held; and a person whose account waits comes
 * back to it by the company's button, with a try that began on the email confirmation's page.
 *
 * And, at the same routes, a sign-in that is to confirm an act of a signed-in person (six cases of
 * that describe), where a product says a company confirms a deletion: who may begin one, what its
 * row holds and how long it lasts, what its finish hands and to whom, that the deletion takes the
 * confirmation once, what the company is asked to take back and when, and what the mail of a
 * deletion is handed.
 *
 * And, at the door's own path, a sign-in through a sheet of the device's own (two cases of that
 * describe), where a product hands the ids such a sheet's signed answer may be for: what its start
 * writes, sets and answers, that its answer is taken once, in the browser that began the try, and
 * signs the person in or makes an account as every sign-in with a company does; and each answer
 * that is refused, the roads a product did not hand, and that such a try and one that goes to the
 * company's page are never finished in each other's way.
 *
 * And, at the same routes and at the door's one more address, a sign-in that returns to the
 * product's own app (the last five cases of that describe), where a product says its pages also
 * run inside an app of its own: what its start writes, where the callback sends the window the
 * app opened and with what, what the door's own address answers a browser that loads it, that the
 * try is finished only by the page that holds its cookie together with the value the window was
 * handed, that the two roads are never finished in each other's way, which address the product's
 * own answer gives, what a product that hands no such return answers, and a try that is to
 * confirm an act on the same road.
 */

const WRONG = 'User name or password incorrect';
const THROTTLED = 'Too many attempts. Try again in a few minutes.';
const BLANK = BlankCredentials.REFUSAL;
const RIGHT_PASSWORD = 'the right horse battery';

/** A cookie the response set or cleared, with the attributes it was given. */
type CookieAct = { act: 'set' | 'clear'; name: string; options: Record<string, any> };

type Attempt = {
  sent: any;
  /** The status the route answered with; 200 unless it set one. */
  status: number;
  signedInAs?: string;
  /** The session's data at each save, as its row would hold it (see passportSessionHarness). */
  saved: Record<string, any>[];
  /** Every cookie the response set or cleared, in order. */
  cookies: CookieAct[];
  /** The headers the route set on its answer, by their names in lower case: where a route sends a browser on. */
  headers: Record<string, string>;
  /** What the door threw, when it failed instead of answering. */
  threw?: unknown;
};

/** A browser's cookie jar: sent with a request, and changed by what the response sets and clears. */
type CookieJar = Record<string, string>;

/**
 * One request at the door from `ip`, as the server sees it with no proxy in front (the dev shape).
 * `jar` is the browser's cookies: the request carries them, and a cookie the response sets or
 * clears is set in or removed from the jar, as a browser would. A door that fails instead of
 * answering is reported (`threw`), with what the request was left holding. `route` is the route
 * the request is for: the log-in's unless another is named. `query` is what the request's address
 * carries after its `?`, for a route that reads it.
 */
const send = async (
  ip: string,
  body: unknown,
  jar: CookieJar = {},
  headers: Record<string, string> = {},
  route: Route = login,
  query: Record<string, unknown> = {}
): Promise<Attempt> => {
  let sent: any;
  let status = 200;
  const cookies: CookieAct[] = [];
  const answered: Record<string, string> = {};
  const response: any = {
    send: (answer: any) => {
      sent = answer;
    },
    status: (code: number) => {
      status = code;
      return response;
    },
    set: (name: string, value: string) => {
      answered[name.toLowerCase()] = value;
      return response;
    },
    end: () => undefined,
    cookie: (name: string, value: string, options: Record<string, any> = {}) => {
      jar[name] = value;
      cookies.push({ act: 'set', name, options });
    },
    clearCookie: (name: string, options: Record<string, any> = {}) => {
      delete jar[name];
      cookies.push({ act: 'clear', name, options });
    },
  };
  const { request, saved } = await createPassportRequest({
    body,
    query,
    headers,
    cookies: { ...jar },
    socket: { remoteAddress: ip },
    app: { get: () => false },
  });
  let threw: unknown;
  try {
    await route.onRequest(request, response);
  } catch (error) {
    threw = error;
  }
  return { sent, status, signedInAs: request.session.passport?.user, saved, cookies, headers: answered, threw };
};

/** One request the door answers: a door that fails instead fails the case. */
const post = async (
  ip: string,
  body: unknown,
  jar: CookieJar = {},
  headers: Record<string, string> = {},
  route: Route = login,
  query: Record<string, unknown> = {}
): Promise<Attempt> => {
  const answered = await send(ip, body, jar, headers, route, query);
  if (answered.threw) {
    throw answered.threw;
  }
  return answered;
};

/** One sign-in attempt by address and password. */
const attempt = async (ip: string, email: string, password: string, jar?: CookieJar): Promise<Attempt> =>
  await post(ip, { email, password }, jar);

const errors = async (count: number, ip: (i: number) => string, email: (i: number) => string, password: string) => {
  const answers: string[] = [];
  for (let i = 0; i < count; i++) {
    answers.push((await attempt(ip(i), email(i), password)).sent?.error);
  }
  return answers;
};

const createAccount = async (email: string, roles: string[] = []) => {
  const user = await testEnv.createUser({ name: 'Throttle User', email, roles });
  await getDbAsSystem().update(tables.User, { id: user.id, password: await new PasswordHasher().hash(RIGHT_PASSWORD) });
  return user;
};

const elapsedMs = async (run: () => Promise<unknown>): Promise<number> => {
  const start = process.hrtime.bigint();
  await run();
  return Number(process.hrtime.bigint() - start) / 1e6;
};

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Log text without terminal colour codes. */
const plain = (text: string) => text.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '');

/** The `field: '<16 hex>'` values on the lines that contain `marker`. */
const fieldsOn = (log: LogCapture, marker: string, field: string): string[] =>
  log.lines
    .map(plain)
    .filter((line) => line.includes(marker))
    .map((line) => new RegExp(`${field}: '([0-9a-f]{16})'`).exec(line)?.[1] ?? 'missing');

const originalSecret = process.env.SESSION_SECRET;

beforeAll(async () => {
  process.env.SESSION_SECRET = 'login-throttle-test-secret';
  await testEnv.beforeAll();
}, 120000);

afterAll(async () => {
  if (originalSecret === undefined) {
    delete process.env.SESSION_SECRET;
  } else {
    process.env.SESSION_SECRET = originalSecret;
  }
  await testEnv.afterAll();
});

describe('login route throttle', () => {
  it('ten wrong passwords are refused as today; the eleventh try — even with the right password — is "Too many attempts…" and no session', async () => {
    await createAccount('throttle-known@test.local');
    // Spread over many client addresses, and typed in varying case: the ACCOUNT window catches it.
    const ip = (i: number) => `198.51.100.${i + 1}`;
    const email = (i: number) => (i % 2 ? 'Throttle-Known@Test.local' : 'throttle-known@test.local');

    expect(await errors(10, ip, email, 'wrong guess')).toEqual(Array(10).fill(WRONG));

    expect((await attempt('198.51.100.50', 'throttle-known@test.local', 'wrong guess')).sent).toEqual({
      error: THROTTLED,
    });
    const right = await attempt('198.51.100.51', 'throttle-known@test.local', RIGHT_PASSWORD);
    expect(right.sent).toEqual({ error: THROTTLED });
    expect(right.signedInAs).toBeUndefined();
  });

  it('an address with no account walks the same steps with the same answers', async () => {
    const ip = (i: number) => `198.51.101.${i + 1}`;
    const email = () => 'throttle-nobody@test.local';

    expect(await errors(10, ip, email, 'wrong guess')).toEqual(Array(10).fill(WRONG));
    expect((await attempt('198.51.101.50', 'throttle-nobody@test.local', 'wrong guess')).sent).toEqual({
      error: THROTTLED,
    });
  });

  it("a success clears the account's count: after it, ten more wrong tries are refused as usual before the throttle", async () => {
    await createAccount('throttle-cleared@test.local');
    const ip = (i: number) => `198.51.102.${i + 1}`;
    const email = () => 'throttle-cleared@test.local';
    expect(await errors(9, ip, email, 'wrong guess')).toEqual(Array(9).fill(WRONG));

    const success = await attempt('198.51.102.100', 'throttle-cleared@test.local', RIGHT_PASSWORD);
    expect(success.sent).toEqual({});
    expect(success.signedInAs).toBe('throttle-cleared@test.local');

    const again = (i: number) => `198.51.102.${i + 120}`;
    expect(await errors(10, again, email, 'wrong guess')).toEqual(Array(10).fill(WRONG));
    expect((await attempt('198.51.102.200', 'throttle-cleared@test.local', 'wrong guess')).sent).toEqual({
      error: THROTTLED,
    });
  });

  it('fifty wrong tries from one client address across fifty accounts, then the same answer for any account; another address is unaffected', async () => {
    await createAccount('throttle-ip-target@test.local');
    const ip = () => '203.0.113.20';
    const email = (i: number) => `throttle-ip-${i}@test.local`;
    expect(await errors(50, ip, email, 'wrong guess')).toEqual(Array(50).fill(WRONG));

    const right = await attempt('203.0.113.20', 'throttle-ip-target@test.local', RIGHT_PASSWORD);
    expect(right.sent).toEqual({ error: THROTTLED });
    expect(right.signedInAs).toBeUndefined();

    const elsewhere = await attempt('203.0.113.21', 'throttle-ip-target@test.local', RIGHT_PASSWORD);
    expect(elsewhere.sent).toEqual({});
    expect(elsewhere.signedInAs).toBe('throttle-ip-target@test.local');
  });

  it('successes never count against the address: thirty sign-ins from one address, then fifty wrong tries are still judged before the window shuts', async () => {
    await createAccount('throttle-office@test.local');
    const ip = () => '203.0.113.30';
    for (let i = 0; i < 30; i++) {
      const signedIn = await attempt(ip(), 'throttle-office@test.local', RIGHT_PASSWORD);
      expect(signedIn.sent).toEqual({});
      expect(signedIn.signedInAs).toBe('throttle-office@test.local');
    }

    const email = (i: number) => `throttle-office-guess-${i}@test.local`;
    expect(await errors(50, ip, email, 'wrong guess')).toEqual(Array(50).fill(WRONG));
    expect((await attempt(ip(), 'throttle-office@test.local', RIGHT_PASSWORD)).sent).toEqual({ error: THROTTLED });
  });

  it("blank submissions count toward the client address's window, never an account's", async () => {
    await createAccount('throttle-blank@test.local');
    // Fifteen blank passwords for one account, from fifteen addresses: the account is not throttled.
    const ip = (i: number) => `192.0.2.${i + 1}`;
    expect(await errors(15, ip, () => 'throttle-blank@test.local', '')).toEqual(Array(15).fill(BLANK));
    expect((await attempt('192.0.2.100', 'throttle-blank@test.local', 'wrong guess')).sent).toEqual({ error: WRONG });

    // Fifty blank submissions from one address: its fifty-first try is throttled.
    expect(
      await errors(
        50,
        () => '192.0.2.200',
        () => '',
        ''
      )
    ).toEqual(Array(50).fill(BLANK));
    expect((await attempt('192.0.2.200', 'throttle-blank@test.local', RIGHT_PASSWORD)).sent).toEqual({
      error: THROTTLED,
    });
  });

  it('no timing tell: the throttled answer takes as long as a refused password, and an address with no account is refused as slowly as one with', async () => {
    await createAccount('throttle-timing-open@test.local');
    await createAccount('throttle-timing-shut@test.local');
    // Push one account over its window (from addresses the samples never use).
    await errors(
      10,
      (i) => `100.64.0.${i + 1}`,
      () => 'throttle-timing-shut@test.local',
      'wrong guess'
    );

    const refused: number[] = [];
    const unknown: number[] = [];
    const throttled: number[] = [];
    // Interleaved, so machine load drifts over all three series alike; seven samples each keeps
    // the open account under its own window.
    for (let i = 0; i < 7; i++) {
      refused.push(
        await elapsedMs(() => attempt(`100.64.1.${i + 1}`, 'throttle-timing-open@test.local', 'wrong guess'))
      );
      unknown.push(
        await elapsedMs(() => attempt(`100.64.2.${i + 1}`, 'throttle-timing-none@test.local', 'wrong guess'))
      );
      throttled.push(
        await elapsedMs(() => attempt(`100.64.3.${i + 1}`, 'throttle-timing-shut@test.local', 'wrong guess'))
      );
    }

    const [r, u, t] = [median(refused), median(unknown), median(throttled)];
    // A refusal costs one database read and one password verification (argon2, tens of ms).
    // The tolerance is wide on purpose — a throttled answer or an unknown address that SKIPPED
    // the verification lands near zero or at the read alone, far outside it.
    expect(t / r).toBeGreaterThan(0.6);
    expect(t / r).toBeLessThan(1.6);
    expect(u / r).toBeGreaterThan(0.6);
    expect(u / r).toBeLessThan(1.6);
  });

  it('every refusal and every throttled answer is its own line with the account digest and the coarse IP hash — one digest per address however typed, never the address', async () => {
    await createAccount('throttle.privacy.person@test.local');
    const spellings = [
      'throttle.privacy.person@test.local',
      'Throttle.Privacy.Person@TEST.local',
      ' THROTTLE.PRIVACY.PERSON@test.local',
    ];

    const log = await LogCapture.during(async () => {
      for (let i = 0; i < 11; i++) {
        await attempt('198.51.103.7', spellings[i % 3], 'wrong guess');
      }
      await attempt('198.51.103.8', 'throttle.privacy.other@test.local', 'wrong guess');
      await attempt('198.51.103.8', '', '');
    });

    const refusedAccounts = fieldsOn(log, 'Sign-in refused', 'account');
    const throttledAccounts = fieldsOn(log, 'Sign-in throttled', 'account');
    // Ten for the person, one for the other address, one for the blank submission (no account).
    expect(refusedAccounts).toHaveLength(12);
    expect(throttledAccounts).toHaveLength(1);
    const person = refusedAccounts[0];
    expect(person).toMatch(/^[0-9a-f]{16}$/);
    expect(refusedAccounts.slice(0, 10)).toEqual(Array(10).fill(person));
    expect(throttledAccounts).toEqual([person]);
    expect(refusedAccounts[10]).toMatch(/^[0-9a-f]{16}$/);
    expect(refusedAccounts[10]).not.toBe(person);
    expect(refusedAccounts[11]).toBe('missing');

    const ips = [...fieldsOn(log, 'Sign-in refused', 'ip'), ...fieldsOn(log, 'Sign-in throttled', 'ip')];
    expect(ips).toHaveLength(13);
    expect(new Set(ips.slice(0, 10)).size).toBe(1);
    expect(ips[10]).not.toBe(ips[0]);
    expect(ips[12]).toBe(ips[0]);

    const text = plain(log.text).toLowerCase();
    for (const fragment of ['throttle.privacy.person', 'throttle.privacy.other', 'throttle.privacy', '198.51.103.']) {
      expect(text).not.toContain(fragment);
    }
  });

  it('thirty wrong passwords for one account fired at once from thirty addresses: at most ten are judged, the rest are throttled', async () => {
    await createAccount('throttle-burst@test.local');

    const answers = await Promise.all(
      Array.from({ length: 30 }, (_, i) => attempt(`198.51.104.${i + 1}`, 'throttle-burst@test.local', 'wrong guess'))
    );

    const judged = answers.filter((answer) => answer.sent?.error === WRONG).length;
    const throttled = answers.filter((answer) => answer.sent?.error === THROTTLED).length;
    expect(judged).toBeLessThanOrEqual(10);
    expect(judged + throttled).toBe(30);
    expect((await attempt('198.51.104.50', 'throttle-burst@test.local', RIGHT_PASSWORD)).sent).toEqual({
      error: THROTTLED,
    });
  });

  it('a refusal for an account still in the legacy sha256 format, and for one whose legacy row was converted in place, takes as long as one in the current format', async () => {
    await createAccount('throttle-timing-current@test.local');
    const legacyDigest = createHash('sha256').update(RIGHT_PASSWORD).digest('hex');
    const legacy = await testEnv.createUser({ name: 'Throttle User', email: 'throttle-timing-legacy@test.local' });
    await getDbAsSystem().update(tables.User, { id: legacy.id, password: legacyDigest });
    // A legacy row converted in place: the mark, then the legacy value at the current cost (as a current row is hashed).
    const converted = await testEnv.createUser({
      name: 'Throttle User',
      email: 'throttle-timing-converted@test.local',
    });
    await getDbAsSystem().update(tables.User, {
      id: converted.id,
      password: `$sha256${await new PasswordHasher().hash(legacyDigest)}`,
    });

    const current: number[] = [];
    const legacyRow: number[] = [];
    const convertedRow: number[] = [];
    for (let i = 0; i < 7; i++) {
      current.push(
        await elapsedMs(() => attempt(`100.64.4.${i + 1}`, 'throttle-timing-current@test.local', 'wrong guess'))
      );
      legacyRow.push(
        await elapsedMs(() => attempt(`100.64.5.${i + 1}`, 'throttle-timing-legacy@test.local', 'wrong guess'))
      );
      convertedRow.push(
        await elapsedMs(() => attempt(`100.64.6.${i + 1}`, 'throttle-timing-converted@test.local', 'wrong guess'))
      );
    }

    // A legacy row verifies in microseconds; without the stand-in its refusal lands far under 0.6.
    const ratio = median(legacyRow) / median(current);
    expect(ratio).toBeGreaterThan(0.6);
    expect(ratio).toBeLessThan(1.6);
    // A converted row's own verification is the current one: with the stand-in paid on top its refusal lands over 1.6.
    const convertedRatio = median(convertedRow) / median(current);
    expect(convertedRatio).toBeGreaterThan(0.6);
    expect(convertedRatio).toBeLessThan(1.4);
  });

  it('an account that holds no password is refused as a wrong password is, and its refusal takes as long: each try is counted, nothing is written to its row and no session is opened, and at the limit it is told to wait as any account is', async () => {
    await createAccount('throttle-password-held@test.local');
    // A person's row written as the system writes one with no password: the cell is left absent,
    // the way a declared machine account's row stands before its credential is minted.
    const bare = await getDbAsSystem().insert(tables.User, {
      name: 'Throttle User',
      email: 'throttle-password-none@test.local',
      emailVerified: true,
      roles: [],
    });
    const row = async () => await getDbAsSystem().get(tables.User, { id: bare.id });
    const written = await row();
    expect(written.password ?? null).toBeNull();

    /** One wrong try for `email` from `ip`: what the door answered, and how long it took. */
    const timed = async (ip: string, email: string) => {
      let answer: Attempt | undefined;
      const ms = await elapsedMs(async () => {
        answer = await attempt(ip, email, 'wrong guess');
      });
      return { ms, answer: answer as Attempt };
    };
    const held: number[] = [];
    const none: number[] = [];
    // Interleaved, as the samples above are; seven tries keep each account under its own window.
    for (let i = 0; i < 7; i++) {
      held.push((await timed(`100.64.7.${i + 1}`, 'throttle-password-held@test.local')).ms);
      const refused = await timed(`100.64.8.${i + 1}`, 'throttle-password-none@test.local');
      none.push(refused.ms);
      expect(refused.answer.sent).toEqual({ error: WRONG });
      expect(refused.answer.signedInAs).toBeUndefined();
    }

    // A row with no password has nothing to verify: without the stand-in its refusal lands far under 0.6.
    const ratio = median(none) / median(held);
    expect(ratio).toBeGreaterThan(0.6);
    expect(ratio).toBeLessThan(1.6);

    // Each try was counted as a wrong one: three more make ten, and the eleventh is told to wait.
    const email = () => 'throttle-password-none@test.local';
    expect(await errors(3, (i) => `100.64.9.${i + 1}`, email, 'wrong guess')).toEqual(Array(3).fill(WRONG));
    const eleventh = await attempt('100.64.9.50', email(), 'wrong guess');
    expect(eleventh.sent).toEqual({ error: THROTTLED });
    expect(eleventh.signedInAs).toBeUndefined();

    // Nothing was written to the row by any of the eleven: it holds no password still.
    expect(await row()).toEqual(written);
  });

  it('a field that is not text is a blank one: the door answers and never throws', async () => {
    let sent: any;
    const response: any = {
      send: (body: any) => {
        sent = body;
      },
      status: () => response,
    };
    const { request } = await createPassportRequest({
      body: { email: 123, password: { not: 'text' } },
      headers: {},
      socket: { remoteAddress: '198.51.105.1' },
      app: { get: () => false },
    });

    await login.onRequest(request, response);

    expect(sent).toEqual({ error: BLANK });
    expect(request.session.passport?.user).toBeUndefined();
  });

  it('a log-in whose body was not sent as JSON is answered 415 and nothing of it is read: the right password binds no session; sent as JSON, it signs in', async () => {
    await createAccount('throttle-not-json@test.local');
    for (const contentType of ['application/x-www-form-urlencoded', 'text/plain', undefined]) {
      let sent: any;
      let status: number | undefined;
      const response: any = {
        send: (body: any) => {
          sent = body;
        },
        status: (code: number) => {
          status = code;
          return response;
        },
      };
      const { request, events } = await createPassportRequest({
        body: { email: 'throttle-not-json@test.local', password: RIGHT_PASSWORD },
        headers: { 'content-type': contentType },
        socket: { remoteAddress: '198.51.106.1' },
        app: { get: () => false },
      });

      await login.onRequest(request, response);

      expect(status).toBe(415);
      expect(typeof sent.error).toBe('string');
      expect(request.session.passport?.user).toBeUndefined();
      expect(events).toEqual([]);
    }

    const asJson = await attempt('198.51.106.1', 'throttle-not-json@test.local', RIGHT_PASSWORD);
    expect(asJson.sent).toEqual({});
    expect(asJson.signedInAs).toBe('throttle-not-json@test.local');
  });
});

/** The suite's relying party: what the deployment declares, and the page its ceremonies run on. */
const RELYING_PARTY = { id: 'example.test', origin: 'https://app.example.test', name: 'Example' };
const RELYING_PARTY_KEY = '@proteinjs/user-server/PasskeyRelyingParty';
const ORIGIN = { origin: RELYING_PARTY.origin };

const objectCache = () => (SourceRepository.get() as unknown as { objectCache: Record<string, unknown[]> }).objectCache;
const declareRelyingParty = () => {
  objectCache()[RELYING_PARTY_KEY] = [{ getRelyingParty: () => RELYING_PARTY }];
};
const declareNoRelyingParty = () => {
  objectCache()[RELYING_PARTY_KEY] = [];
};

/** The mail a passkey step sends goes to the process's sink, never a transport, in the library's own words. */
const MAIL_KEYS = {
  sender: '@proteinjs/email-server/DefaultEmailConfigFactory',
  passkeyMail: '@proteinjs/user-server/DefaultPasskeyChangedEmailConfigFactory',
};
const originalMailTransport = process.env.EMAIL_TRANSPORT;
const sendMailToTheSink = () => {
  process.env.EMAIL_TRANSPORT = 'sink';
  objectCache()[MAIL_KEYS.sender] = [
    {
      getEmailConfig: () => ({ host: 'smtp.test.local', port: 465, secure: true, from: '"Example" <hi@example.com>' }),
    },
  ];
  objectCache()[MAIL_KEYS.passkeyMail] = [];
};
const restoreMail = () => {
  delete objectCache()[MAIL_KEYS.sender];
  delete objectCache()[MAIL_KEYS.passkeyMail];
  if (originalMailTransport === undefined) {
    delete process.env.EMAIL_TRANSPORT;
  } else {
    process.env.EMAIL_TRANSPORT = originalMailTransport;
  }
};

const accountRow = async (user: User) => await getDbAsSystem().get(tables.User, { id: user.id });
const passkeysOf = async (user: User) => await getDbAsSystem().query(tables.UserPasskey, { scope: user.id });
const challengesOf = async (user: User) => await getDbAsSystem().query(tables.AuthChallenge, { userId: user.id });
const openChallengesOf = async (user: User) => (await challengesOf(user)).filter((challenge) => !challenge.consumedAt);

/** A passkey row written straight into the table: an account that has one, without a ceremony. */
const plantPasskey = async (user: User, credentialId: string) =>
  await getDbAsSystem().insert(tables.UserPasskey, {
    scope: user.id,
    credentialId,
    publicKey: 'cGxhbnRlZC1wdWJsaWMta2V5',
    counter: 0,
    transports: ['internal'],
    aaguid: '00000000-0000-0000-0000-000000000000',
    deviceType: 'singleDevice',
    backedUp: false,
    name: 'Passkey',
  });

/** The password step, with a jar to keep the step's cookie in: what the door answered and the jar. */
const passwordStep = async (ip: string, email: string) => {
  const jar: CookieJar = {};
  const step = await attempt(ip, email, RIGHT_PASSWORD, jar);
  return { jar, step, kind: step.sent?.secondStep?.kind, options: step.sent?.secondStep?.options };
};

/** Sign in with the password and add `authenticator` as the account's first passkey, through the door. */
const enroll = async (ip: string, email: string, authenticator = new SoftwareAuthenticator()) => {
  const { jar, kind, options } = await passwordStep(ip, email);
  expect(kind).toBe('addPasskey');
  const added = await post(ip, { addPasskey: authenticator.register(options, ORIGIN) }, jar);
  expect(added.sent).toEqual({});
  return authenticator;
};

describe('login route: the passkey step of an account that holds an administrative role', () => {
  /**
   * The door answers without waiting for the mail a first enrollment sends, so a case that reads
   * the sink first waits for every telling begun so far (each resolves when its send has ended).
   */
  let tellings: jest.SpyInstance<Promise<void>, Parameters<PasskeyEmails['tell']>>;
  const mailsSettle = async () => {
    await Promise.all(tellings.mock.results.map((telling) => telling.value));
  };

  /** A confirmation of the deletion of the account the suite acts as, by `authenticator`, a passkey that account holds. */
  const deletionConfirmedBy = async (authenticator: SoftwareAuthenticator) => {
    const step = await new Passkeys().beginConfirmation({ act: 'delete' });
    return { token: step.token, assertion: authenticator.assert(step.options, ORIGIN) };
  };

  beforeAll(() => {
    declareRelyingParty();
    sendMailToTheSink();
    tellings = jest.spyOn(PasskeyEmails.prototype, 'tell');
  });
  afterAll(() => {
    tellings.mockRestore();
    declareNoRelyingParty();
    restoreMail();
  });

  it('an account holding an administrative role with a passkey, the right password: the door answers the passkey step and no session is bound', async () => {
    const admin = await createAccount('passkey-headline@test.local', ['admin']);
    await plantPasskey(admin, 'aGVhZGxpbmUtY3JlZGVudGlhbA');

    const { jar, step } = await passwordStep('198.18.1.1', admin.email);

    expect(step.signedInAs).toBeUndefined();
    expect(step.saved).toEqual([]);
    expect(step.sent.secondStep?.kind).toBe('passkey');
    expect(step.sent.secondStep.options.allowCredentials.map((credential: { id: string }) => credential.id)).toEqual([
      'aGVhZGxpbmUtY3JlZGVudGlhbA',
    ]);
    expect(Object.keys(jar)).toHaveLength(1);
  });

  it('the assertion opens the session and its stored record names the passkey; a refused try spends its challenge; the same assertion posted again opens nothing', async () => {
    const admin = await createAccount('passkey-assert@test.local', ['admin']);
    const authenticator = await enroll('198.18.2.1', admin.email);
    const [passkey] = await passkeysOf(admin);
    const ip = '198.18.2.2';

    // A try the door refuses spends its challenge: a good answer to that same challenge, posted
    // with the cookie it came with, opens nothing.
    const { jar, kind, options } = await passwordStep(ip, admin.email);
    expect(kind).toBe('passkey');
    const firstCookie = { ...jar };
    const refused = await post(ip, { passkey: authenticator.assert(options, { ...ORIGIN, userVerified: false }) }, jar);
    expect(refused.sent.secondStep?.kind).toBe('passkey');
    expect(refused.signedInAs).toBeUndefined();
    const late = await post(ip, { passkey: authenticator.assert(options, ORIGIN) }, firstCookie);
    expect(late.sent.restart).toBe(true);
    expect(late.signedInAs).toBeUndefined();

    // The new challenge the refusal was answered with, answered well: the session opens, in one
    // save, carrying the record of the passkey that opened it; the passkey's use is recorded.
    const assertion = authenticator.assert(refused.sent.secondStep.options, ORIGIN);
    const secondCookie = { ...jar };
    const opened = await post(ip, { passkey: assertion }, jar);
    expect(opened.sent).toEqual({});
    expect(opened.signedInAs).toBe(admin.email);
    expect(opened.saved).toHaveLength(1);
    expect(opened.saved[0].secondFactor).toMatchObject({ method: 'passkey', passkeyId: passkey.id });
    expect(jar).toEqual({});
    const [used] = await passkeysOf(admin);
    expect(used.counter).toBe(authenticator.signatureCount);
    expect(used.lastUsedAt).toBeTruthy();

    // The same assertion again, with the cookie it came with: nothing opens.
    const replayed = await post('198.18.2.3', { passkey: assertion }, secondCookie);
    expect(replayed.sent.restart).toBe(true);
    expect(replayed.signedInAs).toBeUndefined();
    expect(replayed.saved).toEqual([]);
  });

  it('with no passkey the door answers the add step; the registration stores one passkey, writes one audit row, mails the account once and opens the session; after it a password alone is answered the passkey step, never the add step', async () => {
    const admin = await createAccount('passkey-add@test.local', ['admin']);
    const authenticator = new SoftwareAuthenticator();
    await mailsSettle();
    MailSink.get().clear();

    const { jar, step, kind, options } = await passwordStep('198.18.3.1', admin.email);
    expect(kind).toBe('addPasskey');
    expect(step.signedInAs).toBeUndefined();
    expect(await passkeysOf(admin)).toEqual([]);

    const added = await post('198.18.3.1', { addPasskey: authenticator.register(options, ORIGIN) }, jar);
    expect(added.sent).toEqual({});
    expect(added.signedInAs).toBe(admin.email);
    const passkeys = await passkeysOf(admin);
    expect(passkeys.map((passkey) => passkey.credentialId)).toEqual([authenticator.credentialId]);
    expect(added.saved).toHaveLength(1);
    expect(added.saved[0].secondFactor).toMatchObject({ method: 'passkey', passkeyId: passkeys[0].id });
    const audit = await getDbAsSystem().query(tables.UserAccountEvent, { target: admin.id });
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor: admin.id, target: admin.id, field: 'passkeys', value: 'added' });
    await mailsSettle();
    expect(
      MailSink.get()
        .list()
        .map((mail) => mail.to)
    ).toEqual([[admin.email]]);

    const next = await passwordStep('198.18.3.2', admin.email);
    expect(next.kind).toBe('passkey');
    expect(next.step.signedInAs).toBeUndefined();
  });

  it('a passkey step whose body was not sent as JSON is refused as the password step is, and nothing of it is read: a good registration stores no passkey and a good assertion opens no session, the step each answered stays open, and the same answer sent as JSON is carried out', async () => {
    const admin = await createAccount('passkey-not-json@test.local', ['admin']);
    const authenticator = new SoftwareAuthenticator();
    const ip = '198.18.60.1';
    const notJson = ['application/x-www-form-urlencoded', 'text/plain'];
    const refusedUnread = (answered: Attempt) => {
      expect(typeof answered.sent.error).toBe('string');
      expect(answered.sent.secondStep).toBeUndefined();
      expect(answered.sent.restart).toBeUndefined();
      expect(answered.signedInAs).toBeUndefined();
      expect(answered.saved).toEqual([]);
      // The step's cookie is neither set nor cleared.
      expect(answered.cookies).toEqual([]);
    };

    // The add step: a registration that would be stored.
    const adding = await passwordStep(ip, admin.email);
    expect(adding.kind).toBe('addPasskey');
    const registration = authenticator.register(adding.options, ORIGIN);
    for (const contentType of notJson) {
      refusedUnread(await post(ip, { addPasskey: registration }, adding.jar, { 'content-type': contentType }));
    }
    expect(await passkeysOf(admin)).toEqual([]);
    expect((await post(ip, { addPasskey: registration }, adding.jar)).sent).toEqual({});
    expect(await passkeysOf(admin)).toHaveLength(1);

    // The passkey step: an assertion that would open the session.
    const asserting = await passwordStep(ip, admin.email);
    expect(asserting.kind).toBe('passkey');
    const assertion = authenticator.assert(asserting.options, ORIGIN);
    for (const contentType of notJson) {
      refusedUnread(await post(ip, { passkey: assertion }, asserting.jar, { 'content-type': contentType }));
    }
    expect(await openChallengesOf(admin)).toHaveLength(1);
    const opened = await post(ip, { passkey: assertion }, asserting.jar);
    expect(opened.sent).toEqual({});
    expect(opened.signedInAs).toBe(admin.email);
  });

  it('a register challenge taken before the account enrolled is refused once it has: still one passkey, no session', async () => {
    // Whoever holds the password takes a register challenge; then the owner enrolls — which voids
    // the account's other register challenges, and no other account's.
    const admin = await createAccount('passkey-race@test.local', ['admin']);
    const other = await createAccount('passkey-race-open@test.local', ['admin']);
    const early = await passwordStep('198.18.4.1', admin.email);
    expect(early.kind).toBe('addPasskey');
    const open = await passwordStep('198.18.4.3', other.email);
    const owner = await enroll('198.18.4.2', admin.email);
    expect(await openChallengesOf(admin)).toEqual([]);
    expect(await openChallengesOf(other)).toHaveLength(1);

    const late = await post(
      '198.18.4.1',
      { addPasskey: new SoftwareAuthenticator().register(early.options, ORIGIN) },
      early.jar
    );
    expect(late.sent.restart).toBe(true);
    expect(late.signedInAs).toBeUndefined();
    expect((await passkeysOf(admin)).map((passkey) => passkey.credentialId)).toEqual([owner.credentialId]);

    // The same, when the challenge was still open as the account came to have a passkey: the
    // enrollment itself counts the account's passkeys again and refuses.
    await plantPasskey(other, 'cmFjZS1wbGFudGVkLWNyZWRlbnRpYWw');
    const second = await post(
      '198.18.4.3',
      { addPasskey: new SoftwareAuthenticator().register(open.options, ORIGIN) },
      open.jar
    );
    expect(second.sent.restart).toBe(true);
    expect(second.signedInAs).toBeUndefined();
    expect((await passkeysOf(other)).map((passkey) => passkey.credentialId)).toEqual([
      'cmFjZS1wbGFudGVkLWNyZWRlbnRpYWw',
    ]);
  });

  it(`another account's passkey answering this account's challenge is refused; a step's options name the account's own passkeys and no others`, async () => {
    const target = await createAccount('passkey-target@test.local', ['admin']);
    const targetPasskey = await enroll('198.18.5.1', target.email);
    const intruder = await createAccount('passkey-intruder@test.local', ['admin']);
    const intruderPasskey = await enroll('198.18.5.2', intruder.email);

    const { jar, options } = await passwordStep('198.18.5.3', target.email);
    expect(options.allowCredentials.map((credential: { id: string }) => credential.id)).toEqual([
      targetPasskey.credentialId,
    ]);

    const refused = await post('198.18.5.3', { passkey: intruderPasskey.assert(options, ORIGIN) }, jar);
    expect(refused.sent.error).toBeTruthy();
    expect(refused.signedInAs).toBeUndefined();
    expect(refused.saved).toEqual([]);
  });

  it('a login challenge posted as addPasskey and a register challenge posted as passkey are both refused', async () => {
    const enrolled = await createAccount('passkey-kinds-enrolled@test.local', ['admin']);
    await enroll('198.18.6.1', enrolled.email);
    const login = await passwordStep('198.18.6.2', enrolled.email);
    expect(login.kind).toBe('passkey');
    const registration = new SoftwareAuthenticator().register(
      { challenge: login.options.challenge, rp: { id: RELYING_PARTY.id } },
      ORIGIN
    );
    const asAdd = await post('198.18.6.2', { addPasskey: registration }, login.jar);
    expect(asAdd.sent.restart).toBe(true);
    expect(asAdd.signedInAs).toBeUndefined();
    expect(await passkeysOf(enrolled)).toHaveLength(1);

    const fresh = await createAccount('passkey-kinds-fresh@test.local', ['admin']);
    const register = await passwordStep('198.18.6.3', fresh.email);
    expect(register.kind).toBe('addPasskey');
    const assertion = new SoftwareAuthenticator().assert(
      { challenge: register.options.challenge, rpId: RELYING_PARTY.id },
      ORIGIN
    );
    const asPasskey = await post('198.18.6.3', { passkey: assertion }, register.jar);
    expect(asPasskey.sent.restart).toBe(true);
    expect(asPasskey.signedInAs).toBeUndefined();
    expect(await passkeysOf(fresh)).toEqual([]);
  });

  it(`a response without user verification is refused, an assertion and a registration alike; a response signed for a sibling host's origin under the same relying-party id is refused`, async () => {
    const admin = await createAccount('passkey-verify@test.local', ['admin']);
    const authenticator = await enroll('198.18.7.1', admin.email);
    const { jar, options } = await passwordStep('198.18.7.2', admin.email);

    const unverified = await post(
      '198.18.7.2',
      { passkey: authenticator.assert(options, { ...ORIGIN, userVerified: false }) },
      jar
    );
    expect(unverified.sent.error).toBeTruthy();
    expect(unverified.signedInAs).toBeUndefined();

    // The sibling's page asks the browser for this relying party's passkey; the request reaches
    // the door from that page, so its Origin header names the sibling too.
    const sibling = 'https://other.example.test';
    const elsewhere = await post(
      '198.18.7.2',
      { passkey: authenticator.assert(unverified.sent.secondStep.options, { origin: sibling }) },
      jar,
      { origin: sibling }
    );
    expect(elsewhere.sent.error).toBeTruthy();
    expect(elsewhere.signedInAs).toBeUndefined();

    const fresh = await createAccount('passkey-verify-fresh@test.local', ['admin']);
    const add = await passwordStep('198.18.7.3', fresh.email);
    const unverifiedAdd = await post(
      '198.18.7.3',
      { addPasskey: new SoftwareAuthenticator().register(add.options, { ...ORIGIN, userVerified: false }) },
      add.jar
    );
    expect(unverifiedAdd.sent.restart).toBe(true);
    expect(unverifiedAdd.signedInAs).toBeUndefined();
    expect(await passkeysOf(fresh)).toEqual([]);
  });

  // AN APP OF THE PRODUCT'S OWN ANSWERS FROM A PLACE OF ITS OWN. A passkey made or used inside an
  // app is answered with the place the device's system writes for that app, which is no page's
  // address. A deployment that has such an app declares that place beside its page origin, and the
  // door then takes a response made there; a place it did not declare is another origin, as it
  // always was. The request itself still comes from the product's own page.
  it(`where the deployment declares the place its own app answers from, a passkey made inside that app is kept and opens the session there; a response from a place it did not declare is refused; and a declaration that hands a page's address as an app's place opens no step`, async () => {
    const appPlace = 'app-place:c3VpdGUtYXBw';
    const declareAppPlaces = (places: string[]) => {
      objectCache()[RELYING_PARTY_KEY] = [{ getRelyingParty: () => ({ ...RELYING_PARTY, appOrigins: places }) }];
    };
    declareAppPlaces([appPlace]);
    try {
      const admin = await createAccount('passkey-app-place@test.local', ['admin']);
      const inTheApp = new SoftwareAuthenticator();
      const adding = await passwordStep('198.18.40.1', admin.email);
      expect(adding.kind).toBe('addPasskey');
      const added = await post(
        '198.18.40.1',
        { addPasskey: inTheApp.register(adding.options, { origin: appPlace }) },
        adding.jar
      );
      expect(added.sent).toEqual({});
      expect(added.signedInAs).toBe(admin.email);
      expect(await passkeysOf(admin)).toHaveLength(1);

      const using = await passwordStep('198.18.40.2', admin.email);
      const opened = await post(
        '198.18.40.2',
        { passkey: inTheApp.assert(using.options, { origin: appPlace }) },
        using.jar
      );
      expect(opened.sent).toEqual({});
      expect(opened.signedInAs).toBe(admin.email);

      const elsewhere = await passwordStep('198.18.40.3', admin.email);
      const refused = await post(
        '198.18.40.3',
        { passkey: inTheApp.assert(elsewhere.options, { origin: 'app-place:YW5vdGhlci1hcHA' }) },
        elsewhere.jar
      );
      expect(refused.sent.error).toBeTruthy();
      expect(refused.signedInAs).toBeUndefined();

      // A page handed in as an app's place would be a second page: the declaration is refused whole.
      declareAppPlaces(['https://other.example.test']);
      const asAPage = await send('198.18.40.4', { email: admin.email, password: RIGHT_PASSWORD });
      expect(asAPage.threw).toBeInstanceOf(Error);
      expect(asAPage.sent).toBeUndefined();
      expect(asAPage.signedInAs).toBeUndefined();
    } finally {
      declareRelyingParty();
    }
  });

  it('a refused assertion is answered with a new challenge that ends when the first would have; the third refusal answers restart; so does any try after five minutes', async () => {
    const admin = await createAccount('passkey-retries@test.local', ['admin']);
    const authenticator = await enroll('198.18.8.1', admin.email);
    const stranger = new SoftwareAuthenticator();
    const ip = '198.18.8.2';

    const { jar, options } = await passwordStep(ip, admin.email);
    const [first] = await openChallengesOf(admin);
    const payload = first.payload as { passwordProvenAt: string };
    expect(first.expiresAt.diff(payload.passwordProvenAt, 'seconds')).toBe(300);

    const once = await post(ip, { passkey: stranger.assert(options, ORIGIN) }, jar);
    expect(once.sent.secondStep?.kind).toBe('passkey');
    const [second] = await openChallengesOf(admin);
    expect(second.id).not.toBe(first.id);
    expect(second.expiresAt.valueOf()).toBe(first.expiresAt.valueOf());

    const twice = await post(ip, { passkey: stranger.assert(once.sent.secondStep.options, ORIGIN) }, jar);
    expect(twice.sent.secondStep?.kind).toBe('passkey');

    const thrice = await post(ip, { passkey: stranger.assert(twice.sent.secondStep.options, ORIGIN) }, jar);
    expect(thrice.sent.restart).toBe(true);
    expect(thrice.sent.secondStep).toBeUndefined();
    expect([once, twice, thrice].map((answer) => answer.signedInAs)).toEqual([undefined, undefined, undefined]);
    expect(await openChallengesOf(admin)).toEqual([]);

    // After the five minutes, the right passkey opens nothing either.
    const lapsing = await passwordStep('198.18.8.3', admin.email);
    const [open] = await openChallengesOf(admin);
    await getDbAsSystem().update(tables.AuthChallenge, { id: open.id, expiresAt: moment().subtract(1, 'second') });
    const lapsed = await post('198.18.8.3', { passkey: authenticator.assert(lapsing.options, ORIGIN) }, lapsing.jar);
    expect(lapsed.sent.restart).toBe(true);
    expect(lapsed.signedInAs).toBeUndefined();
  });

  it('an administrative account whose deletion is pending: the password alone does not restore it; the passkey step restores it and opens the session; a deactivated one is refused at the second step', async () => {
    const pending = await createAccount('passkey-pending@test.local', ['admin']);
    const authenticator = await enroll('198.18.9.1', pending.email);
    testEnv.actAs(pending);
    await new AccountDeletion().requestDeletion(await deletionConfirmedBy(authenticator));
    expect((await accountRow(pending)).status).toBe('deactivated');

    const { jar, kind, options } = await passwordStep('198.18.9.2', pending.email);
    expect(kind).toBe('passkey');
    expect((await accountRow(pending)).status).toBe('deactivated');
    expect(await getDbAsSystem().get(tables.AccountDeletion, { userId: pending.id })).toBeTruthy();

    const opened = await post('198.18.9.2', { passkey: authenticator.assert(options, ORIGIN) }, jar);
    expect(opened.sent).toEqual({});
    expect(opened.signedInAs).toBe(pending.email);
    expect((await accountRow(pending)).status).toBe('active');
    expect(await getDbAsSystem().get(tables.AccountDeletion, { userId: pending.id })).toBeFalsy();

    // Deactivated by staff between the password and the passkey: the second step refuses.
    const deactivated = await createAccount('passkey-deactivated@test.local', ['admin']);
    const key = await enroll('198.18.9.3', deactivated.email);
    const step = await passwordStep('198.18.9.4', deactivated.email);
    await getDbAsSystem().update(tables.User, { id: deactivated.id, status: 'deactivated' });
    const refused = await post('198.18.9.4', { passkey: key.assert(step.options, ORIGIN) }, step.jar);
    expect(refused.sent.restart).toBe(true);
    expect(refused.signedInAs).toBeUndefined();
  });

  it('a declared machine account holding an administrative role signs in with its secret alone; a row marked machine by hand that is not loaded from source is answered the second step', async () => {
    const secret = 'a-generated-machine-secret';
    await getDbAsSystem().insert(tables.User, {
      name: 'Declared machine',
      email: 'passkey-machine@test.local',
      password: createHash('sha256').update(secret).digest('hex'),
      emailVerified: true,
      roles: ['admin'],
      isLoadedFromSource: true,
      machine: true,
    });
    const machine = await attempt('198.18.10.1', 'passkey-machine@test.local', secret);
    expect(machine.sent).toEqual({});
    expect(machine.signedInAs).toBe('passkey-machine@test.local');

    const marked = await createAccount('passkey-marked@test.local', ['admin']);
    await getDbAsSystem().update(tables.User, { id: marked.id, machine: true });
    const person = await passwordStep('198.18.10.2', marked.email);
    expect(person.kind).toBe('addPasskey');
    expect(person.step.signedInAs).toBeUndefined();
  });

  it('with no relying party declared, an account holding admin signs in with the password alone', async () => {
    const admin = await createAccount('passkey-undeclared@test.local', ['admin']);
    declareNoRelyingParty();
    try {
      const signedIn = await attempt('198.18.11.1', admin.email, RIGHT_PASSWORD);
      expect(signedIn.sent).toEqual({});
      expect(signedIn.signedInAs).toBe(admin.email);
    } finally {
      declareRelyingParty();
    }
  });

  it('the two unique keys hold: a credential already enrolled on one account enrolls nothing on another; a second challenge under one token hash is refused', async () => {
    const holder = await createAccount('passkey-unique-holder@test.local', ['admin']);
    const authenticator = await enroll('198.18.12.1', holder.email);
    const other = await createAccount('passkey-unique-other@test.local', ['admin']);

    const { jar, options } = await passwordStep('198.18.12.2', other.email);
    const again = await post('198.18.12.2', { addPasskey: authenticator.register(options, ORIGIN) }, jar);
    expect(again.sent.restart).toBe(true);
    expect(again.signedInAs).toBeUndefined();
    expect(await passkeysOf(other)).toEqual([]);
    expect(await passkeysOf(holder)).toHaveLength(1);

    const challenge = {
      kind: 'webauthn_login' as const,
      tokenHash: createHash('sha256').update('one token').digest('hex'),
      userId: holder.id,
      payload: {},
      expiresAt: moment().add(5, 'minutes'),
    };
    await getDbAsSystem().insert(tables.AuthChallenge, challenge);
    await expect(getDbAsSystem().insert(tables.AuthChallenge, challenge)).rejects.toThrow();
  });

  it('an account being purged is refused with no session: on the password alone when it need not use a passkey, and with restart at the passkey step — which passed — when it must', async () => {
    const purging = async (user: User, passkey?: SoftwareAuthenticator) => {
      testEnv.actAs(user);
      await new AccountDeletion().requestDeletion(
        passkey ? await deletionConfirmedBy(passkey) : { password: RIGHT_PASSWORD }
      );
      const deletion = await getDbAsSystem().get(tables.AccountDeletion, { userId: user.id });
      await getDbAsSystem().update(tables.AccountDeletion, { id: deletion.id, phase: 'purging' });
    };
    const person = await createAccount('passkey-purging-person@test.local');
    await purging(person);
    const admin = await createAccount('passkey-purging@test.local', ['admin']);
    const authenticator = await enroll('198.18.13.1', admin.email);
    await purging(admin, authenticator);

    const alone = await attempt('198.18.13.2', person.email, RIGHT_PASSWORD);
    expect(alone.sent).toEqual({ error: expect.any(String) });
    expect(alone.signedInAs).toBeUndefined();
    expect(alone.saved).toEqual([]);

    // The passkey step itself passes (the passkey's use is recorded): it is the session that
    // cannot open. The challenge is spent and the cookie gone, so the answer sends the page back
    // to the password — one of the step's three shapes, never an error alone.
    const { jar, kind, options } = await passwordStep('198.18.13.3', admin.email);
    expect(kind).toBe('passkey');
    const passed = await post('198.18.13.3', { passkey: authenticator.assert(options, ORIGIN) }, jar);
    expect(passed.sent).toEqual({ error: alone.sent.error, restart: true });
    expect(passed.signedInAs).toBeUndefined();
    expect(passed.saved).toEqual([]);
    expect(jar).toEqual({});
    expect((await passkeysOf(admin))[0].lastUsedAt).toBeTruthy();
    expect((await accountRow(admin)).status).toBe('deactivated');
  });

  it('a restore that fails opens no session and tells the page nothing of the failure: the password alone is answered plain words, the passkey step the same words with restart', async () => {
    const person = await createAccount('passkey-restore-fails-person@test.local');
    const admin = await createAccount('passkey-restore-fails@test.local', ['admin']);
    const authenticator = await enroll('198.18.14.1', admin.email);
    const { jar, options } = await passwordStep('198.18.14.2', admin.email);
    const detail = 'a watcher failed while restoring grant 7f3a';
    const restore = jest.spyOn(AccountDeletion.prototype, 'cancelPendingDeletion').mockRejectedValue(new Error(detail));
    try {
      const alone = await attempt('198.18.14.3', person.email, RIGHT_PASSWORD);
      expect(alone.sent).toEqual({ error: expect.any(String) });
      expect(alone.sent.error).not.toContain(detail);
      expect(alone.signedInAs).toBeUndefined();
      expect(alone.saved).toEqual([]);

      const passed = await post('198.18.14.2', { passkey: authenticator.assert(options, ORIGIN) }, jar);
      expect(passed.sent).toEqual({ error: alone.sent.error, restart: true });
      expect(passed.signedInAs).toBeUndefined();
      expect(passed.saved).toEqual([]);
      expect(jar).toEqual({});
    } finally {
      restore.mockRestore();
    }
  });

  it('the step cookie as the response sets and clears it: HttpOnly, Secure outside development, SameSite=Strict, the login path, and a life of what remains of the five minutes', async () => {
    const admin = await createAccount('passkey-cookie@test.local', ['admin']);
    const authenticator = await enroll('198.18.15.1', admin.email);
    const standing = { httpOnly: true, secure: true, sameSite: 'strict', path: routes.login.path };
    const development = process.env.DEVELOPMENT;
    delete process.env.DEVELOPMENT;
    try {
      // Set by the password step, for the step's five minutes.
      const { jar, step, options } = await passwordStep('198.18.15.2', admin.email);
      expect(step.cookies).toHaveLength(1);
      const [first] = step.cookies;
      expect(first).toMatchObject({ act: 'set', options: standing });
      expect(first.options.maxAge).toBeGreaterThan(240_000);
      expect(first.options.maxAge).toBeLessThanOrEqual(300_000);

      // Four minutes on (the challenge's end is moved to a minute from now), a refused try is
      // answered with a new challenge, and its cookie lives the minute that remains.
      const [open] = await openChallengesOf(admin);
      await getDbAsSystem().update(tables.AuthChallenge, { id: open.id, expiresAt: moment().add(1, 'minute') });
      const unverified = authenticator.assert(options, { ...ORIGIN, userVerified: false });
      const refused = await post('198.18.15.2', { passkey: unverified }, jar);
      expect(refused.cookies).toHaveLength(1);
      expect(refused.cookies[0]).toMatchObject({ act: 'set', name: first.name, options: standing });
      expect(refused.cookies[0].options.maxAge).toBeGreaterThan(30_000);
      expect(refused.cookies[0].options.maxAge).toBeLessThanOrEqual(60_000);

      // Cleared when the step passes, with the attributes it was set with: a clear that names
      // another path clears nothing in a browser.
      const assertion = authenticator.assert(refused.sent.secondStep.options, ORIGIN);
      const opened = await post('198.18.15.2', { passkey: assertion }, jar);
      expect(opened.sent).toEqual({});
      expect(opened.cookies).toHaveLength(1);
      expect(opened.cookies[0]).toMatchObject({ act: 'clear', name: first.name, options: standing });

      // In development the cookie rides plain http, as the session's own does.
      process.env.DEVELOPMENT = 'true';
      const local = await passwordStep('198.18.15.3', admin.email);
      expect(local.step.cookies).toHaveLength(1);
      expect(local.step.cookies[0]).toMatchObject({ act: 'set', options: { ...standing, secure: false } });
    } finally {
      if (development === undefined) {
        delete process.env.DEVELOPMENT;
      } else {
        process.env.DEVELOPMENT = development;
      }
    }
  });

  it('a throttled passkey step answers the throttled words with restart and clears the cookie: a good assertion from a client whose window is spent opens nothing', async () => {
    const admin = await createAccount('passkey-throttled@test.local', ['admin']);
    const authenticator = await enroll('198.18.16.1', admin.email);
    const { jar, options } = await passwordStep('198.18.16.2', admin.email);
    // Fifty tries that are not successes spend a client's window (blank ones judge no password).
    const spent = () => '198.18.16.3';
    expect(await errors(50, spent, () => '', '')).toEqual(Array(50).fill(BLANK));

    const throttled = await post(spent(), { passkey: authenticator.assert(options, ORIGIN) }, jar);

    expect(throttled.sent).toEqual({ error: THROTTLED, restart: true });
    expect(throttled.signedInAs).toBeUndefined();
    expect(throttled.saved).toEqual([]);
    expect(throttled.cookies.map((cookie) => cookie.act)).toEqual(['clear']);
    expect(jar).toEqual({});
  });

  it('a passed passkey step forgives its try, as a correct password does: a sign-in leaves the window of its client where it was', async () => {
    const admin = await createAccount('passkey-forgiven@test.local', ['admin']);
    const authenticator = await enroll('198.18.17.1', admin.email);
    // Forty-nine tries that are not successes: the client has one left before its window shuts.
    const client = () => '198.18.17.2';
    const blank = () => '';
    expect(await errors(49, client, blank, '')).toEqual(Array(49).fill(BLANK));

    const { jar, options } = await passwordStep(client(), admin.email);
    const opened = await post(client(), { passkey: authenticator.assert(options, ORIGIN) }, jar);
    expect(opened.sent).toEqual({});
    expect(opened.signedInAs).toBe(admin.email);

    // Neither request of the sign-in was counted: the one try left is still there, and only that one.
    expect(await errors(2, client, blank, '')).toEqual([BLANK, THROTTLED]);
  });

  it('the first enrollment is one transaction: when its audit row cannot be written, no passkey is stored and no session opens', async () => {
    const admin = await createAccount('passkey-atomic@test.local', ['admin']);
    const { jar, options } = await passwordStep('198.18.18.1', admin.email);
    await mailsSettle();
    MailSink.get().clear();
    const insert = Db.prototype.insert;
    const auditFails = jest.spyOn(Db.prototype, 'insert').mockImplementation(function (this: any, table, ...rest) {
      return table.name === tables.UserAccountEvent.name
        ? Promise.reject(new Error('the audit row could not be written'))
        : insert.call(this, table, ...rest);
    });
    let failed: Attempt;
    try {
      failed = await send('198.18.18.1', { addPasskey: new SoftwareAuthenticator().register(options, ORIGIN) }, jar);
    } finally {
      auditFails.mockRestore();
    }

    // A write the database refuses is a failure, not one of the step's answers: the door throws
    // it — only a credential that is already a passkey is answered as a refusal.
    expect((failed.threw as Error | undefined)?.message).toBe('the audit row could not be written');
    expect(failed.sent).toBeUndefined();
    expect(failed.signedInAs).toBeUndefined();
    expect(failed.saved).toEqual([]);
    expect(await passkeysOf(admin)).toEqual([]);
    expect(await getDbAsSystem().query(tables.UserAccountEvent, { target: admin.id })).toEqual([]);
    await mailsSettle();
    expect(MailSink.get().list()).toEqual([]);
  });

  describe('the built-in default admin, an identity with no account row that can hold no passkey', () => {
    const address = 'passkey-default-admin@test.local';
    const password = 'a-bootstrap-password';
    const credentials = DefaultAdminCredentials as unknown as {
      CREDENTIALS?: { username: string; password: string };
    };

    beforeAll(() => {
      credentials.CREDENTIALS = { username: address, password };
    });
    afterAll(() => {
      credentials.CREDENTIALS = undefined;
    });

    it('where no relying party is declared it signs in with its credentials, as before', async () => {
      declareNoRelyingParty();
      try {
        // Its address alone opens nothing: another password is refused as any wrong one is.
        const wrong = await attempt('198.18.19.101', address, 'not-the-bootstrap-password');
        expect(wrong.sent).toEqual({ error: WRONG });
        expect(wrong.signedInAs).toBeUndefined();

        const signedIn = await attempt('198.18.19.100', address, password);
        expect(signedIn.sent).toEqual({});
        expect(signedIn.signedInAs).toBe(address);
      } finally {
        declareRelyingParty();
      }
    });

    it('where a relying party is declared the door refuses it as it refuses a wrong password — no session, no step, counted as a refused try — with one line for the operator that names it by digest', async () => {
      const refusals: Attempt[] = [];
      const log = await LogCapture.during(async () => {
        refusals.push(await attempt('198.18.19.1', address, password));
      });
      const [refused] = refusals;
      expect(refused.sent).toEqual({ error: WRONG });
      expect(refused.signedInAs).toBeUndefined();
      expect(refused.saved).toEqual([]);
      expect(refused.cookies).toEqual([]);
      const lines = log.lines.map(plain).filter((line) => line.includes('Sign-in refused'));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain('default admin');
      expect(fieldsOn(log, 'Sign-in refused', 'account')).toEqual([expect.stringMatching(/^[0-9a-f]{16}$/)]);
      expect(plain(log.text).toLowerCase()).not.toContain('passkey-default-admin');

      // The door asks who the address signs in as, as the session cache will: an account row at
      // the default admin's address, signed in with its own password and typed in another case,
      // would be bound a session that resolves as the default admin — refused the same.
      await createAccount(address);
      const row = await attempt('198.18.19.2', 'Passkey-Default-Admin@Test.local', RIGHT_PASSWORD);
      expect(row.sent).toEqual({ error: WRONG });
      expect(row.signedInAs).toBeUndefined();

      // Ordinary refusals: eight more are judged, and the account's window shuts on the eleventh try.
      const ip = (i: number) => `198.18.19.${i + 10}`;
      expect(await errors(8, ip, () => address, password)).toEqual(Array(8).fill(WRONG));
      expect((await attempt('198.18.19.50', address, password)).sent).toEqual({ error: THROTTLED });
    });

    it('an account of its own beside the declared default admin is itself at the door: its password opens its own session, and it is not refused as the default admin', async () => {
      const person = await createAccount('passkey-beside-default-admin@test.local');

      const signedIn = await attempt('198.18.19.60', person.email, RIGHT_PASSWORD);

      expect(signedIn.sent).toEqual({});
      expect(signedIn.signedInAs).toBe(person.email);
    });

    it('its address opens on the declared credentials alone: an account row that holds the address — in another case, with a password of its own, written directly — is refused as a wrong password is and bound no session, where no relying party is declared as where one is; the declared password still signs in', async () => {
      const declared = 'Passkey-Held-Admin@Test.local';
      credentials.CREDENTIALS = { username: declared, password };
      // A row at the address, as one written before every door refused the address to a row stands.
      await createAccount(declared.toLowerCase());
      try {
        for (const declare of [declareNoRelyingParty, declareRelyingParty]) {
          declare();
          const own = await attempt('198.18.19.90', 'passkey-HELD-admin@test.local', RIGHT_PASSWORD);
          expect(own.sent).toEqual({ error: WRONG });
          expect(own.signedInAs).toBeUndefined();
          expect(own.saved).toEqual([]);
        }

        declareNoRelyingParty();
        const signedIn = await attempt('198.18.19.91', declared, password);
        expect(signedIn.sent).toEqual({});
        expect(signedIn.signedInAs).toBe(declared.toLowerCase());
      } finally {
        declareRelyingParty();
        credentials.CREDENTIALS = { username: address, password };
      }
    });

    it('declared with a capital in its username it is the default admin however its address is typed: refused where a relying party is declared, signed in where none is', async () => {
      const declared = 'Passkey-Capital-Admin@Test.local';
      credentials.CREDENTIALS = { username: declared, password };
      try {
        // As declared, and as a session would be bound: the same identity, so the same refusal.
        const typed = [declared, declared.toLowerCase()];
        for (let i = 0; i < typed.length; i++) {
          const refused = await attempt(`198.18.19.${70 + i}`, typed[i], password);
          expect(refused.sent).toEqual({ error: WRONG });
          expect(refused.signedInAs).toBeUndefined();
          expect(refused.saved).toEqual([]);
        }

        declareNoRelyingParty();
        const signedIn = await attempt('198.18.19.80', declared.toLowerCase(), password);
        expect(signedIn.sent).toEqual({});
        expect(signedIn.signedInAs).toBe(declared.toLowerCase());
      } finally {
        declareRelyingParty();
        credentials.CREDENTIALS = { username: address, password };
      }
    });
  });
});

/** A product's registered answer to which ways of signing in are on for every account. */
const SIGN_IN_METHODS_KEY = '@proteinjs/user-server/EnabledSignInMethods';
const turnPasskeysOnForEveryone = () => {
  objectCache()[SIGN_IN_METHODS_KEY] = [{ passkeysForEveryone: async () => true }];
};
const turnPasskeysOffForEveryone = () => {
  objectCache()[SIGN_IN_METHODS_KEY] = [];
};
const AUTHENTICATED_USER_REPO_KEY = '@proteinjs/user-auth/AuthenticatedUserRepo';
const nobodySignedIn = () => testEnv.actAs(guestUser as unknown as User);

/** The user handle a passkey made for `user` answers with: the account id's bytes, base64url. */
const handleOf = (user: Pick<User, 'id'>) =>
  Buffer.from(user.id, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** `user` holds `authenticator` as its passkey: a real registration, verified and stored by the rows' owner. */
const holdPasskey = async (user: User, authenticator = new SoftwareAuthenticator()) => {
  const verifier = WebAuthnVerifier.forDeclaredRelyingParty();
  const options = await verifier.registrationOptions(user, []);
  const verdict = await verifier.verifyRegistration(authenticator.register(options, ORIGIN), options.challenge);
  if (!verdict.verified) {
    throw new Error(`the suite's own registration did not verify: ${verdict.reason}`);
  }
  await new UserPasskeys().insertFirst(user.id, verdict.credential);
  return authenticator;
};

/** The tap: the empty body that begins a passkey log-in, with a jar to keep the step's cookie in. */
const tap = async (ip: string, jar: CookieJar = {}) => {
  const begun = await post(ip, {}, jar, {}, passkeyLogin);
  return { jar, begun, options: begun.sent?.options };
};

/** The device's answer to a begun log-in, posted with the browser's cookies. */
const answerTap = async (ip: string, passkey: unknown, jar: CookieJar) =>
  await post(ip, { passkey }, jar, {}, passkeyLogin);

/** A whole log-in from `ip`: the tap, then `authenticator`'s answer carrying `user`'s handle. */
const logInWithPasskey = async (
  ip: string,
  authenticator: SoftwareAuthenticator,
  user: Pick<User, 'id'>,
  ceremony: { userVerified?: boolean } = {}
) => {
  const { jar, options } = await tap(ip);
  return await answerTap(
    ip,
    authenticator.assert(options, { ...ORIGIN, userHandle: handleOf(user), ...ceremony }),
    jar
  );
};

/** The challenge rows that name no account, oldest first. */
const anonymousSteps = async () =>
  (await getDbAsSystem().query(tables.AuthChallenge, {}))
    .filter((row) => !row.userId)
    .sort((a, b) => a.created.valueOf() - b.created.valueOf());

describe('passkey login route: a log-in by a passkey alone, where passkeys are on for every account', () => {
  let tellings: jest.SpyInstance<Promise<void>, Parameters<PasskeyEmails['tell']>>;
  const ordinary = async (email: string) => await testEnv.createUser({ name: 'Passkey Person', email });
  const noSession = (answered: Attempt) => {
    expect(answered.signedInAs).toBeUndefined();
    expect(answered.saved).toEqual([]);
  };

  beforeAll(() => {
    declareRelyingParty();
    sendMailToTheSink();
    turnPasskeysOnForEveryone();
    objectCache()[AUTHENTICATED_USER_REPO_KEY] = [new UserRepo()];
    nobodySignedIn();
    tellings = jest.spyOn(PasskeyEmails.prototype, 'tell');
  });
  afterAll(async () => {
    await Promise.all(tellings.mock.results.map((telling) => telling.value));
    tellings.mockRestore();
    nobodySignedIn();
    delete objectCache()[AUTHENTICATED_USER_REPO_KEY];
    (UserAuth as unknown as { userRepo?: unknown }).userRepo = undefined;
    turnPasskeysOffForEveryone();
    declareNoRelyingParty();
    restoreMail();
  });

  it('a person with a passkey logs in with nothing typed: the session is their own account’s, opened in one save that carries no second-factor record, and the passkey’s use is recorded', async () => {
    const nora = await ordinary('passkey-login-nora@test.local');
    const omar = await ordinary('passkey-login-omar@test.local');
    const norasPhone = await holdPasskey(nora);
    await holdPasskey(omar);
    const ip = '198.19.1.1';

    // The tap is answered the sheet's options, naming no passkey; the step's token is in a cookie alone.
    const { jar, begun, options } = await tap(ip);
    expect(Object.keys(begun.sent)).toEqual(['options']);
    expect(options.allowCredentials).toEqual([]);
    expect(options.userVerification).toBe('required');
    expect(Object.keys(jar)).toHaveLength(1);
    expect(JSON.stringify(begun.sent)).not.toContain(Object.values(jar)[0]);
    noSession(begun);

    // The device's answer names its account: the session is that account's and no other's.
    const opened = await answerTap(ip, norasPhone.assert(options, { ...ORIGIN, userHandle: handleOf(nora) }), jar);
    expect(opened.sent).toEqual({});
    expect(opened.signedInAs).toBe(nora.email);
    expect(opened.saved).toHaveLength(1);
    expect(opened.saved[0].passport).toEqual({ user: nora.email });
    expect(opened.saved[0].secondFactor).toBeUndefined();
    expect(jar).toEqual({});
    const [used] = await passkeysOf(nora);
    expect(used.counter).toBe(norasPhone.signatureCount);
    expect(used.lastUsedAt).toBeTruthy();
    expect((await passkeysOf(omar))[0].lastUsedAt).toBeFalsy();
  });

  it('a passkey that no account holds logs nobody in and is answered that ending by its name: a passkey that was removed, a handle that names no account, another account’s passkey, an answer with no handle and one that does not verify all end the same way', async () => {
    const nora = await ordinary('passkey-login-unknown-nora@test.local');
    const omar = await ordinary('passkey-login-unknown-omar@test.local');
    const norasPhone = await holdPasskey(nora);
    const removed = await holdPasskey(omar);
    await getDbAsSystem().delete(tables.UserPasskey, { scope: omar.id });
    const nobody = { id: '00000000-0000-1000-8000-000000000000' };

    const withNoHandle = await tap('198.19.2.5');
    const answers = [
      await logInWithPasskey('198.19.2.1', removed, omar),
      await logInWithPasskey('198.19.2.2', norasPhone, nobody),
      await logInWithPasskey('198.19.2.3', norasPhone, omar),
      await logInWithPasskey('198.19.2.4', norasPhone, nora, { userVerified: false }),
      await answerTap('198.19.2.5', norasPhone.assert(withNoHandle.options, ORIGIN), withNoHandle.jar),
    ];

    for (const refused of answers) {
      expect(refused.sent).toEqual({ ending: 'unknown-passkey' });
      noSession(refused);
    }
  });

  it('an account that must use a passkey is logged in by its passkey alone, once its answer has verified and not before: the session is its own, opened in one save that carries the record of that passkey; proven to the one end without its passkey it is not signed in; and its password and passkey step open it as before', async () => {
    const admin = await createAccount('passkey-login-admin@test.local', ['admin']);
    const key = await holdPasskey(admin);
    const [held] = await passkeysOf(admin);

    const unverified = await logInWithPasskey('198.19.3.1', key, admin, { userVerified: false });
    expect(unverified.sent).toEqual({ ending: 'unknown-passkey' });
    noSession(unverified);

    const verified = await logInWithPasskey('198.19.3.2', key, admin);
    expect(verified.sent).toEqual({});
    expect(verified.signedInAs).toBe(admin.email);
    expect(verified.saved).toHaveLength(1);
    expect(verified.saved[0].passport).toEqual({ user: admin.email });
    expect(verified.saved[0].secondFactor).toMatchObject({ method: 'passkey', passkeyId: held.id });

    // The same account at the one end of every sign-in, from a way in that proved it without its
    // passkey: no session opens, and the way in is told the account logs in its own way first.
    const elsewhere = await createPassportRequest({ socket: { remoteAddress: '198.19.3.4' } });
    expect(await new SignInCompletion().signIn(elsewhere.request, await accountRow(admin))).toEqual({
      ending: 'password-first',
    });
    expect(elsewhere.request.session.passport).toBeUndefined();
    expect(elsewhere.saved).toEqual([]);

    const { jar, kind, options } = await passwordStep('198.19.3.3', admin.email);
    expect(kind).toBe('passkey');
    const opened = await post('198.19.3.3', { passkey: key.assert(options, ORIGIN) }, jar);
    expect(opened.signedInAs).toBe(admin.email);
    expect(opened.saved[0].secondFactor).toMatchObject({ method: 'passkey' });
  });

  it('a deactivated account is refused in the log-in’s own words once its answer has verified and not before; an account waiting to be deleted is restored and logged in; one that is being deleted is refused and no session is opened', async () => {
    const deactivated = await createAccount('passkey-login-deactivated@test.local');
    const itsKey = await holdPasskey(deactivated);
    await getDbAsSystem().update(tables.User, { id: deactivated.id, status: 'deactivated' });
    const byPassword = await attempt('198.19.4.1', deactivated.email, RIGHT_PASSWORD);
    expect(byPassword.sent).toEqual({ error: expect.any(String) });

    const unverified = await logInWithPasskey('198.19.4.2', itsKey, deactivated, { userVerified: false });
    expect(unverified.sent).toEqual({ ending: 'unknown-passkey' });
    const refused = await logInWithPasskey('198.19.4.3', itsKey, deactivated);
    expect(refused.sent).toEqual({ error: byPassword.sent.error });
    noSession(refused);

    // Waiting to be deleted: logging in is the cancel, and the session opens on the restored account.
    const pending = await createAccount('passkey-login-pending@test.local');
    const pendingKey = await holdPasskey(pending);
    testEnv.actAs(pending);
    await new AccountDeletion().requestDeletion({ password: RIGHT_PASSWORD });
    nobodySignedIn();
    expect((await accountRow(pending)).status).toBe('deactivated');
    const restored = await logInWithPasskey('198.19.4.4', pendingKey, pending);
    expect(restored.sent).toEqual({});
    expect(restored.signedInAs).toBe(pending.email);
    expect((await accountRow(pending)).status).toBe('active');
    expect(await getDbAsSystem().get(tables.AccountDeletion, { userId: pending.id })).toBeFalsy();

    // Being deleted: the passkey verified, and it is the session that cannot open.
    const purging = await createAccount('passkey-login-purging@test.local');
    const purgingKey = await holdPasskey(purging);
    testEnv.actAs(purging);
    await new AccountDeletion().requestDeletion({ password: RIGHT_PASSWORD });
    nobodySignedIn();
    const deletion = await getDbAsSystem().get(tables.AccountDeletion, { userId: purging.id });
    await getDbAsSystem().update(tables.AccountDeletion, { id: deletion.id, phase: 'purging' });
    const purgingByPassword = await attempt('198.19.4.5', purging.email, RIGHT_PASSWORD);
    const gone = await logInWithPasskey('198.19.4.6', purgingKey, purging);
    expect(gone.sent).toEqual({ error: purgingByPassword.sent.error });
    noSession(gone);
    expect((await accountRow(purging)).status).toBe('deactivated');
  });

  it('a browser that is already signed in stays the person it was: another account’s passkey answering there opens no session over it', async () => {
    const nora = await ordinary('passkey-login-signed-in-nora@test.local');
    const omar = await ordinary('passkey-login-signed-in-omar@test.local');
    const omarsPhone = await holdPasskey(omar);

    testEnv.actAs(nora);
    try {
      const answered = await logInWithPasskey('198.19.5.1', omarsPhone, omar);
      expect(answered.sent).toEqual({});
      noSession(answered);
    } finally {
      nobodySignedIn();
    }
  });

  it('one answer from a device logs in once, and only inside the step’s five minutes: the step names no account and is claimed by this route alone, and its token rides a cookie on the route’s own path and no body', async () => {
    const nora = await ordinary('passkey-login-step@test.local');
    const phone = await holdPasskey(nora);
    const answerFor = (options: { challenge: string }) =>
      phone.assert(options, { ...ORIGIN, userHandle: handleOf(nora) });
    const standing = { httpOnly: true, secure: true, sameSite: 'strict', path: routes.passkeyLogin.path };
    const development = process.env.DEVELOPMENT;
    delete process.env.DEVELOPMENT;
    try {
      // The tap writes one row that names no account and lives five minutes, and sets one cookie.
      const before = (await anonymousSteps()).map((row) => row.id);
      const { jar, begun, options } = await tap('198.19.6.1');
      const [step, ...others] = (await anonymousSteps()).filter((row) => !before.includes(row.id));
      expect(others).toEqual([]);
      expect(step.userId ?? null).toBeNull();
      expect(step.consumedAt ?? null).toBeNull();
      const life = step.expiresAt.diff(moment(), 'seconds');
      expect(life).toBeGreaterThan(240);
      expect(life).toBeLessThanOrEqual(300);
      expect(begun.cookies).toHaveLength(1);
      expect(begun.cookies[0]).toMatchObject({ act: 'set', name: Object.keys(jar)[0], options: standing });
      expect(begun.cookies[0].options.maxAge).toBeGreaterThan(240_000);
      expect(begun.cookies[0].options.maxAge).toBeLessThanOrEqual(300_000);
      const token = Object.values(jar)[0];

      // The log-in's own passkey step does not answer this step's token: it opens nothing there.
      const elsewhere = await post('198.19.6.2', { passkey: answerFor(options) }, { [SignInSecondStep.COOKIE]: token });
      expect(elsewhere.sent.restart).toBe(true);
      noSession(elsewhere);
      // ...and a token is good once, whoever spent it: the step is over at its own route too.
      const spent = await answerTap('198.19.6.1', answerFor(options), jar);
      expect(spent.sent).toEqual({ ending: 'did-not-finish' });
      noSession(spent);
      expect(spent.cookies.map((cookie) => cookie.act)).toEqual(['clear']);
      expect(spent.cookies[0]).toMatchObject({ name: begun.cookies[0].name, options: standing });

      // One answer opens the session once: the same answer again, with the cookie it came with, opens nothing.
      const again = await tap('198.19.6.3');
      const cookie = { ...again.jar };
      const assertion = answerFor(again.options);
      const opened = await answerTap('198.19.6.3', assertion, again.jar);
      expect(opened.sent).toEqual({});
      expect(opened.signedInAs).toBe(nora.email);
      expect(again.jar).toEqual({});
      const replayed = await answerTap('198.19.6.4', assertion, cookie);
      expect(replayed.sent).toEqual({ ending: 'did-not-finish' });
      noSession(replayed);

      // After its five minutes the right passkey opens nothing.
      const known = (await anonymousSteps()).map((row) => row.id);
      const late = await tap('198.19.6.5');
      const [lapsing] = (await anonymousSteps()).filter((row) => !known.includes(row.id));
      await getDbAsSystem().update(tables.AuthChallenge, { id: lapsing.id, expiresAt: moment().subtract(1, 'second') });
      const lapsed = await answerTap('198.19.6.5', answerFor(late.options), late.jar);
      expect(lapsed.sent).toEqual({ ending: 'did-not-finish' });
      noSession(lapsed);

      // A step that names an account is not this route's to claim: the passkey step of a log-in, presented here.
      const admin = await createAccount('passkey-login-step-admin@test.local', ['admin']);
      const adminKey = await holdPasskey(admin);
      const second = await passwordStep('198.19.6.6', admin.email);
      const misplaced = await answerTap(
        '198.19.6.6',
        adminKey.assert(second.options, { ...ORIGIN, userHandle: handleOf(admin) }),
        { [begun.cookies[0].name]: second.jar[SignInSecondStep.COOKIE] }
      );
      expect(misplaced.sent).toEqual({ ending: 'did-not-finish' });
      noSession(misplaced);

      // In development the cookie rides plain http, as the session's own does.
      process.env.DEVELOPMENT = 'true';
      const local = await tap('198.19.6.7');
      expect(local.begun.cookies[0]).toMatchObject({ act: 'set', options: { ...standing, secure: false } });
    } finally {
      if (development === undefined) {
        delete process.env.DEVELOPMENT;
      } else {
        process.env.DEVELOPMENT = development;
      }
    }
  });

  it('a passkey log-in whose body was not sent as JSON is answered as the log-in route answers one, and nothing of it is read: the tap writes no step and sets no cookie, a good answer opens no session and leaves its step open and its cookie as it was, none of them is counted as a try, and the same answer sent as JSON then logs the person in; with passkeys for everyone off such a body too is answered 404', async () => {
    const nora = await ordinary('passkey-login-not-json@test.local');
    const phone = await holdPasskey(nora);
    const ip = '198.19.9.1';
    const notJson = ['application/x-www-form-urlencoded', 'text/plain'];
    const sendNotJson = async (body: unknown, jar: CookieJar, contentType: string) =>
      await post(ip, body, jar, { 'content-type': contentType }, passkeyLogin);
    // What the log-in route answers a body that was not sent as JSON, from a client of its own.
    const atTheLogIn = await post('198.19.9.2', {}, {}, { 'content-type': notJson[0] });
    const refusedUnread = (answered: Attempt) => {
      expect(answered.status).toBe(415);
      expect(answered.sent).toEqual({ error: expect.any(String) });
      expect(answered.sent).toEqual(atTheLogIn.sent);
      noSession(answered);
      // The step's cookie is neither set nor cleared.
      expect(answered.cookies).toEqual([]);
    };

    // Forty-eight tries that are not successes leave this client two: one for a tap, one for its answer.
    expect(
      await errors(
        48,
        () => ip,
        () => '',
        ''
      )
    ).toEqual(Array(48).fill(BLANK));

    // The tap, not sent as JSON: no step is written.
    const steps = (await anonymousSteps()).length;
    for (const contentType of notJson) {
      refusedUnread(await sendNotJson({}, {}, contentType));
    }
    expect((await anonymousSteps()).length).toBe(steps);

    // A good answer, not sent as JSON: its step stays open and its cookie stays in the browser.
    const { jar, begun, options } = await tap(ip);
    expect(Object.keys(begun.sent)).toEqual(['options']);
    const answer = phone.assert(options, { ...ORIGIN, userHandle: handleOf(nora) });
    const cookie = { ...jar };
    for (const contentType of notJson) {
      refusedUnread(await sendNotJson({ passkey: answer }, jar, contentType));
    }
    expect(jar).toEqual(cookie);

    // None of the four was a try: the tap above and this answer are the client's last two.
    const opened = await answerTap(ip, answer, jar);
    expect(opened.sent).toEqual({});
    expect(opened.signedInAs).toBe(nora.email);

    // Where passkeys for everyone are off the address is a path that does not exist, to such a body too.
    turnPasskeysOffForEveryone();
    try {
      const off = await sendNotJson({}, {}, notJson[0]);
      expect(off.status).toBe(404);
      expect(off.sent).toBeUndefined();
    } finally {
      turnPasskeysOnForEveryone();
    }
  });

  it('with passkeys for everyone off the address answers as a path that does not exist: 404 to the tap and to an answer, nothing sent, no cookie touched and no step written or claimed', async () => {
    const nora = await ordinary('passkey-login-off@test.local');
    const phone = await holdPasskey(nora);
    const { jar, options } = await tap('198.19.7.1');
    const before = await anonymousSteps();

    turnPasskeysOffForEveryone();
    try {
      const tapped = await tap('198.19.7.2');
      expect(tapped.begun.status).toBe(404);
      expect(tapped.begun.sent).toBeUndefined();
      expect(tapped.begun.cookies).toEqual([]);

      const answered = await answerTap(
        '198.19.7.1',
        phone.assert(options, { ...ORIGIN, userHandle: handleOf(nora) }),
        jar
      );
      expect(answered.status).toBe(404);
      expect(answered.sent).toBeUndefined();
      expect(answered.cookies).toEqual([]);
      noSession(answered);
      const asTheyStand = (rows: Awaited<ReturnType<typeof anonymousSteps>>) =>
        rows.map((row) => ({ id: row.id, claimed: Boolean(row.consumedAt) }));
      expect(asTheyStand(await anonymousSteps())).toEqual(asTheyStand(before));
    } finally {
      turnPasskeysOnForEveryone();
    }
  });

  it('too many tries from one client are told to wait in the log-in’s own words, at the tap and at the answer: a refused answer counts as a try, and a session that opens forgives its own', async () => {
    const nora = await ordinary('passkey-login-throttle@test.local');
    const phone = await holdPasskey(nora);
    const stranger = new SoftwareAuthenticator();
    const blank = () => '';

    // Forty-eight tries that are not successes leave a client two. A log-in is a tap, which counts,
    // and an answer, which is forgiven when its session opens: one try is left after it, and only one.
    const client = () => '198.19.8.1';
    expect(await errors(48, client, blank, '')).toEqual(Array(48).fill(BLANK));
    const opened = await logInWithPasskey(client(), phone, nora);
    expect(opened.sent).toEqual({});
    expect(await errors(2, client, blank, '')).toEqual([BLANK, THROTTLED]);

    // A refused answer counts: twenty-five taps, each with an answer that is refused, spend the
    // window; the next tap is told to wait, sets no cookie and writes no step.
    const other = '198.19.8.2';
    for (let i = 0; i < 25; i++) {
      expect((await logInWithPasskey(other, stranger, nora)).sent).toEqual({ ending: 'unknown-passkey' });
    }
    const steps = (await anonymousSteps()).length;
    const refusedTap = await tap(other);
    expect(refusedTap.begun.sent).toEqual({ error: THROTTLED });
    expect(refusedTap.begun.cookies).toEqual([]);
    expect((await anonymousSteps()).length).toBe(steps);

    // The answer is behind the same window: a good answer from a client whose window is spent opens nothing.
    const third = () => '198.19.8.3';
    const { jar, options } = await tap(third());
    expect(await errors(49, third, blank, '')).toEqual(Array(49).fill(BLANK));
    const throttled = await answerTap(third(), phone.assert(options, { ...ORIGIN, userHandle: handleOf(nora) }), jar);
    expect(throttled.sent).toEqual({ error: THROTTLED });
    noSession(throttled);
    expect(throttled.cookies.map((cookie) => cookie.act)).toEqual(['clear']);
    expect(jar).toEqual({});
  });
});

/** The ties as their table holds them, in a fixed order: what a tie that wrote nothing leaves as it was. */
const tiesAsTheyStand = async () =>
  (await getDbAsSystem().query(tables.LinkedIdentity, {}))
    .map((row) => ({ id: row.id, account: row.scope, provider: row.provider, subject: row.subject }))
    .sort((a, b) => a.id.localeCompare(b.id));

/** The rows of tries at signing in with a company, with or without their answer, as the table holds them. */
const tryRows = async () =>
  (await getDbAsSystem().query(tables.AuthChallenge, {})).filter((row) => row.kind.startsWith('provider_sign_in'));

/** A try as its owner begins it: what the start is handed, and a read of the try's one row as it stands. */
const beginTry = async (tries: AuthChallenges, landing = '/login') => {
  const known = (await tryRows()).map((row) => row.id);
  const minted = await tries.mintProviderTry('google', landing);
  const [row, ...others] = (await tryRows()).filter((made) => !known.includes(made.id));
  expect(others).toEqual([]);
  return { ...minted, row: async () => await getDbAsSystem().get(tables.AuthChallenge, { id: row.id }) };
};

/**
 * What a company's answer proved, kept for one log-in as its owner keeps it: what the mint hands
 * on, and a read of the one row it wrote, of whatever kind, as that row stands.
 */
const keepForLogIn = async (challenges: AuthChallenges, proved: Parameters<AuthChallenges['mintKeptForLogIn']>[0]) => {
  const known = (await getDbAsSystem().query(tables.AuthChallenge, {})).map((row) => row.id);
  const minted = await challenges.mintKeptForLogIn(proved);
  const [row, ...others] = (await getDbAsSystem().query(tables.AuthChallenge, {})).filter(
    (made) => !known.includes(made.id)
  );
  expect(others).toEqual([]);
  return { ...minted, row: async () => await getDbAsSystem().get(tables.AuthChallenge, { id: row.id }) };
};

/** Every timer of the process but its clock: what a case that holds the clock still leaves running. */
const TIMERS_LEFT_RUNNING: NonNullable<FakeTimersConfig['doNotFake']> = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
];

describe('a sign-in at a company: the rows it is tied by, the row of a try, and the row of what is kept for one log-in', () => {
  it('one id at a company reaches one account: tying an id that already reaches an account to a second account leaves the first tie, writes nothing, and the id still reaches the first account', async () => {
    const nora = await testEnv.createUser({ name: 'Company Person', email: 'company-tie-nora@test.local' });
    const omar = await testEnv.createUser({ name: 'Company Person', email: 'company-tie-omar@test.local' });
    const ties = new LinkedIdentities();
    const identity = { provider: 'google', subject: 'company-tie-person-1' };

    expect(await ties.accountOf(identity)).toBeUndefined();
    expect(await ties.tie(nora.id, identity)).toBe(true);
    expect(await ties.accountOf(identity)).toBe(nora.id);

    const before = await tiesAsTheyStand();
    expect(await ties.tie(omar.id, identity)).toBe(false);
    expect(await tiesAsTheyStand()).toEqual(before);
    expect(await ties.accountOf(identity)).toBe(nora.id);

    // The key is the company and the id together: the same id at another company is another
    // person's, and an account may hold a second id at one company.
    const elsewhere = { provider: 'microsoft', subject: identity.subject };
    const another = { provider: 'google', subject: 'company-tie-person-2' };
    expect(await ties.accountOf(elsewhere)).toBeUndefined();
    expect(await ties.tie(omar.id, elsewhere)).toBe(true);
    expect(await ties.tie(nora.id, another)).toBe(true);
    expect(await ties.accountOf(elsewhere)).toBe(omar.id);
    expect(await ties.accountOf(another)).toBe(nora.id);
    expect(await ties.accountOf(identity)).toBe(nora.id);

    // An id that is no text is no id: nothing is read by it and nothing is written for it.
    const held = await tiesAsTheyStand();
    await expect(ties.accountOf({ provider: 'google', subject: '' })).rejects.toThrow();
    await expect(ties.tie(omar.id, { provider: 'google', subject: '' })).rejects.toThrow();
    expect(await tiesAsTheyStand()).toEqual(held);
  });

  it('removing an account’s ties removes every tie of that account and none of another account’s: each id then reaches no account, and can be tied again', async () => {
    const nora = await testEnv.createUser({ name: 'Company Person', email: 'company-untie-nora@test.local' });
    const omar = await testEnv.createUser({ name: 'Company Person', email: 'company-untie-omar@test.local' });
    const ties = new LinkedIdentities();
    const noras = [
      { provider: 'google', subject: 'company-untie-nora-1' },
      { provider: 'google', subject: 'company-untie-nora-2' },
      { provider: 'microsoft', subject: 'company-untie-nora-3' },
    ];
    const omars = [
      { provider: 'google', subject: 'company-untie-omar-1' },
      { provider: 'microsoft', subject: 'company-untie-omar-2' },
    ];
    for (const identity of noras) {
      expect(await ties.tie(nora.id, identity)).toBe(true);
    }
    for (const identity of omars) {
      expect(await ties.tie(omar.id, identity)).toBe(true);
    }
    const everyOtherTie = (await tiesAsTheyStand()).filter((tie) => tie.account !== nora.id);

    // Every tie of the account goes, at each company, and every other tie is as it was.
    expect(await ties.removeAllOf(nora.id)).toBe(noras.length);
    expect(await tiesAsTheyStand()).toEqual(everyOtherTie);
    for (const identity of noras) {
      expect(await ties.accountOf(identity)).toBeUndefined();
    }
    for (const identity of omars) {
      expect(await ties.accountOf(identity)).toBe(omar.id);
    }

    // An account that holds no tie: nothing is removed.
    expect(await ties.removeAllOf(nora.id)).toBe(0);
    expect(await tiesAsTheyStand()).toEqual(everyOtherTie);

    // An id that was taken off can be tied again, to the account it reached or to another.
    expect(await ties.tie(omar.id, noras[0])).toBe(true);
    expect(await ties.tie(nora.id, noras[1])).toBe(true);
    expect(await ties.accountOf(noras[0])).toBe(omar.id);
    expect(await ties.accountOf(noras[1])).toBe(nora.id);

    // An account id that is no text names no account: nothing is removed for it.
    const held = await tiesAsTheyStand();
    await expect(ties.removeAllOf('')).rejects.toThrow();
    await expect(ties.removeAllOf(undefined as unknown as string)).rejects.toThrow();
    expect(await tiesAsTheyStand()).toEqual(held);
  });

  /**
   * What a sign-in at a company kept for one log-in, at that log-in: through the two routes a person
   * logs in at and the one end both end in, with a relying party declared and passkeys on for every
   * account. Each case keeps the row itself, through its owner, and puts its value into the
   * browser's cookies under the cookie's own name, so no case needs a route that sets the cookie.
   * A log-in made where its page showed what was kept carries the page's header. The mail a tie
   * sends goes to the process's sink, in the library's own words.
   */
  describe('what was kept for one log-in, at that log-in', () => {
    const ties = new LinkedIdentities();
    const challenges = new AuthChallenges();
    /** What a log-in page sends with a log-in made where it showed what was kept. */
    const SHOWN = { [KEPT_FOR_LOG_IN_SHOWN_HEADER]: '1' };
    /** A product's own words for the mail a tie sends: none registered, so the library's go. */
    const SIGN_IN_ADDED_MAIL_KEY = '@proteinjs/user-server/DefaultSignInAddedEmailConfigFactory';

    /**
     * What a company's answer proved of a person, kept as its owner keeps it: the id it would tie,
     * the cookies of the browser that presents it, and whether a claim has spent it.
     */
    const kept = async (proved: Parameters<AuthChallenges['mintKeptForLogIn']>[0]) => {
      const minted = await keepForLogIn(challenges, proved);
      return {
        identity: { provider: proved.provider, subject: proved.subject },
        jar: { [KeptForLogIn.COOKIE]: minted.token } as CookieJar,
        spent: async () => Boolean((await minted.row()).consumedAt),
      };
    };

    /** A log-in with the account's password from the browser that holds `jar`. */
    const logIn = async (ip: string, email: string, jar: CookieJar, headers: Record<string, string> = {}) =>
      await post(ip, { email, password: RIGHT_PASSWORD }, jar, headers);

    /** A whole log-in by a passkey from the browser that holds `jar`: the tap, then the device's answer. */
    const logInByPasskey = async (
      ip: string,
      authenticator: SoftwareAuthenticator,
      user: Pick<User, 'id'>,
      jar: CookieJar,
      headers: Record<string, string> = {}
    ) => {
      const { options } = await tap(ip, jar);
      const passkey = authenticator.assert(options, { ...ORIGIN, userHandle: handleOf(user) });
      return await post(ip, { passkey }, jar, headers, passkeyLogin);
    };

    /**
     * A log-in whose session does not open, though its password was judged the account's: once the
     * session is made the account no longer holds that password, so the session is ended there.
     */
    const logInThatDoesNotOpen = async (ip: string, email: string, jar: CookieJar) => {
      const stillHolds = jest
        .spyOn(PasswordSession.prototype as unknown as { accountStillHolds(): Promise<boolean> }, 'accountStillHolds')
        .mockResolvedValueOnce(false);
      try {
        return await logIn(ip, email, jar, SHOWN);
      } finally {
        stillHolds.mockRestore();
      }
    };

    /** What `act` came to inside two seconds: it answered, or it is still waiting. */
    const within2s = async (act: Promise<unknown>): Promise<'answered' | 'still waiting'> => {
      let stopWaiting = () => {};
      const waited = new Promise<'still waiting'>((resolve) => {
        const timer = setTimeout(() => resolve('still waiting'), 2000);
        stopWaiting = () => clearTimeout(timer);
      });
      try {
        return await Promise.race([act.then(() => 'answered' as const), waited]);
      } finally {
        stopWaiting();
      }
    };

    /** A passkey a case gives an account mails that account, and nothing waits for the mail: the cases' end does. */
    let passkeyTellings: jest.SpyInstance<Promise<void>, Parameters<PasskeyEmails['tell']>>;
    /**
     * A log-in answers without waiting for the mail a tie sends, so a case that reads the sink
     * first waits for every telling begun so far (each resolves when its send has ended).
     */
    let tellings: jest.SpyInstance<Promise<void>, Parameters<SignInAddedEmails['tell']>>;
    const mailsSettle = async () => {
      await Promise.all(tellings.mock.results.map((telling) => telling.value));
    };

    beforeAll(() => {
      declareRelyingParty();
      sendMailToTheSink();
      objectCache()[SIGN_IN_ADDED_MAIL_KEY] = [];
      turnPasskeysOnForEveryone();
      objectCache()[AUTHENTICATED_USER_REPO_KEY] = [new UserRepo()];
      nobodySignedIn();
      passkeyTellings = jest.spyOn(PasskeyEmails.prototype, 'tell');
      tellings = jest.spyOn(SignInAddedEmails.prototype, 'tell');
    });
    afterAll(async () => {
      await Promise.all(passkeyTellings.mock.results.map((telling) => telling.value));
      await mailsSettle();
      passkeyTellings.mockRestore();
      tellings.mockRestore();
      nobodySignedIn();
      delete objectCache()[AUTHENTICATED_USER_REPO_KEY];
      (UserAuth as unknown as { userRepo?: unknown }).userRepo = undefined;
      turnPasskeysOffForEveryone();
      declareNoRelyingParty();
      delete objectCache()[SIGN_IN_ADDED_MAIL_KEY];
      restoreMail();
    });

    it('a log-in made where its page showed what was kept ties the company’s id to the account whose session it opens, at the password’s route and at the passkey’s, whatever email address the company shared and however the address was typed; a log-in whose session does not open ties nothing', async () => {
      const nora = await createAccount('kept-tied-nora@test.local');
      const ines = await createAccount('kept-tied-ines@test.local');
      const omar = await createAccount('kept-tied-omar@test.local');
      const omarsPhone = await holdPasskey(omar);

      // The password's route. The company shared the address of another account, and the person
      // types their own in another letter case than its row holds: the id is tied to the account
      // the session is opened for, and what was kept is spent.
      const first = await kept({ provider: 'google', subject: 'kept-tied-person-1', email: ines.email });
      const byPassword = await logIn('198.19.210.1', 'Kept-Tied-Nora@Test.Local', first.jar, SHOWN);
      expect(byPassword.sent).toEqual({});
      expect(byPassword.signedInAs).toBe(nora.email);
      expect(await ties.accountOf(first.identity)).toBe(nora.id);
      expect(await first.spent()).toBe(true);

      // The passkey's route, where the company shared no address.
      const second = await kept({ provider: 'microsoft', subject: 'kept-tied-person-2' });
      const byPasskey = await logInByPasskey('198.19.210.2', omarsPhone, omar, second.jar, SHOWN);
      expect(byPasskey.sent).toEqual({});
      expect(byPasskey.signedInAs).toBe(omar.email);
      expect(await ties.accountOf(second.identity)).toBe(omar.id);
      expect(await second.spent()).toBe(true);

      // A log-in whose session does not open ties nothing, though its password was the account's.
      const third = await kept({ provider: 'google', subject: 'kept-tied-person-3', email: nora.email });
      const unopened = await logInThatDoesNotOpen('198.19.210.3', nora.email, third.jar);
      expect(unopened.sent).toEqual({ error: WRONG });
      expect(unopened.signedInAs).toBeUndefined();
      expect(await ties.accountOf(third.identity)).toBeUndefined();

      // Each id reaches the account its log-in opened, and no other tie was written for them.
      expect((await tiesAsTheyStand()).filter((tie) => tie.subject.startsWith('kept-tied-person-'))).toHaveLength(2);
    });

    it('nothing is tied by a log-in that fails, which leaves what was kept as it was for the log-in that follows; nor by a sign-in that proved the account another way than its password or its passkey, though it presents what was kept; nor by a log-in whose page did not show what was kept, which spends it; and a tie that cannot be written leaves the session open and the log-in answered as open', async () => {
      const nora = await createAccount('kept-untied-nora@test.local');

      // A wrong password, and the right one where the session does not open: no session, nothing
      // tied, and what was kept is as it was.
      const first = await kept({ provider: 'google', subject: 'kept-untied-person-1' });
      const wrong = await post('198.19.211.1', { email: nora.email, password: 'not the password' }, first.jar, SHOWN);
      expect(wrong.sent).toEqual({ error: WRONG });
      expect(wrong.signedInAs).toBeUndefined();
      const unopened = await logInThatDoesNotOpen('198.19.211.1', nora.email, first.jar);
      expect(unopened.sent).toEqual({ error: WRONG });
      expect(unopened.signedInAs).toBeUndefined();
      expect(await ties.accountOf(first.identity)).toBeUndefined();
      expect(await first.spent()).toBe(false);

      // A sign-in that proved the account another way ends at the same end, and its session opens.
      // It presents what was kept, with the page's header, and joins nothing and spends nothing.
      const elsewhere = await createPassportRequest({
        cookies: { ...first.jar },
        headers: SHOWN,
        socket: { remoteAddress: '198.19.211.2' },
      });
      expect(await new SignInCompletion().signIn(elsewhere.request, await accountRow(nora))).toBeUndefined();
      expect(elsewhere.request.session.passport).toEqual({ user: nora.email });
      expect(await ties.accountOf(first.identity)).toBeUndefined();
      expect(await first.spent()).toBe(false);

      // The log-in that follows ties it: what was kept was left as it was.
      const followed = await logIn('198.19.211.1', nora.email, first.jar, SHOWN);
      expect(followed.signedInAs).toBe(nora.email);
      expect(await ties.accountOf(first.identity)).toBe(nora.id);

      // A log-in whose page did not show what was kept: its session opens, what was kept is spent
      // and nothing is tied, at that log-in or at one that follows it from a page that shows it.
      const second = await kept({ provider: 'google', subject: 'kept-untied-person-2' });
      const unshown = await logIn('198.19.211.3', nora.email, second.jar);
      expect(unshown.sent).toEqual({});
      expect(unshown.signedInAs).toBe(nora.email);
      expect(await second.spent()).toBe(true);
      const late = await logIn('198.19.211.3', nora.email, second.jar, SHOWN);
      expect(late.signedInAs).toBe(nora.email);
      expect(await ties.accountOf(second.identity)).toBeUndefined();

      // A tie that cannot be written: the session is open by then and stands, the log-in is
      // answered as open, and nothing is tied.
      const third = await kept({ provider: 'microsoft', subject: 'kept-untied-person-3' });
      const insert = Db.prototype.insert;
      const tieFails = jest.spyOn(Db.prototype, 'insert').mockImplementation(function (this: any, table, ...rest) {
        return table.name === tables.LinkedIdentity.name
          ? Promise.reject(new Error('the tie could not be written'))
          : insert.call(this, table, ...rest);
      });
      const unwritten: Attempt[] = [];
      try {
        unwritten.push(await logIn('198.19.211.4', nora.email, third.jar, SHOWN));
      } finally {
        tieFails.mockRestore();
      }
      expect(unwritten[0].sent).toEqual({});
      expect(unwritten[0].signedInAs).toBe(nora.email);
      expect(await third.spent()).toBe(true);
      expect(await ties.accountOf(third.identity)).toBeUndefined();
    });

    it('an account that must use a passkey, a declared machine account, an account held back until it confirms its address and the built-in default admin are never tied: the log-in opens as it always does, the id reaches no account, and what was kept is spent, so a log-in to an ordinary account that follows ties nothing', async () => {
      const ordinary = await createAccount('kept-never-ordinary@test.local');
      /** After a log-in that is never tied: the id reaches no account, what was kept is spent, and the ordinary log-in that follows with it ties nothing. */
      const neverTied = async (what: Awaited<ReturnType<typeof kept>>, ip: string) => {
        expect(await ties.accountOf(what.identity)).toBeUndefined();
        expect(await what.spent()).toBe(true);
        const followed = await logIn(ip, ordinary.email, what.jar, SHOWN);
        expect(followed.signedInAs).toBe(ordinary.email);
        expect(await ties.accountOf(what.identity)).toBeUndefined();
      };

      // An account that must use a passkey, logged in by that passkey alone.
      const admin = await createAccount('kept-never-admin@test.local', ['admin']);
      const adminsKey = await holdPasskey(admin);
      const alone = await kept({ provider: 'google', subject: 'kept-never-person-1', email: admin.email });
      const byPasskey = await logInByPasskey('198.19.212.1', adminsKey, admin, alone.jar, SHOWN);
      expect(byPasskey.sent).toEqual({});
      expect(byPasskey.signedInAs).toBe(admin.email);
      await neverTied(alone, '198.19.212.2');

      // The same account, logged in by its password and its passkey after it.
      const afterPassword = await kept({ provider: 'google', subject: 'kept-never-person-2', email: admin.email });
      const step = await logIn('198.19.212.3', admin.email, afterPassword.jar, SHOWN);
      expect(step.sent.secondStep?.kind).toBe('passkey');
      expect(await afterPassword.spent()).toBe(false);
      const answered = await post(
        '198.19.212.3',
        { passkey: adminsKey.assert(step.sent.secondStep.options, ORIGIN) },
        afterPassword.jar,
        SHOWN
      );
      expect(answered.sent).toEqual({});
      expect(answered.signedInAs).toBe(admin.email);
      await neverTied(afterPassword, '198.19.212.4');

      // A declared machine account, signed in with its secret.
      const secret = 'a-generated-machine-secret';
      await getDbAsSystem().insert(tables.User, {
        name: 'Declared machine',
        email: 'kept-never-machine@test.local',
        password: createHash('sha256').update(secret).digest('hex'),
        emailVerified: true,
        roles: [],
        isLoadedFromSource: true,
        machine: true,
      });
      const forMachine = await kept({ provider: 'microsoft', subject: 'kept-never-person-3' });
      const machine = await post(
        '198.19.212.5',
        { email: 'kept-never-machine@test.local', password: secret },
        forMachine.jar,
        SHOWN
      );
      expect(machine.sent).toEqual({});
      expect(machine.signedInAs).toBe('kept-never-machine@test.local');
      await neverTied(forMachine, '198.19.212.6');

      // An account that is held back until its address is confirmed, where the product asks for that.
      const waiting = await createAccount('kept-never-waiting@test.local');
      await getDbAsSystem().update(tables.User, { id: waiting.id, emailVerified: false, emailConfirmationAsked: true });
      const forWaiting = await kept({ provider: 'google', subject: 'kept-never-person-4', email: waiting.email });
      productAsksForConfirmation(true);
      try {
        const held = await logIn('198.19.212.7', waiting.email, forWaiting.jar, SHOWN);
        expect(held.sent).toEqual({});
        expect(held.signedInAs).toBe(waiting.email);
        await neverTied(forWaiting, '198.19.212.8');
      } finally {
        productAsksForConfirmation(false);
      }

      // The built-in default admin, which has no account row, also where a row holds its address.
      const address = 'kept-never-default-admin@test.local';
      const credentials = DefaultAdminCredentials as unknown as {
        CREDENTIALS?: { username: string; password: string };
      };
      credentials.CREDENTIALS = { username: address, password: 'a-bootstrap-password' };
      declareNoRelyingParty();
      try {
        await createAccount(address);
        const forBuiltIn = await kept({ provider: 'microsoft', subject: 'kept-never-person-5' });
        const builtIn = await post(
          '198.19.212.9',
          { email: 'Kept-Never-Default-Admin@Test.Local', password: 'a-bootstrap-password' },
          forBuiltIn.jar,
          SHOWN
        );
        expect(builtIn.sent).toEqual({});
        expect(builtIn.signedInAs).toBe(address);
        await neverTied(forBuiltIn, '198.19.212.10');
      } finally {
        declareRelyingParty();
        credentials.CREDENTIALS = undefined;
      }
    });

    it('a log-in that ties a sign-in at a company mails the account’s address once, naming the company, and does not wait for the mail; a log-in that ties nothing mails nothing', async () => {
      const nora = await createAccount('kept-mailed-nora@test.local');
      const other = await createAccount('kept-mailed-other@test.local');
      await mailsSettle();
      MailSink.get().clear();

      // Tied to nothing, three ways: the id already reaches an account; the page did not show what
      // was kept; the tie cannot be written. Each log-in opens, and none is mailed.
      const taken = await kept({ provider: 'google', subject: 'kept-mailed-person-taken' });
      expect(await ties.tie(other.id, taken.identity)).toBe(true);
      expect((await logIn('198.19.213.1', nora.email, taken.jar, SHOWN)).signedInAs).toBe(nora.email);
      const unshown = await kept({ provider: 'google', subject: 'kept-mailed-person-unshown' });
      expect((await logIn('198.19.213.1', nora.email, unshown.jar)).signedInAs).toBe(nora.email);
      const unwritten = await kept({ provider: 'google', subject: 'kept-mailed-person-unwritten' });
      const insert = Db.prototype.insert;
      const tieFails = jest.spyOn(Db.prototype, 'insert').mockImplementation(function (this: any, table, ...rest) {
        return table.name === tables.LinkedIdentity.name
          ? Promise.reject(new Error('the tie could not be written'))
          : insert.call(this, table, ...rest);
      });
      try {
        expect((await logIn('198.19.213.1', nora.email, unwritten.jar, SHOWN)).signedInAs).toBe(nora.email);
      } finally {
        tieFails.mockRestore();
      }
      await mailsSettle();
      expect(await ties.accountOf(taken.identity)).toBe(other.id);
      expect(await ties.accountOf(unshown.identity)).toBeUndefined();
      expect(await ties.accountOf(unwritten.identity)).toBeUndefined();
      expect(MailSink.get().list()).toEqual([]);

      // Tied: one mail, to the account's address alone. It names the company, and nothing of the
      // address the company shared.
      const joined = await kept({
        provider: 'microsoft',
        subject: 'kept-mailed-person-1',
        email: 'kept-mailed-shared@test.local',
      });
      expect((await logIn('198.19.213.2', nora.email, joined.jar, SHOWN)).sent).toEqual({});
      expect(await ties.accountOf(joined.identity)).toBe(nora.id);
      await mailsSettle();
      const mails = MailSink.get().list();
      expect(mails).toHaveLength(1);
      expect(mails[0].to).toEqual([nora.email]);
      expect(`${mails[0].subject} ${mails[0].text}`).toContain('Microsoft');
      expect(JSON.stringify(mails[0])).not.toContain('kept-mailed-shared');

      // The log-in does not wait for its mail: with a sender that never settles it is answered,
      // and the id is tied.
      const neverSettles = jest
        .spyOn(EmailSender.prototype, 'sendEmail')
        .mockReturnValue(new Promise<void>(() => undefined));
      try {
        const again = await kept({ provider: 'google', subject: 'kept-mailed-person-2' });
        expect(await within2s(logIn('198.19.213.3', nora.email, again.jar, SHOWN))).toBe('answered');
        expect(await ties.accountOf(again.identity)).toBe(nora.id);
      } finally {
        neverSettles.mockRestore();
        // That telling never ends: the cases' end waits only for the others.
        tellings.mockClear();
      }
    });
  });

  it('a try takes one answer and no second: a second answer for the same try is refused and changes nothing the row keeps', async () => {
    const tries = new AuthChallenges();
    const begun = await beginTry(tries, '/login?from=a-page');

    // The row as the start wrote it: no account, no answer yet, and of the values handed on it holds
    // what a later step needs, never the two that a browser and a company carry.
    const asBegun = await begun.row();
    expect(asBegun.userId ?? null).toBeNull();
    expect(asBegun.consumedAt ?? null).toBeNull();
    expect(asBegun.payload).toMatchObject({
      provider: 'google',
      codeVerifier: begun.codeVerifier,
      nonce: begun.nonce,
      landing: '/login?from=a-page',
    });
    expect(JSON.stringify(asBegun)).not.toContain(begun.carried);
    expect(JSON.stringify(asBegun)).not.toContain(begun.token);

    // The first answer is taken: it is handed what the answer is checked with, and a second value.
    const answered = await tries.answerProviderTry(begun.carried);
    expect(answered).toMatchObject({
      provider: 'google',
      codeVerifier: begun.codeVerifier,
      nonce: begun.nonce,
      landing: '/login?from=a-page',
    });
    const asAnswered = await begun.row();
    expect(asAnswered.consumedAt ?? null).toBeNull();
    expect(JSON.stringify(asAnswered)).not.toContain(answered!.second);

    // A second answer for the same try is refused, and the row is as the first left it.
    expect(await tries.answerProviderTry(begun.carried)).toBeUndefined();
    expect(await begun.row()).toEqual(asAnswered);

    // What the first answer came to is kept, and the code verifier and the nonce leave the row with it.
    expect(await tries.keepProviderAnswer(answered!.second, { proved: 'what the first answer proved' })).toBe(true);
    const asKept = await begun.row();
    expect(asKept.payload).toMatchObject({ kept: { proved: 'what the first answer proved' } });
    expect(JSON.stringify(asKept)).not.toContain(begun.codeVerifier);
    expect(JSON.stringify(asKept)).not.toContain(begun.nonce);

    // Still no second answer, and the claim is handed what the first one kept.
    expect(await tries.answerProviderTry(begun.carried)).toBeUndefined();
    expect(await begun.row()).toEqual(asKept);
    expect(await tries.claimProviderTry(answered!.second, begun.token)).toEqual({
      provider: 'google',
      landing: '/login?from=a-page',
      kept: { proved: 'what the first answer proved' },
    });
  });

  it('a try is claimed once, and only where both of its values name it: the second value with no first value, or with another try’s, spends it and is handed nothing; the first value alone reaches no row; a second claim is handed nothing', async () => {
    const tries = new AuthChallenges();
    const answeredTry = async () => {
      const begun = await beginTry(tries);
      const answered = await tries.answerProviderTry(begun.carried);
      expect(await tries.keepProviderAnswer(answered!.second, { proved: begun.nonce })).toBe(true);
      return { ...begun, second: answered!.second };
    };
    const claimed = async (aTry: { row: () => Promise<{ consumedAt?: unknown }> }) =>
      Boolean((await aTry.row()).consumedAt);

    // Both values: claimed, once.
    const whole = await answeredTry();
    expect(await tries.claimProviderTry(whole.second, whole.token)).toMatchObject({ kept: { proved: whole.nonce } });
    expect(await claimed(whole)).toBe(true);
    expect(await tries.claimProviderTry(whole.second, whole.token)).toBeUndefined();

    // The second value with no first value: nothing is handed, and the try is spent.
    const alone = await answeredTry();
    expect(await tries.claimProviderTry(alone.second, undefined)).toBeUndefined();
    expect(await claimed(alone)).toBe(true);
    expect(await tries.claimProviderTry(alone.second, alone.token)).toBeUndefined();

    // The second value with another try's first value: nothing is handed, and the try the second
    // value names is spent. The other try is as it was.
    const one = await answeredTry();
    const other = await answeredTry();
    expect(await tries.claimProviderTry(one.second, other.token)).toBeUndefined();
    expect(await claimed(one)).toBe(true);
    expect(await tries.claimProviderTry(one.second, one.token)).toBeUndefined();
    expect(await claimed(other)).toBe(false);

    // The first value alone reaches no row, wherever it is presented; both values still claim that try.
    expect(await tries.claimProviderTry(undefined, other.token)).toBeUndefined();
    expect(await tries.claimProviderTry(other.token, other.token)).toBeUndefined();
    expect(await claimed(other)).toBe(false);
    expect(await tries.claimProviderTry(other.second, other.token)).toMatchObject({ kept: { proved: other.nonce } });

    // A try that has no answer yet is not claimed by the value the company would carry back.
    const unanswered = await beginTry(tries);
    expect(await tries.claimProviderTry(unanswered.carried, unanswered.token)).toBeUndefined();
    expect(await claimed(unanswered)).toBe(false);
  });

  it('a try lasts ten minutes at most and names no account, read at its edge: a second before ten minutes it is still answered, and a second past it is refused; a try that lapsed with no answer taken is read by the value the company carries back as the landing its row holds, which leaves the row as it stood, and a try in time and a try that had its answer are read as nothing; the passkey’s pairs never answer it, and it never answers theirs', async () => {
    const tries = new AuthChallenges();

    // Only the clock is held still, so the edge is read to the second; every timer runs as it does.
    const start = Date.now();
    jest.useFakeTimers({ now: start, doNotFake: TIMERS_LEFT_RUNNING });
    try {
      const early = await beginTry(tries);
      const late = await beginTry(tries);
      expect((await early.row()).userId ?? null).toBeNull();
      expect(early.expiresAt.valueOf()).toBe(start + 600_000);
      expect((await early.row()).expiresAt.valueOf()).toBe(start + 600_000);

      // A second before its ten minutes a try is still answered, and no later step moves its time.
      jest.setSystemTime(start + 599_000);
      const answered = await tries.answerProviderTry(early.carried);
      expect(answered).toBeDefined();
      expect(await tries.keepProviderAnswer(answered!.second, { proved: 'in time' })).toBe(true);
      expect(answered!.expiresAt.valueOf()).toBe(start + 600_000);
      expect((await early.row()).expiresAt.valueOf()).toBe(start + 600_000);

      // A second past them it is refused: no answer is taken, and an answered try is not claimed.
      jest.setSystemTime(start + 601_000);
      expect(await tries.answerProviderTry(late.carried)).toBeUndefined();
      expect(await tries.claimProviderTry(answered!.second, early.token)).toBeUndefined();

      // A try that lapsed with no answer taken is read by the value the company carries back, as
      // the landing its row holds, and the read leaves the row as it stood.
      const asLapsed = await late.row();
      expect(await tries.landingOfLapsedTry(late.carried)).toBe('/login');
      expect(await late.row()).toEqual(asLapsed);
      // A try still inside its time is read as nothing.
      const inTime = await beginTry(tries, '/login?from=a-try-in-time');
      expect(await tries.landingOfLapsedTry(inTime.carried)).toBeUndefined();
      // And so is a row of the other kind that the value handed does find: the try answered above,
      // which is past its time, unclaimed and still holds its landing, read by its second value.
      const asAnswered = await early.row();
      expect(asAnswered.kind).not.toBe(asLapsed.kind);
      expect(asAnswered.consumedAt ?? null).toBeNull();
      expect(asAnswered.expiresAt.valueOf()).toBeLessThan(Date.now());
      expect(asAnswered.payload).toMatchObject({ landing: '/login' });
      expect(await tries.landingOfLapsedTry(answered!.second)).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }

    // The passkey's pairs never answer a try: its values presented to them are handed nothing and
    // leave the try as it was, before its answer and after.
    const aTry = await beginTry(tries);
    const asBegun = await aTry.row();
    expect(await tries.claimAnonymous(aTry.carried, 'webauthn_login', 'passkey-login')).toBeUndefined();
    expect(await tries.claim(aTry.carried, 'webauthn_login', 'signin')).toBeUndefined();
    expect(await aTry.row()).toEqual(asBegun);
    const taken = await tries.answerProviderTry(aTry.carried);
    const asAnswered = await aTry.row();
    expect(await tries.claimAnonymous(taken!.second, 'webauthn_login', 'passkey-login')).toBeUndefined();
    expect(await tries.claim(taken!.second, 'webauthn_register', 'first')).toBeUndefined();
    expect(await aTry.row()).toEqual(asAnswered);
    expect(await tries.claimProviderTry(taken!.second, aTry.token)).toBeDefined();

    // And a try's methods never answer a passkey step: its token presented to them takes nothing
    // and leaves the step as it was, for its own pair to claim.
    const known = (await anonymousSteps()).map((row) => row.id);
    const step = await tries.mintAnonymous('webauthn_login', 'passkey-login', 'a-passkey-challenge');
    const stepRow = async () => (await anonymousSteps()).filter((row) => !known.includes(row.id));
    const asMinted = await stepRow();
    expect(asMinted).toHaveLength(1);
    expect(await tries.answerProviderTry(step.token)).toBeUndefined();
    expect(await tries.keepProviderAnswer(step.token, { proved: 'nothing' })).toBe(false);
    expect(await tries.claimProviderTry(step.token, step.token)).toBeUndefined();
    expect(await stepRow()).toEqual(asMinted);
    expect(await tries.claimAnonymous(step.token, 'webauthn_login', 'passkey-login')).toBe('a-passkey-challenge');
  });

  it('what is kept of a company’s answer for one log-in is one row that names no account and holds the company, the id and the address and nothing else; it lasts ten minutes at most, read at its edge: a second before ten minutes it is still claimed, and a second past it is refused; it is claimed once; the passkey’s pairs and a try’s methods never answer it, and it never answers theirs', async () => {
    const challenges = new AuthChallenges();
    const proved = { provider: 'google' as const, subject: 'kept-person-1', email: 'kept-person-1@test.local' };
    const noAddress = { provider: 'microsoft' as const, subject: 'kept-person-2' };

    // Only the clock is held still, so the edge is read to the second; every timer runs as it does.
    const start = Date.now();
    jest.useFakeTimers({ now: start, doNotFake: TIMERS_LEFT_RUNNING });
    try {
      // What is handed may carry more than is kept: the row holds the company, the id and the
      // address, and nothing else. It names no account, and the value handed on is not in it.
      const handed = { ...proved, emailProven: true, landing: '/login' };
      const early = await keepForLogIn(challenges, handed);
      const asKept = await early.row();
      expect(asKept.kind).toBe('kept_for_log_in');
      expect(asKept.userId ?? null).toBeNull();
      expect(asKept.consumedAt ?? null).toBeNull();
      expect(asKept.payload).toStrictEqual(proved);
      expect(JSON.stringify(asKept)).not.toContain(early.token);
      expect(early.expiresAt.valueOf()).toBe(start + 600_000);
      expect(asKept.expiresAt.valueOf()).toBe(start + 600_000);

      // Where no address is handed the row holds the company and the id alone.
      const late = await keepForLogIn(challenges, noAddress);
      expect((await late.row()).payload).toStrictEqual(noAddress);

      // A second before its ten minutes it is still claimed, and the claim is handed what the row
      // holds. It is claimed once: a second claim is handed nothing.
      jest.setSystemTime(start + 599_000);
      expect(await challenges.claimKeptForLogIn(early.token)).toStrictEqual(proved);
      expect((await early.row()).expiresAt.valueOf()).toBe(start + 600_000);
      expect(await challenges.claimKeptForLogIn(early.token)).toBeUndefined();

      // A second past them it is refused.
      jest.setSystemTime(start + 601_000);
      expect(await challenges.claimKeptForLogIn(late.token)).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }

    // The passkey's pairs and a try's methods never answer what is kept: its value presented to
    // them is handed nothing and leaves the row as it was, for its own claim.
    const kept = await keepForLogIn(challenges, noAddress);
    const asMinted = await kept.row();
    const inSession = { userId: 'kept-no-account', sessionId: 'kept-no-session', purpose: 'confirm-add' as const };
    expect(await challenges.claimAnonymous(kept.token, 'webauthn_login', 'passkey-login')).toBeUndefined();
    expect(await challenges.claim(kept.token, 'webauthn_login', 'signin')).toBeUndefined();
    expect(await challenges.claim(kept.token, 'webauthn_register', 'first')).toBeUndefined();
    expect(await challenges.claimInSession(kept.token, 'webauthn_login', inSession)).toBeUndefined();
    expect(await challenges.answerProviderTry(kept.token)).toBeUndefined();
    expect(await challenges.keepProviderAnswer(kept.token, { proved: 'nothing' })).toBe(false);
    expect(await challenges.claimProviderTry(kept.token, kept.token)).toBeUndefined();
    expect(await kept.row()).toEqual(asMinted);
    expect(await challenges.claimKeptForLogIn(kept.token)).toStrictEqual(noAddress);

    // And its claim never answers a passkey step: the step's token presented to it takes nothing
    // and leaves the step as it was, for its own pair to claim.
    const known = (await anonymousSteps()).map((row) => row.id);
    const step = await challenges.mintAnonymous('webauthn_login', 'passkey-login', 'a-passkey-challenge');
    const stepRow = async () => (await anonymousSteps()).filter((row) => !known.includes(row.id));
    const stepAsMinted = await stepRow();
    expect(stepAsMinted).toHaveLength(1);
    expect(await challenges.claimKeptForLogIn(step.token)).toBeUndefined();
    expect(await stepRow()).toEqual(stepAsMinted);
    expect(await challenges.claimAnonymous(step.token, 'webauthn_login', 'passkey-login')).toBe('a-passkey-challenge');

    // Nor a try, before its answer or after: each of a try's three values presented to it takes
    // nothing and leaves the try as it was, for its own claim.
    const aTry = await beginTry(challenges);
    const asBegun = await aTry.row();
    expect(await challenges.claimKeptForLogIn(aTry.carried)).toBeUndefined();
    expect(await challenges.claimKeptForLogIn(aTry.token)).toBeUndefined();
    expect(await aTry.row()).toEqual(asBegun);
    const answered = await challenges.answerProviderTry(aTry.carried);
    const asAnswered = await aTry.row();
    expect(await challenges.claimKeptForLogIn(answered!.second)).toBeUndefined();
    expect(await aTry.row()).toEqual(asAnswered);
    expect(await challenges.claimProviderTry(answered!.second, aTry.token)).toBeDefined();
  });

  describe('the routes of a sign-in at a company: the start, the callback and the finish', () => {
    const google = new PlayedSignInCompany('google');
    const microsoft = new PlayedSignInCompany('microsoft');
    const apple = new PlayedSignInCompany('apple');
    const LOG_IN = `/${uiRoutes.auth.login}`;
    /** The log-in page's own address with the mark of a return in its query, and nothing else. */
    const RETURNED = `${LOG_IN}?${PROVIDER_RETURN_MARK}`;
    /** The mark of a return as it stands in a page's query where it says that the try had lapsed. */
    const SAYS_LAPSED = `${PROVIDER_RETURN_MARK}=${PROVIDER_RETURN_LAPSED}`;
    const turnCompaniesOn = () => {
      objectCache()[SIGN_IN_METHODS_KEY] = [PlayedSignInCompany.on(google, microsoft)];
    };
    const turnCompaniesOff = () => {
      objectCache()[SIGN_IN_METHODS_KEY] = [];
    };
    const account = async (email: string) => await testEnv.createUser({ name: 'Company Person', email });
    const noSession = (answered: Attempt) => {
      expect(answered.signedInAs).toBeUndefined();
      expect(answered.saved).toEqual([]);
    };
    const digestOf = (value: string) => createHash('sha256').update(value).digest('hex');
    const setBy = (answered: Attempt) => answered.cookies.filter((cookie) => cookie.act === 'set');

    /** The rows of tries as they stand, in a fixed order: what a request that touched none leaves as it was. */
    const triesAsTheyStand = async () =>
      (await tryRows())
        .map((row) => ({
          id: row.id,
          kind: row.kind,
          tokenHash: row.tokenHash,
          claimed: Boolean(row.consumedAt),
          payload: row.payload,
        }))
        .sort((a, b) => a.id.localeCompare(b.id));
    /** The rows of what is kept for one log-in, as the table holds them. */
    const keptRows = async () =>
      (await getDbAsSystem().query(tables.AuthChallenge, {})).filter((row) => row.kind === 'kept_for_log_in');

    /** The start: the tap of a company's button on the page at `landing`, with a jar to keep the try's cookie in. */
    const begin = async (ip: string, company: PlayedSignInCompany, jar: CookieJar = {}, landing: unknown = LOG_IN) => {
      const begun = await post(ip, { provider: company.provider, landing }, jar, {}, providerSignIn);
      return { jar, begun, address: begun.sent?.address as string };
    };
    /** A company's answer carried back in the address, as a browser sent on by a GET carries it. */
    const byQuery = async (ip: string, answer: Record<string, unknown>, jar: CookieJar) =>
      await post(ip, undefined, jar, {}, providerCallbackByQuery, answer);
    /**
     * A company's answer carried back as a posted form, as a browser posts one: urlencoded, with
     * its length declared. `says` is what the request says of its body in place of that.
     */
    const byForm = async (
      ip: string,
      answer: Record<string, unknown>,
      jar: CookieJar,
      says: Record<string, string | undefined> = {}
    ) => {
      const length = Buffer.byteLength(new URLSearchParams(answer as Record<string, string>).toString());
      const said: Record<string, string | undefined> = {
        'content-type': 'application/x-www-form-urlencoded',
        'content-length': String(length),
        ...says,
      };
      const headers: Record<string, string> = {};
      for (const name of Object.keys(said)) {
        const value = said[name];
        if (value !== undefined) {
          headers[name] = value;
        }
      }
      return await post(ip, answer, jar, headers, providerCallback);
    };
    /** A company's answer carried back in the form that company answers in. */
    const carryBack = async (
      ip: string,
      company: PlayedSignInCompany,
      answer: Record<string, unknown>,
      jar: CookieJar
    ) => (company.provider === 'google' ? await byQuery(ip, answer, jar) : await byForm(ip, answer, jar));
    /** The finish: what the page posts once it is back from the company. */
    const finish = async (ip: string, jar: CookieJar, body: unknown = {}) =>
      await post(ip, body, jar, {}, providerSignIn);
    /** A try as far as its return: the start, and the company's answer for `claims` carried back. */
    const returned = async (
      ip: string,
      company: PlayedSignInCompany,
      claims: Record<string, unknown>,
      landing: unknown = LOG_IN
    ) => {
      const { jar, begun, address } = await begin(ip, company, {}, landing);
      const back = await carryBack(ip, company, await company.sendsBack(address, claims), jar);
      return { jar, begun, back };
    };
    /** A whole sign-in: the start, the company's answer carried back, and the finish. */
    const signIn = async (
      ip: string,
      company: PlayedSignInCompany,
      claims: Record<string, unknown>,
      landing: unknown = LOG_IN
    ) => {
      const tried = await returned(ip, company, claims, landing);
      return { ...tried, finished: await finish(ip, tried.jar) };
    };
    /** What a callback answers: the browser is sent on to `to` by a 303 with no body that is never stored, and no session. */
    const sentOn = (answered: Attempt, to: string) => {
      expect(answered.status).toBe(303);
      expect(answered.sent).toBeUndefined();
      expect(answered.headers).toEqual({ 'cache-control': 'no-store', location: to });
      noSession(answered);
    };
    /** Run with the process outside development, as a deployed one is: its cookies are marked Secure. */
    const outsideDevelopment = async (run: () => Promise<void>) => {
      const development = process.env.DEVELOPMENT;
      delete process.env.DEVELOPMENT;
      try {
        await run();
      } finally {
        if (development === undefined) {
          delete process.env.DEVELOPMENT;
        } else {
          process.env.DEVELOPMENT = development;
        }
      }
    };
    /**
     * What `run` resolved to, and what the process wrote while it ran, without colour codes: its
     * error lines, and its lines of every other level.
     */
    const linesDuring = async <Answered>(run: () => Promise<Answered>) => {
      const errorLines: string[] = [];
      const otherLines: string[] = [];
      const line = (parts: unknown[]) =>
        plain(parts.map((part) => (typeof part === 'string' ? part : JSON.stringify(part))).join(' '));
      const spies: jest.SpyInstance[] = (['log', 'info', 'warn', 'debug'] as const).map((level) =>
        jest.spyOn(console, level).mockImplementation((...parts: unknown[]) => {
          otherLines.push(line(parts));
        })
      );
      spies.push(
        jest.spyOn(console, 'error').mockImplementation((...parts: unknown[]) => {
          errorLines.push(line(parts));
        })
      );
      try {
        return { answered: await run(), errors: errorLines, others: otherLines };
      } finally {
        spies.forEach((spy) => spy.mockRestore());
      }
    };

    beforeAll(async () => {
      await PlayedSignInCompany.play(google, microsoft, apple);
      turnCompaniesOn();
      objectCache()[AUTHENTICATED_USER_REPO_KEY] = [new UserRepo()];
      // No invite rule registered: sign-up is open to every address (the library's own default), as
      // in a deployment that registers none. The suites load src, never the generated source graph.
      objectCache()[INVITE_RULE_KEY] = [];
      nobodySignedIn();
    });
    afterAll(() => {
      nobodySignedIn();
      delete objectCache()[INVITE_RULE_KEY];
      delete objectCache()[AUTHENTICATED_USER_REPO_KEY];
      (UserAuth as unknown as { userRepo?: unknown }).userRepo = undefined;
      turnCompaniesOff();
      declareNoRelyingParty();
      PlayedSignInCompany.stop();
    });

    it('a person whose company proves the email of their confirmed account, in whatever letter case the company shares it, is signed in to that account: one tie is written, and the session is that account’s, opened in one save that carries no second-factor record; a second sign-in reaches the same account by the tie, whatever email the company shares then; and a tie that cannot be written leaves the session standing, with its failure as one error line, and the next sign-in is joined by the email again', async () => {
      const nora = await account('door-nora@field.example');
      const omar = await account('door-omar@field.example');
      const sub = 'door-person-1';
      const tiesBefore = (await tiesAsTheyStand()).map((tie) => tie.id);
      const keptBefore = (await keptRows()).length;
      const written = async () =>
        (await tiesAsTheyStand())
          .filter((tie) => !tiesBefore.includes(tie.id))
          .map((tie) => ({ account: tie.account, provider: tie.provider, subject: tie.subject }));

      const first = await signIn(
        '198.20.1.1',
        google,
        google.person(sub, { email: 'Door-Nora@Field.Example', proven: true })
      );
      expect(first.finished.sent).toEqual({});
      expect(first.finished.signedInAs).toBe(nora.email);
      expect(first.finished.saved).toHaveLength(1);
      expect(first.finished.saved[0].passport).toEqual({ user: nora.email });
      expect(first.finished.saved[0].secondFactor).toBeUndefined();
      expect(await written()).toEqual([{ account: nora.id, provider: 'google', subject: sub }]);
      // A sign-in that opened its session keeps nothing for a log-in and sets no cookie.
      expect(setBy(first.finished)).toEqual([]);
      expect((await keptRows()).length).toBe(keptBefore);

      // The same id at the company again, now sharing an address that another account holds, and
      // then none at all: the tie decides, and no second tie is written.
      const second = await signIn('198.20.1.2', google, google.person(sub, { email: omar.email, proven: true }));
      expect(second.finished.sent).toEqual({});
      expect(second.finished.signedInAs).toBe(nora.email);
      const third = await signIn('198.20.1.3', google, google.person(sub));
      expect(third.finished.sent).toEqual({});
      expect(third.finished.signedInAs).toBe(nora.email);
      expect(await written()).toEqual([{ account: nora.id, provider: 'google', subject: sub }]);

      // A tie that cannot be written: the session stands and the failure is one error line. The
      // next sign-in reaches the account by its email again, and is tied.
      const pia = await account('door-pia@field.example');
      const pias = google.person('door-person-1b', { email: pia.email, proven: true });
      const tiesOf = async (user: User) => (await written()).filter((tie) => tie.account === user.id);
      const tying = jest
        .spyOn(LinkedIdentities.prototype, 'tie')
        .mockRejectedValueOnce(new Error('the tie could not be written'));
      const untied = await linesDuring(async () => await signIn('198.20.1.4', google, pias));
      tying.mockRestore();
      expect(untied.answered.finished.sent).toEqual({});
      expect(untied.answered.finished.signedInAs).toBe(pia.email);
      expect(untied.errors.filter((line) => line.includes('Sign-in failed'))).toHaveLength(1);
      expect(await tiesOf(pia)).toEqual([]);
      const tiedNext = await signIn('198.20.1.5', google, pias);
      expect(tiedNext.finished.signedInAs).toBe(pia.email);
      expect(await tiesOf(pia)).toEqual([{ account: pia.id, provider: 'google', subject: 'door-person-1b' }]);
    });

    it('the finish takes a try’s two values from its two cookies and from nowhere else: the same values in the body of a request that carries no cookie claim nothing and open nothing, and the two cookies then finish the sign-in whatever the body says', async () => {
      const nora = await account('door-cookies@field.example');
      const { jar, begun, back } = await returned(
        '198.20.2.1',
        google,
        google.person('door-person-2', { email: nora.email, proven: true })
      );
      const [first, second] = [setBy(begun)[0].name, setBy(back)[0].name];
      const values = { first: jar[first], second: jar[second] };
      expect(Object.keys(jar).sort()).toEqual([first, second].sort());

      // The two values in a body, under the cookies' own names and under plainer ones: nothing.
      const inTheBody = {
        [first]: values.first,
        [second]: values.second,
        token: values.first,
        second: values.second,
        cookies: { ...jar },
      };
      const bodied = await finish('198.20.2.2', {}, inTheBody);
      expect(bodied.sent).toEqual({ ending: 'did-not-finish' });
      noSession(bodied);

      // The cookies finish it, whatever the body carries in their place, and both go with the finish.
      const finished = await finish('198.20.2.1', jar, { [first]: 'f'.repeat(64), [second]: 'f'.repeat(64) });
      expect(finished.sent).toEqual({});
      expect(finished.signedInAs).toBe(nora.email);
      expect(finished.cookies.map((cookie) => cookie.act)).toEqual(['clear', 'clear']);
      expect(jar).toEqual({});
    });

    it('the start is answered the company’s address, sets one cookie on the finish’s own path and writes one row; a browser that is already signed in is answered an empty answer and handed no row; a landing is kept only as a page of this site that finishes a sign-in, in its resolved form and never as handed, and the log-in page stands in for any other; and nothing the start answers carries the try’s token or its code verifier', async () => {
      const standing = { httpOnly: true, secure: true, sameSite: 'strict', path: routes.providerSignIn.path };
      await outsideDevelopment(async () => {
        const known = (await tryRows()).map((row) => row.id);
        const landing = '/login?from=a-page#returnTo=%2Fdocument';
        const { jar, begun, address } = await begin('198.20.3.1', google, {}, landing);

        // The answer is the company's own address for this site's client, and nothing beside it.
        expect(Object.keys(begun.sent)).toEqual(['address']);
        const asked = new URL(address);
        expect(`${asked.origin}${asked.pathname}`).toBe(google.addresses.authorization);
        expect(asked.searchParams.get('client_id')).toBe(google.client.clientId);
        expect(asked.searchParams.get('redirect_uri')).toBe(
          `${PlayedSignInCompany.SITE}${routes.providerCallback.path}`
        );
        noSession(begun);

        // One row, found by the value the company will carry back, holding the landing.
        const [row, ...others] = (await tryRows()).filter((made) => !known.includes(made.id));
        expect(others).toEqual([]);
        const kept = row.payload as Record<string, string>;
        expect(row.kind).toBe('provider_sign_in');
        expect(row.tokenHash).toBe(digestOf(asked.searchParams.get('state') ?? ''));
        expect(kept).toMatchObject({ provider: 'google', landing, nonce: asked.searchParams.get('nonce') });

        // One cookie: the try's token, on the finish's own path, for the try's ten minutes at most.
        expect(begun.cookies).toHaveLength(1);
        const cookie = begun.cookies[0];
        expect(cookie).toMatchObject({ act: 'set', options: standing });
        expect(cookie.options.maxAge).toBeGreaterThan(540_000);
        expect(cookie.options.maxAge).toBeLessThanOrEqual(600_000);
        expect(cookie.name).not.toMatch(/google|microsoft|provider|company|person|account|email/i);
        expect(Object.keys(jar)).toEqual([cookie.name]);
        expect(kept.token).toBe(digestOf(jar[cookie.name]));

        // Nothing the start answers carries the try's token or its code verifier.
        const answered = JSON.stringify(begun.sent);
        expect(answered).not.toContain(jar[cookie.name]);
        expect(answered).not.toContain(kept.codeVerifier);

        // A browser that is already signed in: an empty answer, no row and no cookie.
        const nora = await account('door-start-signed-in@field.example');
        testEnv.actAs(nora);
        try {
          const rows = await triesAsTheyStand();
          const signedIn = await begin('198.20.3.2', google);
          expect(signedIn.begun.sent).toEqual({});
          expect(signedIn.begun.cookies).toEqual([]);
          expect(await triesAsTheyStand()).toEqual(rows);
        } finally {
          nobodySignedIn();
        }

        // The landing a start keeps, as its row holds it. A start is never refused for its landing.
        const landingKept = async (handed: unknown) => {
          const before = (await tryRows()).map((made) => made.id);
          const started = await post('198.20.3.3', { provider: 'google', landing: handed }, {}, {}, providerSignIn);
          expect(Object.keys(started.sent)).toEqual(['address']);
          const [made] = (await tryRows()).filter((one) => !before.includes(one.id));
          return (made.payload as Record<string, string>).landing;
        };
        expect(await landingKept(LOG_IN)).toBe(LOG_IN);
        expect(await landingKept('/login/../login?from=a b')).toBe('/login?from=a%20b');
        const longest = `/login?from=${'a'.repeat(2_048 - '/login?from='.length)}`;
        expect(await landingKept(longest)).toBe(longest);
        const notKept = [
          'https://evil.example/login',
          '//evil.example/login',
          '/\\evil.example/login',
          'login',
          '/document?id=42',
          '/login/forgot-password',
          '/',
          '',
          // Too long: by one character; as handed, though it resolves to a short one; and as
          // resolved, though it is handed short.
          `${longest}a`,
          `/${'./'.repeat(1_100)}login?from=a-page`,
          `/login?from=${'a '.repeat(1_000)}`,
          undefined,
          42,
          ['/login?from=a-list'],
          { path: '/login?from=an-object' },
        ];
        for (const handed of notKept) {
          expect(await landingKept(handed)).toBe(LOG_IN);
        }

        // In development the cookie rides plain http, as the session's own does.
        process.env.DEVELOPMENT = 'true';
        const local = await begin('198.20.3.4', microsoft);
        expect(local.begun.cookies[0]).toMatchObject({ act: 'set', options: { ...standing, secure: false } });
      });
    });

    it('the callback opens no session: it takes each company’s answer in that company’s own form, hands the browser a second cookie of the first one’s attributes and sends it on by a 303 with no body to the page the try began on, with the mark added to that page’s query and nothing else of it changed; an answer in the other form, one that names another issuer beside its code, and one whose code is another company’s are each a try that did not finish, judged by the company the try was begun with; and an answer that finds no open try, or a posted form that does not say it is small and urlencoded, is sent to the log-in page with nothing taken and no cookie set; and an answer that comes after its try lapsed is sent to the page that try began on with the mark saying so, with nothing taken, no cookie set and the company asked nothing', async () => {
      const nora = await account('door-callback@field.example');
      const claims = (company: PlayedSignInCompany, sub: string) =>
        company.person(sub, { email: nora.email, proven: true });
      const didNotFinish = async (ip: string, jar: CookieJar, company: PlayedSignInCompany) => {
        const finished = await finish(ip, jar);
        expect(finished.sent).toEqual({ ending: 'did-not-finish', provider: company.provider });
        noSession(finished);
      };

      await outsideDevelopment(async () => {
        // Google answers in the address. The mark joins the landing's query; its fragment stays as it was.
        const byGoogle = await returned(
          '198.20.4.1',
          google,
          claims(google, 'door-callback-1'),
          '/login?from=a-page#returnTo=%2Fdocument'
        );
        sentOn(byGoogle.back, `/login?from=a-page&${PROVIDER_RETURN_MARK}#returnTo=%2Fdocument`);
        const first = byGoogle.begun.cookies[0];
        const [second, ...more] = byGoogle.back.cookies;
        expect(more).toEqual([]);
        expect(second.act).toBe('set');
        expect(second.name).not.toBe(first.name);
        expect(second.name).not.toMatch(/google|microsoft|provider|company|person|account|email/i);
        expect({ ...second.options, maxAge: 0 }).toEqual({ ...first.options, maxAge: 0 });
        expect(second.options.maxAge).toBeGreaterThan(0);
        expect(second.options.maxAge).toBeLessThanOrEqual(first.options.maxAge);
        expect(Object.keys(byGoogle.jar).sort()).toEqual([first.name, second.name].sort());
        expect((await finish('198.20.4.1', byGoogle.jar)).signedInAs).toBe(nora.email);

        // Microsoft answers with a posted form.
        const byMicrosoft = await returned('198.20.4.2', microsoft, claims(microsoft, 'door-callback-2'));
        sentOn(byMicrosoft.back, RETURNED);
        expect(setBy(byMicrosoft.back)).toHaveLength(1);
        expect((await finish('198.20.4.2', byMicrosoft.jar)).signedInAs).toBe(nora.email);
      });

      // An answer in the other form than its company's: the try is taken and did not finish, the
      // browser returns to its page, and the company is asked nothing.
      const exchanges = () => ({ google: google.exchanges.length, microsoft: microsoft.exchanges.length });
      const asked = exchanges();
      const posted = await begin('198.20.4.3', google);
      const postedBack = await byForm(
        '198.20.4.3',
        await google.sendsBack(posted.address, claims(google, 'door-callback-3')),
        posted.jar
      );
      sentOn(postedBack, RETURNED);
      expect(setBy(postedBack)).toHaveLength(1);
      await didNotFinish('198.20.4.3', posted.jar, google);
      const inTheAddress = await begin('198.20.4.4', microsoft);
      const addressedBack = await byQuery(
        '198.20.4.4',
        await microsoft.sendsBack(inTheAddress.address, claims(microsoft, 'door-callback-4')),
        inTheAddress.jar
      );
      sentOn(addressedBack, RETURNED);
      await didNotFinish('198.20.4.4', inTheAddress.jar, microsoft);
      expect(exchanges()).toEqual(asked);

      // The company is the one the try was begun with, never one the answer names. A code that
      // Microsoft would exchange for this very try, carried back to a try begun with Google with
      // Microsoft named beside it, is exchanged at Google, which does not know it.
      const crossed = await begin('198.20.4.5', google);
      const asMicrosoftIsAsked = new URL(crossed.address);
      asMicrosoftIsAsked.searchParams.set('client_id', microsoft.client.clientId);
      const crossedAnswer = await microsoft.sendsBack(asMicrosoftIsAsked.href, claims(microsoft, 'door-callback-5'));
      const crossedBack = await byQuery(
        '198.20.4.5',
        { ...crossedAnswer, provider: 'microsoft', company: 'microsoft' },
        crossed.jar
      );
      sentOn(crossedBack, RETURNED);
      expect(exchanges()).toEqual({ google: asked.google + 1, microsoft: asked.microsoft });
      await didNotFinish('198.20.4.5', crossed.jar, google);

      // An issuer named beside the code must be the company's own; its own is taken.
      const named = await begin('198.20.4.6', google);
      const namedBack = await byQuery(
        '198.20.4.6',
        {
          ...(await google.sendsBack(named.address, claims(google, 'door-callback-6'))),
          iss: `https://login.microsoftonline.com/${PlayedSignInCompany.WORK_TENANT}/v2.0`,
        },
        named.jar
      );
      sentOn(namedBack, RETURNED);
      await didNotFinish('198.20.4.6', named.jar, google);
      const itsOwn = await begin('198.20.4.7', google);
      await byQuery(
        '198.20.4.7',
        {
          ...(await google.sendsBack(itsOwn.address, claims(google, 'door-callback-7'))),
          iss: 'https://accounts.google.com',
        },
        itsOwn.jar
      );
      expect((await finish('198.20.4.7', itsOwn.jar)).signedInAs).toBe(nora.email);

      // An answer that finds no open try: a value no try has, one that is not a value at all, a
      // list of values, none, and the value of a try that has had its answer.
      const answeredBefore = new URL(itsOwn.address).searchParams.get('state');
      const rows = await triesAsTheyStand();
      for (const state of ['f'.repeat(64), 'not-a-value', ['f'.repeat(64)], undefined, answeredBefore]) {
        const back = await byQuery('198.20.4.8', { state, code: 'a-code' }, {});
        sentOn(back, RETURNED);
        expect(back.cookies).toEqual([]);
      }
      expect(await triesAsTheyStand()).toEqual(rows);

      // A try that lapsed with no answer taken is read and never taken. Its answer, carried back a
      // second past the try's time, sends the browser on to the page that try began on, with the
      // mark saying so added to that page's query before its fragment. No cookie is set or cleared,
      // each row stands as it stood, with its time, and the company is asked nothing. Only the clock
      // is held still.
      jest.useFakeTimers({ now: Date.now(), doNotFake: TIMERS_LEFT_RUNNING });
      try {
        const known = (await tryRows()).map((row) => row.id);
        const theTwo = async () =>
          (await tryRows()).filter((made) => !known.includes(made.id)).sort((a, b) => a.id.localeCompare(b.id));
        const onLogIn = await begin('198.20.4.10', google, {}, '/login?from=a-page#returnTo=%2Fdocument');
        const onSignUp = await begin('198.20.4.11', microsoft, {}, `/${uiRoutes.auth.signup}`);
        const asBegun = await theTwo();
        expect(asBegun).toHaveLength(2);
        jest.setSystemTime(Math.max(...asBegun.map((row) => row.expiresAt.valueOf())) + 1_000);
        const askedSoFar = exchanges();
        const backToLogIn = await carryBack(
          '198.20.4.10',
          google,
          await google.sendsBack(onLogIn.address, claims(google, 'door-callback-9')),
          onLogIn.jar
        );
        sentOn(backToLogIn, `/login?from=a-page&${SAYS_LAPSED}#returnTo=%2Fdocument`);
        expect(backToLogIn.cookies).toEqual([]);
        const backToSignUp = await carryBack(
          '198.20.4.11',
          microsoft,
          await microsoft.sendsBack(onSignUp.address, claims(microsoft, 'door-callback-10')),
          onSignUp.jar
        );
        sentOn(backToSignUp, `/${uiRoutes.auth.signup}?${SAYS_LAPSED}`);
        expect(backToSignUp.cookies).toEqual([]);
        expect(await theTwo()).toEqual(asBegun);
        expect(exchanges()).toEqual(askedSoFar);
      } finally {
        jest.useRealTimers();
      }

      // A posted form that declares no length, one over 16,384 bytes or one that is no number, or
      // that says it is another kind: nothing of it is read, so its try stays open for its answer.
      const form = await begin('198.20.4.9', microsoft);
      const formAnswer = await microsoft.sendsBack(form.address, claims(microsoft, 'door-callback-8'));
      const asBegun = await triesAsTheyStand();
      const unread: Record<string, string | undefined>[] = [
        { 'content-length': undefined },
        { 'content-length': '16385' },
        { 'content-length': 'many' },
        { 'content-type': 'application/json' },
        { 'content-type': 'multipart/form-data' },
        { 'content-type': 'text/plain' },
      ];
      for (const says of unread) {
        const back = await byForm('198.20.4.9', formAnswer, form.jar, says);
        sentOn(back, RETURNED);
        expect(back.cookies).toEqual([]);
      }
      expect(await triesAsTheyStand()).toEqual(asBegun);
      const read = await byForm('198.20.4.9', formAnswer, form.jar, { 'content-length': '16384' });
      sentOn(read, RETURNED);
      expect(setBy(read)).toHaveLength(1);
      expect((await finish('198.20.4.9', form.jar)).signedInAs).toBe(nora.email);
    });

    it('the finish answers what the joining rules and the one end gave: an ending by its name with the company’s key and no session, with the account’s row left as it was and no tie written, and a declared machine account answered as no account. Where the company shared an address and nobody was signed in, what its answer proved is kept as one row and its value set as a cookie on each of the two log-in routes’ paths and on the door’s own, and nowhere wider, with the first cookie’s attributes and the row’s life; the address is kept and answered only where the company proves it, and nothing answered carries the cookie’s value or the company’s id for the person. Where the company shared no address, where the account must use a passkey and where the log-in’s own words refuse the account, nothing is kept and no cookie is set. And a browser that is already signed in when it finishes is answered an empty answer with nothing decided and nothing written', async () => {
      /** One sign-in that ends with nobody signed in: what the finish answered, the rows it kept and the cookies it set. */
      const ended = async (ip: string, company: PlayedSignInCompany, claims: Record<string, unknown>) => {
        const known = (await keptRows()).map((row) => row.id);
        const ties = await tiesAsTheyStand();
        const { jar, finished } = await signIn(ip, company, claims);
        noSession(finished);
        expect(await tiesAsTheyStand()).toEqual(ties);
        // The try's two cookies go with the finish, whatever it answers.
        expect(finished.cookies.filter((cookie) => cookie.act === 'clear')).toHaveLength(2);
        return { jar, finished, rows: (await keptRows()).filter((row) => !known.includes(row.id)) };
      };
      /** What a finish that kept `holds` left: one row that names no account, and its value on the two log-in routes' paths and the door's own. */
      const keptForOneLogIn = (
        outcome: Awaited<ReturnType<typeof ended>>,
        holds: Record<string, string>,
        sub: string
      ) => {
        const { jar, finished, rows } = outcome;
        expect(rows).toHaveLength(1);
        expect(rows[0].userId ?? null).toBeNull();
        expect(rows[0].consumedAt ?? null).toBeNull();
        expect(rows[0].payload).toStrictEqual(holds);
        const cookies = setBy(finished);
        expect(cookies.map((cookie) => cookie.options.path).sort()).toEqual(
          [routes.login.path, routes.passkeyLogin.path, routes.providerSignIn.path].sort()
        );
        const life = rows[0].expiresAt.diff(moment());
        for (const cookie of cookies) {
          expect(cookie.name).toBe(cookies[0].name);
          expect(cookie.options).toMatchObject({ httpOnly: true, secure: true, sameSite: 'strict' });
          expect(cookie.options.maxAge).toBeGreaterThan(540_000);
          expect(cookie.options.maxAge).toBeLessThanOrEqual(600_000);
          expect(Math.abs(cookie.options.maxAge - life)).toBeLessThan(30_000);
        }
        const value = jar[cookies[0].name];
        expect(rows[0].tokenHash).toBe(digestOf(value));
        const answered = JSON.stringify(finished.sent);
        expect(answered).not.toContain(value);
        expect(answered).not.toContain(sub);
      };
      const nothingKept = (outcome: Awaited<ReturnType<typeof ended>>) => {
        expect(outcome.rows).toEqual([]);
        expect(setBy(outcome.finished)).toEqual([]);
      };

      await outsideDevelopment(async () => {
        // No account holds the address the company proves, and sign-up is not open to it: kept, with the address.
        await whereSignUpIsClosedTo(
          (address) => address === 'door-nobody@field.example',
          async () => {
            const noAccount = await ended(
              '198.20.5.1',
              google,
              google.person('door-ended-1', { email: 'Door-Nobody@Field.Example', proven: true })
            );
            expect(noAccount.finished.sent).toEqual({
              ending: 'no-account',
              provider: 'google',
              sharedEmail: 'Door-Nobody@Field.Example',
            });
            keptForOneLogIn(
              noAccount,
              { provider: 'google', subject: 'door-ended-1', email: 'Door-Nobody@Field.Example' },
              'door-ended-1'
            );
          }
        );

        // An address the company does not prove, whether or not an account holds it: kept without
        // the address, and the address is not answered.
        const held = await account('door-ended-held@field.example');
        const heldBefore = await accountRow(held);
        const notProven = await ended('198.20.5.2', google, google.person('door-ended-2', { email: held.email }));
        expect(notProven.finished.sent).toEqual({ ending: 'email-not-proven', provider: 'google' });
        keptForOneLogIn(notProven, { provider: 'google', subject: 'door-ended-2' }, 'door-ended-2');
        expect(await accountRow(held)).toEqual(heldBefore);
        const notProvenElsewhere = await ended(
          '198.20.5.3',
          microsoft,
          microsoft.person('door-ended-3', { email: 'door-nobody-there@field.example' })
        );
        expect(notProvenElsewhere.finished.sent).toEqual({ ending: 'email-not-proven', provider: 'microsoft' });
        keptForOneLogIn(
          notProvenElsewhere,
          { provider: 'microsoft', subject: microsoft.subjectOf('door-ended-3') },
          'door-ended-3'
        );

        // The address has an account that has not confirmed it: kept, with the address.
        const unconfirmed = await account('door-ended-unconfirmed@field.example');
        await getDbAsSystem().update(tables.User, { id: unconfirmed.id, emailVerified: false });
        const unconfirmedBefore = await accountRow(unconfirmed);
        const notJoined = await ended(
          '198.20.5.4',
          microsoft,
          microsoft.person('door-ended-4', { email: unconfirmed.email, proven: true })
        );
        expect(notJoined.finished.sent).toEqual({
          ending: 'not-joined',
          provider: 'microsoft',
          sharedEmail: unconfirmed.email,
        });
        keptForOneLogIn(
          notJoined,
          { provider: 'microsoft', subject: microsoft.subjectOf('door-ended-4'), email: unconfirmed.email },
          'door-ended-4'
        );
        expect(await accountRow(unconfirmed)).toEqual(unconfirmedBefore);

        // A declared machine account, which the one end refuses: answered and kept as every no-account is.
        const machine = await getDbAsSystem().insert(tables.User, {
          name: 'Declared machine',
          email: 'door-ended-machine@field.example',
          password: 'test',
          emailVerified: true,
          roles: [],
          isLoadedFromSource: true,
          machine: true,
        });
        const machineBefore = await accountRow(machine);
        const asNoAccount = await ended(
          '198.20.5.5',
          google,
          google.person('door-ended-5', { email: machine.email, proven: true })
        );
        expect(asNoAccount.finished.sent).toEqual({
          ending: 'no-account',
          provider: 'google',
          sharedEmail: machine.email,
        });
        keptForOneLogIn(
          asNoAccount,
          { provider: 'google', subject: 'door-ended-5', email: machine.email },
          'door-ended-5'
        );
        expect(await accountRow(machine)).toEqual(machineBefore);

        // The company shared no address: nothing is kept.
        const noEmail = await ended('198.20.5.6', google, google.person('door-ended-6'));
        expect(noEmail.finished.sent).toEqual({ ending: 'no-email', provider: 'google' });
        nothingKept(noEmail);

        // An account that must use a passkey meets the one end's own ending: nothing is kept.
        declareRelyingParty();
        try {
          const admin = await createAccount('door-ended-admin@field.example', ['admin']);
          const adminBefore = await accountRow(admin);
          const passwordFirst = await ended(
            '198.20.5.7',
            google,
            google.person('door-ended-7', { email: admin.email, proven: true })
          );
          expect(passwordFirst.finished.sent).toEqual({ ending: 'password-first', provider: 'google' });
          nothingKept(passwordFirst);
          expect(await accountRow(admin)).toEqual(adminBefore);
        } finally {
          declareNoRelyingParty();
        }

        // An account the log-in's own words refuse: those words, and nothing is kept.
        const deactivated = await createAccount('door-ended-deactivated@field.example');
        await getDbAsSystem().update(tables.User, { id: deactivated.id, status: 'deactivated' });
        const byPassword = await attempt('198.20.5.8', deactivated.email, RIGHT_PASSWORD);
        expect(byPassword.sent).toEqual({ error: expect.any(String) });
        const refused = await ended(
          '198.20.5.9',
          google,
          google.person('door-ended-8', { email: deactivated.email, proven: true })
        );
        expect(refused.finished.sent).toEqual({ error: byPassword.sent.error });
        nothingKept(refused);

        // A browser that is already signed in when it finishes stays the person it was: nothing is
        // decided and nothing is written for the account its try would have reached. The try is
        // spent and its cookies go.
        const reached = await account('door-ended-reached@field.example');
        const someone = await account('door-ended-someone@field.example');
        const waiting = await returned(
          '198.20.5.10',
          google,
          google.person('door-ended-9', { email: reached.email, proven: true })
        );
        const cookies = { ...waiting.jar };
        const ties = await tiesAsTheyStand();
        const keptBefore = (await keptRows()).length;
        testEnv.actAs(someone);
        const signedIn = await finish('198.20.5.10', waiting.jar).finally(() => nobodySignedIn());
        expect(signedIn.sent).toEqual({});
        noSession(signedIn);
        expect(signedIn.cookies.map((cookie) => cookie.act)).toEqual(['clear', 'clear']);
        expect(await tiesAsTheyStand()).toEqual(ties);
        expect((await keptRows()).length).toBe(keptBefore);
        const again = await finish('198.20.5.10', cookies);
        expect(again.sent).toEqual({ ending: 'did-not-finish' });
        noSession(again);
      });
    });

    it('with no company on, the start and the finish answer as a path that does not exist, whatever their body says it is, and the callback sends the browser to the log-in page with no mark: nothing is sent, no cookie is touched, and no row is written, taken or claimed; with the companies on again the same try finishes', async () => {
      const nora = await account('door-off@field.example');
      const { jar, address } = await begin('198.20.6.1', google);
      const answer = await google.sendsBack(address, google.person('door-off-1', { email: nora.email, proven: true }));
      const rows = await triesAsTheyStand();
      const cookies = { ...jar };

      turnCompaniesOff();
      try {
        const notThere = (answered: Attempt) => {
          expect(answered.status).toBe(404);
          expect(answered.sent).toBeUndefined();
          expect(answered.cookies).toEqual([]);
          noSession(answered);
        };
        notThere((await begin('198.20.6.2', google)).begun);
        notThere(
          await post('198.20.6.2', { provider: 'google' }, {}, { 'content-type': 'text/plain' }, providerSignIn)
        );
        notThere(await finish('198.20.6.1', jar));
        for (const back of [await byQuery('198.20.6.1', answer, jar), await byForm('198.20.6.1', answer, jar)]) {
          sentOn(back, LOG_IN);
          expect(back.cookies).toEqual([]);
        }
        expect(await triesAsTheyStand()).toEqual(rows);
        expect(jar).toEqual(cookies);
      } finally {
        turnCompaniesOn();
      }

      sentOn(await byQuery('198.20.6.1', answer, jar), RETURNED);
      expect((await finish('198.20.6.1', jar)).signedInAs).toBe(nora.email);
    });

    it('a start or a finish whose body was not sent as JSON is answered as the log-in route answers one, before anything of it is read: no row is written or claimed, no cookie is set or cleared, and none of them is counted as a try; the same finish sent as JSON then signs the person in; and the callback takes a company’s posted form', async () => {
      const nora = await account('door-not-json@field.example');
      const ip = '198.20.7.1';
      const notJson = ['application/x-www-form-urlencoded', 'text/plain'];
      // What the log-in route answers a body that was not sent as JSON, from a client of its own.
      const atTheLogIn = await post('198.20.7.2', {}, {}, { 'content-type': notJson[0] });
      const refusedUnread = (answered: Attempt) => {
        expect(answered.status).toBe(415);
        expect(answered.sent).toEqual({ error: expect.any(String) });
        expect(answered.sent).toEqual(atTheLogIn.sent);
        noSession(answered);
        expect(answered.cookies).toEqual([]);
      };

      // Forty-seven tries that are not successes leave this client three: a start, its return and its finish.
      expect(
        await errors(
          47,
          () => ip,
          () => '',
          ''
        )
      ).toEqual(Array(47).fill(BLANK));

      // The start, not sent as JSON: no row is written.
      const rows = await triesAsTheyStand();
      for (const contentType of notJson) {
        refusedUnread(
          await post(
            ip,
            { provider: 'microsoft', landing: LOG_IN },
            {},
            { 'content-type': contentType },
            providerSignIn
          )
        );
      }
      expect(await triesAsTheyStand()).toEqual(rows);

      // A try as far as its return, with a company that answers by a posted form: the callback takes it.
      const { jar, back } = await returned(
        ip,
        microsoft,
        microsoft.person('door-not-json-1', { email: nora.email, proven: true })
      );
      sentOn(back, RETURNED);
      expect(setBy(back)).toHaveLength(1);

      // The finish, not sent as JSON: the try stays open, and both cookies stay in the browser.
      const cookies = { ...jar };
      const asReturned = await triesAsTheyStand();
      for (const contentType of notJson) {
        refusedUnread(await post(ip, {}, jar, { 'content-type': contentType }, providerSignIn));
      }
      expect(jar).toEqual(cookies);
      expect(await triesAsTheyStand()).toEqual(asReturned);

      // None of the four was a try: this finish is the client's last, and it opens the session.
      const finished = await finish(ip, jar);
      expect(finished.sent).toEqual({});
      expect(finished.signedInAs).toBe(nora.email);
    });

    it('too many tries from one client are told to wait in the log-in’s own words at the start and at the finish, and the callback then sends the browser to the log-in page with nothing taken: a start, a return and a finish each count, a browser that is already signed in is not counted at the start, a session that opens forgives its finish, and a finish that opened nothing stays counted; and a return whose try had lapsed, from a client whose window is spent, is sent to the log-in page with nothing read', async () => {
      const nora = await account('door-limit@field.example');
      const blank = () => '';
      const claims = (sub: string) => google.person(sub, { email: nora.email, proven: true });

      // Forty-seven tries that are not successes leave a client three. A sign-in is a start and a
      // return, which count, and a finish, which is forgiven when its session opens: one try is
      // left after it, and only one. A start from a browser that is already signed in counts for nothing.
      const client = () => '198.20.8.1';
      expect(await errors(47, client, blank, '')).toEqual(Array(47).fill(BLANK));
      testEnv.actAs(nora);
      try {
        for (let i = 0; i < 3; i++) {
          expect((await begin(client(), google)).begun.sent).toEqual({});
        }
      } finally {
        nobodySignedIn();
      }
      const opened = await signIn(client(), google, claims('door-limit-1'));
      expect(opened.finished.sent).toEqual({});
      expect(opened.finished.signedInAs).toBe(nora.email);
      expect(await errors(2, client, blank, '')).toEqual([BLANK, THROTTLED]);

      // A finish that opened nothing stays counted: after forty-seven, a start, a return and a
      // finish that ends by name spend the window, and the next start is told to wait, with no row
      // written and no cookie set.
      const other = () => '198.20.8.2';
      expect(await errors(47, other, blank, '')).toEqual(Array(47).fill(BLANK));
      const ended = await signIn(other(), google, google.person('door-limit-2'));
      expect(ended.finished.sent).toEqual({ ending: 'no-email', provider: 'google' });
      const rows = await triesAsTheyStand();
      const refusedStart = await begin(other(), google);
      expect(refusedStart.begun.sent).toEqual({ error: THROTTLED });
      expect(refusedStart.begun.cookies).toEqual([]);
      expect(await triesAsTheyStand()).toEqual(rows);

      // The callback is behind the same window: a good answer from a client whose window is spent
      // is not taken, and the browser is sent to the log-in page with the mark and no cookie.
      const third = () => '198.20.8.3';
      const begun = await begin(third(), google);
      const answer = await google.sendsBack(begun.address, claims('door-limit-3'));
      expect(await errors(49, third, blank, '')).toEqual(Array(49).fill(BLANK));
      const asBegun = await triesAsTheyStand();
      const back = await byQuery(third(), answer, begun.jar);
      sentOn(back, RETURNED);
      expect(back.cookies).toEqual([]);
      expect(await triesAsTheyStand()).toEqual(asBegun);

      // A try that lapsed is behind that window too: carried back a second past its time by a
      // client whose window is spent, it is not read. The browser is sent to the log-in page with
      // the plain mark and no cookie, and the row stands as it stood, with its time. A client's
      // window keeps the clock it was made with, held or not, so it is spent after the clock moved.
      const fifth = () => '198.20.8.5';
      jest.useFakeTimers({ now: Date.now(), doNotFake: TIMERS_LEFT_RUNNING });
      try {
        const known = (await tryRows()).map((row) => row.id);
        const theRow = async () => (await tryRows()).filter((made) => !known.includes(made.id));
        const lapsing = await begin(fifth(), google, {}, `/${uiRoutes.auth.signup}`);
        const lapsed = await google.sendsBack(lapsing.address, claims('door-limit-5'));
        const itsRow = await theRow();
        expect(itsRow).toHaveLength(1);
        jest.setSystemTime(itsRow[0].expiresAt.valueOf() + 1_000);
        expect((await errors(51, fifth, blank, '')).pop()).toBe(THROTTLED);
        const lapsedBack = await byQuery(fifth(), lapsed, lapsing.jar);
        sentOn(lapsedBack, RETURNED);
        expect(lapsedBack.cookies).toEqual([]);
        expect(await theRow()).toEqual(itsRow);
      } finally {
        jest.useRealTimers();
      }

      // And so is the finish: its cookies are cleared, and its try is left as it was, to lapse.
      const fourth = () => '198.20.8.4';
      const waiting = await returned(fourth(), google, claims('door-limit-4'));
      expect(await errors(48, fourth, blank, '')).toEqual(Array(48).fill(BLANK));
      const asAnswered = await triesAsTheyStand();
      const throttled = await finish(fourth(), waiting.jar);
      expect(throttled.sent).toEqual({ error: THROTTLED });
      noSession(throttled);
      expect(throttled.cookies.map((cookie) => cookie.act)).toEqual(['clear', 'clear']);
      expect(waiting.jar).toEqual({});
      expect(await triesAsTheyStand()).toEqual(asAnswered);
    });

    it('a person who declines on the company’s page is answered that ending by its own name, with no session and nothing kept; a company’s error is a try that did not finish; and a callback that fails inside opens no session, writes its failure as one error line, and still sends the browser on: back to its page where the try was taken, where it ends as one that did not finish, and to the log-in page where none was', async () => {
      const nora = await account('door-declined@field.example');
      const stateOf = (address: string) => new URL(address).searchParams.get('state');
      const keptBefore = (await keptRows()).length;

      // Declined, at a company that answers in the address and at one that answers with a form.
      for (const company of [google, microsoft]) {
        const ip = company === google ? '198.20.9.1' : '198.20.9.2';
        const { jar, address } = await begin(ip, company);
        const back = await carryBack(ip, company, { state: stateOf(address), error: 'access_denied' }, jar);
        sentOn(back, RETURNED);
        expect(setBy(back)).toHaveLength(1);
        const finished = await finish(ip, jar);
        expect(finished.sent).toEqual({ ending: 'cancelled', provider: company.provider });
        noSession(finished);
        expect(setBy(finished)).toEqual([]);
      }

      // A company's error that is not the word of a person who declined.
      const refused = await begin('198.20.9.3', google);
      sentOn(
        await byQuery(
          '198.20.9.3',
          { state: stateOf(refused.address), error: 'server_error', error_description: 'a sentence of the company’s' },
          refused.jar
        ),
        RETURNED
      );
      const afterRefusal = await finish('198.20.9.3', refused.jar);
      expect(afterRefusal.sent).toEqual({ ending: 'did-not-finish', provider: 'google' });
      noSession(afterRefusal);
      expect((await keptRows()).length).toBe(keptBefore);

      // The callback fails inside, after it has taken the try: the check itself cannot run. The
      // browser is still handed its second cookie and sent back to the page its try began on.
      const failing = await begin('198.20.9.4', google, {}, '/login?from=a-page');
      const answer = await google.sendsBack(
        failing.address,
        google.person('door-declined-1', { email: nora.email, proven: true })
      );
      const check = jest
        .spyOn(IdTokenVerifier.prototype, 'exchange')
        .mockRejectedValueOnce(new Error('the check could not run'));
      const written = await linesDuring(
        async () => await send('198.20.9.4', undefined, failing.jar, {}, providerCallbackByQuery, answer)
      );
      check.mockRestore();
      const failed = written.answered;
      expect(failed.threw).toBeUndefined();
      sentOn(failed, `/login?from=a-page&${PROVIDER_RETURN_MARK}`);
      expect(setBy(failed)).toHaveLength(1);
      expect(written.errors.filter((line) => line.includes('Sign-in failed'))).toHaveLength(1);
      expect(written.others.filter((line) => line.includes('Sign-in refused'))).toEqual([]);
      const afterFailure = await finish('198.20.9.4', failing.jar);
      expect(afterFailure.sent).toEqual({ ending: 'did-not-finish', provider: 'google' });
      noSession(afterFailure);

      // And before it has taken a try: the rows cannot be reached. The browser is sent to the
      // log-in page with the mark and no cookie, and the failure is one error line.
      const unreached = await begin('198.20.9.5', google, {}, '/login?from=a-page');
      const reach = jest
        .spyOn(AuthChallenges.prototype, 'answerProviderTry')
        .mockRejectedValueOnce(new Error('the rows could not be reached'));
      const early = await linesDuring(
        async () =>
          await send(
            '198.20.9.5',
            undefined,
            unreached.jar,
            {},
            providerCallbackByQuery,
            await google.sendsBack(unreached.address, google.person('door-declined-2'))
          )
      );
      reach.mockRestore();
      expect(early.answered.threw).toBeUndefined();
      sentOn(early.answered, RETURNED);
      expect(early.answered.cookies).toEqual([]);
      expect(early.errors.filter((line) => line.includes('Sign-in failed'))).toHaveLength(1);
    });

    it('a person who signs in with Apple, whose answer comes back as a posted form, is signed in to the account that holds the email Apple proves, and by the tie from then on; the same answer carried back in the address is a try that did not finish; and Apple’s own word of a person who cancelled is answered as that ending, with no session and nothing kept', async () => {
      objectCache()[SIGN_IN_METHODS_KEY] = [PlayedSignInCompany.on(google, microsoft, apple)];
      try {
        const nora = await account('door-apple@field.example');
        const sub = 'door-apple-person-1';
        const stateOf = (address: string) => new URL(address).searchParams.get('state');
        const tiesBefore = (await tiesAsTheyStand()).map((tie) => tie.id);
        const written = async () =>
          (await tiesAsTheyStand())
            .filter((tie) => !tiesBefore.includes(tie.id))
            .map((tie) => ({ account: tie.account, provider: tie.provider, subject: tie.subject }));
        const keptBefore = (await keptRows()).length;

        // The first answer, as Apple posts one: the value it carried and the code, with a field of
        // its own beside them. The account that holds the address Apple proves is signed in and tied.
        const first = await begin('198.20.10.1', apple);
        const firstAnswer = await apple.sendsBack(
          first.address,
          apple.person(sub, { email: nora.email, proven: true })
        );
        const itsOwnField = JSON.stringify({ name: { firstName: 'Nora', lastName: 'Field' }, email: nora.email });
        sentOn(await byForm('198.20.10.1', { ...firstAnswer, user: itsOwnField }, first.jar), RETURNED);
        const signedIn = await finish('198.20.10.1', first.jar);
        expect(signedIn.sent).toEqual({});
        expect(signedIn.signedInAs).toBe(nora.email);
        expect(await written()).toEqual([{ account: nora.id, provider: 'apple', subject: sub }]);

        // From then on the tie decides: the same id, sharing no address, reaches the same account.
        const byTheTie = await signIn('198.20.10.2', apple, apple.person(sub));
        expect(byTheTie.finished.sent).toEqual({});
        expect(byTheTie.finished.signedInAs).toBe(nora.email);
        expect(await written()).toEqual([{ account: nora.id, provider: 'apple', subject: sub }]);

        // The same answer carried back in the address: the try is taken and did not finish, and
        // Apple is asked nothing.
        const asked = apple.exchanges.length;
        const inTheAddress = await begin('198.20.10.3', apple);
        sentOn(
          await byQuery(
            '198.20.10.3',
            await apple.sendsBack(inTheAddress.address, apple.person(sub)),
            inTheAddress.jar
          ),
          RETURNED
        );
        const notFinished = await finish('198.20.10.3', inTheAddress.jar);
        expect(notFinished.sent).toEqual({ ending: 'did-not-finish', provider: 'apple' });
        noSession(notFinished);

        // Apple's own word of a person who cancelled is that ending. Another company's word for
        // the same is, from Apple, an error of the company's: a try that did not finish.
        const words: [string, string, string][] = [
          ['198.20.10.4', 'user_cancelled_authorize', 'cancelled'],
          ['198.20.10.5', 'access_denied', 'did-not-finish'],
        ];
        for (const [ip, word, ending] of words) {
          const { jar, address } = await begin(ip, apple);
          const back = await byForm(ip, { state: stateOf(address), error: word }, jar);
          sentOn(back, RETURNED);
          expect(setBy(back)).toHaveLength(1);
          const finished = await finish(ip, jar);
          expect([word, finished.sent]).toEqual([word, { ending, provider: 'apple' }]);
          noSession(finished);
          expect(setBy(finished)).toEqual([]);
        }
        expect(apple.exchanges.length).toBe(asked);
        expect((await keptRows()).length).toBe(keptBefore);
      } finally {
        turnCompaniesOn();
      }
    });

    /** The sign-up page's own address, and the same with the mark of a return in its query. */
    const SIGN_UP = `/${uiRoutes.auth.signup}`;
    const RETURNED_TO_SIGN_UP = `${SIGN_UP}?${PROVIDER_RETURN_MARK}`;
    const INVITE_RULE_KEY = '@proteinjs/user-server/DefaultInviteConfigFactory';
    const SIGN_UP_CHECK_KEY = '@proteinjs/user-server/DefaultSignupGuard';
    const SIGN_UP_MAILS_KEY = '@proteinjs/email-server/DefaultSignupConfirmationEmailConfigFactory';
    /** The suite's own words for the mails of a sign-up: the welcome, which says whether it carries a link, and the one to an address in use. */
    const WELCOME = { subject: 'The welcome, as the suite words it', withNoLink: 'a welcome with no link' };
    const IN_USE = 'The mail to an address in use, as the suite words it';
    /** The sentence the suite's invite rule answers where it requires an invite. */
    const RULE_SENTENCE = 'The rule of the suite requires an invite of this address.';
    /** The third body: what a page posts on a person's word that an account is to be made. */
    const makeAccount = async (ip: string, jar: CookieJar) => await post(ip, { create: true }, jar, {}, providerSignIn);
    /** The row of the account that holds `email`, if one does. */
    const accountAt = async (email: string): Promise<User | undefined> =>
      await getDbAsSystem().get(tables.User, { email: email.toLowerCase() });
    /** The ties of one account, as the table holds them. */
    const tiesOf = async (user: Pick<User, 'id'>) =>
      (await tiesAsTheyStand())
        .filter((tie) => tie.account === user.id)
        .map((tie) => ({ provider: tie.provider, subject: tie.subject }));
    /** Run with `registered` as what a product registered under `key`; what stood there before is put back after. */
    const whereRegistered = async <Ran>(key: string, registered: unknown[], run: () => Promise<Ran>): Promise<Ran> => {
      const cache = objectCache();
      const stood = key in cache ? { was: cache[key] } : undefined;
      cache[key] = registered;
      try {
        return await run();
      } finally {
        if (stood) {
          cache[key] = stood.was;
        } else {
          delete cache[key];
        }
      }
    };
    /**
     * Run with the mails of a sign-up sent to the process's sink in the suite's own words, and
     * resolve to each mail sent meanwhile, oldest first.
     */
    const mailsDuring = async (run: () => Promise<void>) => {
      const words = {
        getConfig: () => ({
          newUserSubject: WELCOME.subject,
          existingUserSubject: IN_USE,
          getNewUserEmailContent: (context?: { verifyEmailLink?: string }) => ({
            text: context?.verifyEmailLink ? `a welcome with ${context.verifyEmailLink}` : WELCOME.withNoLink,
          }),
          getExistingUserEmailContent: () => ({ text: 'an address in use' }),
        }),
      };
      sendMailToTheSink();
      MailSink.get().clear();
      try {
        await whereRegistered(SIGN_UP_MAILS_KEY, [words], run);
        return MailSink.get()
          .list()
          .map((mail) => ({ to: mail.to, subject: mail.subject, text: mail.text }))
          .reverse();
      } finally {
        restoreMail();
      }
    };
    /** Run where the product's invite rule requires an invite of the addresses `closedTo` names, and of no other. */
    const whereSignUpIsClosedTo = async (closedTo: (address: string) => boolean, run: () => Promise<void>) => {
      const rule = {
        getConfig: () => ({ isInviteOnly: false }),
        getConfigFor: (address: string) =>
          closedTo(address) ? { isInviteOnly: true, inviteRequiredSentence: RULE_SENTENCE } : { isInviteOnly: false },
      };
      await whereRegistered(INVITE_RULE_KEY, [rule], run);
    };

    it('a person with no account whose company proves their email address, on a try that began on the sign-up page where sign-up is open to it, comes back signed in to a new account: one row that holds no password, with its address confirmed and no confirmation asked of it, and one tie, which stands before the one end of a sign-in is asked; the welcome is mailed with no link, nothing is kept, and the callback sent the browser back to the sign-up page', async () => {
      const email = 'door-made-1@field.example';
      const identity = { provider: 'google', subject: 'door-made-person-1' };
      // Whom the id reaches at the moment the one end of a sign-in is asked to open the session.
      const reached: (string | undefined)[] = [];
      const signInAtTheOneEnd = SignInCompletion.prototype.signIn as unknown as (
        ...args: unknown[]
      ) => Promise<unknown>;
      const asked = jest.spyOn(SignInCompletion.prototype, 'signIn').mockImplementation(async function (
        this: SignInCompletion,
        ...args: unknown[]
      ) {
        reached.push(await new LinkedIdentities().accountOf(identity));
        return await signInAtTheOneEnd.apply(this, args);
      } as never);
      productAsksForConfirmation(true);
      try {
        const mails = await mailsDuring(async () => {
          const { back, finished } = await signIn(
            '198.20.30.1',
            google,
            google.person(identity.subject, { email: 'Door-Made-1@Field.Example', proven: true }),
            SIGN_UP
          );
          sentOn(back, RETURNED_TO_SIGN_UP);
          expect(finished.sent).toEqual({});
          expect(finished.signedInAs).toBe(email);
          expect(finished.saved).toHaveLength(1);
          expect(finished.saved[0].passport).toEqual({ user: email });
          expect(setBy(finished)).toEqual([]);
        });

        const made = await accountAt(email);
        expect(made).toMatchObject({ email, emailVerified: true });
        expect(made?.password ?? null).toBeNull();
        expect(made?.emailConfirmationAsked ?? null).toBeNull();
        expect(await tiesOf(made as User)).toEqual([identity]);
        expect(reached).toEqual([made?.id]);
        expect(mails).toEqual([{ to: [email], subject: WELCOME.subject, text: WELCOME.withNoLink }]);
      } finally {
        productAsksForConfirmation(false);
        asked.mockRestore();
      }
    });

    it('the same try begun on the log-in page is answered that an account may be made, and writes nothing but what is kept for it; the third body then makes the account, once, and only in the browser that holds what was kept', async () => {
      const email = 'door-asked-1@field.example';
      const identity = { provider: 'google', subject: 'door-asked-person-1' };
      const tiesBefore = await tiesAsTheyStand();
      const keptBefore = (await keptRows()).map((row) => row.id);

      const { jar, finished } = await signIn(
        '198.20.31.1',
        google,
        google.person(identity.subject, { email, proven: true })
      );
      expect(finished.sent).toEqual({ ending: 'can-create-account', provider: 'google', sharedEmail: email });
      noSession(finished);
      expect(await accountAt(email)).toBeUndefined();
      expect(await tiesAsTheyStand()).toEqual(tiesBefore);
      const kept = (await keptRows()).filter((row) => !keptBefore.includes(row.id));
      expect(kept.map((row) => row.payload)).toEqual([{ ...identity, email }]);

      // Another browser, which holds nothing that was kept: nothing is made.
      const elsewhere = await makeAccount('198.20.31.2', {});
      expect(elsewhere.sent).toEqual({ ending: 'did-not-finish' });
      noSession(elsewhere);
      expect(await accountAt(email)).toBeUndefined();

      // The browser that holds what was kept: the account is made, and the session is its own.
      const held = { ...jar };
      await mailsDuring(async () => {
        const created = await makeAccount('198.20.31.1', jar);
        expect(created.sent).toEqual({});
        expect(created.signedInAs).toBe(email);
        expect(created.saved).toHaveLength(1);
      });
      const made = await accountAt(email);
      expect(await tiesOf(made as User)).toEqual([identity]);

      // What was kept is claimed once: the same value presented again makes nothing and opens nothing.
      const again = await makeAccount('198.20.31.3', held);
      expect(again.sent).toEqual({ ending: 'did-not-finish' });
      noSession(again);
      expect(await getDbAsSystem().query(tables.User, { email })).toHaveLength(1);
    });

    it('where sign-up is not open to the address no account is made on either page: a try that began on the log-in page is answered as one that reaches no account, a try that began on the sign-up page is answered the rule’s own sentence, and so is the third body', async () => {
      const email = 'door-closed-1@field.example';
      const person = google.person('door-closed-person-1', { email, proven: true });
      await whereSignUpIsClosedTo(
        (address) => address === email,
        async () => {
          const onLogIn = await signIn('198.20.32.1', google, person);
          expect(onLogIn.finished.sent).toEqual({ ending: 'no-account', provider: 'google', sharedEmail: email });
          noSession(onLogIn.finished);

          const onSignUp = await signIn('198.20.32.2', google, person, SIGN_UP);
          expect(onSignUp.finished.sent).toEqual({ error: RULE_SENTENCE });
          noSession(onSignUp.finished);
          expect(setBy(onSignUp.finished)).toEqual([]);

          // What the log-in page's try kept makes no account either: the rule is asked at the making.
          const created = await makeAccount('198.20.32.1', onLogIn.jar);
          expect(created.sent).toEqual({ error: RULE_SENTENCE });
          noSession(created);
        }
      );
      expect(await accountAt(email)).toBeUndefined();
      expect(await new LinkedIdentities().accountOf({ provider: 'google', subject: 'door-closed-person-1' })).toBe(
        undefined
      );
    });

    it('a sign-up the product’s check refuses makes no account and is answered the check’s sentence, and the check was told that the sign-up arrived through a company; a sign-up the check drops is answered as a try that did not finish; and a check that throws, like a rule that rejects, is answered as no account, with one error line and none of the words that were thrown', async () => {
      const told: Record<string, unknown>[] = [];
      let judge: () => unknown = () => ({ verdict: 'allow' });
      const check = {
        check: (facts: Record<string, unknown>) => {
          told.push(facts);
          return judge();
        },
      };
      const rejects = {
        getConfig: () => ({ isInviteOnly: false }),
        getConfigFor: () => {
          throw new Error('words the rule threw');
        },
      };
      /** One try at an address no account holds, from the page at `landing`: no account is made, no session opens and nothing is kept. */
      const tried = async (ip: string, name: string, landing: string) => {
        const { finished } = await signIn(
          ip,
          google,
          google.person(`door-checked-person-${name}`, { email: `Door-Checked-${name}@Field.Example`, proven: true }),
          landing
        );
        noSession(finished);
        expect(setBy(finished)).toEqual([]);
        expect(await accountAt(`door-checked-${name}@field.example`)).toBeUndefined();
        return finished;
      };
      /** A try that fails inside: answered as no account, with one error line, and no line or answer in the words `thrown`. */
      const failedInside = async (ip: string, name: string, landing: string, thrown: string) => {
        const { answered, errors, others } = await linesDuring(async () => await tried(ip, name, landing));
        expect(answered.sent).toEqual({ ending: 'no-account', provider: 'google' });
        expect(errors.filter((line) => line.includes('Sign-in failed'))).toHaveLength(1);
        expect(`${JSON.stringify(answered.sent)}\n${[...errors, ...others].join('\n')}`).not.toContain(thrown);
      };
      await whereRegistered(SIGN_UP_CHECK_KEY, [check], async () => {
        judge = () => ({ verdict: 'refuse', sentence: 'The sentence of the check of the suite.' });
        expect((await tried('198.20.33.1', 'refused', SIGN_UP)).sent).toEqual({
          error: 'The sentence of the check of the suite.',
        });
        expect(told).toHaveLength(1);
        expect(told[0]).toMatchObject({ email: 'door-checked-refused@field.example', arrivedBy: 'provider' });
        expect([told[0].honeypot, told[0].formToken]).toEqual([undefined, undefined]);

        judge = () => ({ verdict: 'drop' });
        expect((await tried('198.20.33.2', 'dropped', SIGN_UP)).sent).toEqual({
          ending: 'did-not-finish',
          provider: 'google',
        });

        judge = () => {
          throw new Error('words the check threw');
        };
        await failedInside('198.20.33.3', 'threw', SIGN_UP, 'words the check threw');

        // A rule that rejects: at the making, and where a page that asks first asks whether one may be made.
        judge = () => ({ verdict: 'allow' });
        await whereRegistered(INVITE_RULE_KEY, [rejects], async () => {
          await failedInside('198.20.33.4', 'rejected-at-the-making', SIGN_UP, 'words the rule threw');
          await failedInside('198.20.33.5', 'rejected-at-the-asking', LOG_IN, 'words the rule threw');
        });
      });
    });

    it('what was kept serves one act: the third body clears its cookie on each of its three paths, whatever follows, and a log-in after it joins nothing; and after a log-in claimed what was kept, the third body makes nothing', async () => {
      const SHOWN = { [KEPT_FOR_LOG_IN_SHOWN_HEADER]: '1' };
      const paths = [routes.login.path, routes.passkeyLogin.path, routes.providerSignIn.path].sort();
      const clearedBy = (answered: Attempt) =>
        answered.cookies
          .filter((cookie) => cookie.act === 'clear' && cookie.name === KeptForLogIn.COOKIE)
          .map((cookie) => cookie.options.path)
          .sort();
      /** A try on the log-in page that is answered that an account may be made: its browser's cookies. */
      const asked = async (ip: string, sub: string, email: string) => {
        const { jar, finished } = await signIn(ip, google, google.person(sub, { email, proven: true }));
        expect(finished.sent).toMatchObject({ ending: 'can-create-account' });
        return jar;
      };

      // A third body that makes nothing, because sign-up was closed to the address meanwhile: what
      // was kept is spent all the same, and a log-in that presents it from a page that showed it
      // joins nothing.
      const first = { provider: 'google', subject: 'door-one-act-person-1' };
      const jar = await asked('198.20.34.1', first.subject, 'door-one-act-1@field.example');
      const presented = { ...jar };
      await whereSignUpIsClosedTo(
        () => true,
        async () => {
          const refused = await makeAccount('198.20.34.1', jar);
          expect(refused.sent).toEqual({ error: RULE_SENTENCE });
          expect(clearedBy(refused)).toEqual(paths);
          expect(jar).toEqual({});
        }
      );
      const nora = await createAccount('door-one-act-nora@field.example');
      const loggedIn = await post('198.20.34.2', { email: nora.email, password: RIGHT_PASSWORD }, presented, SHOWN);
      expect(loggedIn.signedInAs).toBe(nora.email);
      expect(await new LinkedIdentities().accountOf(first)).toBeUndefined();

      // A log-in claims what was kept: the third body then finds nothing to claim.
      const other = await asked('198.20.34.3', 'door-one-act-person-2', 'door-one-act-2@field.example');
      const omar = await createAccount('door-one-act-omar@field.example');
      const claimed = await post('198.20.34.4', { email: omar.email, password: RIGHT_PASSWORD }, { ...other });
      expect(claimed.signedInAs).toBe(omar.email);
      const late = await makeAccount('198.20.34.3', other);
      expect(late.sent).toEqual({ ending: 'did-not-finish' });
      expect(clearedBy(late)).toEqual(paths);
      noSession(late);
      expect(await accountAt('door-one-act-2@field.example')).toBeUndefined();
    });

    it('a browser that is already signed in is answered the door’s own empty answer by the third body: nothing is claimed and nothing is made', async () => {
      const email = 'door-signed-in-1@field.example';
      const someone = await account('door-signed-in-someone@field.example');
      const { jar, finished } = await signIn(
        '198.20.35.1',
        google,
        google.person('door-signed-in-person-1', { email, proven: true })
      );
      expect(finished.sent).toMatchObject({ ending: 'can-create-account' });
      const claims = async () => (await keptRows()).map((row) => [row.id, Boolean(row.consumedAt)]);
      const before = await claims();

      testEnv.actAs(someone);
      const answered = await makeAccount('198.20.35.1', jar).finally(() => nobodySignedIn());
      expect(answered.sent).toEqual({});
      noSession(answered);
      expect(await claims()).toEqual(before);
      expect(await accountAt(email)).toBeUndefined();
    });

    it('where the product asks for the email confirmation, a company that proves an address at an account that waits meets it as an address no account holds, on each page, and the person ends signed in to that same account, started over: its address confirmed, no password, its name replaced, the one new tie and no earlier one, no passkey, no earlier session, and the link mailed before confirms nothing. Begun on the log-in page, the finish answers that an account may be made and changes nothing of the account until the third body. An account that waits and must use a passkey is started over by neither start', async () => {
      const db = getDbAsSystem();
      /** An account a sign-up by the form began and never confirmed, with what an earlier try left on it: the row, and the value of its mailed link. */
      const begunAndLeft = async (email: string) => {
        const [mail] = await mailsDuring(async () => {
          await new Signup().createUser({ email, password: 'the password of the earlier try' });
        });
        const link = /token=([0-9a-f]{64})/.exec(mail.text ?? '')?.[1] as string;
        const begun = (await accountAt(email)) as User;
        await db.update(tables.User, {
          id: begun.id,
          name: 'The name of the earlier try',
          passwordResetToken: 'a-reset-value-of-the-earlier-try',
          passwordResetTokenExpiration: moment().add(1, 'hour'),
        });
        expect(
          await new LinkedIdentities().tie(begun.id, { provider: 'microsoft', subject: `earlier-${begun.id}` })
        ).toBe(true);
        await plantPasskey(begun, `door-waits-credential-${begun.id}`);
        await db.insert(tables.Session, {
          sessionId: `door-waits-session-${begun.id}`,
          session: '{}',
          expires: moment().add(1, 'day').toDate(),
          userEmail: email,
        });
        expect((await new EmailVerificationToken().resolve(link)).status).toBe('live');
        return { waiting: (await accountRow(begun)) as User, link };
      };
      /** What is left of the earlier try on the account: its ties, its passkeys and its sessions. */
      const leftOn = async (user: User) => ({
        ties: (await tiesOf(user)).length,
        passkeys: (await passkeysOf(user)).length,
        sessions: (await db.query(tables.Session, { userEmail: user.email })).length,
      });
      /** The request that started the account over ended signed in to it, and nothing of the earlier try stays on it. */
      const startedOver = async (
        answered: Attempt,
        before: { waiting: User; link: string },
        identity: { provider: string; subject: string }
      ) => {
        expect(answered.sent).toEqual({});
        expect(answered.signedInAs).toBe(before.waiting.email);
        expect(answered.saved).toHaveLength(1);
        const after = (await accountRow(before.waiting)) as User;
        expect(after).toMatchObject({ email: before.waiting.email, emailVerified: true, name: '' });
        expect(after.password ?? null).toBeNull();
        expect(after.emailConfirmationAsked ?? null).toBeNull();
        expect([after.emailVerificationToken ?? null, after.passwordResetToken ?? null]).toEqual([null, null]);
        expect(await tiesOf(after)).toEqual([identity]);
        expect(await leftOn(after)).toEqual({ ties: 1, passkeys: 0, sessions: 0 });
        expect((await new EmailVerificationToken().resolve(before.link)).status).toBe('unknown');
      };

      productAsksForConfirmation(true);
      try {
        // Begun on the sign-up page: started over at once, and mailed as a new account is.
        const onSignUp = await begunAndLeft('door-waits-1@field.example');
        const first = { provider: 'google', subject: 'door-waits-person-1' };
        const mails = await mailsDuring(async () => {
          const { finished } = await signIn(
            '198.20.36.1',
            google,
            google.person(first.subject, { email: 'Door-Waits-1@Field.Example', proven: true }),
            SIGN_UP
          );
          await startedOver(finished, onSignUp, first);
        });
        expect(mails).toEqual([
          { to: ['door-waits-1@field.example'], subject: WELCOME.subject, text: WELCOME.withNoLink },
        ]);

        // Begun on the log-in page: asked first, as for an address no account holds, and nothing
        // of the account changes until the third body.
        const onLogIn = await begunAndLeft('door-waits-2@field.example');
        const second = { provider: 'google', subject: 'door-waits-person-2' };
        const { jar, finished } = await signIn(
          '198.20.36.2',
          google,
          google.person(second.subject, { email: onLogIn.waiting.email, proven: true })
        );
        expect(finished.sent).toEqual({
          ending: 'can-create-account',
          provider: 'google',
          sharedEmail: onLogIn.waiting.email,
        });
        noSession(finished);
        expect(await accountRow(onLogIn.waiting)).toEqual(onLogIn.waiting);
        expect(await leftOn(onLogIn.waiting)).toEqual({ ties: 1, passkeys: 1, sessions: 1 });
        await mailsDuring(async () => {
          await startedOver(await makeAccount('198.20.36.2', jar), onLogIn, second);
        });

        // An account that waits and must use a passkey: a company's proof of its address ends as
        // for any account that has not confirmed it, and a sign-up by the form is answered an
        // address in use.
        declareRelyingParty();
        try {
          const admin = await createAccount('door-waits-admin@field.example', ['admin']);
          await db.update(tables.User, { id: admin.id, emailVerified: false, emailConfirmationAsked: true });
          const adminBefore = await accountRow(admin);
          await mailsDuring(async () => {
            const ended = await signIn(
              '198.20.36.3',
              google,
              google.person('door-waits-person-3', { email: admin.email, proven: true }),
              SIGN_UP
            );
            expect(ended.finished.sent).toEqual({
              ending: 'not-joined',
              provider: 'google',
              sharedEmail: admin.email,
            });
            noSession(ended.finished);
            const byTheForm = await new Signup().createUser({
              email: admin.email,
              password: 'a password of a later try',
            });
            expect(byTheForm.outcome).toBe('exists');
          });
          expect(await accountRow(admin)).toEqual(adminBefore);
        } finally {
          declareNoRelyingParty();
        }
      } finally {
        productAsksForConfirmation(false);
      }
    });

    it('a sign-in that reached its account by a tie that stood reads that tie once more after its session is saved: where the tie no longer reaches the account, the session just made is ended and the try is answered as one that did not finish; a sign-in that came to its account by a making reads the tie the making wrote in the same way', async () => {
      const nora = await account('door-tie-read-again@field.example');
      const identity = { provider: 'google', subject: 'door-tie-read-again-person-1' };
      const ties = new LinkedIdentities();
      expect(await ties.tie(nora.id, identity)).toBe(true);

      // The account's ties are removed while the one end of a sign-in opens the session, as a
      // sign-up that starts an account over removes them.
      const signInAtTheOneEnd = SignInCompletion.prototype.signIn as unknown as (
        ...args: unknown[]
      ) => Promise<unknown>;
      const opening = jest.spyOn(SignInCompletion.prototype, 'signIn').mockImplementationOnce(async function (
        this: SignInCompletion,
        ...args: unknown[]
      ) {
        const refusal = await signInAtTheOneEnd.apply(this, args);
        await ties.removeAllOf(nora.id);
        return refusal;
      } as never);
      const { finished } = await signIn('198.20.37.1', google, google.person(identity.subject)).finally(() =>
        opening.mockRestore()
      );

      // The session was saved for the account, and is ended in the same request.
      expect(finished.saved[0]?.passport).toEqual({ user: nora.email });
      expect(finished.sent).toEqual({ ending: 'did-not-finish', provider: 'google' });
      expect(finished.signedInAs).toBeUndefined();

      // BY A MAKING: a try begun on the sign-up page makes the account with its tie, and that
      // account's ties are removed while the one end of a sign-in opens the session.
      const made = 'door-tie-read-again-made@field.example';
      const openingTheMade = jest.spyOn(SignInCompletion.prototype, 'signIn').mockImplementationOnce(async function (
        this: SignInCompletion,
        ...args: unknown[]
      ) {
        const refusal = await signInAtTheOneEnd.apply(this, args);
        await ties.removeAllOf(((await accountAt(made)) as User).id);
        return refusal;
      } as never);
      await mailsDuring(async () => {
        const byAMaking = await signIn(
          '198.20.37.2',
          google,
          google.person('door-tie-read-again-person-2', { email: made, proven: true }),
          SIGN_UP
        ).finally(() => openingTheMade.mockRestore());
        expect(byAMaking.finished.saved[0]?.passport).toEqual({ user: made });
        expect(byAMaking.finished.sent).toEqual({ ending: 'did-not-finish', provider: 'google' });
        expect(byAMaking.finished.signedInAs).toBeUndefined();
      });
    });

    /** A field as Apple posts one beside its code: the name's two parts, with an address of the field's own beside them. */
    const namedBeside = (firstName: unknown, lastName: unknown) =>
      JSON.stringify({ name: { firstName, lastName }, email: 'the-fields-own@field.example' });

    /** An id of the product's own app at a company, as a product registers one there: what a sheet's signed answer may be for. */
    const appAt = (company: PlayedSignInCompany) => `the-app-of-this-site-at-${company.provider}`;
    /** The rows of tries through a sheet of the device's own, as the table holds them. */
    const sheetRows = async () =>
      (await getDbAsSystem().query(tables.AuthChallenge, {})).filter((row) => row.kind === 'provider_sheet');
    /**
     * Run with Apple on beside the two, and with the product handing, for each company named, who
     * a signed answer of that company's sheet may be for. What was handed is taken back after.
     */
    const whereSheetsAreHanded = async (
      handed: [PlayedSignInCompany, NonNullable<PlayedSignInCompany['sheet']>][],
      run: () => Promise<void>
    ) => {
      objectCache()[SIGN_IN_METHODS_KEY] = [PlayedSignInCompany.on(google, microsoft, apple)];
      for (const [company, sheet] of handed) {
        company.sheet = sheet;
      }
      try {
        await run();
      } finally {
        for (const [company] of handed) {
          company.sheet = undefined;
        }
        turnCompaniesOn();
      }
    };
    /** The start of a try through a sheet: the tap of a company's button where the product's own app raises that company's sheet. */
    const beginSheet = async (
      ip: string,
      company: PlayedSignInCompany,
      jar: CookieJar = {},
      landing: unknown = LOG_IN
    ) => {
      const begun = await post(ip, { provider: company.provider, landing, sheet: true }, jar, {}, providerSignIn);
      return { jar, begun, asked: begun.sent?.sheet as { nonce: string; clientId?: string } };
    };
    /** The fourth body: what the page posts once the sheet has answered, with `beside` beside the signed answer. */
    const answerSheet = async (
      ip: string,
      jar: CookieJar,
      sheetAnswer: unknown,
      beside: Record<string, unknown> = {}
    ) => await post(ip, { sheetAnswer, ...beside }, jar, {}, providerSignIn);
    /**
     * A whole sign-in through a sheet: the start, and the company's signed answer for `claims`,
     * for the first id the product handed for its sheet, handed on in the browser that began the
     * try. `says` is what the answer says in place of that, and `beside` what the page hands on
     * beside it.
     */
    const sheetSignIn = async (
      ip: string,
      company: PlayedSignInCompany,
      claims: Record<string, unknown>,
      landing: unknown = LOG_IN,
      says: Record<string, unknown> = {},
      beside: Record<string, unknown> = {}
    ) => {
      const { jar, begun, asked } = await beginSheet(ip, company, {}, landing);
      const [audience] = company.sheet?.audiences as string[];
      const answer = await company.sheetAnswers(audience, asked.nonce, claims, says);
      return { jar, begun, asked, answer, finished: await answerSheet(ip, jar, answer, beside) };
    };

    it('a person who signs up with a company that sent their name beside its answer has that name on the account that is made: made at once from the sign-up page, made by the third body from what was kept, and where the sign-up starts a waiting account over; the name is in no address the browser is sent to, no cookie and no answer; a name sent beside the answer of a company whose description names none is not read; a sign-in that reaches an account that exists writes no name; and all of it holds for a name a page hands on beside the signed answer of a sheet of the device’s own', async () => {
      objectCache()[SIGN_IN_METHODS_KEY] = [PlayedSignInCompany.on(google, microsoft, apple)];
      const field = namedBeside('Zofia', 'Quill');
      /** What a browser was handed, answer by answer: what each answered, where it was sent on, and the cookies it then held. */
      const handed: unknown[] = [];
      /** A whole try from the page at `landing`, with the name's field posted beside the company's answer. */
      const tried = async (
        ip: string,
        company: PlayedSignInCompany,
        claims: Record<string, unknown>,
        landing: string
      ) => {
        const { jar, begun, address } = await begin(ip, company, {}, landing);
        handed.push([begun.sent, { ...jar }]);
        const back = await byForm(ip, { ...(await company.sendsBack(address, claims)), user: field }, jar);
        handed.push([back.sent, back.headers, { ...jar }]);
        const finished = await finish(ip, jar);
        handed.push([finished.sent, finished.headers, { ...jar }]);
        return { jar, back, finished };
      };
      try {
        await mailsDuring(async () => {
          // Begun on the sign-up page: the account is made at once, and is named as Apple named the person.
          const first = 'door-named-1@field.example';
          const atOnce = await tried(
            '198.20.40.1',
            apple,
            apple.person('door-named-person-1', { email: first, proven: true }),
            SIGN_UP
          );
          sentOn(atOnce.back, RETURNED_TO_SIGN_UP);
          expect(atOnce.finished.sent).toEqual({});
          expect(atOnce.finished.signedInAs).toBe(first);
          expect((await accountAt(first))?.name).toBe('Zofia Quill');

          // Begun on the log-in page: asked first, and the answer carries no name. The third body
          // then makes the account from what was kept, with the name.
          const second = 'door-named-2@field.example';
          const asked = await tried(
            '198.20.40.2',
            apple,
            apple.person('door-named-person-2', { email: second, proven: true }),
            LOG_IN
          );
          expect(asked.finished.sent).toEqual({
            ending: 'can-create-account',
            provider: 'apple',
            sharedEmail: second,
          });
          expect(await accountAt(second)).toBeUndefined();
          const created = await makeAccount('198.20.40.2', asked.jar);
          handed.push([created.sent, created.headers, { ...asked.jar }]);
          expect(created.sent).toEqual({});
          expect(created.signedInAs).toBe(second);
          expect((await accountAt(second))?.name).toBe('Zofia Quill');

          // A waiting account that the sign-up starts over is named so too: a start-over is a making.
          productAsksForConfirmation(true);
          try {
            const third = 'door-named-3@field.example';
            await new Signup().createUser({ email: third, password: 'the password of the earlier try' });
            const waiting = (await accountAt(third)) as User;
            await getDbAsSystem().update(tables.User, { id: waiting.id, name: 'The name of the earlier try' });
            const over = await tried(
              '198.20.40.3',
              apple,
              apple.person('door-named-person-3', { email: third, proven: true }),
              SIGN_UP
            );
            expect(over.finished.sent).toEqual({});
            expect(await accountRow(waiting)).toMatchObject({
              email: third,
              emailVerified: true,
              name: 'Zofia Quill',
            });
          } finally {
            productAsksForConfirmation(false);
          }

          // A company whose description names no name beside its answer: the same field, posted
          // beside its answer, is not read, and the account is made with no name.
          const fourth = 'door-named-4@field.example';
          const other = await tried(
            '198.20.40.4',
            microsoft,
            microsoft.person('door-named-person-4', { email: fourth, proven: true }),
            SIGN_UP
          );
          expect(other.finished.sent).toEqual({});
          expect(other.finished.signedInAs).toBe(fourth);
          expect((await accountAt(fourth))?.name).toBe('');

          // An account that exists, reached by the address Apple proves: it is signed in and tied,
          // and its name stands as it was.
          const nora = await account('door-named-nora@field.example');
          const reached = await tried(
            '198.20.40.5',
            apple,
            apple.person('door-named-person-5', { email: nora.email, proven: true }),
            LOG_IN
          );
          expect(reached.finished.sent).toEqual({});
          expect(reached.finished.signedInAs).toBe(nora.email);
          expect((await accountRow(nora))?.name).toBe('Company Person');

          // THE SAME BY A SHEET OF THE DEVICE'S OWN, whose page hands on the name's two parts beside
          // the signed answer, in the body's one member for them.
          apple.sheet = { audiences: [appAt(apple)] };
          google.sheet = { audiences: [google.client.clientId] };
          /** A whole try through a company's sheet from the page at `landing`, with `name` handed on beside the signed answer. */
          const bySheet = async (
            ip: string,
            company: PlayedSignInCompany,
            claims: Record<string, unknown>,
            landing: string,
            name: unknown
          ) => {
            const tried = await sheetSignIn(ip, company, claims, landing, {}, { name });
            handed.push([tried.begun.sent, tried.begun.headers]);
            handed.push([tried.finished.sent, tried.finished.headers, { ...tried.jar }]);
            return tried;
          };

          // Begun on the sign-up page: the account is made at once, and its name is made of the two
          // parts as the parts a company sent are, each with its ends trimmed and no control character.
          const sixth = 'door-named-6@field.example';
          const bySheetAtOnce = await bySheet(
            '198.20.40.6',
            apple,
            apple.person('door-named-person-6', { email: sixth, proven: true }),
            SIGN_UP,
            { first: ' Zo\u0000fia ', last: 'Quill', middle: 'Elsewhere' }
          );
          expect(bySheetAtOnce.finished.sent).toEqual({});
          expect(bySheetAtOnce.finished.signedInAs).toBe(sixth);
          expect((await accountAt(sixth))?.name).toBe('Zofia Quill');

          // Begun on the log-in page: asked first, with no name in the answer, and the third body
          // makes the account from what was kept, with the name.
          const seventh = 'door-named-7@field.example';
          const bySheetAsked = await bySheet(
            '198.20.40.7',
            apple,
            apple.person('door-named-person-7', { email: seventh, proven: true }),
            LOG_IN,
            { first: 'Zofia', last: 'Quill' }
          );
          expect(bySheetAsked.finished.sent).toEqual({
            ending: 'can-create-account',
            provider: 'apple',
            sharedEmail: seventh,
          });
          const bySheetCreated = await makeAccount('198.20.40.7', bySheetAsked.jar);
          handed.push([bySheetCreated.sent, bySheetCreated.headers, { ...bySheetAsked.jar }]);
          expect(bySheetCreated.sent).toEqual({});
          expect((await accountAt(seventh))?.name).toBe('Zofia Quill');

          // A company whose description names no name beside its answer: the same member is not read.
          const eighth = 'door-named-8@field.example';
          const bySheetElsewhere = await bySheet(
            '198.20.40.8',
            google,
            google.person('door-named-person-8', { email: eighth, proven: true }),
            SIGN_UP,
            { first: 'Zofia', last: 'Quill' }
          );
          expect(bySheetElsewhere.finished.signedInAs).toBe(eighth);
          expect((await accountAt(eighth))?.name).toBe('');

          // A member of any other shape is no name, and the sign-in goes on.
          const ninth = 'door-named-9@field.example';
          const bySheetUnshaped = await bySheet(
            '198.20.40.9',
            apple,
            apple.person('door-named-person-9', { email: ninth, proven: true }),
            SIGN_UP,
            'Zofia Quill'
          );
          expect(bySheetUnshaped.finished.signedInAs).toBe(ninth);
          expect((await accountAt(ninth))?.name).toBe('');
        });

        // Nothing a browser was handed carries the name: no answer, no address, no cookie.
        const carried = JSON.stringify(handed);
        expect(handed).toHaveLength(25);
        expect(carried).not.toContain('Zofia');
        expect(carried).not.toContain('Quill');
      } finally {
        apple.sheet = undefined;
        google.sheet = undefined;
        turnCompaniesOn();
      }
    });

    it('the name a company sends beside its answer is read from the one field its description names, where that field is a text of at most 1,024 characters that reads as data: of that data the two members the description names are read and nothing else, each only where it is a text of at most 100 characters; control characters are taken out of each part and its ends trimmed, and the parts that stand are joined by one space; a field of any other shape is no name, and the try goes on; and a field carried back in the other form than the company answers in is not read', async () => {
      objectCache()[SIGN_IN_METHODS_KEY] = [PlayedSignInCompany.on(google, microsoft, apple)];
      /** A field of exactly `length` characters that holds the name's two parts. */
      const ofLength = (length: number) => {
        const whole = (filler: string) => JSON.stringify({ name: { firstName: 'Zofia', lastName: 'Quill' }, filler });
        return whole('x'.repeat(length - whole('').length));
      };
      const hundred = 'Z'.repeat(100);
      // Each row: what stands in the field, and the name that is kept with what the answer proved (undefined for none).
      const rows: [string, unknown, string | undefined][] = [
        ['both parts', namedBeside('Zofia', 'Quill'), 'Zofia Quill'],
        ['the first part alone', JSON.stringify({ name: { firstName: 'Zofia' } }), 'Zofia'],
        ['a part that is not a text is not read, and the other is', namedBeside(7, 'Quill'), 'Quill'],
        [
          'the two named members alone: the same names elsewhere in the data are not read',
          JSON.stringify({
            firstName: 'Elsewhere',
            lastName: 'Elsewhere',
            name: { firstName: 'Zofia', lastName: 'Quill', middleName: 'Elsewhere' },
          }),
          'Zofia Quill',
        ],
        ['the member that holds the parts is nothing', JSON.stringify({ name: null }), undefined],
        ['a text that does not read as data', '{"name":{"firstName":"Zofia"', undefined],
        ['the field is data and not a text', { name: { firstName: 'Zofia', lastName: 'Quill' } }, undefined],
        ['a field of 1,024 characters', ofLength(1_024), 'Zofia Quill'],
        ['a field of 1,025 characters', ofLength(1_025), undefined],
        ['a part of 100 characters', namedBeside(hundred, 'Quill'), `${hundred} Quill`],
        ['a part of 101 characters is not read, and the other is', namedBeside(`${hundred}Z`, 'Quill'), 'Quill'],
        [
          'control characters are taken out of a part',
          namedBeside('Zo\u0000f\u0007ia\u007f', '\u0085Qu\u001bill'),
          'Zofia Quill',
        ],
        ['the ends of a part are trimmed', namedBeside('  Zofia ', ' Quill  '), 'Zofia Quill'],
        ['a part with nothing left in it is no part', namedBeside(' \u0000 ', 'Quill'), 'Quill'],
        ['no part stands', namedBeside('', '   '), undefined],
      ];
      expect(ofLength(1_024).length).toBe(1_024);
      /**
       * What the callback kept, in the row of a try begun on the sign-up page, of Apple's answer
       * for the person `sub`, carried back with `beside` beside it.
       */
      const keptOf = async (
        ip: string,
        sub: string,
        beside: Record<string, unknown>,
        carry: typeof byForm | typeof byQuery = byForm
      ) => {
        const known = (await tryRows()).map((row) => row.id);
        const { jar, address } = await begin(ip, apple, {}, SIGN_UP);
        const answer = await apple.sendsBack(
          address,
          apple.person(sub, { email: `${sub}@field.example`, proven: true })
        );
        sentOn(await carry(ip, { ...answer, ...beside }, jar), RETURNED_TO_SIGN_UP);
        const [row, ...others] = (await tryRows()).filter((made) => !known.includes(made.id));
        expect(others).toEqual([]);
        return (row.payload as { kept?: unknown }).kept;
      };
      try {
        const read: Record<string, unknown> = {};
        const ruled: Record<string, unknown> = {};
        for (let index = 0; index < rows.length; index++) {
          const [row, field, name] = rows[index];
          const sub = `door-name-read-person-${index}`;
          read[row] = await keptOf(`198.20.41.${index + 1}`, sub, { user: field });
          // The try goes on whatever the field holds: what the answer proved is kept, with a name only where one is read.
          ruled[row] = {
            proved: { personKey: sub, email: `${sub}@field.example`, emailProven: true, ...(name ? { name } : {}) },
          };
        }
        expect(read).toEqual(ruled);

        // Carried back in the address, which is not the form Apple answers in: the try did not
        // finish, and nothing of the field is kept.
        expect(
          await keptOf(
            '198.20.41.101',
            'door-name-read-person-in-the-address',
            { user: namedBeside('Zofia', 'Quill') },
            byQuery
          )
        ).toEqual({ ending: 'did-not-finish' });
      } finally {
        turnCompaniesOn();
      }
    });

    /** The email confirmation's page's own address, and the same with the mark of a return in its query. */
    const CONFIRM_EMAIL = `/${uiRoutes.account.verifyEmail}`;
    const RETURNED_TO_CONFIRM_EMAIL = `${CONFIRM_EMAIL}?${PROVIDER_RETURN_MARK}`;
    /**
     * An account a sign-up by the form began and never confirmed, where the product asks for the
     * email confirmation: its row, with a name and a tie of that earlier try, and the value of the
     * link it was mailed.
     */
    const begunByTheForm = async (email: string) => {
      const [mail] = await mailsDuring(async () => {
        await new Signup().createUser({ email, password: 'the password of the earlier try' });
      });
      const link = /token=([0-9a-f]{64})/.exec(mail.text ?? '')?.[1] as string;
      const begun = (await accountAt(email)) as User;
      await getDbAsSystem().update(tables.User, { id: begun.id, name: 'The name of the earlier try' });
      expect(await new LinkedIdentities().tie(begun.id, { provider: 'google', subject: `earlier-${begun.id}` })).toBe(
        true
      );
      return { waiting: (await accountRow(begun)) as User, link };
    };

    it('where the product asks for the email confirmation and sign-up is open to the address, a sign-in with a company that does not prove the address it shared goes on as a sign-up at that address, at once from the sign-up page and by the third body from the log-in page, and is answered one ending with the address the mail went to, in lower case, whatever the address held: where no account held it, an account that waits is made with its one tie, its session opens and the link is mailed once; where an account that waited held it, that account is started over and still waits, with no password and the one new tie; where a confirmed account holds it, nothing of it changes, no session opens and it is mailed that the address is in use. A finish on the log-in page answers that an account may be made, with no address, and keeps the address with the word that the company does not prove it. Where the product does not ask, and where sign-up is not open to the address, the try ends as an address the company does not prove ends, and nothing is made', async () => {
      /** A person at a company that does not prove the address it shares for them: what its answer says, and the tie it makes. */
      const person = (sub: string, email: string) => ({
        claims: microsoft.person(sub, { email }),
        identity: { provider: 'microsoft', subject: microsoft.subjectOf(sub) },
      });
      /** The one ending, for a mail that went to `email`. */
      const toConfirm = (email: string) => ({ ending: 'confirm-email', provider: 'microsoft', sentTo: email });
      /** Every answer of a making in this case, with the address taken out: one same answer. */
      const answers: string[] = [];
      /**
       * One sign-up through the company for the address `shared`, begun on the page at `landing`.
       * From the sign-up page the finish makes at once. From the log-in page the finish asks first:
       * it answers that an account may be made, with no address, opens no session, keeps the address
       * in the member of its own that says the company does not prove it, and never under the
       * label's name, and leaves everything else as it was (`unchanged`); the third body then makes.
       * Resolves to what the making's request answered and to the mails sent meanwhile.
       */
      const signedUp = async (
        ip: string,
        who: ReturnType<typeof person>,
        shared: string,
        landing: string,
        unchanged: () => Promise<void>
      ) => {
        let answered!: Attempt;
        const mails = await mailsDuring(async () => {
          const keptBefore = (await keptRows()).map((row) => row.id);
          const { jar, finished } = await signIn(ip, microsoft, who.claims, landing);
          if (landing === SIGN_UP) {
            answered = finished;
            return;
          }

          expect(finished.sent).toEqual({ ending: 'can-create-account', provider: 'microsoft' });
          noSession(finished);
          const kept = (await keptRows()).filter((row) => !keptBefore.includes(row.id));
          expect(kept.map((row) => row.payload)).toEqual([{ ...who.identity, emailNotProven: shared }]);
          await unchanged();
          answered = await makeAccount(ip, jar);
        });
        answers.push(JSON.stringify({ ...answered.sent, sentTo: 'the address' }));
        return { answered, mails: mails.map(({ to, subject, text }) => ({ to, subject, text: text ?? '' })) };
      };

      productAsksForConfirmation(true);
      try {
        for (const [page, landing] of [
          ['sign-up', SIGN_UP],
          ['log-in', LOG_IN],
        ]) {
          const ip = (leg: number) => `198.20.50.${landing === SIGN_UP ? leg : 10 + leg}`;

          // NO ACCOUNT HELD THE ADDRESS: an account that waits, with its one tie, its session and its link.
          const fresh = `door-not-proven-new-${page}@field.example`;
          const newcomer = person(`door-not-proven-person-new-${page}`, `Door-Not-Proven-New-${page}@Field.Example`);
          const made = await signedUp(ip(1), newcomer, `Door-Not-Proven-New-${page}@Field.Example`, landing, async () =>
            expect(await accountAt(fresh)).toBeUndefined()
          );
          expect(made.answered.sent).toEqual(toConfirm(fresh));
          expect(made.answered.signedInAs).toBe(fresh);
          expect(made.answered.saved).toHaveLength(1);
          const newRow = (await accountAt(fresh)) as User;
          expect(newRow).toMatchObject({ email: fresh, emailVerified: false, emailConfirmationAsked: true });
          expect(newRow.password ?? null).toBeNull();
          expect(await tiesOf(newRow)).toEqual([newcomer.identity]);
          expect(new EmailConfirmation().waits(newRow)).toBe(true);
          expect(made.mails.map(({ to, subject }) => ({ to, subject }))).toEqual([
            { to: [fresh], subject: CONFIRMATION_MAIL.subject },
          ]);
          const mailed = /token=([0-9a-f]{64})/.exec(made.mails[0].text)?.[1] as string;
          expect((await new EmailVerificationToken().resolve(mailed)).status).toBe('live');

          // AN ACCOUNT THAT WAITED HELD IT: started over, and still waiting. Inside the gap between
          // two mails no second mail goes, and the link mailed before stands.
          const waited = await begunByTheForm(`door-not-proven-waited-${page}@field.example`);
          const second = person(`door-not-proven-person-waited-${page}`, waited.waiting.email);
          const over = await signedUp(ip(2), second, waited.waiting.email, landing, async () =>
            expect(await accountRow(waited.waiting)).toEqual(waited.waiting)
          );
          expect(over.answered.sent).toEqual(toConfirm(waited.waiting.email));
          expect(over.answered.signedInAs).toBe(waited.waiting.email);
          expect(over.answered.saved).toHaveLength(1);
          const after = (await accountRow(waited.waiting)) as User;
          expect(after).toMatchObject({ emailVerified: false, emailConfirmationAsked: true, name: '' });
          expect(after.password ?? null).toBeNull();
          expect(await tiesOf(after)).toEqual([second.identity]);
          expect(new EmailConfirmation().waits(after)).toBe(true);
          expect(over.mails).toEqual([]);
          expect((await new EmailVerificationToken().resolve(waited.link)).status).toBe('live');

          // A CONFIRMED ACCOUNT HOLDS IT: nothing of it changes, no session opens, and it is mailed
          // that the address is in use.
          const confirmed = await createAccount(`door-not-proven-confirmed-${page}@field.example`);
          const third = person(`door-not-proven-person-confirmed-${page}`, confirmed.email);
          const before = await accountRow(confirmed);
          const tiesBefore = await tiesOf(confirmed);
          const inUse = await signedUp(ip(3), third, confirmed.email, landing, async () =>
            expect(await accountRow(confirmed)).toEqual(before)
          );
          expect(inUse.answered.sent).toEqual(toConfirm(confirmed.email));
          noSession(inUse.answered);
          expect(await accountRow(confirmed)).toEqual(before);
          expect(await tiesOf(confirmed)).toEqual(tiesBefore);
          expect(await new LinkedIdentities().accountOf(third.identity)).toBeUndefined();
          expect(inUse.mails.map(({ to, subject }) => ({ to, subject }))).toEqual([
            { to: [confirmed.email], subject: IN_USE },
          ]);
        }
        // One same answer, with the same members, in each of the six.
        expect(answers).toHaveLength(6);
        expect(new Set(answers).size).toBe(1);

        // WHERE SIGN-UP IS NOT OPEN TO THE ADDRESS, on either page: it ends as before, and nothing is
        // made or mailed.
        const closedTo = 'door-not-proven-closed@field.example';
        const shutOut = person('door-not-proven-person-closed', closedTo);
        const mailedWhereClosed = await mailsDuring(async () => {
          await whereSignUpIsClosedTo(
            (address) => address === closedTo,
            async () => {
              for (const [ip, landing] of [
                ['198.20.50.31', SIGN_UP],
                ['198.20.50.32', LOG_IN],
              ]) {
                const { finished } = await signIn(ip, microsoft, shutOut.claims, landing);
                expect(finished.sent).toEqual({ ending: 'email-not-proven', provider: 'microsoft' });
                noSession(finished);
              }
            }
          );
        });
        expect(mailedWhereClosed).toEqual([]);
        expect(await accountAt(closedTo)).toBeUndefined();
        expect(await new LinkedIdentities().accountOf(shutOut.identity)).toBeUndefined();
      } finally {
        productAsksForConfirmation(false);
      }

      // WHERE THE PRODUCT DOES NOT ASK FOR THE CONFIRMATION: it ends as before, and nothing is made
      // or mailed.
      const unasked = 'door-not-proven-unasked@field.example';
      const notAsked = person('door-not-proven-person-unasked', unasked);
      const mailedUnasked = await mailsDuring(async () => {
        const ended = await signIn('198.20.50.41', microsoft, notAsked.claims, SIGN_UP);
        expect(ended.finished.sent).toEqual({ ending: 'email-not-proven', provider: 'microsoft' });
        noSession(ended.finished);
      });
      expect(mailedUnasked).toEqual([]);
      expect(await accountAt(unasked)).toBeUndefined();
      expect(await new LinkedIdentities().accountOf(notAsked.identity)).toBeUndefined();
    });

    it('a person whose sign-up through a company left an account that waits comes back by that company’s button in another browser: the sign-in reaches the account by its tie and opens its session, and that session answers as nobody while the account waits. And a try that began on the email confirmation’s page comes back to that page’s path alone, whatever its landing carried, and where it reaches no account it is asked first: nothing is made until the third body', async () => {
      productAsksForConfirmation(true);
      try {
        // THE SAME PERSON COMES BACK: by the tie the making wrote, from a browser of its own.
        const email = 'door-waits-comes-back@field.example';
        const claims = microsoft.person('door-waits-comes-back-person', { email });
        await mailsDuring(async () => {
          const first = await signIn('198.20.51.1', microsoft, claims, SIGN_UP);
          expect(first.finished.sent).toMatchObject({ ending: 'confirm-email' });
        });
        const again = await signIn('198.20.51.2', microsoft, claims);
        expect(again.finished.sent).toEqual({});
        expect(again.finished.signedInAs).toBe(email);
        expect(again.finished.saved).toHaveLength(1);
        // Who that session is to the server, by the one function that answers it: nobody, while its account waits.
        expect(new EmailConfirmation().waits((await accountAt(email)) as User)).toBe(true);
        expect(await userCache.create('the-session-that-waits', email)).toEqual(guestUser);

        // A TRY THAT BEGAN ON THE EMAIL CONFIRMATION'S PAGE, by a person whose sign-up by the form
        // waits and whose company proves the address: the landing carried a value in its query and
        // in its fragment, and the browser comes back to the page's path with the mark alone.
        const begun = await begunByTheForm('door-link-screen@field.example');
        const value = 'c0ffee'.padEnd(64, '0');
        await mailsDuring(async () => {
          const tried = await returned(
            '198.20.51.3',
            google,
            google.person('door-link-screen-person', { email: begun.waiting.email, proven: true }),
            `${CONFIRM_EMAIL}?token=${value}#${value}`
          );
          sentOn(tried.back, RETURNED_TO_CONFIRM_EMAIL);
          expect(JSON.stringify(await triesAsTheyStand())).not.toContain(value);

          // Asked first, as on every page but the sign-up page: nothing of the account changes.
          const finished = await finish('198.20.51.3', tried.jar);
          expect(finished.sent).toEqual({
            ending: 'can-create-account',
            provider: 'google',
            sharedEmail: begun.waiting.email,
          });
          noSession(finished);
          expect(await accountRow(begun.waiting)).toEqual(begun.waiting);

          const created = await makeAccount('198.20.51.3', tried.jar);
          expect(created.sent).toEqual({});
          expect(created.signedInAs).toBe(begun.waiting.email);
        });
        expect(await accountRow(begun.waiting)).toMatchObject({ emailVerified: true });
      } finally {
        productAsksForConfirmation(false);
      }
    });

    /** The page the product names for a try that is to confirm an act. */
    const ACT_PAGE = PlayedSignInCompany.ACT_PAGE;
    /** A product's own words for the mail of a deletion. */
    const DELETION_MAIL_KEY = '@proteinjs/user-server/DefaultAccountDeletionRequestedEmailConfigFactory';
    /** The confirmations' one owner: what it lists for an account is set beside what a start takes. */
    const owner = new PasskeyConfirmations();
    /** `user`'s account is tied to the id `sub` at `company`. */
    const tieTo = async (user: User, company: PlayedSignInCompany, sub: string) => {
      const identity = { provider: company.provider, subject: company.subjectOf(sub) };
      expect(await new LinkedIdentities().tie(user.id, identity)).toBe(true);
    };
    /** The rows of the confirmations that sign-ins with a company earned, as the table holds them. */
    const confirmationRows = async () =>
      (await getDbAsSystem().query(tables.AuthChallenge, {})).filter((row) => row.kind === 'provider_confirmation');
    /** What each mail of a deletion in the sink for `user` was handed, oldest first. */
    const deletionMailsOf = (user: User) =>
      MailSink.get()
        .list()
        .filter((mail) => mail.to.includes(user.email))
        .map((mail) => mail.text)
        .reverse();
    /**
     * Run with Apple on beside the two, said by the product to confirm a deletion here, and with
     * the mail of a deletion sent to the process's sink, saying what it was handed.
     */
    const whereAppleConfirmsADeletion = async (run: () => Promise<void>) => {
      objectCache()[SIGN_IN_METHODS_KEY] = [PlayedSignInCompany.on(google, microsoft, apple)];
      apple.confirmsDeletion = true;
      sendMailToTheSink();
      objectCache()[DELETION_MAIL_KEY] = [
        {
          getConfig: () => ({
            getEmailContent: (_purgeAfter: unknown, companies: string[]) => ({
              text: `handed: ${JSON.stringify(companies)}`,
            }),
          }),
        },
      ];
      try {
        await run();
      } finally {
        nobodySignedIn();
        apple.confirmsDeletion = false;
        apple.takesTokensBackAs();
        delete objectCache()[DELETION_MAIL_KEY];
        restoreMail();
        turnCompaniesOn();
      }
    };
    /**
     * The start of a try that is to confirm the deletion of the signed-in person's account, as
     * that person's page posts it from the page the product names; `says` is what the body says
     * in place of that, or beside it.
     */
    const beginToConfirm = async (ip: string, company: PlayedSignInCompany, says: Record<string, unknown> = {}) => {
      const jar: CookieJar = {};
      const body = { provider: company.provider, landing: ACT_PAGE, act: 'delete', ...says };
      const begun = await post(ip, body, jar, {}, providerSignIn);
      return { jar, begun, address: begun.sent?.address as string };
    };
    /**
     * A try that is to confirm the deletion of `user`'s account, as far as its return: begun by
     * `user`, signed in, and Apple's answer for `claims` carried back by a browser that sends no
     * session with it, as a company's own post arrives. `user` is signed in again for what follows.
     */
    const returnedToConfirm = async (ip: string, user: User, claims: Record<string, unknown>) => {
      testEnv.actAs(user);
      const { jar, begun, address } = await beginToConfirm(ip, apple);
      nobodySignedIn();
      const back = await byForm(ip, await apple.sendsBack(address, claims), jar);
      testEnv.actAs(user);
      return { jar, begun, back };
    };
    /** What a finish that earned its confirmation answers: the value and the company's key, and nothing beside them. */
    const confirmationOf = (finished: Attempt): string => {
      expect(Object.keys(finished.sent ?? {}).sort()).toEqual(['confirmation', 'provider']);
      expect(finished.sent.provider).toBe('apple');
      return finished.sent.confirmation;
    };

    it('a signed-in person whose account is tied to Apple confirms the deletion of that account by signing in with Apple again: the start, begun for the session’s own account whatever the body names, writes one row that names the account, the act and the session and lasts five minutes at most; the callback, which carries no session, sends the browser back to the page the product names for it; the finish opens no session and answers one confirmation, kept as one row that names the company and nothing of its answer and lapses when the try would have; the deletion takes that confirmation once; and the mail of the deletion is handed no company’s name', async () => {
      await whereAppleConfirmsADeletion(async () => {
        const nora = await createAccount('door-confirm-nora@field.example');
        const other = await account('door-confirm-other@field.example');
        const sub = 'door-confirm-person-1';
        await tieTo(nora, apple, sub);
        const ties = await tiesAsTheyStand();
        const keptBefore = (await keptRows()).length;
        const knownConfirmations = (await confirmationRows()).map((row) => row.id);

        // What the owner lists for this account's deletion is what the start then takes.
        expect((await owner.proofs(nora, 'delete')).providers).toEqual(['apple']);

        // A landing is kept only where it is the page the product names for such a try: the log-in
        // page stands in for any other, as it does for every try.
        testEnv.actAs(nora);
        for (const elsewhere of ['/document?id=42', `${ACT_PAGE}/other`, `https://elsewhere.example${ACT_PAGE}`]) {
          const before = (await tryRows()).map((made) => made.id);
          await beginToConfirm('198.20.11.2', apple, { landing: elsewhere });
          const [made] = (await tryRows()).filter((one) => !before.includes(one.id));
          expect([elsewhere, (made.payload as Record<string, string>).landing]).toEqual([elsewhere, LOG_IN]);
        }

        // The start: for the session's own account, whatever the body names beside its three members.
        const knownTries = (await tryRows()).map((row) => row.id);
        const landing = `${ACT_PAGE}?section=delete#the-step`;
        const { jar, begun, address } = await beginToConfirm('198.20.11.1', apple, {
          landing,
          userId: other.id,
          account: other.email,
        });
        expect(Object.keys(begun.sent)).toEqual(['address']);
        noSession(begun);
        const [row, ...others] = (await tryRows()).filter((made) => !knownTries.includes(made.id));
        expect(others).toEqual([]);
        expect(row.userId).toBe(nora.id);
        expect(row.payload).toMatchObject({
          provider: 'apple',
          landing,
          act: 'delete',
          session: digestOf('test-session'),
        });
        const life = row.expiresAt.diff(moment());
        expect(life).toBeGreaterThan(240_000);
        expect(life).toBeLessThanOrEqual(300_000);
        expect(begun.cookies).toHaveLength(1);
        expect(begun.cookies[0].options.maxAge).toBeLessThanOrEqual(300_000);

        // The callback: Apple's own post arrives with no session. The browser is sent back to the
        // page the try began on, with the mark added to its query and nothing else of it changed.
        nobodySignedIn();
        const back = await byForm('198.20.11.1', await apple.sendsBack(address, apple.person(sub)), jar);
        sentOn(back, `${ACT_PAGE}?section=delete&${PROVIDER_RETURN_MARK}#the-step`);

        // The finish: one confirmation, with the company's key. No session is opened, no tie is
        // written, nothing is kept for a log-in and no cookie is set.
        testEnv.actAs(nora);
        const finished = await finish('198.20.11.1', jar);
        const value = confirmationOf(finished);
        noSession(finished);
        expect(setBy(finished)).toEqual([]);
        expect(await tiesAsTheyStand()).toEqual(ties);
        expect((await keptRows()).length).toBe(keptBefore);
        const [kept, ...more] = (await confirmationRows()).filter((made) => !knownConfirmations.includes(made.id));
        expect(more).toEqual([]);
        expect(kept.userId).toBe(nora.id);
        expect(kept.tokenHash).toBe(digestOf(value));
        expect(kept.payload).toStrictEqual({
          provider: 'apple',
          purpose: 'confirm-delete',
          session: digestOf('test-session'),
        });
        expect(kept.expiresAt.valueOf()).toBe(row.expiresAt.valueOf());
        // The value stands in the finish's answer and nowhere else a browser holds: no address, no cookie.
        expect(JSON.stringify([begun.sent, back.headers, jar])).not.toContain(value);

        // The deletion takes the confirmation, once. Its mail is handed no company's name: Apple
        // was the confirmation, and was told.
        MailSink.get().clear();
        await new AccountDeletion().requestDeletion({ providerConfirmation: value });
        expect((await getDbAsSystem().get(tables.User, { id: nora.id })).status).toBe('deactivated');
        expect(deletionMailsOf(nora)).toEqual(['handed: []']);
        await expect(new AccountDeletion().requestDeletion({ providerConfirmation: value })).rejects.toThrow();
        expect(deletionMailsOf(nora)).toEqual(['handed: []']);
      });
    });

    it('a return from Apple as another account than the one the person’s account is tied to is answered that ending by its own name, whatever email address that account shares: no confirmation is kept, nothing is deleted, no tie is written, nothing is kept for a log-in, and the session is the one it was', async () => {
      await whereAppleConfirmsADeletion(async () => {
        const nora = await createAccount('door-other-nora@field.example');
        const omar = await account('door-other-omar@field.example');
        await tieTo(nora, apple, 'door-other-person-nora');
        await tieTo(omar, apple, 'door-other-person-omar');
        const ties = await tiesAsTheyStand();
        const keptBefore = (await keptRows()).length;
        const confirmations = (await confirmationRows()).length;
        const noraBefore = await getDbAsSystem().get(tables.User, { id: nora.id });

        // An Apple account that is tied to nobody, and one that is tied to another account: each
        // shares this account's own address, and Apple proves it.
        const returns: [string, string][] = [
          ['198.20.12.1', 'door-other-person-nobody'],
          ['198.20.12.2', 'door-other-person-omar'],
        ];
        for (const [ip, sub] of returns) {
          const { jar } = await returnedToConfirm(ip, nora, apple.person(sub, { email: nora.email, proven: true }));
          const finished = await finish(ip, jar);
          expect(finished.sent).toEqual({ ending: 'other-account', provider: 'apple' });
          noSession(finished);
          expect(setBy(finished)).toEqual([]);
        }

        expect((await confirmationRows()).length).toBe(confirmations);
        expect(await tiesAsTheyStand()).toEqual(ties);
        expect((await keptRows()).length).toBe(keptBefore);
        expect((await getDbAsSystem().get(tables.User, { id: nora.id })).status).toBe(noraBefore.status);
        expect(await getDbAsSystem().get(tables.AccountDeletion, { userId: nora.id })).toBeFalsy();
      });
    });

    it('a try that is to confirm an act is finished only by the account that began it, signed in, in the session it was begun in, and inside its five minutes: a finish with nobody signed in, one as another account, one in another session, one that carries only the second of the try’s two cookies, one that comes after the try was finished, and one a second past the five minutes are each a try that did not finish, which hands no confirmation and leaves the try spent; a second before the five minutes the answer is still taken; a session holds one confirmation for an act, so the next one earned in it takes the first one’s place; and a try that logs a person in is finished as one, whatever the body of its finish names; and an answer that comes after a try that is to confirm the deletion lapsed sends the browser back to the page that try began on, with the mark saying so', async () => {
      await whereAppleConfirmsADeletion(async () => {
        const nora = await createAccount('door-bound-nora@field.example');
        const omar = await account('door-bound-omar@field.example');
        const sub = 'door-bound-person-1';
        await tieTo(nora, apple, sub);
        const confirmations = async () => (await confirmationRows()).length;
        const before = await confirmations();
        /**
         * The finish of a returned try, made as `finishing` makes it, hands nothing: the try did
         * not finish, no session is opened and no cookie is set. And the try is spent: its two
         * cookies then claim nothing for the account that began it, in the session it began in.
         */
        const handsNothing = async (
          ip: string,
          jar: CookieJar,
          finishing: (send: () => Promise<Attempt>) => Promise<Attempt>
        ) => {
          const cookies = { ...jar };
          const finished = await finishing(() => finish(ip, jar));
          expect(finished.sent).toEqual({ ending: 'did-not-finish', provider: 'apple' });
          noSession(finished);
          expect(setBy(finished)).toEqual([]);
          testEnv.actAs(nora);
          expect((await finish(ip, cookies)).sent).toEqual({ ending: 'did-not-finish' });
        };
        /** Run in another session than the one the suite rides, with whoever is signed in. */
        const inAnotherSession = async <Answered>(run: () => Promise<Answered>): Promise<Answered> => {
          const riding = Session.getData();
          Session.setData({ ...riding, sessionId: 'another-session' });
          try {
            return await run();
          } finally {
            Session.setData({ ...Session.getData(), sessionId: riding.sessionId });
          }
        };

        // Nobody is signed in when the finish comes; another account is; the same account is, in another session.
        const signedOut = await returnedToConfirm('198.20.13.1', nora, apple.person(sub));
        await handsNothing('198.20.13.1', signedOut.jar, async (send) => {
          nobodySignedIn();
          return await send();
        });
        const asAnother = await returnedToConfirm('198.20.13.2', nora, apple.person(sub));
        await handsNothing('198.20.13.2', asAnother.jar, async (send) => {
          testEnv.actAs(omar);
          return await send();
        });
        const elsewhere = await returnedToConfirm('198.20.13.3', nora, apple.person(sub));
        await handsNothing('198.20.13.3', elsewhere.jar, async (send) => await inAnotherSession(send));

        // Only the second of the try's two cookies: nothing is claimed, and the try is spent.
        const oneCookie = await returnedToConfirm('198.20.13.4', nora, apple.person(sub));
        const both = { ...oneCookie.jar };
        const second = setBy(oneCookie.back)[0].name;
        const withOne = await finish('198.20.13.4', { [second]: both[second] });
        expect(withOne.sent).toEqual({ ending: 'did-not-finish' });
        noSession(withOne);
        expect((await finish('198.20.13.4', both)).sent).toEqual({ ending: 'did-not-finish' });
        expect(await confirmations()).toBe(before);

        // After the try was finished: its cookies claim nothing more, and no second confirmation is kept.
        const twice = await returnedToConfirm('198.20.13.5', nora, apple.person(sub));
        const again = { ...twice.jar };
        const first = confirmationOf(await finish('198.20.13.5', twice.jar));
        expect((await finish('198.20.13.5', again)).sent).toEqual({ ending: 'did-not-finish' });
        expect(await confirmations()).toBe(before + 1);

        // A session holds one confirmation for an act: the next one a sign-in earns in it takes the
        // first one's place, and the first then confirms nothing.
        const next = await returnedToConfirm('198.20.13.8', nora, apple.person(sub));
        confirmationOf(await finish('198.20.13.8', next.jar));
        expect(await confirmations()).toBe(before + 1);
        await expect(new AccountDeletion().requestDeletion({ providerConfirmation: first })).rejects.toThrow();
        expect(await getDbAsSystem().get(tables.AccountDeletion, { userId: nora.id })).toBeFalsy();

        // The five minutes, read at their edge with only the clock held still: a second before
        // them the company's answer is still taken, and a second past them the finish hands nothing.
        const start = Date.now();
        jest.useFakeTimers({ now: start, doNotFake: TIMERS_LEFT_RUNNING });
        try {
          const known = (await tryRows()).map((row) => row.id);
          testEnv.actAs(nora);
          const late = await beginToConfirm('198.20.13.6', apple);
          const [row] = (await tryRows()).filter((made) => !known.includes(made.id));
          expect(row.expiresAt.valueOf()).toBe(start + 300_000);
          jest.setSystemTime(start + 299_000);
          nobodySignedIn();
          const back = await byForm('198.20.13.6', await apple.sendsBack(late.address, apple.person(sub)), late.jar);
          sentOn(back, `${ACT_PAGE}?${PROVIDER_RETURN_MARK}`);
          expect(setBy(back)).toHaveLength(1);
          expect((await getDbAsSystem().get(tables.AuthChallenge, { id: row.id })).expiresAt.valueOf()).toBe(
            start + 300_000
          );
          jest.setSystemTime(start + 301_000);
          testEnv.actAs(nora);
          const pastThem = await finish('198.20.13.6', late.jar);
          expect(pastThem.sent).toEqual({ ending: 'did-not-finish' });
          noSession(pastThem);

          // A try that is to confirm the deletion and lapsed with no answer taken: its answer,
          // carried back a second past its time by a browser that sends no session, sends the
          // browser on to the page that try began on, with the mark saying so. No cookie is set or
          // cleared, and the row stands as it stood, with its time.
          const lapsing = await beginToConfirm('198.20.13.9', apple);
          const [lapsingRow, ...others] = (await tryRows()).filter(
            (made) => made.id !== row.id && !known.includes(made.id)
          );
          expect(others).toEqual([]);
          jest.setSystemTime(lapsingRow.expiresAt.valueOf() + 1_000);
          nobodySignedIn();
          const lapsedBack = await byForm(
            '198.20.13.9',
            await apple.sendsBack(lapsing.address, apple.person(sub)),
            lapsing.jar
          );
          sentOn(lapsedBack, `${ACT_PAGE}?${SAYS_LAPSED}`);
          expect(lapsedBack.cookies).toEqual([]);
          expect(await getDbAsSystem().get(tables.AuthChallenge, { id: lapsingRow.id })).toEqual(lapsingRow);
        } finally {
          jest.useRealTimers();
        }
        expect(await confirmations()).toBe(before + 1);

        // A try that logs a person in is told from one that confirms an act by its row alone: a
        // finish whose body names an act opens the session of the account its answer reached.
        nobodySignedIn();
        const pia = await account('door-bound-pia@field.example');
        const logIn = await returned(
          '198.20.13.7',
          google,
          google.person('door-bound-person-2', { email: pia.email, proven: true })
        );
        const loggedIn = await finish('198.20.13.7', logIn.jar, { act: 'delete' });
        expect(loggedIn.sent).toEqual({});
        expect(loggedIn.signedInAs).toBe(pia.email);
        expect(await confirmations()).toBe(before + 1);
      });
    });

    it('a start that is to confirm an act is begun only where the one owner lists the company for that account and that act: with nobody signed in, for an account that is not tied to the company, for an act that is not a deletion, for a company whose description names no address where it takes its tokens back, for a company the product has not said confirms a deletion here, and for an account that must use a passkey, it is answered as a try that did not finish, writes no row and sets no cookie; what the owner lists is asked again at the finish and at the deletion, so a try begun and a confirmation handed while the company confirmed deletions here come to nothing once it does not; and a start that is begun is counted against its client as every start is', async () => {
      await whereAppleConfirmsADeletion(async () => {
        const tied = await createAccount('door-start-tied@field.example');
        await tieTo(tied, apple, 'door-start-person-1');
        await tieTo(tied, google, 'door-start-person-1g');
        const untied = await createAccount('door-start-untied@field.example');
        /**
         * A start that is not begun: the owner lists no such company for that account and act, and
         * the start is answered as a try that did not finish, with no cookie and no row.
         */
        const notBegun = async (user: User | undefined, company: PlayedSignInCompany, act: unknown = 'delete') => {
          if (user) {
            testEnv.actAs(user);
            expect((await owner.proofs(user, act as string)).providers).not.toContain(company.provider);
          } else {
            nobodySignedIn();
          }
          const rows = await triesAsTheyStand();
          const { begun } = await beginToConfirm('198.20.14.1', company, { act });
          expect([act, begun.sent]).toEqual([act, { ending: 'did-not-finish' }]);
          expect(begun.cookies).toEqual([]);
          noSession(begun);
          expect(await triesAsTheyStand()).toEqual(rows);
        };

        // For this account and this company a start is begun, once every part of the owner's rule holds.
        expect((await owner.proofs(tied, 'delete')).providers).toEqual(['apple']);

        await notBegun(undefined, apple);
        await notBegun(untied, apple);
        for (const act of ['add', 'remove', 'reset', 'Delete', '', 42, null, ['delete']]) {
          await notBegun(tied, apple, act);
        }
        // The product says the company confirms a deletion here, and its description names no
        // address where it takes its tokens back.
        google.confirmsDeletion = true;
        try {
          await notBegun(tied, google);
        } finally {
          google.confirmsDeletion = false;
        }
        // The product has not said that the company confirms a deletion here.
        apple.confirmsDeletion = false;
        await notBegun(tied, apple);
        apple.confirmsDeletion = true;
        // The owner is asked again at each step. A try begun while the company confirmed deletions
        // here hands nothing once it does not; and a confirmation handed while it did is not taken
        // once it does not, and deletes nothing.
        const begunWhileItDid = await returnedToConfirm('198.20.14.3', tied, apple.person('door-start-person-1'));
        apple.confirmsDeletion = false;
        expect((await finish('198.20.14.3', begunWhileItDid.jar)).sent).toEqual({
          ending: 'did-not-finish',
          provider: 'apple',
        });
        apple.confirmsDeletion = true;
        const handedWhileItDid = await returnedToConfirm('198.20.14.3', tied, apple.person('door-start-person-1'));
        const value = confirmationOf(await finish('198.20.14.3', handedWhileItDid.jar));
        apple.confirmsDeletion = false;
        await expect(new AccountDeletion().requestDeletion({ providerConfirmation: value })).rejects.toThrow();
        expect(await getDbAsSystem().get(tables.AccountDeletion, { userId: tied.id })).toBeFalsy();
        apple.confirmsDeletion = true;
        // An account that must use a passkey.
        declareRelyingParty();
        try {
          const admin = await createAccount('door-start-admin@field.example', ['admin']);
          await tieTo(admin, apple, 'door-start-person-2');
          await notBegun(admin, apple);
        } finally {
          declareNoRelyingParty();
        }

        // Counted: forty-nine tries that are not successes leave a client one, a start that is
        // begun takes it, and the next try from that client is told to wait.
        nobodySignedIn();
        const client = () => '198.20.14.2';
        expect(await errors(49, client, () => '', '')).toEqual(Array(49).fill(BLANK));
        testEnv.actAs(tied);
        expect(Object.keys((await beginToConfirm(client(), apple)).begun.sent)).toEqual(['address']);
        nobodySignedIn();
        expect(await errors(1, client, () => '', '')).toEqual([THROTTLED]);
      });
    });

    it('where a try that confirms a deletion comes back as the account’s own tie, Apple is asked once to take back the access token of that exchange, by this site’s client with what it proves itself with there; it is asked nothing where the answer names another account, and nothing by a sign-in that logs a person in; and the browser is sent on and the confirmation handed without waiting for Apple and whatever Apple answers: while Apple has not answered, and where Apple refuses, which is one error line and changes nothing else', async () => {
      await whereAppleConfirmsADeletion(async () => {
        const nora = await createAccount('door-told-nora@field.example');
        const sub = 'door-told-person-1';
        await tieTo(nora, apple, sub);
        const RETURNED_TO_THE_ACT = `${ACT_PAGE}?${PROVIDER_RETURN_MARK}`;
        /** Waits, for two seconds at most, until Apple was asked `count` times in all: what is begun and not waited for has then arrived. */
        const askedTimes = async (count: number) => {
          for (let waited = 0; waited < 200 && apple.takeBacks.length < count; waited++) {
            await new Promise((resolve) => setTimeout(resolve, 10));
          }
          return apple.takeBacks.length;
        };
        /** Time for a line that follows an answer of Apple's to be written. */
        const aMoment = async () => await new Promise((resolve) => setTimeout(resolve, 100));

        // The account's own tie: one call, with the access token that exchange was handed and
        // nothing else it was handed, by this site's client. Apple takes it: no line says otherwise.
        const asked = apple.takeBacks.length;
        const told = await linesDuring(async () => {
          const tried = await returnedToConfirm('198.20.15.1', nora, apple.person(sub));
          expect(await askedTimes(asked + 1)).toBe(asked + 1);
          await aMoment();
          return tried;
        });
        sentOn(told.answered.back, RETURNED_TO_THE_ACT);
        const handed = apple.handedBack[apple.handedBack.length - 1];
        expect(Object.keys(apple.takeBacks[asked]).sort()).toEqual([
          'client_id',
          'client_secret',
          'token',
          'token_type_hint',
        ]);
        expect(apple.takeBacks[asked]).toMatchObject({
          client_id: apple.client.clientId,
          token: handed.accessToken,
          token_type_hint: 'access_token',
        });
        expect(told.errors).toEqual([]);
        confirmationOf(await finish('198.20.15.1', told.answered.jar));

        // Another account's answer, and a sign-in that logs a person in: Apple is asked nothing.
        const another = await returnedToConfirm('198.20.15.2', nora, apple.person('door-told-person-other'));
        expect((await finish('198.20.15.2', another.jar)).sent).toEqual({
          ending: 'other-account',
          provider: 'apple',
        });
        nobodySignedIn();
        const loggedIn = await signIn('198.20.15.3', apple, apple.person(sub));
        expect(loggedIn.finished.signedInAs).toBe(nora.email);
        await aMoment();
        expect(apple.takeBacks.length).toBe(asked + 1);

        // Apple has not answered: the browser is sent on all the same, and the confirmation is handed.
        let appleAnswers: (answer: Response) => void = () => undefined;
        apple.takesTokensBackAs(
          () =>
            new Promise<Response>((resolve) => {
              appleAnswers = resolve;
            })
        );
        try {
          const stillWaiting = new Promise<'still waiting'>((resolve) =>
            setTimeout(() => resolve('still waiting'), 2_000)
          );
          const waiting = await Promise.race([returnedToConfirm('198.20.15.4', nora, apple.person(sub)), stillWaiting]);
          expect(waiting).not.toBe('still waiting');
          if (waiting !== 'still waiting') {
            sentOn(waiting.back, RETURNED_TO_THE_ACT);
            expect(await askedTimes(asked + 2)).toBe(asked + 2);
            testEnv.actAs(nora);
            confirmationOf(await finish('198.20.15.4', waiting.jar));
          }
        } finally {
          appleAnswers(new Response(null, { status: 200 }));
        }

        // Apple refuses: one error line, and nothing else changes.
        apple.takesTokensBackAs(
          async () => new Response(JSON.stringify({ error: 'invalid_request' }), { status: 400 })
        );
        const refused = await linesDuring(async () => {
          const tried = await returnedToConfirm('198.20.15.5', nora, apple.person(sub));
          expect(await askedTimes(asked + 3)).toBe(asked + 3);
          await aMoment();
          return tried;
        });
        sentOn(refused.answered.back, RETURNED_TO_THE_ACT);
        expect(refused.errors.filter((line) => line.includes('Sign-in failed'))).toHaveLength(1);
        expect(refused.errors).toHaveLength(1);
        confirmationOf(await finish('198.20.15.5', refused.answered.jar));
      });
    });

    it('the deletion of an account that is tied to Apple, confirmed by its password, hands its mail Apple’s name, and the name of no other company the account is tied to', async () => {
      await whereAppleConfirmsADeletion(async () => {
        const nora = await createAccount('door-mail-nora@field.example');
        await tieTo(nora, apple, 'door-mail-person-1');
        await tieTo(nora, google, 'door-mail-person-1g');
        testEnv.actAs(nora);
        MailSink.get().clear();

        await new AccountDeletion().requestDeletion({ password: RIGHT_PASSWORD });

        expect((await getDbAsSystem().get(tables.User, { id: nora.id })).status).toBe('deactivated');
        expect(deletionMailsOf(nora)).toEqual(['handed: ["Apple"]']);
      });
    });

    it('an account that holds no password confirms an add, a removal and the deletion of the account by signing in again with a company it is tied to, where the product says that company confirms here: the one owner lists the company for each of the three acts and for no reset, a try begun for each comes back with a confirmation that the act takes once and that no other act takes, and each company is asked in its own way; where the product does not say so the owner lists no company; and an account that holds a password is listed a company for its deletion alone, as before; and an answer that comes after a try that is to confirm an add lapsed sends the browser back to the address that try began on, with the mark saying so', async () => {
      await whereAppleConfirmsADeletion(async () => {
        /** A person's account as a sign-up through a company leaves it: confirmed, with no password. */
        const withNoPassword = async (email: string) =>
          await getDbAsSystem().insert(tables.User, { name: 'Company Person', email, emailVerified: true, roles: [] });
        /** The companies the one owner lists for each act of `user`'s account. */
        const listed = async (user: User) => ({
          add: (await owner.proofs(user, 'add')).providers,
          remove: (await owner.proofs(user, 'remove')).providers,
          reset: (await owner.proofs(user, 'reset')).providers,
          delete: (await owner.proofs(user, 'delete')).providers,
        });
        /**
         * A try that is to confirm `act`, begun by `user`, signed in; `company`'s answer for the
         * person `sub` carried back by a browser that sends no session with it; and the finish,
         * made by `user`: the address the start answered, and the confirmation the finish handed.
         */
        const confirmedWith = async (
          ip: string,
          user: User,
          company: PlayedSignInCompany,
          act: string,
          sub: string
        ) => {
          testEnv.actAs(user);
          const { jar, address } = await beginToConfirm(ip, company, { act });
          nobodySignedIn();
          await carryBack(ip, company, await company.sendsBack(address, company.person(sub)), jar);
          testEnv.actAs(user);
          const finished = await finish(ip, jar);
          expect([act, Object.keys(finished.sent ?? {}).sort()]).toEqual([act, ['confirmation', 'provider']]);
          expect(finished.sent.provider).toBe(company.provider);
          noSession(finished);
          return { asks: new URL(address).searchParams.get('prompt'), confirmation: finished.sent.confirmation };
        };
        // The product says each company confirms here, and passkeys are on for every account.
        objectCache()[SIGN_IN_METHODS_KEY] = [
          { ...PlayedSignInCompany.on(google, microsoft, apple), passkeysForEveryone: async () => true },
        ];
        google.confirmsDeletion = true;
        microsoft.confirmsDeletion = true;
        declareRelyingParty();
        try {
          const nora = await withNoPassword('door-one-proof-nora@field.example');
          const sub = 'door-one-proof-person-1';
          await tieTo(nora, google, sub);
          const omar = await withNoPassword('door-one-proof-omar@field.example');
          await tieTo(omar, microsoft, 'door-one-proof-person-2');
          const pia = await createAccount('door-one-proof-pia@field.example');
          await tieTo(pia, google, 'door-one-proof-person-3');
          await tieTo(pia, apple, 'door-one-proof-person-3a');

          // What the owner lists: each company an account with no password is tied to, for an add,
          // a removal and the deletion; for an account that holds a password, a company for its
          // deletion alone, and only one that is told the account is going.
          expect(await listed(nora)).toEqual({ add: ['google'], remove: ['google'], reset: [], delete: ['google'] });
          expect(await listed(omar)).toEqual({
            add: ['microsoft'],
            remove: ['microsoft'],
            reset: [],
            delete: ['microsoft'],
          });
          expect(await listed(pia)).toEqual({ add: [], remove: [], reset: [], delete: ['apple'] });

          // An add: the confirmation begins it, once. One earned for an add deletes nothing.
          const forAnAdd = await confirmedWith('198.20.16.1', nora, google, 'add', sub);
          expect(forAnAdd.asks).toBe('select_account');
          await expect(
            new AccountDeletion().requestDeletion({ providerConfirmation: forAnAdd.confirmation })
          ).rejects.toThrow();
          expect((await accountRow(nora)).status).not.toBe('deactivated');
          const toAdd = await confirmedWith('198.20.16.1', nora, google, 'add', sub);
          const step = await new Passkeys().beginAdd({ providerConfirmation: toAdd.confirmation });
          await new Passkeys().finishAdd(step.token, new SoftwareAuthenticator().register(step.options, ORIGIN));
          const [passkey, ...others] = await passkeysOf(nora);
          expect(others).toEqual([]);
          await expect(new Passkeys().beginAdd({ providerConfirmation: toAdd.confirmation })).rejects.toThrow();

          // A removal: the confirmation removes the passkey, and one presented again removes nothing.
          const toRemove = await confirmedWith('198.20.16.2', nora, google, 'remove', sub);
          await new Passkeys().remove(passkey.id, { providerConfirmation: toRemove.confirmation });
          expect(await passkeysOf(nora)).toEqual([]);

          // A try that is to confirm an add and lapsed with no answer taken, begun on the act's page
          // at an address with a query and a fragment of its own: its answer, carried back a second
          // past its time by a browser that sends no session, sends the browser on to that address,
          // with the mark saying so added to its query before its fragment. No cookie is set or
          // cleared, and the row stands as it stood, with its time. Only the clock is held still.
          jest.useFakeTimers({ now: Date.now(), doNotFake: TIMERS_LEFT_RUNNING });
          try {
            const known = (await tryRows()).map((row) => row.id);
            testEnv.actAs(nora);
            const lapsing = await beginToConfirm('198.20.16.6', google, {
              act: 'add',
              landing: `${ACT_PAGE}?section=profile#the-step`,
            });
            const [row, ...others] = (await tryRows()).filter((made) => !known.includes(made.id));
            expect(others).toEqual([]);
            expect(row.payload).toMatchObject({ act: 'add', landing: `${ACT_PAGE}?section=profile#the-step` });
            jest.setSystemTime(row.expiresAt.valueOf() + 1_000);
            nobodySignedIn();
            const back = await carryBack(
              '198.20.16.6',
              google,
              await google.sendsBack(lapsing.address, google.person(sub)),
              lapsing.jar
            );
            sentOn(back, `${ACT_PAGE}?section=profile&${SAYS_LAPSED}#the-step`);
            expect(back.cookies).toEqual([]);
            expect(await getDbAsSystem().get(tables.AuthChallenge, { id: row.id })).toEqual(row);
          } finally {
            jest.useRealTimers();
          }

          // The deletion: the confirmation deletes the account. Google names no address where it
          // takes its tokens back, and is asked at none.
          const toDelete = await confirmedWith('198.20.16.3', nora, google, 'delete', sub);
          await new AccountDeletion().requestDeletion({ providerConfirmation: toDelete.confirmation });
          expect((await accountRow(nora)).status).toBe('deactivated');
          expect(google.takeBacks).toEqual([]);

          // Each company is asked in its own way: a try that is to confirm an act asks Microsoft
          // for a fresh sign-in, and a try that logs a person in asks it as before.
          expect((await confirmedWith('198.20.16.4', omar, microsoft, 'add', 'door-one-proof-person-2')).asks).toBe(
            'login'
          );
          nobodySignedIn();
          const toLogIn = await begin('198.20.16.5', microsoft);
          expect(new URL(toLogIn.address).searchParams.get('prompt')).toBe('select_account');

          // Where the product does not say that a company confirms here, the owner lists it for no act.
          microsoft.confirmsDeletion = false;
          expect(await listed(omar)).toEqual({ add: [], remove: [], reset: [], delete: [] });
        } finally {
          google.confirmsDeletion = false;
          microsoft.confirmsDeletion = false;
          declareNoRelyingParty();
        }
      });
    });

    it('a person who taps a company’s button where the product’s own app raises a sheet of the device’s own is signed in by that sheet’s signed answer, and the browser goes to no page of the company: the start, told by one member read as a plain yes, writes one row of a kind of its own that names no account, holds the company, a nonce and the page, and lasts five minutes at most, sets the try’s one cookie and answers what the sheet is asked with, with this site’s client only where the sheet’s answer may be for it; the answer, handed on in the browser that began the try, is taken once, with nothing exchanged at the company, and signs the person in to the account its id reaches; and where it reaches none the person meets what every sign-in with a company meets: the joining rules, an account made at once on the sign-up page, and the question first on the log-in page', async () => {
      await whereSheetsAreHanded(
        [
          [google, { audiences: [google.client.clientId] }],
          [apple, { audiences: [appAt(apple)] }],
        ],
        async () => {
          const nora = await account('door-sheet-nora@field.example');
          const sub = 'door-sheet-person-1';
          const tiesBefore = (await tiesAsTheyStand()).map((tie) => tie.id);
          const written = async () =>
            (await tiesAsTheyStand())
              .filter((tie) => !tiesBefore.includes(tie.id))
              .map((tie) => ({ account: tie.account, provider: tie.provider, subject: tie.subject }));
          const exchanged = () => google.exchanges.length + apple.exchanges.length;
          const exchangedBefore = exchanged();
          const toThePage = await triesAsTheyStand();
          const knownSheets = (await sheetRows()).map((row) => row.id);
          const aNonce = expect.stringMatching(/^[0-9a-f]{64}$/);

          // THE START answers what the sheet is asked with, and nothing beside it. Google's sheet is
          // asked in the name of this site's own client there, which is an id its answer may be for.
          const landing = '/login?from=a-page';
          const { jar, begun, asked } = await beginSheet('198.20.60.1', google, {}, landing);
          expect(begun.sent).toEqual({ sheet: { nonce: aNonce, clientId: google.client.clientId } });
          noSession(begun);

          // One row of a kind of its own, found by the try's token: it names no account, holds the
          // company, the nonce and the page, and lasts five minutes at most.
          const [row, ...others] = (await sheetRows()).filter((made) => !knownSheets.includes(made.id));
          expect(others).toEqual([]);
          expect(row.userId ?? null).toBeNull();
          expect(row.consumedAt ?? null).toBeNull();
          expect(row.payload).toStrictEqual({ provider: 'google', nonce: asked.nonce, landing });
          const life = row.expiresAt.diff(moment());
          expect(life).toBeGreaterThan(240_000);
          expect(life).toBeLessThanOrEqual(300_000);
          expect(await triesAsTheyStand()).toEqual(toThePage);

          // One cookie, which is the cookie of every try: the try's token, on the door's own path,
          // for the try's five minutes at most. Nothing answered carries the token.
          expect(begun.cookies).toHaveLength(1);
          const cookie = begun.cookies[0];
          const ofEveryTry = (await begin('198.20.60.2', google)).begun.cookies[0];
          expect({ act: cookie.act, name: cookie.name, options: { ...cookie.options, maxAge: 0 } }).toEqual({
            act: 'set',
            name: ofEveryTry.name,
            options: { ...ofEveryTry.options, maxAge: 0 },
          });
          expect(cookie.options.maxAge).toBeGreaterThan(240_000);
          expect(cookie.options.maxAge).toBeLessThanOrEqual(300_000);
          expect(row.tokenHash).toBe(digestOf(jar[cookie.name]));
          expect(JSON.stringify(begun.sent)).not.toContain(jar[cookie.name]);

          // Apple's sheet is asked with the nonce alone: this site's client there is no id its
          // answer may be for. And anything but a plain yes asks for no sheet: the company's address
          // is answered, as for every try that goes to the company's page.
          expect((await beginSheet('198.20.60.3', apple)).begun.sent).toEqual({ sheet: { nonce: aNonce } });
          for (const said of ['true', 1, { yes: true }]) {
            const notASheet = { provider: 'google', landing: LOG_IN, sheet: said };
            expect(Object.keys((await post('198.20.60.3', notASheet, {}, {}, providerSignIn)).sent)).toEqual([
              'address',
            ]);
          }

          // THE ANSWER, in another browser, which holds no try: nothing is taken, and the try stays open.
          const answer = await google.sheetAnswers(
            google.client.clientId,
            asked.nonce,
            google.person(sub, { email: 'Door-Sheet-Nora@Field.Example', proven: true })
          );
          const elsewhere = await answerSheet('198.20.60.4', {}, answer);
          expect(elsewhere.sent).toEqual({ ending: 'did-not-finish' });
          noSession(elsewhere);
          expect((await getDbAsSystem().get(tables.AuthChallenge, { id: row.id })).consumedAt ?? null).toBeNull();

          // In the browser that began the try: the person is signed in to the account that holds the
          // address the company proves, and is tied. The try's cookie goes with the answer, and the
          // company was asked to exchange nothing.
          const held = { ...jar };
          const finished = await answerSheet('198.20.60.1', jar, answer);
          expect(finished.sent).toEqual({});
          expect(finished.signedInAs).toBe(nora.email);
          expect(finished.saved).toHaveLength(1);
          expect(finished.saved[0].passport).toEqual({ user: nora.email });
          expect(finished.cookies.map((each) => [each.act, each.name])).toEqual([['clear', cookie.name]]);
          expect(jar).toEqual({});
          expect(await written()).toEqual([{ account: nora.id, provider: 'google', subject: sub }]);
          expect(exchanged()).toBe(exchangedBefore);

          // Once: the same answer with the same cookie again takes nothing.
          const again = await answerSheet('198.20.60.5', held, answer);
          expect(again.sent).toEqual({ ending: 'did-not-finish' });
          noSession(again);

          // From then on the tie decides, whatever address the company shares.
          const byTheTie = await sheetSignIn('198.20.60.6', google, google.person(sub));
          expect(byTheTie.finished.sent).toEqual({});
          expect(byTheTie.finished.signedInAs).toBe(nora.email);
          expect(await written()).toEqual([{ account: nora.id, provider: 'google', subject: sub }]);

          // WHERE NO ACCOUNT IS REACHED, the joining rules answer as they do for every sign-in with a
          // company: an address at an account that has not confirmed it joins nothing.
          const unconfirmed = await account('door-sheet-unconfirmed@field.example');
          await getDbAsSystem().update(tables.User, { id: unconfirmed.id, emailVerified: false });
          const notJoined = await sheetSignIn(
            '198.20.60.7',
            google,
            google.person('door-sheet-person-2', { email: unconfirmed.email, proven: true })
          );
          expect(notJoined.finished.sent).toEqual({
            ending: 'not-joined',
            provider: 'google',
            sharedEmail: unconfirmed.email,
          });
          noSession(notJoined.finished);
          expect(
            await new LinkedIdentities().accountOf({ provider: 'google', subject: 'door-sheet-person-2' })
          ).toBeUndefined();

          await mailsDuring(async () => {
            // An address no account holds, on a try that began on the sign-up page: the account is
            // made at once, with no password and its one tie.
            const first = 'door-sheet-made-1@field.example';
            const atOnce = await sheetSignIn(
              '198.20.60.8',
              apple,
              apple.person('door-sheet-person-3', { email: first, proven: true }),
              SIGN_UP
            );
            expect(atOnce.finished.sent).toEqual({});
            expect(atOnce.finished.signedInAs).toBe(first);
            const made = (await accountAt(first)) as User;
            expect(made.password ?? null).toBeNull();
            expect(await tiesOf(made)).toEqual([{ provider: 'apple', subject: 'door-sheet-person-3' }]);

            // The same on a try that began on the log-in page: asked first, and made by the third body.
            const second = 'door-sheet-made-2@field.example';
            const askedFirst = await sheetSignIn(
              '198.20.60.9',
              apple,
              apple.person('door-sheet-person-4', { email: second, proven: true })
            );
            expect(askedFirst.finished.sent).toEqual({
              ending: 'can-create-account',
              provider: 'apple',
              sharedEmail: second,
            });
            noSession(askedFirst.finished);
            expect(await accountAt(second)).toBeUndefined();
            const created = await makeAccount('198.20.60.9', askedFirst.jar);
            expect(created.sent).toEqual({});
            expect(created.signedInAs).toBe(second);
          });
          expect(exchanged()).toBe(exchangedBefore);
        }
      );
    });

    it('where the product hands no sheet for a company, a start that asks for one and the body that carries a sheet’s answer are each answered as a path that does not exist, behind the door’s own questions, with nothing begun or claimed; a signed answer is taken only for the try whose cookie the browser holds, inside that try’s five minutes, for an id and from a party the product handed, repeating that try’s own nonce and no other row’s, and of at most 4,096 characters, and each answer that is refused has spent its try; a try through a sheet and a try that goes to the company’s page are never finished in each other’s way; a browser that is already signed in stays the person it was; the start and the answer each count against the client; and a start that names an act begins no try through a sheet', async () => {
      const nora = await account('door-sheet-rows@field.example');
      const claims = (sub: string) => google.person(sub, { email: nora.email, proven: true });
      const notThere = (answered: Attempt) => {
        expect(answered.status).toBe(404);
        expect(answered.sent).toBeUndefined();
        noSession(answered);
      };
      /** What a try that did not finish is answered: with the company's key once its row named it. */
      const didNotFinish = (answered: Attempt, provider?: string) => {
        expect(answered.sent).toEqual(provider ? { ending: 'did-not-finish', provider } : { ending: 'did-not-finish' });
        noSession(answered);
      };
      /** The rows of tries through a sheet, and whether each was claimed, in a fixed order. */
      const sheetsAsTheyStand = async () =>
        (await sheetRows())
          .map((row) => ({ id: row.id, claimed: Boolean(row.consumedAt) }))
          .sort((a, b) => a.id.localeCompare(b.id));

      // NO SHEET IS HANDED FOR ANY COMPANY, as this describe stands: the start's member and the
      // body of a sheet's answer are each a path that does not exist, with one line and nothing written.
      const sheetsBefore = await sheetsAsTheyStand();
      const triesBefore = await triesAsTheyStand();
      const notBegun = await linesDuring(async () => await beginSheet('198.20.61.1', google));
      notThere(notBegun.answered.begun);
      expect(notBegun.answered.begun.cookies).toEqual([]);
      expect(notBegun.others.filter((line) => line.includes('Sign-in refused'))).toHaveLength(1);
      notThere(await answerSheet('198.20.61.1', {}, 'a-signed-answer'));
      expect(await sheetsAsTheyStand()).toEqual(sheetsBefore);
      expect(await triesAsTheyStand()).toEqual(triesBefore);
      // The start's own questions are asked first, in their order: a browser that is already signed
      // in is answered the door's own empty answer, and a company that is not on its own refusal.
      testEnv.actAs(nora);
      try {
        expect((await beginSheet('198.20.61.2', google)).begun.sent).toEqual({});
      } finally {
        nobodySignedIn();
      }
      const notOn = (await beginSheet('198.20.61.2', apple)).begun;
      expect([notOn.status, notOn.sent]).toEqual([200, { error: expect.any(String) }]);

      await whereSheetsAreHanded(
        [
          [google, { audiences: [google.client.clientId] }],
          [apple, { audiences: [appAt(apple)] }],
        ],
        async () => {
          const ofGoogle = { audiences: [google.client.clientId] };
          const signed = async (nonce: string, sub: string, says: Record<string, unknown> = {}) =>
            await google.sheetAnswers(google.client.clientId, nonce, claims(sub), says);

          // A sheet is handed for one company and not for another: the other's start does not exist.
          // And what is handed is taken only as lists of texts that are not empty: handed as
          // anything else, the company has no sheet here.
          notThere((await beginSheet('198.20.61.3', microsoft)).begun);
          const notTaken = [
            { audiences: [] },
            { audiences: google.client.clientId },
            { audiences: [google.client.clientId, ''] },
            { audiences: [google.client.clientId], parties: 'a-party' },
            { audiences: [google.client.clientId], parties: [7] },
          ];
          for (const handed of notTaken) {
            google.sheet = handed;
            notThere((await beginSheet('198.20.61.3', google)).begun);
          }
          google.sheet = ofGoogle;

          /**
           * One try through Google's sheet that is answered with what `answers` resolves to, which
           * the door refuses: it is answered as a try that did not finish, with the company's key
           * and no session, and it has spent its try: the answer the try was owed, handed on after
           * it with the same cookie, finds no try.
           */
          const refused = async (
            ip: string,
            sub: string,
            answers: (asked: { nonce: string }) => Promise<unknown> | unknown
          ) => {
            const { jar, asked } = await beginSheet(ip, google);
            const held = { ...jar };
            const owed = await signed(asked.nonce, sub);
            didNotFinish(await answerSheet(ip, jar, await answers(asked)), 'google');
            expect(jar).toEqual({});
            didNotFinish(await answerSheet(ip, held, owed));
          };

          // FOR AN ID THE PRODUCT DID NOT HAND: here the id of the product's own app, which is one
          // only where the product hands it.
          await refused(
            '198.20.61.4',
            'door-sheet-rows-1',
            async ({ nonce }) => await signed(nonce, 'door-sheet-rows-1', { aud: appAt(google) })
          );

          // THE NONCE is the claimed row's own, whole: an answer that carries none, one that repeats
          // the nonce of another try through a sheet, and one that repeats the nonce of a try that
          // goes to the company's page are each refused; and the try whose nonce was borrowed still
          // takes its own answer.
          await refused(
            '198.20.61.5',
            'door-sheet-rows-2',
            async ({ nonce }) => await signed(nonce, 'door-sheet-rows-2', { nonce: undefined })
          );
          const another = await beginSheet('198.20.61.6', google);
          await refused(
            '198.20.61.6',
            'door-sheet-rows-3',
            async () => await signed(another.asked.nonce, 'door-sheet-rows-3')
          );
          const toThePage = await begin('198.20.61.7', google);
          const pagesNonce = new URL(toThePage.address).searchParams.get('nonce') as string;
          await refused('198.20.61.7', 'door-sheet-rows-4', async () => await signed(pagesNonce, 'door-sheet-rows-4'));
          const anothersOwn = await answerSheet(
            '198.20.61.6',
            another.jar,
            await signed(another.asked.nonce, 'door-sheet-rows-3')
          );
          expect(anothersOwn.signedInAs).toBe(nora.email);

          // OUTSIDE ITS TIME, and SIGNED BY ANOTHER COMPANY under this one's name.
          await refused(
            '198.20.61.8',
            'door-sheet-rows-5',
            async ({ nonce }) => await signed(nonce, 'door-sheet-rows-5', { exp: Math.floor(Date.now() / 1000) - 90 })
          );
          await refused(
            '198.20.61.9',
            'door-sheet-rows-6',
            async ({ nonce }) =>
              await microsoft.sheetAnswers(google.client.clientId, nonce, claims('door-sheet-rows-6'), {
                iss: 'https://accounts.google.com',
              })
          );

          // NO SIGNED ANSWER: nothing, something that is no text, and an empty text.
          for (const nothing of [null, 42, ['a-signed-answer'], { answer: 'a-signed-answer' }, '']) {
            await refused('198.20.61.10', 'door-sheet-rows-7', () => nothing);
          }

          // AT MOST 4,096 CHARACTERS: the longest answer that fits is taken, and a longer one is
          // read as nothing.
          /** The longest signed answer of at most `most` characters for the nonce, made long by a claim of its own. */
          const longestOf = async (most: number, nonce: string, sub: string) => {
            const padded = async (filler: number) => await signed(nonce, sub, { filler: 'x'.repeat(filler) });
            let filler = Math.floor(((most - (await padded(0)).length) * 3) / 4) - 4;
            let answer = await padded(filler);
            for (let next = await padded(filler + 1); next.length <= most; next = await padded(filler + 1)) {
              answer = next;
              filler++;
            }
            return answer;
          };
          const fits = await beginSheet('198.20.61.11', google);
          const longest = await longestOf(4_096, fits.asked.nonce, 'door-sheet-rows-8');
          expect(longest.length).toBeGreaterThan(4_092);
          expect(longest.length).toBeLessThanOrEqual(4_096);
          expect((await answerSheet('198.20.61.11', fits.jar, longest)).signedInAs).toBe(nora.email);
          await refused('198.20.61.12', 'door-sheet-rows-9', async ({ nonce }) => {
            const longer = await longestOf(4_100, nonce, 'door-sheet-rows-9');
            expect(longer.length).toBeGreaterThan(4_096);
            return longer;
          });

          // THE PARTY. Where the product handed the parties a sheet's answer may name, an answer
          // from one of them is taken, and one from another party, or from none, is refused. Where
          // it handed none, an answer names no party, as every answer above, or the id it is for.
          google.sheet = { ...ofGoogle, parties: [appAt(google)] };
          const fromAParty = await sheetSignIn('198.20.61.13', google, claims('door-sheet-rows-10'), LOG_IN, {
            azp: appAt(google),
          });
          expect(fromAParty.finished.signedInAs).toBe(nora.email);
          await refused(
            '198.20.61.14',
            'door-sheet-rows-11',
            async ({ nonce }) => await signed(nonce, 'door-sheet-rows-11', { azp: 'another-party-at-the-company' })
          );
          await refused(
            '198.20.61.15',
            'door-sheet-rows-12',
            async ({ nonce }) => await signed(nonce, 'door-sheet-rows-12')
          );
          google.sheet = ofGoogle;
          await refused(
            '198.20.61.16',
            'door-sheet-rows-13',
            async ({ nonce }) => await signed(nonce, 'door-sheet-rows-13', { azp: appAt(google) })
          );

          // FIVE MINUTES, read at their edge with only the clock held still: a second before them
          // the answer is still taken, and a second past them it finds no try.
          const start = Date.now();
          jest.useFakeTimers({ now: start, doNotFake: TIMERS_LEFT_RUNNING });
          try {
            const known = (await sheetRows()).map((row) => row.id);
            const early = await beginSheet('198.20.61.17', google);
            const late = await beginSheet('198.20.61.18', google);
            const begunNow = (await sheetRows()).filter((made) => !known.includes(made.id));
            expect(begunNow.map((row) => row.expiresAt.valueOf())).toEqual([start + 300_000, start + 300_000]);
            jest.setSystemTime(start + 299_000);
            const inTime = await answerSheet(
              '198.20.61.17',
              early.jar,
              await signed(early.asked.nonce, 'door-sheet-rows-14')
            );
            expect(inTime.signedInAs).toBe(nora.email);
            jest.setSystemTime(start + 301_000);
            didNotFinish(
              await answerSheet('198.20.61.18', late.jar, await signed(late.asked.nonce, 'door-sheet-rows-15'))
            );
          } finally {
            jest.useRealTimers();
          }

          // A TRY THAT GOES TO THE COMPANY'S PAGE IS NOT FINISHED AS A SHEET'S. Its browser, which
          // holds both of its cookies, hands on a signed answer that repeats its nonce: no row is
          // taken or claimed, and the try is still its own browser's to finish, in its own way.
          const paged = await begin('198.20.61.19', google);
          const back = await carryBack(
            '198.20.61.19',
            google,
            await google.sendsBack(paged.address, claims('door-sheet-rows-16')),
            paged.jar
          );
          const asReturned = await triesAsTheyStand();
          const sheetsThen = await sheetsAsTheyStand();
          const asASheets = await signed(
            new URL(paged.address).searchParams.get('nonce') as string,
            'door-sheet-rows-16'
          );
          didNotFinish(await answerSheet('198.20.61.19', { ...paged.jar }, asASheets));
          expect(await triesAsTheyStand()).toEqual(asReturned);
          expect(await sheetsAsTheyStand()).toEqual(sheetsThen);
          expect((await finish('198.20.61.19', paged.jar)).signedInAs).toBe(nora.email);

          // A TRY THROUGH A SHEET IS NOT FINISHED AS ONE THAT WENT TO THE COMPANY'S PAGE, nor as what
          // was kept for one log-in. Its token, presented as either of such a try's two cookies, as
          // both, and as the cookie of what was kept, claims nothing and leaves the try open for its
          // own answer.
          const [tryCookie, answerCookie] = [setBy(paged.begun)[0].name, setBy(back)[0].name];
          const bySheet = await beginSheet('198.20.61.20', google);
          const token = bySheet.jar[tryCookie];
          const open = await sheetsAsTheyStand();
          const presentedAs = [
            { [tryCookie]: token },
            { [answerCookie]: token },
            { [tryCookie]: token, [answerCookie]: token },
          ];
          for (const cookies of presentedAs) {
            didNotFinish(await finish('198.20.61.20', { ...cookies }));
            didNotFinish(await makeAccount('198.20.61.20', { ...cookies, [KeptForLogIn.COOKIE]: token }));
          }
          expect(await sheetsAsTheyStand()).toEqual(open);
          const itsOwn = await answerSheet(
            '198.20.61.20',
            bySheet.jar,
            await signed(bySheet.asked.nonce, 'door-sheet-rows-17')
          );
          expect(itsOwn.signedInAs).toBe(nora.email);

          // A BROWSER THAT IS ALREADY SIGNED IN when its sheet answers stays the person it was:
          // nothing is decided or written for the account the answer would have reached.
          const omar = await account('door-sheet-rows-omar@field.example');
          const waiting = await beginSheet('198.20.61.21', google);
          const waitingsAnswer = await signed(waiting.asked.nonce, 'door-sheet-rows-18');
          const ties = await tiesAsTheyStand();
          testEnv.actAs(omar);
          const signedIn = await answerSheet('198.20.61.21', waiting.jar, waitingsAnswer).finally(() =>
            nobodySignedIn()
          );
          expect(signedIn.sent).toEqual({});
          noSession(signedIn);
          expect(await tiesAsTheyStand()).toEqual(ties);

          // THE SHEET IS NO LONGER HANDED WHEN ITS ANSWER ARRIVES. For this company alone, while
          // another still has one: the body is a path that does not exist, and the try is spent.
          const orphan = await beginSheet('198.20.61.22', google);
          const orphansAnswer = await signed(orphan.asked.nonce, 'door-sheet-rows-19');
          const orphansCookies = { ...orphan.jar };
          google.sheet = undefined;
          notThere(await answerSheet('198.20.61.22', orphan.jar, orphansAnswer));
          google.sheet = ofGoogle;
          didNotFinish(await answerSheet('198.20.61.22', orphansCookies, orphansAnswer));
          // For every company: the body is a path that does not exist with nothing claimed, so the
          // try still takes its answer once a sheet is handed again.
          const left = await beginSheet('198.20.61.23', google);
          const leftsAnswer = await signed(left.asked.nonce, 'door-sheet-rows-20');
          const leftsCookies = { ...left.jar };
          const applesSheet = apple.sheet;
          google.sheet = undefined;
          apple.sheet = undefined;
          notThere(await answerSheet('198.20.61.23', left.jar, leftsAnswer));
          google.sheet = ofGoogle;
          apple.sheet = applesSheet;
          expect((await answerSheet('198.20.61.23', leftsCookies, leftsAnswer)).signedInAs).toBe(nora.email);

          // THE CLIENT'S WINDOW: after forty-nine tries that are not successes the start is the
          // fiftieth, and the answer is told to wait in the log-in's own words, with its cookie
          // cleared and its try left as it was; the next start is told the same, and writes nothing.
          const client = () => '198.20.61.24';
          expect(await errors(49, client, () => '', '')).toEqual(Array(49).fill(BLANK));
          const fiftieth = await beginSheet(client(), google);
          expect(Object.keys(fiftieth.begun.sent)).toEqual(['sheet']);
          const fiftiethsAnswer = await signed(fiftieth.asked.nonce, 'door-sheet-rows-21');
          const counted = await sheetsAsTheyStand();
          const toldToWait = await answerSheet(client(), fiftieth.jar, fiftiethsAnswer);
          expect(toldToWait.sent).toEqual({ error: THROTTLED });
          noSession(toldToWait);
          expect(fiftieth.jar).toEqual({});
          const next = await beginSheet(client(), google);
          expect(next.begun.sent).toEqual({ error: THROTTLED });
          expect(next.begun.cookies).toEqual([]);
          expect(await sheetsAsTheyStand()).toEqual(counted);
        }
      );

      // A START THAT NAMES AN ACT BEGINS NO TRY THROUGH A SHEET, also for a company that has one: a
      // sign-in that is to confirm an act goes to the company's own page, and one that is not begun
      // is answered as it always is.
      await whereAppleConfirmsADeletion(async () => {
        apple.sheet = { audiences: [appAt(apple)] };
        try {
          const pia = await createAccount('door-sheet-rows-pia@field.example');
          await tieTo(pia, apple, 'door-sheet-rows-pia-1');
          const sheets = await sheetsAsTheyStand();
          testEnv.actAs(pia);
          const toConfirm = await beginToConfirm('198.20.61.25', apple, { sheet: true });
          expect(Object.keys(toConfirm.begun.sent)).toEqual(['address']);
          nobodySignedIn();
          const byNobody = await beginToConfirm('198.20.61.25', apple, { sheet: true });
          expect(byNobody.begun.sent).toEqual({ ending: 'did-not-finish' });
          expect(await sheetsAsTheyStand()).toEqual(sheets);
        } finally {
          apple.sheet = undefined;
        }
      });
    });

    /** The one address a try returns to the product's own app by, at this site's declared origin, before its one member. */
    const APP_RETURN = `${PlayedSignInCompany.SITE}${routes.providerAppReturn.path}`;
    /**
     * Run with the product saying that its pages also run inside an app of its own. `said` is what
     * it says of that app: its scheme, where it hands one. What it said is taken back after.
     */
    const whereTheAppIsHanded = async (said: { scheme?: unknown }, run: () => Promise<void>) => {
      PlayedSignInCompany.appReturn = said;
      try {
        await run();
      } finally {
        PlayedSignInCompany.appReturn = undefined;
      }
    };
    /**
     * The start of a try that returns to the app: the tap of a company's button on a page that runs
     * inside the product's own app. `says` is what the body says beside its three members.
     */
    const beginInTheApp = async (
      ip: string,
      company: PlayedSignInCompany,
      landing: unknown = LOG_IN,
      says: Record<string, unknown> = {}
    ) => {
      const jar: CookieJar = {};
      const body = { provider: company.provider, landing, app: true, ...says };
      const begun = await post(ip, body, jar, {}, providerSignIn);
      return { jar, begun, address: begun.sent?.address as string };
    };
    /**
     * The company's answer for `claims` carried back by the window the app opened, which holds no
     * cookie of the page's: what the callback answered, the window's cookies after it, the address
     * the window was sent to, and the value of that address's one member, if it carries one.
     */
    const backInTheWindow = async (
      ip: string,
      company: PlayedSignInCompany,
      address: string,
      claims: Record<string, unknown>,
      beside: Record<string, unknown> = {}
    ) => {
      const windowsJar: CookieJar = {};
      const answer = { ...(await company.sendsBack(address, claims)), ...beside };
      const back = await carryBack(ip, company, answer, windowsJar);
      const sentTo = back.headers.location;
      const value = new URL(sentTo, PlayedSignInCompany.SITE).searchParams.get(PROVIDER_APP_RETURN_MEMBER);
      return { back, windowsJar, sentTo, value: value as string };
    };
    /**
     * The finish of a try that returns to the app: what the page posts once the app has handed it
     * the value from the window's own result. `beside` is what the body says beside that value.
     */
    const finishInTheApp = async (ip: string, jar: CookieJar, handed: unknown, beside: Record<string, unknown> = {}) =>
      await post(ip, { handed, ...beside }, jar, {}, providerSignIn);
    /** The rows of tries whose row says that the try returns to an app, among the ones `known` does not name. */
    const newTries = async (known: string[]) => (await tryRows()).filter((made) => !known.includes(made.id));

    it('a person who taps a company’s button on a page that runs inside the product’s own app, which opens the company’s address in a window of the device’s own, comes back signed in: the start is told by one member read as a plain yes, and its row holds that the try returns to an app; the callback sets no cookie in the window and sends it to one address, this site’s declared origin with the door’s own path and the try’s second value as its one member, and nothing else; a browser that loads that address is answered one fixed thing, whatever it carries and whatever is on, with nothing read, written or counted; the try is finished only by the page that holds the try’s own cookie together with the value the window was handed, once; and a person with no account is asked first there as on any page, with what is kept set by that finish', async () => {
      await whereTheAppIsHanded({}, async () => {
        const nora = await account('door-app-nora@field.example');
        const claims = (sub: string) => google.person(sub, { email: nora.email, proven: true });
        const known = (await tryRows()).map((row) => row.id);

        // THE START answers the company's address, as every start does, and sets the try's one
        // cookie. Its row holds that the try returns to an app.
        const { jar, begun, address } = await beginInTheApp('198.20.70.1', google);
        expect(Object.keys(begun.sent)).toEqual(['address']);
        const asked = new URL(address);
        expect(`${asked.origin}${asked.pathname}`).toBe(google.addresses.authorization);
        expect(asked.searchParams.get('redirect_uri')).toBe(
          `${PlayedSignInCompany.SITE}${routes.providerCallback.path}`
        );
        expect(begun.cookies.map((cookie) => cookie.act)).toEqual(['set']);
        const [row, ...others] = await newTries(known);
        expect(others).toEqual([]);
        expect(row.kind).toBe('provider_sign_in');
        expect(row.payload).toMatchObject({ provider: 'google', landing: LOG_IN, returnsToApp: true });
        // Anything but a plain yes asks for no return to an app: the row says nothing of one.
        for (const said of ['true', 1, { yes: true }, undefined]) {
          const before = (await tryRows()).map((made) => made.id);
          await beginInTheApp('198.20.70.2', google, LOG_IN, { app: said });
          const [made] = await newTries(before);
          expect([said, 'returnsToApp' in (made.payload as object)]).toEqual([said, false]);
        }

        // THE CALLBACK, in the window: no cookie is set there, and the window is sent to the one
        // address, which carries the try's second value as its one member and nothing else.
        const { back, windowsJar, sentTo, value } = await backInTheWindow(
          '198.20.70.1',
          google,
          address,
          claims('door-app-person-1')
        );
        expect(value).toMatch(/^[0-9a-f]{64}$/);
        sentOn(back, `${APP_RETURN}?${PROVIDER_APP_RETURN_MEMBER}=${value}`);
        expect(back.cookies).toEqual([]);
        expect(windowsJar).toEqual({});
        const answered = await getDbAsSystem().get(tables.AuthChallenge, { id: row.id });
        expect(answered.kind).toBe('provider_sign_in_answered');
        expect(answered.tokenHash).toBe(digestOf(value));
        expect(answered.payload).toMatchObject({ landing: LOG_IN, returnsToApp: true });

        // THE DOOR'S OWN ADDRESS, loaded as a page by a browser: one fixed answer, whatever the
        // address and the browser carry, and whatever is on. No row is touched, no cookie is set
        // or cleared, and nothing is counted: sixty loads leave the client its tries.
        const fixed = { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', location: LOG_IN };
        const rowsThen = await triesAsTheyStand();
        const loaded = async (query: Record<string, unknown>, cookies: CookieJar = {}) => {
          const answer = await post('198.20.70.3', undefined, cookies, {}, providerAppReturn, query);
          expect([answer.status, answer.sent, answer.headers]).toEqual([303, undefined, fixed]);
          expect(answer.cookies).toEqual([]);
          noSession(answer);
        };
        await loaded({ [PROVIDER_APP_RETURN_MEMBER]: value });
        await loaded({});
        await loaded(
          { [PROVIDER_APP_RETURN_MEMBER]: 'not-a-value', landing: '/elsewhere', provider: 'google' },
          { ...jar }
        );
        PlayedSignInCompany.appReturn = undefined;
        await loaded({ [PROVIDER_APP_RETURN_MEMBER]: value });
        turnCompaniesOff();
        try {
          await loaded({ [PROVIDER_APP_RETURN_MEMBER]: value });
        } finally {
          turnCompaniesOn();
          PlayedSignInCompany.appReturn = {};
        }
        for (let load = 0; load < 60; load++) {
          await loaded({ [PROVIDER_APP_RETURN_MEMBER]: value });
        }
        expect(await triesAsTheyStand()).toEqual(rowsThen);
        expect(Object.keys((await begin('198.20.70.3', google)).begun.sent)).toEqual(['address']);

        // THE FINISH, by the page that holds the try's cookie, with the value the window was handed
        // in its body: the person is signed in, and both of a try's cookies go with the finish.
        const held = { ...jar };
        const finished = await finishInTheApp('198.20.70.1', jar, value);
        expect(finished.sent).toEqual({});
        expect(finished.signedInAs).toBe(nora.email);
        expect(finished.saved).toHaveLength(1);
        expect(finished.cookies.map((cookie) => cookie.act)).toEqual(['clear', 'clear']);
        expect(jar).toEqual({});
        // Once: the same cookie and the same value again open nothing.
        const again = await finishInTheApp('198.20.70.1', held, value);
        expect(again.sent).toEqual({ ending: 'did-not-finish' });
        noSession(again);

        // The value alone, from a browser that holds no cookie of the try, opens nothing, and the
        // try is spent: the page that began it then finishes nothing with the same value.
        const alone = await beginInTheApp('198.20.70.4', google);
        const itsWindow = await backInTheWindow('198.20.70.4', google, alone.address, claims('door-app-person-2'));
        const byTheValueAlone = await finishInTheApp('198.20.70.5', {}, itsWindow.value);
        expect(byTheValueAlone.sent).toEqual({ ending: 'did-not-finish' });
        noSession(byTheValueAlone);
        const afterIt = await finishInTheApp('198.20.70.4', alone.jar, itsWindow.value);
        expect(afterIt.sent).toEqual({ ending: 'did-not-finish' });
        noSession(afterIt);

        // A PERSON WITH NO ACCOUNT, on a try begun on the log-in page: the finish inside the app is
        // told that an account may be made, as a finish on that page is, and what is kept for it is
        // set by that finish's own answer, in the page's own browser. The third body then makes it.
        const email = 'door-app-new@field.example';
        const fresh = await beginInTheApp('198.20.70.6', google);
        const freshWindow = await backInTheWindow(
          '198.20.70.6',
          google,
          fresh.address,
          google.person('door-app-person-3', { email, proven: true })
        );
        expect(freshWindow.back.cookies).toEqual([]);
        const askedFirst = await finishInTheApp('198.20.70.6', fresh.jar, freshWindow.value);
        expect(askedFirst.sent).toEqual({ ending: 'can-create-account', provider: 'google', sharedEmail: email });
        noSession(askedFirst);
        expect(
          setBy(askedFirst)
            .map((cookie) => cookie.options.path)
            .sort()
        ).toEqual([routes.login.path, routes.passkeyLogin.path, routes.providerSignIn.path].sort());
        await mailsDuring(async () => {
          const created = await makeAccount('198.20.70.6', fresh.jar);
          expect(created.sent).toEqual({});
          expect(created.signedInAs).toBe(email);
        });
      });
    });

    it('a try that returns to the product’s own app and a try that returns to its page are told apart by the row alone, and neither is finished in the other’s way: the value the window was handed opens nothing with another try’s cookie or past the try’s ten minutes, and such a finish has spent the try; a row that returns to its page is never finished by a value in the body, nor a row that returns to an app by its value in a cookie, and each such finish has spent the try; and a finish that carries a value in its body presents that value alone, whatever cookie rides beside it; and an answer that comes after a try that returns to the app lapsed sends the window to the log-in page with the plain mark, with nothing read', async () => {
      await whereTheAppIsHanded({}, async () => {
        const nora = await account('door-app-roads@field.example');
        const claims = (sub: string) => google.person(sub, { email: nora.email, proven: true });
        const didNotFinish = (answered: Attempt) => {
          expect(answered.sent).toEqual({ ending: 'did-not-finish' });
          noSession(answered);
        };
        /** A try that returns to the app, as far as the window's return: the page's cookies, and the value the window was handed. */
        const returnedToTheApp = async (ip: string, sub: string) => {
          const { jar, begun, address } = await beginInTheApp(ip, google);
          const { value } = await backInTheWindow(ip, google, address, claims(sub));
          return { jar, begun, value };
        };

        // WITH ANOTHER TRY'S COOKIE: nothing opens, and the try the value named is spent. The try
        // whose cookie was presented is left as it was, and is finished by its own value.
        const first = await returnedToTheApp('198.20.71.1', 'door-app-roads-1');
        const second = await beginInTheApp('198.20.71.2', google);
        didNotFinish(await finishInTheApp('198.20.71.2', { ...second.jar }, first.value));
        didNotFinish(await finishInTheApp('198.20.71.1', first.jar, first.value));
        const secondsWindow = await backInTheWindow('198.20.71.2', google, second.address, claims('door-app-roads-2'));
        expect((await finishInTheApp('198.20.71.2', second.jar, secondsWindow.value)).signedInAs).toBe(nora.email);

        // PAST THE TRY'S TEN MINUTES, read at their edge with only the clock held still: a second
        // before them the value still finishes its try, and a second past them it opens nothing.
        const start = Date.now();
        jest.useFakeTimers({ now: start, doNotFake: TIMERS_LEFT_RUNNING });
        try {
          const early = await returnedToTheApp('198.20.71.3', 'door-app-roads-3');
          const late = await returnedToTheApp('198.20.71.4', 'door-app-roads-4');
          jest.setSystemTime(start + 599_000);
          expect((await finishInTheApp('198.20.71.3', early.jar, early.value)).signedInAs).toBe(nora.email);
          jest.setSystemTime(start + 601_000);
          didNotFinish(await finishInTheApp('198.20.71.4', late.jar, late.value));

          // A try that returns to the app and lapsed with no answer taken is not read: its answer,
          // carried back a second past the try's time by the window the app opened, sends that
          // window to the log-in page with the plain mark and no cookie, and the row stands as it
          // stood, with its time.
          const known = (await tryRows()).map((row) => row.id);
          const lapsing = await beginInTheApp('198.20.71.8', google);
          const [row, ...others] = await newTries(known);
          expect(others).toEqual([]);
          expect(row.payload).toMatchObject({ returnsToApp: true });
          jest.setSystemTime(row.expiresAt.valueOf() + 1_000);
          const lapsedBack = await carryBack(
            '198.20.71.8',
            google,
            await google.sendsBack(lapsing.address, claims('door-app-roads-8')),
            {}
          );
          sentOn(lapsedBack, RETURNED);
          expect(lapsedBack.cookies).toEqual([]);
          expect(await newTries(known)).toEqual([row]);
        } finally {
          jest.useRealTimers();
        }

        // A ROW THAT RETURNS TO ITS PAGE IS NEVER FINISHED BY A VALUE IN THE BODY: its own browser,
        // which holds both of its cookies, posts its second value in the body. Nothing opens, and
        // the try is spent: its two cookies then finish nothing.
        const paged = await returned('198.20.71.5', google, claims('door-app-roads-5'));
        const [tryCookie, answerCookie] = [setBy(paged.begun)[0].name, setBy(paged.back)[0].name];
        const pagedCookies = { ...paged.jar };
        didNotFinish(await finishInTheApp('198.20.71.5', paged.jar, pagedCookies[answerCookie]));
        didNotFinish(await finish('198.20.71.5', pagedCookies));

        // A ROW THAT RETURNS TO AN APP IS NEVER FINISHED BY ITS VALUE IN A COOKIE: a browser that
        // holds the try's cookie sets the value beside it as the cookie a page's try comes back
        // with, and posts the empty body. Nothing opens, and the try is spent.
        const inTheApp = await returnedToTheApp('198.20.71.6', 'door-app-roads-6');
        const asCookies = { ...inTheApp.jar, [answerCookie]: inTheApp.value };
        expect(Object.keys(asCookies).sort()).toEqual([tryCookie, answerCookie].sort());
        didNotFinish(await finish('198.20.71.6', asCookies));
        didNotFinish(await finishInTheApp('198.20.71.6', inTheApp.jar, inTheApp.value));

        // ONE VALUE IS PRESENTED: a finish whose body carries a value presents that value alone.
        // With a value that names no try in its body, the two cookies of a page's try that ride
        // beside it claim nothing, and that try is left for its own browser to finish.
        const left = await returned('198.20.71.7', google, claims('door-app-roads-7'));
        const asItStood = await triesAsTheyStand();
        for (const inTheBody of ['e'.repeat(64), 'not-a-value', '', null, 7, [left.jar[answerCookie]]]) {
          didNotFinish(await finishInTheApp('198.20.71.7', { ...left.jar }, inTheBody));
        }
        expect(await triesAsTheyStand()).toEqual(asItStood);
        expect((await finish('198.20.71.7', left.jar)).signedInAs).toBe(nora.email);
      });
    });

    it('which address a try returns to the product’s own app by is the product’s own answer, and never anything of a request: where the product hands no scheme the window is sent to this site’s declared origin, whatever the start’s body and the answer’s address say; where it hands its app’s scheme the window is sent under that scheme, with the door’s own path and the one member after it, to the letter; and a scheme in any other shape is not taken', async () => {
      const nora = await account('door-app-address@field.example');
      const claims = (sub: string) => google.person(sub, { email: nora.email, proven: true });
      /** What a request says of a return, under every name one might be read by: none of it is. */
      const ofARequest = {
        scheme: 'elsewhere.example',
        appReturn: { scheme: 'elsewhere.example' },
        returnScheme: 'elsewhere.example',
        form: 'scheme',
        returnTo: 'elsewhere.example://user/provider-app-return',
        address: 'https://elsewhere.example/user/provider-app-return',
        siteAddress: 'https://elsewhere.example',
      };

      // NO SCHEME HANDED: this site's declared origin, whatever a request says.
      await whereTheAppIsHanded({}, async () => {
        const { jar, address } = await beginInTheApp('198.20.72.1', google, LOG_IN, ofARequest);
        const { back, value } = await backInTheWindow(
          '198.20.72.1',
          google,
          address,
          claims('door-app-address-1'),
          ofARequest
        );
        sentOn(back, `${APP_RETURN}?${PROVIDER_APP_RETURN_MEMBER}=${value}`);
        expect((await finishInTheApp('198.20.72.1', jar, value, ofARequest)).signedInAs).toBe(nora.email);
      });

      // ITS APP'S SCHEME HANDED: that scheme, the door's path without its first slash, and the member.
      await whereTheAppIsHanded({ scheme: 'app.example' }, async () => {
        const { jar, address } = await beginInTheApp('198.20.72.2', google);
        const { back, value } = await backInTheWindow('198.20.72.2', google, address, claims('door-app-address-2'));
        expect(value).toMatch(/^[0-9a-f]{64}$/);
        sentOn(back, `app.example://user/provider-app-return?return_token=${value}`);
        expect(back.cookies).toEqual([]);
        expect((await finishInTheApp('198.20.72.2', jar, value)).signedInAs).toBe(nora.email);
      });

      // A SCHEME IN ANY OTHER SHAPE IS NOT TAKEN: the window is sent to this site's declared origin.
      const notASchemesShape = ['', 'not a scheme', '1app', 'app://', 'app:', 'app/..', 7, ['app.example'], null];
      for (const scheme of notASchemesShape) {
        await whereTheAppIsHanded({ scheme }, async () => {
          const { address } = await beginInTheApp('198.20.72.3', google);
          const { back, value } = await backInTheWindow('198.20.72.3', google, address, claims('door-app-address-3'));
          expect([scheme, back.headers.location]).toEqual([
            scheme,
            `${APP_RETURN}?${PROVIDER_APP_RETURN_MEMBER}=${value}`,
          ]);
        });
      }
    });

    it('where the product hands no return to an app, a start that asks for one and a finish that carries a value in its body are each answered as a path that does not exist, behind the door’s own questions, with one line and nothing begun or claimed, whatever the body says of a return; and a try that was begun before the product stopped handing one sends its window to the log-in page with no mark and no cookie', async () => {
      const nora = await account('door-app-not-handed@field.example');
      const claims = (sub: string) => google.person(sub, { email: nora.email, proven: true });
      const notThere = (answered: Attempt) => {
        expect(answered.status).toBe(404);
        expect(answered.sent).toBeUndefined();
        noSession(answered);
      };

      // THE START: nothing is begun, whatever the body names. One line.
      const tries = await triesAsTheyStand();
      const notBegun = await linesDuring(
        async () => await beginInTheApp('198.20.73.1', google, LOG_IN, { scheme: 'app.example', appReturn: {} })
      );
      notThere(notBegun.answered.begun);
      expect(notBegun.answered.begun.cookies).toEqual([]);
      expect(notBegun.others.filter((line) => line.includes('Sign-in refused'))).toHaveLength(1);
      expect(await triesAsTheyStand()).toEqual(tries);
      // The start's own questions are asked first: a browser that is already signed in is answered
      // the door's own empty answer, and a company that is not on its own refusal.
      testEnv.actAs(nora);
      try {
        expect((await beginInTheApp('198.20.73.2', google)).begun.sent).toEqual({});
      } finally {
        nobodySignedIn();
      }
      const notOn = (await beginInTheApp('198.20.73.2', apple)).begun;
      expect([notOn.status, notOn.sent]).toEqual([200, { error: expect.any(String) }]);

      // THE FINISH: a value in the body is a road that does not exist. Nothing is claimed, so a
      // page's try whose two cookies rode that request is still its own browser's to finish.
      const paged = await returned('198.20.73.3', google, claims('door-app-not-handed-1'));
      const answerCookie = setBy(paged.back)[0].name;
      const asReturned = await triesAsTheyStand();
      const notFinished = await linesDuring(
        async () => await finishInTheApp('198.20.73.3', { ...paged.jar }, paged.jar[answerCookie])
      );
      notThere(notFinished.answered);
      expect(notFinished.others.filter((line) => line.includes('Sign-in refused'))).toHaveLength(1);
      expect(await triesAsTheyStand()).toEqual(asReturned);
      expect((await finish('198.20.73.3', paged.jar)).signedInAs).toBe(nora.email);

      // A TRY BEGUN WHILE A RETURN WAS HANDED, whose answer arrives once it no longer is: the
      // window is sent to the log-in page with no mark, no cookie is set, and no value leaves.
      let begunBefore!: Awaited<ReturnType<typeof beginInTheApp>>;
      await whereTheAppIsHanded({}, async () => {
        begunBefore = await beginInTheApp('198.20.73.4', google);
      });
      const late = await backInTheWindow('198.20.73.4', google, begunBefore.address, claims('door-app-not-handed-2'));
      sentOn(late.back, LOG_IN);
      expect(late.back.cookies).toEqual([]);
      expect(late.windowsJar).toEqual({});
    });

    it('a try that is to confirm an act returns to the product’s own app by the same road: begun by the signed-in person with the same one member, its row holds the act, the session and that it returns to an app; the window is sent to the app’s one address with no cookie; and the finish, with the value in its body, hands the confirmation only to the account that began the try, signed in, and never by the value in a cookie', async () => {
      await whereAppleConfirmsADeletion(async () => {
        PlayedSignInCompany.appReturn = {};
        try {
          const nora = await createAccount('door-app-confirm-nora@field.example');
          const omar = await account('door-app-confirm-omar@field.example');
          const sub = 'door-app-confirm-person-1';
          await tieTo(nora, apple, sub);
          /** The name of the cookie a try that returns to its page comes back with. */
          const answerCookie = setBy(
            (await returned('198.20.74.5', google, google.person('door-app-confirm-2'))).back
          )[0].name;
          /**
           * A try that is to confirm the deletion of nora's account, begun inside the app, as far
           * as the window's return: begun by nora, signed in, and Apple's answer carried back by
           * the window, which sends no session and holds no cookie. Nora is signed in again after.
           */
          const returnedInTheApp = async (ip: string) => {
            const known = (await tryRows()).map((made) => made.id);
            testEnv.actAs(nora);
            const { jar, begun, address } = await beginToConfirm(ip, apple, { app: true });
            const [row] = await newTries(known);
            nobodySignedIn();
            const windowsJar: CookieJar = {};
            const back = await byForm(ip, await apple.sendsBack(address, apple.person(sub)), windowsJar);
            testEnv.actAs(nora);
            const sentTo = new URL(back.headers.location, PlayedSignInCompany.SITE);
            const value = sentTo.searchParams.get(PROVIDER_APP_RETURN_MEMBER) as string;
            return { jar, begun, row, back, windowsJar, value };
          };

          // The start and the callback: the row holds the act, the session and that it returns to
          // an app, and the window is sent to the app's one address with no cookie.
          const first = await returnedInTheApp('198.20.74.1');
          expect(Object.keys(first.begun.sent)).toEqual(['address']);
          expect(first.row.userId).toBe(nora.id);
          expect(first.row.payload).toMatchObject({
            provider: 'apple',
            landing: ACT_PAGE,
            act: 'delete',
            session: digestOf('test-session'),
            returnsToApp: true,
          });
          sentOn(first.back, `${APP_RETURN}?${PROVIDER_APP_RETURN_MEMBER}=${first.value}`);
          expect(first.back.cookies).toEqual([]);
          expect(first.windowsJar).toEqual({});

          // The finish hands the confirmation to the account that began the try, signed in: one
          // value with the company's key, no session opened and no cookie set.
          const finished = await finishInTheApp('198.20.74.1', first.jar, first.value);
          confirmationOf(finished);
          noSession(finished);
          expect(setBy(finished)).toEqual([]);

          // With nobody signed in, and as another account: nothing is handed, and the try is spent.
          const byNobody = await returnedInTheApp('198.20.74.2');
          nobodySignedIn();
          expect((await finishInTheApp('198.20.74.2', byNobody.jar, byNobody.value)).sent).toEqual({
            ending: 'did-not-finish',
            provider: 'apple',
          });
          const byAnother = await returnedInTheApp('198.20.74.3');
          testEnv.actAs(omar);
          expect((await finishInTheApp('198.20.74.3', byAnother.jar, byAnother.value)).sent).toEqual({
            ending: 'did-not-finish',
            provider: 'apple',
          });

          // By the value in a cookie, as a try that returns to its page is finished: nothing.
          const byCookies = await returnedInTheApp('198.20.74.4');
          const asCookies = { ...byCookies.jar, [answerCookie]: byCookies.value };
          expect((await finish('198.20.74.4', asCookies)).sent).toEqual({ ending: 'did-not-finish' });

          // Where the product hands no return to an app, such a start begins nothing.
          PlayedSignInCompany.appReturn = undefined;
          const notHanded = (await beginToConfirm('198.20.74.6', apple, { app: true })).begun;
          expect([notHanded.status, notHanded.sent, notHanded.cookies]).toEqual([404, undefined, []]);
        } finally {
          PlayedSignInCompany.appReturn = undefined;
        }
      });
    });
  });
});
