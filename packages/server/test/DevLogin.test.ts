import moment from 'moment';
import { getDbAsSystem } from '@proteinjs/db';
import { SourceRepository } from '@proteinjs/reflection';
import { MachineAccount, tables } from '@proteinjs/user';
import { PasswordHasher } from '../src/authentication/PasswordHasher';
import { invokeDevLogin } from './devLoginHarness';
import { productAsksForConfirmation } from './emailConfirmationHarness';
import { UserServerTestEnvironment } from './UserServerTestEnvironment';

const testEnv = new UserServerTestEnvironment();

/**
 * `GET /dev/login` multi-user dev bootstrap. The route mints a session for the account named by
 * `?email=` (absent → `DEV_AUTO_LOGIN_EMAIL`), auto-creating a missing account through the normal
 * signup creation path (`Signup.createAccount`) so parallel agent-driven verification can
 * self-serve distinct users. Two rails under test:
 * - Double gate: a dev switch (`DEVELOPMENT`, or `DEV_LOOP_DOORS` for a hosted development deployment
 *   that cannot carry the whole dev-server switch) AND `DEV_AUTO_LOGIN_EMAIL` both present, else 404.
 * - Domain rail: a `?email=` param must share `DEV_AUTO_LOGIN_EMAIL`'s domain — even a dev server
 *   must not mint sessions (much less accounts) for arbitrary domains. Others 400.
 * The first-admin door (`DEV_BOOTSTRAP_ADMIN_EMAIL`) and the role-bootstrap door (`DEV_BOOTSTRAP_ROLES`)
 * have their own suites (DevLoginBootstrapAdmin.test.ts, DevLoginBootstrapRoles.test.ts); here both
 * variables are unset, so every created account is role-less.
 */

const ENV_EMAIL = 'dev@test.local';

const getUserRow = async (email: string) => await getDbAsSystem().get(tables.User, { email });

