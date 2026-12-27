import http from 'http';
import { AddressInfo } from 'net';
import expressSession from 'express-session';
import moment from 'moment';
import passport from 'passport';

/**
 * The session store (`DbSessionStore`) over the Spanner emulator, behind the session machinery a browser
 * meets: express-session 1.17.1 with the server library's options (@proteinjs/server configureSession),
 * real passport, and the library's own sign-up route. Outcomes only: which sessions have a row, and who
 * the next request of a cookie is.
 *
 * A session's row is written once: a session that is ended while one of its requests is at work stays
 * ended, and so does one that is ended before the request that made it has sent its answer; a first
 * write that is aborted is made again by the same save; and a session whose row cannot be written as it
 * is made is ended in that request.
 *
 * The email transport is stubbed at the module boundary (the SignupRoute.test.ts pattern); the db is real.
 */

const sendEmail = jest.fn();

jest.mock('@proteinjs/email-server', () => ({
  EmailSender: jest.fn().mockImplementation(() => ({ sendEmail })),
  getDefaultInviteEmailConfigFactory: () => ({
    getConfig: () => ({ getEmailContent: () => ({ text: 'invite', html: '<p>invite</p>' }) }),
  }),
  getDefaultSignupConfirmationEmailConfigFactory: () => ({
    getConfig: () => ({
      getNewUserEmailContent: () => ({ text: 'welcome', html: '<p>welcome</p>' }),
      getExistingUserEmailContent: () => ({ text: 'exists', html: '<p>exists</p>' }),
    }),
  }),
}));

import { Db, getDbAsSystem } from '@proteinjs/db';
import { SourceRepository } from '@proteinjs/reflection';
import { Session } from '@proteinjs/server-api';
import { routes, tables } from '@proteinjs/user';
import { DbSessionStore } from '../src/authentication/DbSessionStore';
import { login } from '../src/routes/login';
import { signup } from '../src/routes/signup';
import { AccountDeletion } from '../src/services/AccountDeletion';
import { productAsksForConfirmation } from './emailConfirmationHarness';
import { UserServerTestEnvironment } from './UserServerTestEnvironment';

const testEnv = new UserServerTestEnvironment();

/**
 * The session store's two contracts with the row, against the emulator — outcomes only (what `get`
 * hands express-session, and the rows as the store leaves them):
 *
 * - `get` honors a row's expiry at the READ: express-session never checks the cookie's expiry when
 *   it loads a session (only its own MemoryStore does), so a cookie a non-browser client replayed
 *   after the idle window kept working for up to twelve hours — until the sweep's next pass deleted
 *   the row. A row whose `expires` has passed now resolves to no session before the sweep runs; a
 *   live row resolves as before; the sweep stays the row's undertaker (the expired row is still
 *   there after the refusal). The store is the one reader of a row's stored form: a row whose data
 *   it cannot read fails the read.
 *
 * - the store is the ONE writer of `userEmail`, and the column's form is decided there: the account
 *   row's, lowercased, whatever case the blob's `passport.user` carries — on the insert (`set`) and
 *   on every later touch alike. The column is the key every by-account session end matches; a touch
 *   re-derives it from the blob, so a row an earlier release's login door bound as typed (brought
 *   over once by NormalizeSessionAddresses, the blob left as bound) would otherwise revert on the
 *   person's next request and outlive the next reset — and a row an earlier release's pod re-typed
 *   during the rollout heals on its next touch here. The blob itself stays as bound (it is
 *   passport's; the user cache lowercases on every read).
 */

const sessionBlob = (user: string) => JSON.stringify({ cookie: {}, passport: { user } });
/** A session as express-session hands the store one: a Cookie whose `expires` is a Date, the bound user. */
const boundSession = (user: string, expires: Date): Express.SessionData =>
  ({ cookie: { expires }, passport: { user } }) as unknown as Express.SessionData;

let store: DbSessionStore;

const read = (sessionId: string): Promise<Express.SessionData | null | undefined> =>
  new Promise((resolve, reject) =>
    store.get(sessionId, (error, session) => (error ? reject(error) : resolve(session)))
  );
const write = (op: 'set' | 'touch', sessionId: string, session: Express.SessionData): Promise<void> =>
  new Promise((resolve, reject) => store[op](sessionId, session, (error) => (error ? reject(error) : resolve())));

