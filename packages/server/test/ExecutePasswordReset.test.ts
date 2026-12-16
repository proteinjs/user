import { createHash } from 'crypto';
import moment, { Moment } from 'moment';
import { Db, getDbAsSystem } from '@proteinjs/db';
import { SourceRepository } from '@proteinjs/reflection';
import { PasswordPolicy, tables, User } from '@proteinjs/user';
import { executePasswordReset } from '../src/routes/executePasswordReset';
import { authenticate } from '../src/authentication/authenticate';
import { DbSessionStore } from '../src/authentication/DbSessionStore';
import { PasswordHasher } from '../src/authentication/PasswordHasher';
import { PasswordResetToken } from '../src/authentication/PasswordResetToken';
import { LinkedIdentities } from '../src/authentication/providers/LinkedIdentities';
import { NormalizeSessionAddresses } from '../src/migrations/NormalizeSessionAddresses';
import { UserServerTestEnvironment } from './UserServerTestEnvironment';
import { DbTraffic } from './DbTraffic';
import { LogCapture } from './LogCapture';
import { MalformedResetTokens } from './MalformedResetTokens';

const testEnv = new UserServerTestEnvironment();

/**
 * `POST /user/execute-password-reset`. The token is the only credential this route accepts, so
 * the lookup must never be built from anything but a well-formed token: a `null` in the body
 * renders as `IS NULL` and matches every account with no pending reset, an empty string matches
 * an emptied column, and other types reach the driver. Covered here, outcomes only (rows
 * written, statements run, lines logged), against the Spanner emulator:
 * - an absent, null, empty or malformed token — every type a body can carry and every near-miss
 *   cut from a live token: 400, nothing in the table changes, and nothing reaches the database
 *   (no lookup built, no statement run); the live token still works afterwards. With a digest
 *   lookup a wrongly admitted value still matches no row and still answers 400, so the response
 *   alone proves nothing about the shape check — the absence of database traffic does;
 * - a request with no body at all: 400, and nothing changes;
 * - the row stores the token's SHA-256 digest, never the token: the stored digest presented as
 *   a token is refused — it has a token's shape, so one lookup is built, by the digest OF the
 *   presented value, and nothing is written — and so is a token an earlier release stored in clear;
 * - a live token resets the password once: the row verifies the new password, the token and its
 *   expiry are cleared, and the same token presented again is refused;
 * - a link mailed to an account that holds no password sets one, and the account logs in with it;
 * - two simultaneous presentations of one token: exactly one 200, and the row verifies only the
 *   winner's password;
 * - an expired token, or a token whose row carries no expiry, is refused;
 * - a blank new password is refused without consuming the token, and so is one the server's
 *   rules refuse (under the minimum length, on the common-passwords list) — in the policy's words;
 * - a redeemed link ends EVERY session of the account (the old password may be in other hands);
 *   another account's sessions stay — a session row bound as typed by the login door of an earlier
 *   release (a capitalized address) included, once NormalizeSessionAddresses has brought it to the
 *   account row's form AND the person has used that session since (express-session's touch
 *   rewrites the row from the blob, which still carries the address as typed; the store keeps the
 *   column in the account row's form);
 * - a redeemed link also takes off every sign-in at a company that was joined to the account, and
 *   none of another account's; a removal that cannot be written is thrown, so the reset is not
 *   answered as done;
 * - a redeemed link also removes every passkey of an account that need not use one, with one audit
 *   row whose actor is the account itself, and none of another account's; an account that must use
 *   a passkey keeps its passkeys; a link that is refused removes nothing; and a removal that cannot
 *   be written is thrown, so the reset is not answered as done while the passkeys stand;
 * - the link lives FIFTEEN minutes — the literal, so moving the constant is a deliberate act;
 * - no token, no leading characters of a token and no full digest reach the log, on any path
 *   through the route;
 * - the token owner's own contract: mint shape and what it stores, the shape refusal, the
 *   stored-vs-presented digest match, liveness, the conditional redemption (one at a time and
 *   concurrent), the withdrawal, the mint time, and the log reference.
 *
 * Every live token is seeded through `PasswordResetToken.mint`, so the suite moves with what the
 * owner stores. Only the two named column states the owner never writes are seeded raw: an
 * emptied column, and a token stored in clear by a release that predates the digest.
 */

type RouteOutcome = { status: number; body?: any };