describe('devLogin route', () => {
  const originalEnv = {
    DEVELOPMENT: process.env.DEVELOPMENT,
    DEV_LOOP_DOORS: process.env.DEV_LOOP_DOORS,
    DEV_AUTO_LOGIN_EMAIL: process.env.DEV_AUTO_LOGIN_EMAIL,
    DEV_BOOTSTRAP_ADMIN_EMAIL: process.env.DEV_BOOTSTRAP_ADMIN_EMAIL,
    DEV_BOOTSTRAP_ROLES: process.env.DEV_BOOTSTRAP_ROLES,
  };

  beforeAll(async () => {
    await testEnv.beforeAll();
  });

  afterAll(async () => {
    await testEnv.afterAll();
  });

  beforeEach(() => {
    process.env.DEVELOPMENT = 'true';
    delete process.env.DEV_LOOP_DOORS;
    process.env.DEV_AUTO_LOGIN_EMAIL = ENV_EMAIL;
    delete process.env.DEV_BOOTSTRAP_ADMIN_EMAIL;
    delete process.env.DEV_BOOTSTRAP_ROLES;
  });

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('pins the default path: no ?email → session for DEV_AUTO_LOGIN_EMAIL, redirect to /', async () => {
    await testEnv.createUser({ name: 'Dev Default', email: ENV_EMAIL });

    const outcome = await invokeDevLogin();

    expect(outcome.loggedInAs).toBe(ENV_EMAIL);
    expect(outcome.sessionRegenerated).toBe(true); // fresh id on privilege change (fixation)
    expect(outcome.sessionSaved).toBe(true);
    expect(outcome.redirect).toBe('/');
    expect(outcome.status).toBeUndefined();
  });

  it('?email selects an existing same-domain account for the session', async () => {
    await testEnv.createUser({ name: 'Agent Two', email: 'agent2@test.local' });

    const outcome = await invokeDevLogin({ email: 'agent2@test.local' });

    expect(outcome.loggedInAs).toBe('agent2@test.local');
    expect(outcome.sessionSaved).toBe(true);
    expect(outcome.redirect).toBe('/');
  });

  it('?email for a nonexistent same-domain account creates it as a normal test user, then logs in', async () => {
    expect(await getUserRow('agent3@test.local')).toBeUndefined();

    const outcome = await invokeDevLogin({ email: 'agent3@test.local' });

    expect(outcome.loggedInAs).toBe('agent3@test.local');
    expect(outcome.sessionSaved).toBe(true);
    expect(outcome.redirect).toBe('/');

    // Created through the normal signup creation path: argon2id-hashed 'test' password (the
    // seeded test-user convention — interactive login with password 'test' works too), no roles.
    const created = await getUserRow('agent3@test.local');
    expect(created).toBeDefined();
    expect(created!.password?.startsWith('$argon2id$')).toBe(true);
    expect(await new PasswordHasher().verify(created!.password, 'test')).toBe(true);
    expect(created!.roles).toEqual([]);
    expect(created!.name).toBeTruthy();
  });

  it("the dev log-in's account is never held back: a new one is made confirmed, and an existing one the product holds back is confirmed; every other existing account signs in as it stands, its confirmed mark untouched", async () => {
    await invokeDevLogin({ email: 'confirmed.new@test.local' });

    expect((await getUserRow('confirmed.new@test.local'))!.emailVerified).toBe(true);

    // An account made before the product asked for the confirmation: not confirmed, a link outstanding.
    await getDbAsSystem().insert(tables.User, {
      name: 'Made before',
      email: 'made.before@test.local',
      password: 'test',
      emailVerified: false,
      emailVerificationToken: 'a-digest-of-an-older-link',
      emailVerificationTokenExpiration: moment().add(1, 'day'),
      roles: [],
    });
    const madeBefore = await getUserRow('made.before@test.local');
    // An account as a sign-up without an invite leaves it where the product asks: asked, not confirmed,
    // a link outstanding.
    await getDbAsSystem().insert(tables.User, {
      name: 'Signed up by the form',
      email: 'confirmed.existing@test.local',
      password: 'test',
      emailVerified: false,
      emailConfirmationAsked: true,
      emailVerificationToken: 'a-digest-of-a-link',
      emailVerificationTokenExpiration: moment().add(1, 'day'),
      roles: [],
    });

    productAsksForConfirmation(true);
    try {
      const asItStands = await invokeDevLogin({ email: 'made.before@test.local' });

      expect(asItStands.loggedInAs).toBe('made.before@test.local');
      expect(await getUserRow('made.before@test.local')).toEqual(madeBefore);

      const outcome = await invokeDevLogin({ email: 'confirmed.existing@test.local' });

      expect(outcome.loggedInAs).toBe('confirmed.existing@test.local');
      const existing = await getUserRow('confirmed.existing@test.local');
      expect(existing!.emailVerified).toBe(true);
      expect(existing!.emailVerificationToken ?? null).toBeNull();
      expect(existing!.name).toBe('Signed up by the form');
    } finally {
      productAsksForConfirmation(false);
    }
  });

  it('rejects a ?email outside the DEV_AUTO_LOGIN_EMAIL domain with 400 — no session, no account', async () => {
    const outcome = await invokeDevLogin({ email: 'intruder@evil.example' });

    expect(outcome.status).toBe(400);
    expect(outcome.loggedInAs).toBeUndefined();
    expect(outcome.sessionSaved).toBe(false);
    expect(outcome.redirect).toBeUndefined();
    expect(await getUserRow('intruder@evil.example')).toBeUndefined();
  });

  it('refuses a ?email a machine-account declaration owns with 400 in plain words — no session, no row', async () => {
    // The declared machine accounts of the build are the list signup refuses from; the dev door
    // creates missing accounts through the same function and must answer the way its other
    // refusals do — in words, not as an unhandled throw.
    class DeclaredMachineAccount extends MachineAccount {
      id = 'declared-machine';
      email = 'declared.machine@test.local';
      accountName = 'Declared machine';
      roles = [];
      secretName = 'declared-machine-secret';
    }
    const repo = SourceRepository.get() as unknown as { namedObjectCache: Record<string, unknown[]> };
    repo.namedObjectCache['@proteinjs/db/SourceRecordLoader'] = [
      {
        qualifiedName: '@proteinjs/user-server-test/DeclaredMachineAccount',
        packageName: '@test/declarer',
        object: new DeclaredMachineAccount(),
      },
    ];
    try {
      const outcome = await invokeDevLogin({ email: 'declared.machine@test.local' });

      expect(outcome.status).toBe(400);
      expect(String(outcome.body)).toContain(`This address can't be registered.`);
      expect(outcome.loggedInAs).toBeUndefined();
      expect(outcome.sessionSaved).toBe(false);
      expect(outcome.redirect).toBeUndefined();
      expect(await getUserRow('declared.machine@test.local')).toBeUndefined();
    } finally {
      delete repo.namedObjectCache['@proteinjs/db/SourceRecordLoader'];
    }
  });

  it('establishes a session for a declared machine account whose row the boot sync made — the door creates nothing, the account signs in as it stands', async () => {
    // The dev door exists so automated dev-loop testing can self-serve a session for any account of
    // the build — a declared machine account's included, once the boot sync has created its row. The
    // door never CREATES one (the case above); an existing row is signed in like any other account's.
    class SyncedMachineAccount extends MachineAccount {
      id = 'synced-machine';
      email = 'synced.machine@test.local';
      accountName = 'Synced machine';
      roles = [];
      secretName = 'synced-machine-secret';
    }
    const declaration = new SyncedMachineAccount();
    const repo = SourceRepository.get() as unknown as { namedObjectCache: Record<string, unknown[]> };
    repo.namedObjectCache['@proteinjs/db/SourceRecordLoader'] = [
      {
        qualifiedName: '@proteinjs/user-server-test/SyncedMachineAccount',
        packageName: '@test/declarer',
        object: declaration,
      },
    ];
    // The row as the boot sync writes it from the declaration: sync-owned, the machine marker set, no password.
    await getDbAsSystem().insert(tables.User, { ...declaration.record, isLoadedFromSource: true } as never);
    try {
      const outcome = await invokeDevLogin({ email: declaration.email });

      expect(outcome.status).toBeUndefined();
      expect(outcome.redirect).toBe('/');
      expect(outcome.loggedInAs).toBe(declaration.email);
      expect(outcome.sessionRegenerated).toBe(true);
      expect(outcome.sessionSaved).toBe(true);
      const row = await getUserRow(declaration.email);
      expect(row?.machine).toBe(true);
      expect(row?.isLoadedFromSource).toBe(true);
      expect(row?.password ?? null).toBeNull();
    } finally {
      delete repo.namedObjectCache['@proteinjs/db/SourceRecordLoader'];
      await getDbAsSystem().delete(tables.User, { email: declaration.email });
    }
  });

  it('rejects a malformed same-domain ?email with 400 — no session, no stray account', async () => {
    // The observed shape: an unencoded `+` in the query decodes to a space, so
    // `?email=brent+shareproof-a@...` arrived as `brent shareproof-a@...` and minted a stray
    // account. The domain rail alone let it through (the domain half was fine).
    const malformed = 'brent shareproof-a@test.local';

    const outcome = await invokeDevLogin({ email: malformed });

    expect(outcome.status).toBe(400);
    expect(String(outcome.body)).toMatch(/not a valid email/i);
    expect(String(outcome.body)).toMatch(/%2B/); // the remedy: percent-encode the `+`
    expect(outcome.loggedInAs).toBeUndefined();
    expect(outcome.sessionSaved).toBe(false);
    expect(outcome.redirect).toBeUndefined();
    expect(await getUserRow(malformed)).toBeUndefined();
  });

  it('still accepts a plus-addressed ?email once it is encoded (the fan-out convention)', async () => {
    const outcome = await invokeDevLogin({ email: 'agent6+lane-a@test.local' });

    expect(outcome.loggedInAs).toBe('agent6+lane-a@test.local');
    expect(outcome.sessionSaved).toBe(true);
    expect(outcome.redirect).toBe('/');
    expect(await getUserRow('agent6+lane-a@test.local')).toBeDefined();
  });

  it('404s with neither switch (DEVELOPMENT and DEV_LOOP_DOORS unset), even with a ?email', async () => {
    delete process.env.DEVELOPMENT;

    const outcome = await invokeDevLogin({ email: 'agent4@test.local' });

    expect(outcome.status).toBe(404);
    expect(outcome.loggedInAs).toBeUndefined();
    expect(await getUserRow('agent4@test.local')).toBeUndefined();
  });

  it('opens under the dev-loop switch alone (DEV_LOOP_DOORS=1, DEVELOPMENT unset — a hosted development deployment): a session for a same-domain ?email, redirect to /', async () => {
    delete process.env.DEVELOPMENT;
    process.env.DEV_LOOP_DOORS = '1';

    const outcome = await invokeDevLogin({ email: 'agent7@test.local' });

    expect(outcome.status).toBeUndefined();
    expect(outcome.loggedInAs).toBe('agent7@test.local');
    expect(outcome.sessionRegenerated).toBe(true);
    expect(outcome.sessionSaved).toBe(true);
    expect(outcome.redirect).toBe('/');
    expect(await getUserRow('agent7@test.local')).toBeDefined();
  });

  it('404s under DEV_LOOP_DOORS=1 when DEV_AUTO_LOGIN_EMAIL is unset — the double gate holds under the new switch', async () => {
    delete process.env.DEVELOPMENT;
    process.env.DEV_LOOP_DOORS = '1';
    delete process.env.DEV_AUTO_LOGIN_EMAIL;

    const outcome = await invokeDevLogin({ email: 'agent8@test.local' });

    expect(outcome.status).toBe(404);
    expect(outcome.loggedInAs).toBeUndefined();
    expect(outcome.sessionSaved).toBe(false);
    expect(await getUserRow('agent8@test.local')).toBeUndefined();
  });

  it('404s when DEV_AUTO_LOGIN_EMAIL is unset, even with a ?email', async () => {
    delete process.env.DEV_AUTO_LOGIN_EMAIL;

    const outcome = await invokeDevLogin({ email: 'agent5@test.local' });

    expect(outcome.status).toBe(404);
    expect(outcome.loggedInAs).toBeUndefined();
    expect(await getUserRow('agent5@test.local')).toBeUndefined();
  });
});