beforeAll(async () => {
  await testEnv.beforeAll();
  // The store's twelve-hour sweep timer is not the subject: faked so the suite's clock stays its own.
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  store = new DbSessionStore();
  jest.useRealTimers();
}, 120000);

afterAll(async () => {
  await testEnv.afterAll();
});

describe('DbSessionStore.get — a row past its expiry is no session', () => {
  beforeAll(async () => {
    const db = getDbAsSystem();
    await db.insert(tables.Session, {
      sessionId: 'live-session',
      session: sessionBlob('live@test.local'),
      expires: moment().add(1, 'day').toDate(),
      userEmail: 'live@test.local',
    });
    await db.insert(tables.Session, {
      sessionId: 'expired-session',
      session: sessionBlob('expired@test.local'),
      expires: moment().subtract(1, 'minute').toDate(),
      userEmail: 'expired@test.local',
    });
  });

  it('a live row resolves to its session', async () => {
    const session = await read('live-session');
    expect(session).toMatchObject({ passport: { user: 'live@test.local' } });
  });

  it('a row whose expiry has passed resolves to no session — before any sweep — and the row stays for the sweep', async () => {
    const session = await read('expired-session');
    expect(session ?? null).toBeNull();
    expect((await getDbAsSystem().query(tables.Session, { sessionId: 'expired-session' })).length).toBe(1);
  });

  it('an unknown id resolves to no session', async () => {
    expect((await read('never-minted')) ?? null).toBeNull();
  });

  it('a row whose stored data cannot be read fails the read: the callback is handed the failure, not a session and not "no session"', async () => {
    await getDbAsSystem().insert(tables.Session, {
      sessionId: 'unreadable-session',
      session: 'not a session',
      expires: moment().add(1, 'day').toDate(),
      userEmail: 'unreadable@test.local',
    });

    await expect(read('unreadable-session')).rejects.toThrow();
  });
});

describe(`DbSessionStore writes the address in the account row's form — the one writer of userEmail decides its case`, () => {
  const asTyped = 'Mixed.Case@Test.local';
  const account = asTyped.toLowerCase();

  it('set: a blob bound as typed lands as a row keyed by the lowercased address; the blob stays as bound', async () => {
    await write('set', 'typed-set', boundSession(asTyped, moment().add(1, 'day').toDate()));

    const row = await getDbAsSystem().get(tables.Session, { sessionId: 'typed-set' });
    expect(row.userEmail).toBe(account);
    expect(JSON.parse(row.session).passport.user).toBe(asTyped);
  });

  it(`touch: a row whose address is still as typed — what an earlier release's pod leaves when it touches a row during the rollout — is lowercased by the touch that rewrites it`, async () => {
    const db = getDbAsSystem();
    const seededExpiry = moment().add(1, 'hour').toDate();
    await db.insert(tables.Session, {
      sessionId: 'typed-touch',
      session: sessionBlob(asTyped),
      expires: seededExpiry,
      userEmail: asTyped,
    });

    // The person's next request, now on this release: express-session touches the row with the blob
    // it loaded — the address in it as the old door bound it. The store's first touch of an id is
    // never throttled.
    await write('touch', 'typed-touch', boundSession(asTyped, moment().add(1, 'day').toDate()));

    const row = await db.get(tables.Session, { sessionId: 'typed-touch' });
    // The touch did rewrite the row (its expiry moved a day out) — and moved the address to where the kills find it.
    expect(moment(row.expires).isAfter(moment(seededExpiry).add(1, 'minute'))).toBe(true);
    expect(row.userEmail).toBe(account);
  });

  it(`both rows are found by the account's address — what every by-account session end matches`, async () => {
    const found = (await getDbAsSystem().query(tables.Session, { userEmail: account })).map((row) => row.sessionId);
    expect(found.sort()).toEqual(['typed-set', 'typed-touch']);
    expect(await getDbAsSystem().query(tables.Session, { userEmail: asTyped })).toEqual([]);
  });
});

describe(`DbSessionStore's sweep — the sign-in step's lapsed challenges leave with the expired sessions`, () => {
  it('a lapsed challenge is removed; one still live stays', async () => {
    const db = getDbAsSystem();
    const challenge = (tokenHash: string, expiresAt: moment.Moment) => ({
      kind: 'webauthn_login' as const,
      tokenHash,
      userId: 'sweep-account',
      payload: {},
      expiresAt,
    });
    await db.insert(tables.AuthChallenge, challenge('a'.repeat(64), moment().subtract(1, 'minute')));
    await db.insert(tables.AuthChallenge, challenge('b'.repeat(64), moment().add(5, 'minutes')));

    await (store as unknown as { sweep(): Promise<void> }).sweep();

    const left = await db.query(tables.AuthChallenge, { userId: 'sweep-account' });
    expect(left.map((row) => row.tokenHash)).toEqual(['b'.repeat(64)]);
  });
});