const invokeExecuteRequest = async (request: Record<string, unknown>): Promise<RouteOutcome> => {
  const outcome: RouteOutcome = { status: 200 };
  const response = {
    status(code: number) {
      outcome.status = code;
      return this;
    },
    send(body?: unknown) {
      outcome.body = body;
    },
  };
  await executePasswordReset.onRequest(request as never, response as never);
  return outcome;
};

const invokeExecute = async (body: Record<string, unknown>) => await invokeExecuteRequest({ body });

/** The digest a row must hold for `token`, computed here independently of the owner. */
const sha256Hex = (value: string) => createHash('sha256').update(value).digest('hex');

/** A well-formed token that was never issued to anyone. */
const unissuedToken = () => sha256Hex(`never issued ${Math.random()}`);

/**
 * A session-store touch, as express-session fires one at the end of a request that left the session
 * unmodified (rolling expiry): the store rewrites the row from the blob it was handed. The store's
 * twelve-hour sweep timer is not the subject — faked away at construction, as DbSessionStore's own suite does.
 */
const touchThroughStore = async (sessionId: string, session: Express.SessionData): Promise<void> => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  const store = new DbSessionStore();
  jest.useRealTimers();
  await new Promise<void>((resolve, reject) =>
    store.touch(sessionId, session, (error) => (error ? reject(error) : resolve()))
  );
};

/** A user with a token minted by the owner; `expiration` (when given) replaces the expiry the mint stored. */
const armResetToken = async (email: string, expiration?: Moment | null): Promise<{ user: User; token: string }> => {
  const user = await testEnv.createUser({ name: 'Reset User', email });
  const token = await new PasswordResetToken().mint(user);
  if (expiration !== undefined) {
    await getDbAsSystem().update(tables.User, { id: user.id, passwordResetTokenExpiration: expiration });
  }
  return { user, token };
};

/** A user whose token column is written raw — only for the column states the owner never writes. */
const armRawTokenColumn = async (email: string, stored: string): Promise<User> => {
  const user = await testEnv.createUser({ name: 'Reset User', email });
  await getDbAsSystem().update(tables.User, {
    id: user.id,
    passwordResetToken: stored,
    passwordResetTokenExpiration: moment().add(1, 'hour'),
  });
  return user;
};

const userRow = async (id: string) => await getDbAsSystem().get(tables.User, { id });

/** Every password, stored token and expiry in the table, by email — the whole-table outcome a refused request must leave untouched. */
const resetStateByEmail = async (): Promise<Record<string, unknown[]>> => {
  const byEmail: Record<string, unknown[]> = {};
  for (const user of await getDbAsSystem().query(tables.User, {})) {
    byEmail[user.email] = [
      user.password,
      user.passwordResetToken ?? null,
      user.passwordResetTokenExpiration ? moment(user.passwordResetTokenExpiration).toISOString() : null,
    ];
  }
  return byEmail;
};

/** Which of `candidates` the stored password hash verifies. */
const verifiedPasswords = async (storedHash: User['password'], candidates: string[]): Promise<string[]> => {
  const verified: string[] = [];
  for (const candidate of candidates) {
    if (await new PasswordHasher().verify(storedHash, candidate)) {
      verified.push(candidate);
    }
  }
  return verified;
};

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

/** The credential ids of the account's passkeys, sorted. */
const passkeysOf = async (user: User) =>
  (await getDbAsSystem().query(tables.UserPasskey, { scope: user.id })).map((passkey) => passkey.credentialId).sort();

/** The audit rows of the acts on the account's passkeys: who acted, and the act. */
const passkeyEvents = async (user: User) =>
  (await getDbAsSystem().query(tables.UserAccountEvent, { target: user.id }))
    .filter((event) => event.field === 'passkeys')
    .map((event) => ({ actor: event.actor, value: event.value }));

type TokenInternals = {
  digest(token: string): string;
  matches(storedDigest: string | null | undefined, presentedDigest: string): boolean;
  isLive(expiration: Moment | null | undefined): boolean;
};

describe('executePasswordReset route', () => {
  beforeAll(async () => {
    await testEnv.beforeAll();
    // No pending reset — the account a `null` token's `IS NULL` filter would match.
    await testEnv.createUser({ name: 'Idle User', email: 'reset-idle@test.local' });
    // An emptied token column — the account an empty token would match.
    await armRawTokenColumn('reset-emptied@test.local', '');
  });

  afterAll(async () => {
    await testEnv.afterAll();
  });

  describe('a request without a well-formed token is refused before any lookup', () => {
    let liveUser: User;
    let liveToken: string;

    beforeAll(async () => {
      ({ user: liveUser, token: liveToken } = await armResetToken('reset-shapes@test.local'));
    });

    it.each(MalformedResetTokens.CASES)(
      '%s: 400, nothing in the table changes, and nothing reaches the database',
      async (_label, tokenField) => {
        const before = await resetStateByEmail();

        const { result: outcome, traffic } = await DbTraffic.during(
          testEnv.spannerDriver,
          async () => await invokeExecute({ ...tokenField(liveToken), newPassword: 'hijacked' })
        );

        expect(outcome.status).toBe(400);
        expect(outcome.body).toEqual({ error: 'Invalid or expired reset token' });
        expect(traffic).toEqual(DbTraffic.NONE);
        expect(await resetStateByEmail()).toEqual(before);
      }
    );

    it('after every refusal the live token still resets the password', async () => {
      const outcome = await invokeExecute({ token: liveToken, newPassword: 'still live' });

      expect(outcome.status).toBe(200);
      const row = await userRow(liveUser.id);
      await expect(new PasswordHasher().verify(row.password, 'still live')).resolves.toBe(true);
    });
  });

  it.each([
    ['no body', 'reset-no-body@test.local', {}],
    ['a null body', 'reset-null-body@test.local', { body: null }],
  ])('a request with %s: 400, and nothing changes', async (_label, email, request) => {
    const { user, token } = await armResetToken(email);
    const before = await resetStateByEmail();

    const outcome = await invokeExecuteRequest(request);

    expect(outcome.status).toBe(400);
    expect(await resetStateByEmail()).toEqual(before);
    expect((await userRow(user.id)).passwordResetToken).toBe(sha256Hex(token));
  });

  it('a live token resets the password once: the row verifies it, the token clears, a re-presentation is refused', async () => {
    const { user, token } = await armResetToken('reset-live@test.local');

    const first = await invokeExecute({ token, newPassword: 'first new password' });

    expect(first.status).toBe(200);
    expect(first.body).toEqual({ message: 'Password has been successfully reset' });
    const afterFirst = await userRow(user.id);
    await expect(new PasswordHasher().verify(afterFirst.password, 'first new password')).resolves.toBe(true);
    expect(afterFirst.passwordResetToken).toBeNull();
    expect(afterFirst.passwordResetTokenExpiration).toBeNull();

    const second = await invokeExecute({ token, newPassword: 'second new password' });

    expect(second.status).toBe(400);
    expect((await userRow(user.id)).password).toBe(afterFirst.password);
  });

  it('a link mailed to an account that holds no password sets one, and the account then logs in with it', async () => {
    // A person's row written as the system writes one with no password: the cell is left absent.
    const bare = await getDbAsSystem().insert(tables.User, {
      name: 'Reset User',
      email: 'reset-no-password@test.local',
      emailVerified: true,
      roles: [],
    });
    const token = await new PasswordResetToken().mint(bare);

    const outcome = await invokeExecute({ token, newPassword: 'a first password' });

    expect(outcome.status).toBe(200);
    await expect(authenticate('reset-no-password@test.local', 'a first password')).resolves.toBe(true);
  });

  it("two simultaneous presentations of one token: exactly one 200, and the row verifies only the winner's password", async () => {
    const { user, token } = await armResetToken('reset-race@test.local');
    const candidates = ['racer one password', 'racer two password'];
    // Both requests resolve the token as live and hash their password; the barrier then releases
    // them into the redemption together, so neither has written when the other arrives.
    const hashPassword = PasswordHasher.prototype.hash;
    let release: () => void = () => undefined;
    const bothHashed = new Promise<void>((resolve) => (release = resolve));
    let hashed = 0;
    const hash = jest.spyOn(PasswordHasher.prototype, 'hash').mockImplementation(async function (
      this: PasswordHasher,
      password: string
    ) {
      const hashedPassword = await hashPassword.call(this, password);
      if (++hashed === candidates.length) {
        release();
      }
      await bothHashed;
      return hashedPassword;
    });
    let outcomes: RouteOutcome[];
    try {
      outcomes = await Promise.all(candidates.map((newPassword) => invokeExecute({ token, newPassword })));
    } finally {
      hash.mockRestore();
    }

    expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([200, 400]);
    const winner = candidates[outcomes.findIndex((outcome) => outcome.status === 200)];
    const row = await userRow(user.id);
    expect(await verifiedPasswords(row.password, candidates)).toEqual([winner]);
    expect(row.passwordResetToken).toBeNull();
    expect(row.passwordResetTokenExpiration).toBeNull();
  });

  it('the row stores the SHA-256 digest of the token, never the token — and the digest presented as a token is refused', async () => {
    const { user, token } = await armResetToken('reset-digest@test.local');
    const armed = await userRow(user.id);

    expect(armed.passwordResetToken).toBe(sha256Hex(token));
    expect(JSON.stringify(armed)).not.toContain(token);

    // A digest has a token's shape, so this presentation does reach the lookup — which is built
    // from the digest OF the presented value, so what the row stores never equals it.
    const { result: outcome, traffic } = await DbTraffic.during(
      testEnv.spannerDriver,
      async () => await invokeExecute({ token: armed.passwordResetToken, newPassword: 'hijacked' })
    );

    expect(outcome.status).toBe(400);
    expect(outcome.body).toEqual({ error: 'Invalid or expired reset token' });
    expect(traffic.lookups).toEqual([{ passwordResetToken: sha256Hex(sha256Hex(token)) }]);
    expect(traffic.statements).toBe(1);
    expect(traffic.writes).toBe(0);
    const row = await userRow(user.id);
    expect(row.password).toBe(armed.password);
    expect(row.passwordResetToken).toBe(sha256Hex(token));
  });

  it('a token an earlier release stored in clear is refused — it fails for the rest of its hour, no migration', async () => {
    const clearToken = unissuedToken();
    const user = await armRawTokenColumn('reset-stored-in-clear@test.local', clearToken);
    const before = (await userRow(user.id)).password;

    const outcome = await invokeExecute({ token: clearToken, newPassword: 'hijacked' });

    expect(outcome.status).toBe(400);
    expect(outcome.body).toEqual({ error: 'Invalid or expired reset token' });
    expect((await userRow(user.id)).password).toBe(before);
  });

  it('an expired token is refused and changes nothing', async () => {
    const { user, token } = await armResetToken('reset-expired@test.local', moment().subtract(1, 'minute'));
    const before = (await userRow(user.id)).password;

    const outcome = await invokeExecute({ token, newPassword: 'hijacked' });

    expect(outcome.status).toBe(400);
    expect(outcome.body).toEqual({ error: 'Reset token has expired' });
    const row = await userRow(user.id);
    expect(row.password).toBe(before);
    expect(row.passwordResetToken).toBe(sha256Hex(token));
  });

  it('a token whose row carries no expiry is refused — never live by omission', async () => {
    const { user, token } = await armResetToken('reset-no-expiry@test.local', null);
    const before = (await userRow(user.id)).password;

    const outcome = await invokeExecute({ token, newPassword: 'hijacked' });

    expect(outcome.status).toBe(400);
    expect((await userRow(user.id)).password).toBe(before);
  });

  it(`a blank new password, or one that is no text at all, is refused in the policy's blank words without consuming the token`, async () => {
    const { user, token } = await armResetToken('reset-blank@test.local');
    const before = (await userRow(user.id)).password;

    for (const newPassword of ['', undefined, 42]) {
      const outcome = await invokeExecute({ token, newPassword });
      expect(outcome.status).toBe(400);
      expect(outcome.body).toEqual({ error: PasswordPolicy.BLANK });
    }

    const row = await userRow(user.id);
    expect(row.password).toBe(before);
    expect(row.passwordResetToken).toBe(sha256Hex(token));
  });

  it(`a password under the minimum, or on the common-passwords list, is refused in the policy's words without consuming the token`, async () => {
    const { user, token } = await armResetToken('reset-rules@test.local');
    const before = await resetStateByEmail();

    const short = await invokeExecute({ token, newPassword: 'a'.repeat(PasswordPolicy.MIN_LENGTH - 1) });
    expect(short.status).toBe(400);
    expect(short.body).toEqual({ error: PasswordPolicy.TOO_SHORT });

    const common = await invokeExecute({ token, newPassword: 'Password1' });
    expect(common.status).toBe(400);
    expect(common.body).toEqual({ error: PasswordPolicy.TOO_COMMON });

    expect(await resetStateByEmail()).toEqual(before);
    // The token was consumed by neither: it still resets the password.
    const accepted = await invokeExecute({ token, newPassword: 'a long enough password' });
    expect(accepted.status).toBe(200);
    await expect(
      new PasswordHasher().verify((await userRow(user.id)).password, 'a long enough password')
    ).resolves.toBe(true);
  });

  it(`a redeemed link ends every session of the account and takes off the sign-ins at a company joined to it — and none of another account's; a removal that cannot be written is thrown`, async () => {
    const { user, token } = await armResetToken('reset-sessions@test.local');
    const bystander = await testEnv.createUser({ name: 'Bystander', email: 'reset-bystander@test.local' });
    const sessionRow = (sessionId: string, owner: User) => ({
      sessionId,
      session: JSON.stringify({ cookie: {}, passport: { user: owner.email } }),
      expires: moment().add(1, 'day').toDate(),
      userEmail: owner.email,
    });
    const db = getDbAsSystem();
    await db.insert(tables.Session, sessionRow('reset-phone', user));
    await db.insert(tables.Session, sessionRow('reset-laptop', user));
    await db.insert(tables.Session, sessionRow('bystander-phone', bystander));
    const ties = new LinkedIdentities();
    const joined = { provider: 'microsoft', subject: 'reset-sessions-person' };
    const bystanders = { provider: 'microsoft', subject: 'reset-bystander-person' };
    await ties.tie(user.id, joined);
    await ties.tie(bystander.id, bystanders);

    const outcome = await invokeExecute({ token, newPassword: 'a fresh password' });

    expect(outcome.status).toBe(200);
    expect(await db.query(tables.Session, { userEmail: user.email })).toEqual([]);
    expect((await db.query(tables.Session, { userEmail: bystander.email })).map((row) => row.sessionId)).toEqual([
      'bystander-phone',
    ]);
    expect(await ties.accountOf(joined)).toBeUndefined();
    expect(await ties.accountOf(bystanders)).toBe(bystander.id);

    // A removal that cannot be written is thrown, never answered as done: the tie stands.
    await ties.tie(user.id, joined);
    const another = await new PasswordResetToken().mint(user);
    const answered: unknown[] = [];
    const response = {
      status() {
        return this;
      },
      send(body?: unknown) {
        answered.push(body);
      },
    };
    const remove = Db.prototype.delete;
    const removalFails = jest.spyOn(Db.prototype, 'delete').mockImplementation(function (this: any, table, ...rest) {
      return table.name === tables.LinkedIdentity.name
        ? Promise.reject(new Error('the ties could not be removed'))
        : remove.call(this, table, ...rest);
    });
    try {
      await expect(
        executePasswordReset.onRequest(
          { body: { token: another, newPassword: 'another fresh password' } } as never,
          response as never
        )
      ).rejects.toThrow('the ties could not be removed');
    } finally {
      removalFails.mockRestore();
    }
    expect(answered).toEqual([]);
    expect(await ties.accountOf(joined)).toBe(user.id);
  });

  it(`a session row bound as typed by an earlier release's login door ends on a reset too, once NormalizeSessionAddresses has run and the person has used it since — a bystander's row is untouched by all three`, async () => {
    const { user, token } = await armResetToken('mixed.case.reset@test.local');
    const bystander = await testEnv.createUser({ name: 'Bystander', email: 'mixed.bystander@test.local' });
    const db = getDbAsSystem();
    // The row as the previous release minted it: the address exactly as the person typed it.
    const asTyped = 'Mixed.Case.Reset@Test.local';
    const minted = (userEmail: string, sessionId: string) => ({
      sessionId,
      session: JSON.stringify({ cookie: {}, passport: { user: userEmail } }),
      expires: moment().add(1, 'day').toDate(),
      userEmail,
    });
    await db.insert(tables.Session, minted(asTyped, 'typed-phone'));
    await db.insert(tables.Session, minted(user.email, 'lowercase-laptop'));
    await db.insert(tables.Session, minted(bystander.email, 'mixed-bystander-phone'));

    expect(await new NormalizeSessionAddresses().record.run()).toEqual({ normalized: 1 });
    expect((await db.get(tables.Session, { sessionId: 'typed-phone' })).userEmail).toBe(user.email);
    expect(await db.query(tables.Session, { userEmail: asTyped })).toEqual([]);
    // Nothing left to bring over: the second pass is a no-op.
    expect(await new NormalizeSessionAddresses().record.run()).toEqual({ normalized: 0 });

    // The person uses that phone before the reset: the store rewrites the row from the blob the
    // old door bound (the address as typed) — and keeps the column in the account row's form.
    const typedRow = await db.get(tables.Session, { sessionId: 'typed-phone' });
    await touchThroughStore('typed-phone', {
      ...JSON.parse(typedRow.session),
      cookie: { expires: moment().add(2, 'days').toDate() },
    });
    const touched = await db.get(tables.Session, { sessionId: 'typed-phone' });
    expect(moment(touched.expires).isAfter(moment(typedRow.expires).add(1, 'hour'))).toBe(true);
    expect(touched.userEmail).toBe(user.email);

    const outcome = await invokeExecute({ token, newPassword: 'a fresh password' });

    expect(outcome.status).toBe(200);
    expect(await db.query(tables.Session, { userEmail: user.email })).toEqual([]);
    expect(await db.get(tables.Session, { sessionId: 'typed-phone' })).toBeUndefined();
    expect((await db.query(tables.Session, { userEmail: bystander.email })).map((row) => row.sessionId)).toEqual([
      'mixed-bystander-phone',
    ]);
  });

  it(`a redeemed link removes every passkey of an account that need not use one, with one audit row whose actor is the account itself, and none of another account's`, async () => {
    const { user, token } = await armResetToken('reset-passkeys@test.local');
    const bystander = await testEnv.createUser({ name: 'Bystander', email: 'reset-passkeys-bystander@test.local' });
    await plantPasskey(user, 'reset-passkeys-phone');
    await plantPasskey(user, 'reset-passkeys-laptop');
    await plantPasskey(bystander, 'reset-passkeys-bystander-phone');

    const outcome = await invokeExecute({ token, newPassword: 'a fresh password' });

    expect(outcome.status).toBe(200);
    expect(await passkeysOf(user)).toEqual([]);
    expect(await passkeyEvents(user)).toEqual([{ actor: user.id, value: 'reset' }]);
    expect(await passkeysOf(bystander)).toEqual(['reset-passkeys-bystander-phone']);
    expect(await passkeyEvents(bystander)).toEqual([]);
  });

  it('a redeemed link leaves the passkeys of an account that must use one, while the same reset removes those of an account that need not', async () => {
    const RELYING_PARTY_KEY = '@proteinjs/user-server/PasskeyRelyingParty';
    const objectCache = (SourceRepository.get() as unknown as { objectCache: Record<string, unknown[]> }).objectCache;
    // A relying party declared: an account that holds an administrative role must use a passkey.
    objectCache[RELYING_PARTY_KEY] = [
      { getRelyingParty: () => ({ id: 'example.test', origin: 'https://app.example.test', name: 'Example' }) },
    ];
    try {
      const admin = await testEnv.createUser({
        name: 'Reset Admin',
        email: 'reset-must-use@test.local',
        roles: ['admin'],
      });
      const adminToken = await new PasswordResetToken().mint(admin);
      const ordinary = await armResetToken('reset-need-not@test.local');
      await plantPasskey(admin, 'reset-must-use-phone');
      await plantPasskey(admin, 'reset-must-use-key');
      await plantPasskey(ordinary.user, 'reset-need-not-phone');

      expect((await invokeExecute({ token: adminToken, newPassword: 'a fresh password' })).status).toBe(200);
      expect((await invokeExecute({ token: ordinary.token, newPassword: 'another fresh password' })).status).toBe(200);

      expect(await passkeysOf(admin)).toEqual(['reset-must-use-key', 'reset-must-use-phone']);
      expect(await passkeyEvents(admin)).toEqual([]);
      expect(await passkeysOf(ordinary.user)).toEqual([]);
    } finally {
      objectCache[RELYING_PARTY_KEY] = [];
    }
  });

  it('a link that was already redeemed, an expired one and a refused password remove nothing; the live link then removes them', async () => {
    const live = await armResetToken('reset-passkeys-refusals@test.local');
    const expired = await armResetToken('reset-passkeys-expired@test.local', moment().subtract(1, 'minute'));
    await plantPasskey(live.user, 'reset-refusals-phone');
    await plantPasskey(expired.user, 'reset-expired-phone');

    // A password the rules refuse, and an expired link: nothing is removed.
    expect((await invokeExecute({ token: live.token, newPassword: 'Password1' })).status).toBe(400);
    expect((await invokeExecute({ token: expired.token, newPassword: 'a fresh password' })).status).toBe(400);
    expect(await passkeysOf(live.user)).toEqual(['reset-refusals-phone']);
    expect(await passkeysOf(expired.user)).toEqual(['reset-expired-phone']);

    // The live link, with a password the rules admit: the passkey goes.
    expect((await invokeExecute({ token: live.token, newPassword: 'a fresh password' })).status).toBe(200);
    expect(await passkeysOf(live.user)).toEqual([]);

    // The same link again, after the person has added a passkey: refused, and that passkey stays.
    await plantPasskey(live.user, 'reset-refusals-added-since');
    expect((await invokeExecute({ token: live.token, newPassword: 'another fresh password' })).status).toBe(400);
    expect(await passkeysOf(live.user)).toEqual(['reset-refusals-added-since']);
    expect(await passkeyEvents(live.user)).toEqual([{ actor: live.user.id, value: 'reset' }]);
    expect(await passkeyEvents(expired.user)).toEqual([]);
  });

  it(`a removal that cannot be written is thrown, never answered as done: the passkeys stand, and the new password is already the account's`, async () => {
    const { user, token } = await armResetToken('reset-passkeys-unwritten@test.local');
    await plantPasskey(user, 'reset-unwritten-phone');
    await plantPasskey(user, 'reset-unwritten-laptop');
    const answered: unknown[] = [];
    const response = {
      status() {
        return this;
      },
      send(body?: unknown) {
        answered.push(body);
      },
    };
    // The removal's audit row cannot be written: its transaction rolls back.
    const insert = Db.prototype.insert;
    const auditFails = jest.spyOn(Db.prototype, 'insert').mockImplementation(function (this: any, table, ...rest) {
      return table.name === tables.UserAccountEvent.name
        ? Promise.reject(new Error('the audit row could not be written'))
        : insert.call(this, table, ...rest);
    });
    try {
      await expect(
        executePasswordReset.onRequest({ body: { token, newPassword: 'a fresh password' } } as never, response as never)
      ).rejects.toThrow('the audit row could not be written');
    } finally {
      auditFails.mockRestore();
    }

    expect(answered).toEqual([]);
    expect(await passkeysOf(user)).toEqual(['reset-unwritten-laptop', 'reset-unwritten-phone']);
    expect(await passkeyEvents(user)).toEqual([]);
    await expect(new PasswordHasher().verify((await userRow(user.id)).password, 'a fresh password')).resolves.toBe(
      true
    );
  });

  it('no token, no leading characters of one and no full digest reach the log — every path through the route', async () => {
    const { token: live } = await armResetToken('reset-log-live@test.local');
    const { token: expired } = await armResetToken('reset-log-expired@test.local', moment().subtract(1, 'minute'));
    const unissued = unissuedToken();

    const log = await LogCapture.during(async () => {
      await invokeExecute({ token: unissued, newPassword: 'hijacked' });
      await invokeExecute({ token: live.toUpperCase(), newPassword: 'hijacked' });
      await invokeExecute({ token: sha256Hex(live), newPassword: 'hijacked' });
      await invokeExecute({ token: expired, newPassword: 'hijacked' });
      await invokeExecute({ token: live, newPassword: 'a logged password' });
      await invokeExecute({ token: live, newPassword: 'a second logged password' });
    });

    // The capture saw the route's lines: each path above logged.
    expect(log.text).toContain('Invalid reset token used');
    expect(log.text).toContain('Expired reset token used');
    expect(log.text).toContain('Password successfully reset');
    expect(log.lines.length).toBeGreaterThanOrEqual(6);
    // The digest presented as a token is covered by `live`: its full digest is what was presented.
    for (const token of [unissued, live, expired]) {
      log.expectFreeOf(token);
    }
  });

  describe('PasswordResetToken', () => {
    const internals = new PasswordResetToken() as unknown as TokenInternals;

    it('mints 64 lowercase hex characters, fresh each time, and stores the digest with an expiry the lifetime out', async () => {
      const user = await testEnv.createUser({ name: 'Reset User', email: 'reset-mint@test.local' });

      const first = await new PasswordResetToken().mint(user);
      const afterFirst = await userRow(user.id);
      const second = await new PasswordResetToken().mint(user);
      const afterSecond = await userRow(user.id);

      expect(first).toMatch(/^[0-9a-f]{64}$/);
      expect(second).toMatch(/^[0-9a-f]{64}$/);
      expect(second).not.toBe(first);
      expect(afterFirst.passwordResetToken).toBe(sha256Hex(first));
      expect(afterSecond.passwordResetToken).toBe(sha256Hex(second));
      const minutesOut = moment(afterSecond.passwordResetTokenExpiration).diff(moment(), 'minutes', true);
      // The literal fifteen, not the constant read back: a recovery link's life, moved only on purpose.
      expect(PasswordResetToken.LIFETIME_MINUTES).toBe(15);
      expect(minutesOut).toBeGreaterThan(14);
      expect(minutesOut).toBeLessThanOrEqual(15);
    });

    it.each(MalformedResetTokens.CASES)(
      'resolve refuses %s as malformed without touching the database, and gives it no log reference',
      async (_label, tokenField) => {
        const presented = tokenField(unissuedToken()).token;

        const { result: resolution, traffic } = await DbTraffic.during(
          testEnv.spannerDriver,
          async () => await new PasswordResetToken().resolve(presented)
        );

        expect(resolution).toEqual({ status: 'malformed' });
        expect(traffic).toEqual(DbTraffic.NONE);
        expect(new PasswordResetToken().fingerprint(presented)).toBeUndefined();
      }
    );

    it('the log reference to a token is cut from its digest, never from the token: the same token reads the same, another reads differently', () => {
      const token = unissuedToken();
      const another = unissuedToken();

      const reference = new PasswordResetToken().fingerprint(token);

      expect(reference).toBe(sha256Hex(token).slice(0, 12));
      expect(reference).not.toBe(token.slice(0, 12));
      expect(new PasswordResetToken().fingerprint(token)).toBe(reference);
      expect(new PasswordResetToken().fingerprint(another)).not.toBe(reference);
    });

    it('the digest is the SHA-256 of the token, hex-encoded', () => {
      const token = unissuedToken();

      expect(internals.digest(token)).toBe(sha256Hex(token));
      expect(internals.digest(token)).not.toBe(token);
    });

    it('a stored digest matches only the same digest — never an absent or emptied one', () => {
      const digest = sha256Hex('one token');

      expect(internals.matches(digest, digest)).toBe(true);
      expect(internals.matches(sha256Hex('another token'), digest)).toBe(false);
      expect(internals.matches(null, digest)).toBe(false);
      expect(internals.matches(undefined, digest)).toBe(false);
      expect(internals.matches('', digest)).toBe(false);
    });

    it('an expiry is live only as a valid timestamp in the future', () => {
      expect(internals.isLive(moment().add(1, 'minute'))).toBe(true);
      expect(internals.isLive(moment().subtract(1, 'minute'))).toBe(false);
      expect(internals.isLive(null)).toBe(false);
      expect(internals.isLive(undefined)).toBe(false);
      expect(internals.isLive(moment.invalid())).toBe(false);
    });

    it("redeem writes only while the row still carries the token's digest", async () => {
      const { user, token: live } = await armResetToken('reset-redeem@test.local');
      const before = (await userRow(user.id)).password;

      await expect(new PasswordResetToken().redeem(user, unissuedToken(), 'other-hash')).resolves.toBe(false);
      await expect(new PasswordResetToken().redeem(user, sha256Hex(live), 'other-hash')).resolves.toBe(false);
      expect((await userRow(user.id)).password).toBe(before);

      await expect(new PasswordResetToken().redeem(user, live, 'new-hash')).resolves.toBe(true);
      const row = await userRow(user.id);
      expect(row.password).toBe('new-hash');
      expect(row.passwordResetToken).toBeNull();
      expect(row.passwordResetTokenExpiration).toBeNull();
    });

    it('concurrent redeems of one token: exactly one resolves true, and the row holds the winner', async () => {
      const { user, token } = await armResetToken('reset-redeem-race@test.local');
      const hashes = ['hash-1', 'hash-2', 'hash-3', 'hash-4', 'hash-5', 'hash-6', 'hash-7', 'hash-8'];

      const results = await Promise.all(hashes.map((hash) => new PasswordResetToken().redeem(user, token, hash)));

      expect(results.filter((redeemed) => redeemed)).toHaveLength(1);
      const row = await userRow(user.id);
      expect(row.password).toBe(hashes[results.indexOf(true)]);
      expect(row.passwordResetToken).toBeNull();
    });

    it('revoke clears the row only while it still carries the token — a newer token is left alone', async () => {
      const { user, token: withdrawn } = await armResetToken('reset-revoke@test.local');
      const newer = await new PasswordResetToken().mint(user);

      await new PasswordResetToken().revoke(user, withdrawn);
      expect((await userRow(user.id)).passwordResetToken).toBe(sha256Hex(newer));

      await new PasswordResetToken().revoke(user, newer);
      const row = await userRow(user.id);
      expect(row.passwordResetToken).toBeNull();
      expect(row.passwordResetTokenExpiration).toBeNull();
      expect(row.password).toBe('test');
    });

    it('mintedAt is the moment the outstanding token was minted — undefined when the row carries none', async () => {
      const idle = await testEnv.createUser({ name: 'Reset User', email: 'reset-minted-at-idle@test.local' });
      const { user } = await armResetToken('reset-minted-at@test.local');

      expect(new PasswordResetToken().mintedAt(idle)).toBeUndefined();
      const mintedAt = new PasswordResetToken().mintedAt(await userRow(user.id));
      expect(mintedAt).toBeDefined();
      expect(Math.abs(moment().diff(mintedAt, 'seconds'))).toBeLessThan(30);
    });
  });
});