type ObjectCache = { objectCache: Record<string, unknown[]> };
type Middleware = (req: unknown, res: unknown, next: (error?: unknown) => void) => void;
/** What a request was answered: the status, the body as sent, and the session cookie the answer set with its id. */
type Answer = { status?: number; body: string; cookie?: string; sid?: string };
/** A point a request is held at: the request waits there (`wait`); `arrived` once it does, `release` lets it go on. */
type Held = { arrived: Promise<void>; release: () => void; wait: () => Promise<void> };

const SESSION_COOKIE = 'app.sid.9877';
const AT_WORK = '/at-work';
const WHO_AM_I = '/whoami';

describe('the session store behind the real session machinery', () => {
  let server: http.Server;
  let port: number;
  let sweep: NodeJS.Timeout;
  /** Where the next request to `AT_WORK` waits before it answers. */
  let atWork: Held | undefined;
  /** Where the next sign-up waits, its route done and its session saved, before its answer is sent. */
  let beforeItsAnswer: Held | undefined;

  // The file's own hooks above start the test environment and end it: both groups of this file share it.
  beforeAll(async () => {
    (SourceRepository.get() as unknown as ObjectCache).objectCache[
      '@proteinjs/user-server/DefaultInviteConfigFactory'
    ] = [];
    Session.setData({ sessionId: 'test-session', user: 'guest', data: {} });
    const db = getDbAsSystem();
    await db.delete(tables.User, {});
    await db.delete(tables.Session, {});

    // The store starts its twelve-hourly sweep as it is made; the suite ends it, or jest could not exit.
    const timers = jest.spyOn(global, 'setInterval');
    const store = new DbSessionStore();
    sweep = timers.mock.results[0].value;
    timers.mockRestore();
    server = serverWithTheRealSessionStack(store);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    port = (server.address() as AddressInfo).port;
  }, 120000);

  afterAll(async () => {
    clearInterval(sweep);
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  afterEach(() => {
    atWork = undefined;
    beforeItsAnswer = undefined;
  });

  it('a session that is ended while one of its requests is at work stays ended: the end of that request writes no row for it, by a touch or by a save', async () => {
    for (const writes of [false, true]) {
      const address = `ended.at.work.${writes ? 'save' : 'touch'}@test.local`;
      const signedUp = await signUp(address, 'pw-at-work-1');
      expect(await sessionIdsOf(address)).toEqual([signedUp.sid]);

      // A request of that session is at work: the session is loaded, the answer not yet sent. No request of
      // this cookie comes before it: the store touches a session at most once in five minutes, and the touch
      // at this request's end must be that one.
      atWork = held();
      const answered = get(`${AT_WORK}${writes ? '?writes' : ''}`, signedUp.cookie);
      await atWork.arrived;
      // The account's sessions are ended, the way everything that ends them does it.
      await getDbAsSystem().delete(tables.Session, { userEmail: address });
      atWork.release();
      // The request held the session of that account while it was ended.
      expect(JSON.parse((await answered).body)).toEqual({ user: address });

      expect(await sessionIdsOf(address)).toEqual([]);
      expect(await whoIs(signedUp.cookie)).toBeNull();
    }
  });

  it('a session that is ended before the request that made it has sent its answer stays ended: the end of that request writes no row for it', async () => {
    const address = 'ended.before.its.answer@test.local';
    // The sign-up has made its session and saved it, and has not sent its answer.
    beforeItsAnswer = held();
    const answering = signUp(address, 'pw-before-answer-1');
    await beforeItsAnswer.arrived;
    const rowsBeforeTheAnswer = await sessionIdsOf(address);
    // The account's sessions are ended, the way everything that ends them does it.
    await getDbAsSystem().delete(tables.Session, { userEmail: address });
    beforeItsAnswer.release();
    const signedUp = await answering;

    expect(rowsBeforeTheAnswer).toEqual([signedUp.sid]);
    expect(await sessionIdsOf(address)).toEqual([]);
    expect(await whoIs(signedUp.cookie)).toBeNull();
  });

  it("a first write of a session's row that is aborted is made again by the same save: the row stands before the answer is sent, and the sign-up ends signed in", async () => {
    const address = 'first.write.aborted@test.local';
    const write = theFirstSessionWriteFails(
      Object.assign(new Error('10 ABORTED: the transaction was aborted'), { code: 10 })
    );

    // The sign-up's route is done and its answer is not sent: what its own save has left is read there.
    beforeItsAnswer = held();
    let rowsBeforeTheAnswer: string[];
    let signedUp: Answer;
    try {
      const answering = signUp(address, 'pw-first-write-1');
      await beforeItsAnswer.arrived;
      rowsBeforeTheAnswer = await sessionIdsOf(address);
      beforeItsAnswer.release();
      signedUp = await answering;
    } finally {
      write.restore();
    }

    expect(write.failed()).toBe(true);
    expect([signedUp.status, signedUp.body]).toEqual([200, '{}']);
    expect(rowsBeforeTheAnswer).toEqual([signedUp.sid]);
    expect(await sessionIdsOf(address)).toEqual([signedUp.sid]);
    expect(await whoIs(signedUp.cookie)).toBe(address);
  });

  it('a session whose row cannot be written as it is made is ended in that request: the sign-up fails and leaves no session', async () => {
    const address = 'first.write.fails@test.local';
    const write = theFirstSessionWriteFails(new Error('the session table is away'));

    let refused: Answer;
    try {
      refused = await signUp(address, 'pw-first-write-2');
    } finally {
      write.restore();
    }

    expect(write.failed()).toBe(true);
    expect(refused.status).toBe(500);
    expect(await sessionIdsOf(address)).toEqual([]);
    expect(await whoIs(refused.cookie)).toBeNull();
  });

  /**
   * A session made on a password stands only while the account holds that password (`PasswordSession`),
   * in each order of a sign-up that starts a waiting account over beside a sign-up or a log-in that is
   * still at work; and a session whose account cannot be read back is ended. The product asks for the
   * email confirmation here, so an account made by a sign-up waits and a second sign-up for its address
   * starts it over. The group's server and helpers above are used as they stand.
   */
  describe('a session made on a password, beside a sign-up that starts a waiting account over', () => {
    beforeAll(() => {
      productAsksForConfirmation(true);
    });

    afterAll(() => {
      productAsksForConfirmation(false);
    });

    /**
     * Holds the sign-up of `address` with `password` where its route is done and its answer is not sent,
     * then lets every later request answer at once. Resolves with the held point and the answer to come.
     */
    async function signUpHeldBeforeItsAnswer(
      address: string,
      password: string
    ): Promise<{ point: Held; answer: Promise<Answer> }> {
      const point = held();
      beforeItsAnswer = point;
      const answer = signUp(address, password);
      await point.arrived;
      beforeItsAnswer = undefined;
      return { point, answer };
    }

    it('a sign-up that starts the account over before a sign-up whose session row could not be written has sent its answer leaves its own session the only one', async () => {
      const address = 'started.over.before.the.failure.answers@test.local';
      const write = theFirstSessionWriteFails(new Error('the session table is away'));
      let first: Answer;
      let second: Answer;
      try {
        // The first sign-up's route is done and its answer is not sent: the second runs whole there.
        const failing = await signUpHeldBeforeItsAnswer(address, 'pw-first-1');
        second = await signUp(address, 'pw-second-2');
        failing.point.release();
        first = await failing.answer;
      } finally {
        write.restore();
      }

      expect(write.failed()).toBe(true);
      expect(await sessionIdsOf(address)).toEqual([second.sid]);
      expect(await whoIs(first.cookie)).toBeNull();
      expect(await whoIs(second.cookie)).toBe(address);
      expect(first.status).toBe(500);
      // The product asks for the email confirmation here: the answer names the address the mail goes to.
      expect([second.status, second.body]).toEqual([200, JSON.stringify({ sentTo: address })]);
    });

    it('a sign-up that starts a waiting account over ends the session of an earlier sign-up for the address that has not finished answering', async () => {
      const address = 'not.finished.answering@test.local';
      // The first sign-up has made its session and has not sent its answer: the second runs whole there.
      const earlier = await signUpHeldBeforeItsAnswer(address, 'pw-first-1');
      const second = await signUp(address, 'pw-second-2');
      earlier.point.release();
      const first = await earlier.answer;

      // Each is answered as a sign-up is where the product asks for the email confirmation.
      expect([first.status, first.body]).toEqual([200, JSON.stringify({ sentTo: address })]);
      expect([second.status, second.body]).toEqual([200, JSON.stringify({ sentTo: address })]);
      expect(await sessionIdsOf(address)).toEqual([second.sid]);
      expect(await whoIs(first.cookie)).toBeNull();
      expect(await whoIs(second.cookie)).toBe(address);
    });

    it("a log-in whose password was judged before a sign-up started the account over ends signed out, answered as a log-in whose password is not the account's", async () => {
      const address = 'judged.before@test.local';
      // The group's server hands every POST to the sign-up route; one to the log-in's path goes on to the log-in route.
      const signUpRoute = signup.onRequest;
      const routed = jest
        .spyOn(signup, 'onRequest')
        .mockImplementation(async (request: any, response: any) =>
          request.url === routes.login.path
            ? await login.onRequest(request, response)
            : await signUpRoute(request, response)
        );
      const logIn = (password: string) => ask(routes.login.path, { body: { email: address, password } });
      // The log-in has judged its password and has not made its session: the sign-up runs whole there.
      const afterTheJudgment = AccountDeletion.prototype.cancelPendingDeletion;
      const judged = held();
      const afterJudging = jest
        .spyOn(AccountDeletion.prototype, 'cancelPendingDeletion')
        .mockImplementationOnce(async function (this: AccountDeletion, email: string) {
          await judged.wait();
          return await afterTheJudgment.call(this, email);
        });
      let refusal: { error?: string };
      let again: Answer;
      let loggedIn: Answer;
      try {
        await signUp(address, 'pw-first-1');
        // A log-in whose password is not the account's is refused at the judgment, before the point held above.
        refusal = JSON.parse((await logIn('not-the-password')).body);
        expect(refusal.error).toBeTruthy();

        const loggingIn = logIn('pw-first-1');
        await judged.arrived;
        again = await signUp(address, 'pw-second-2');
        judged.release();
        loggedIn = await loggingIn;
      } finally {
        afterJudging.mockRestore();
        routed.mockRestore();
      }

      expect(JSON.parse(loggedIn.body)).toEqual(refusal);
      expect(await sessionIdsOf(address)).toEqual([again.sid]);
      expect(await whoIs(loggedIn.cookie)).toBeNull();
      expect(await whoIs(again.cookie)).toBe(address);
    });

    it('a session whose account cannot be read back once it is made is ended: the sign-up fails and leaves no session', async () => {
      const address = 'not.read.back@test.local';
      const read = Db.prototype.get;
      let failed = false;
      const reads = jest.spyOn(Db.prototype, 'get').mockImplementation(async function (this: Db, ...args: any[]) {
        // The first read of an account once this account's session has its row.
        if (!failed && args[0].name === tables.User.name && (await sessionIdsOf(address)).length > 0) {
          failed = true;
          throw new Error('the account table is away');
        }
        return await (read as (...args: any[]) => Promise<any>).apply(this, args);
      });

      let answer: Answer;
      try {
        answer = await signUp(address, 'pw-not-read-1');
      } finally {
        reads.mockRestore();
      }

      expect(failed).toBe(true);
      expect(answer.status).toBe(500);
      expect(await sessionIdsOf(address)).toEqual([]);
      expect(await whoIs(answer.cookie)).toBeNull();
    });
  });

  // ── The server, and its client ─────────────────────────────────────────────

  /** The session stack of @proteinjs/server (configureSession) over `store`, in front of the sign-up route. */
  function serverWithTheRealSessionStack(store: DbSessionStore): http.Server {
    const sessionMiddleware = expressSession({
      name: SESSION_COOKIE,
      secret: 'session-store-test-secret',
      store,
      resave: false,
      saveUninitialized: false,
      cookie: { maxAge: 1000 * 60 * 60 * 24 * 60, sameSite: 'lax' },
      rolling: true,
    });
    const authenticator = new passport.Passport();
    authenticator.serializeUser((user: unknown, done: (err: unknown, id?: unknown) => void) => done(null, user));
    authenticator.deserializeUser((id: unknown, done: (err: unknown, user?: unknown) => void) => done(null, id));
    const middleware = [
      sessionMiddleware,
      authenticator.initialize(),
      authenticator.session(),
    ] as unknown as Middleware[];
    return http.createServer((req, res) => {
      const next = (index: number) => (error?: unknown) => {
        if (error) {
          res.statusCode = 500;
          res.end(String(error));
          return;
        }
        if (index >= middleware.length) {
          void answer(req, res);
          return;
        }
        middleware[index](req, res, next(index + 1));
      };
      next(0)();
    });
  }

  async function answer(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const request = req as unknown as Record<string, any>;
    const send = (status: number, body: unknown) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(body ?? {}));
    };
    if (url.pathname === WHO_AM_I) {
      send(200, { user: request.session?.passport?.user ?? null });
      return;
    }
    if (url.pathname === AT_WORK) {
      if (url.searchParams.has('writes')) {
        request.session.note = 'written by a request at work';
      }
      await atWork?.wait();
      send(200, { user: request.session?.passport?.user ?? null });
      return;
    }

    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(chunk as Buffer);
    }
    request.body = JSON.parse(Buffer.concat(chunks).toString() || '{}');
    request.app = { get: () => false };
    let status = 200;
    const response = {
      status(code: number) {
        status = code;
        return response;
      },
      send(body?: unknown) {
        void Promise.resolve(beforeItsAnswer?.wait()).then(() => send(status, body));
      },
    };
    try {
      await signup.onRequest(req as never, response as never);
    } catch (error) {
      response.status(500).send({});
    }
  }

  /** Makes the first write of a session's row fail with `error`: `failed` says whether it has, `restore` ends it. */
  function theFirstSessionWriteFails(error: Error): { failed: () => boolean; restore: () => void } {
    const insert = Db.prototype.insert;
    let failed = false;
    const inserts = jest.spyOn(Db.prototype, 'insert').mockImplementation(async function (this: Db, ...args: any[]) {
      if (!failed && args[0].name === tables.Session.name) {
        failed = true;
        throw error;
      }
      return await (insert as (...args: any[]) => Promise<any>).apply(this, args);
    });
    return { failed: () => failed, restore: () => inserts.mockRestore() };
  }

  /** A sign-up of a new account, which makes its session in the same request. */
  function signUp(address: string, password: string): Promise<Answer> {
    return ask(routes.signup.path, { body: { name: 'A person', email: address, password } });
  }

  function get(path: string, cookie?: string): Promise<Answer> {
    return ask(path, { cookie });
  }

  /** Who the next request of `cookie` is: the address its session carries, or null. */
  async function whoIs(cookie: string | undefined): Promise<string | null> {
    return JSON.parse((await get(WHO_AM_I, cookie)).body).user;
  }

  function ask(path: string, options: { body?: unknown; cookie?: string }): Promise<Answer> {
    return new Promise((resolve, reject) => {
      const payload = options.body === undefined ? undefined : JSON.stringify(options.body);
      const clientRequest = http.request(
        {
          port,
          path,
          method: payload ? 'POST' : 'GET',
          agent: false,
          headers: {
            ...(payload ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {}),
            ...(options.cookie ? { cookie: options.cookie } : {}),
          },
        },
        (res) => {
          let body = '';
          res.on('data', (chunk) => (body += chunk));
          res.on('end', () => {
            const set = (res.headers['set-cookie'] ?? []).find((line) => line.startsWith(`${SESSION_COOKIE}=`));
            const cookie = set?.split(';')[0];
            // The cookie's value is `s:<session id>.<signature>`, URL-encoded.
            const sid = cookie
              ? decodeURIComponent(cookie.slice(SESSION_COOKIE.length + 1))
                  .slice(2)
                  .split('.')[0]
              : undefined;
            resolve({ status: res.statusCode, body, cookie, sid });
          });
        }
      );
      clientRequest.on('error', reject);
      clientRequest.end(payload);
    });
  }
});

/** The ids of the sessions that have a row under `address`. */
const sessionIdsOf = async (address: string): Promise<string[]> =>
  (await getDbAsSystem().query(tables.Session, { userEmail: address })).map((row) => row.sessionId);

/** A point a request can be held at. */
function held(): Held {
  let arrive!: () => void;
  let release!: () => void;
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  const released = new Promise<void>((resolve) => (release = resolve));
  return {
    arrived,
    release,
    wait: async () => {
      arrive();
      await released;
    },
  };
}
