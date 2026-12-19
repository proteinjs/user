import { getDbAsSystem } from '@proteinjs/db';
import { SourceRepository } from '@proteinjs/reflection';
import { tables, User } from '@proteinjs/user';
import { DefaultAdminCredentials } from '../src/authentication/DefaultAdminCredentials';
import { userCache } from '../src/authorization/userCache';
import { productAsksForConfirmation } from './emailConfirmationHarness';
import { UserServerTestEnvironment } from './UserServerTestEnvironment';

const testEnv = new UserServerTestEnvironment();

type DefaultAdminCredentialsInternals = { CREDENTIALS: { username: string; password: string } | undefined };

/**
 * Missing-account session crash, red-before-green: a session can outlive its account (user row
 * deleted, or a dev auto-login for a never-created email). userCache.create looked the user up
 * and unconditionally `delete`d the password off the result — `db.get` returns undefined for a
 * missing row, the delete threw, and the rejection escaped wrapRoute's session-cache build
 * (outside its try/catch) as an unhandled rejection that downed the whole process.
 *
 * The seam: userCache.create resolves a missing account to the unauthenticated guest session —
 * the client sees no authenticated user and re-logs — never a throw.
 */
describe('userCache.create — session referencing a missing account', () => {
  beforeAll(async () => {
    await testEnv.beforeAll();
  });

  afterAll(async () => {
    productAsksForConfirmation(false);
    await testEnv.afterAll();
  });

  it('resolves to the unauthenticated guest session instead of throwing', async () => {
    // No user row exists for this email — the session simply still names it.
    const user = await userCache.create('stale-session', 'deleted-account@test.local');

    expect(user.id).toBe('guest');
    expect(user.roles).toEqual([]);
  });

  it('still resolves a real account normally', async () => {
    const created = await testEnv.createUser({ name: 'Real User', email: 'real-account@test.local' });

    const user = await userCache.create('live-session', 'real-account@test.local');

    expect(user.id).toBe(created.id);
    expect(user.email).toBe('real-account@test.local');
    expect((user as any).password).toBeUndefined();
  });

  it('where the product asks for it, a session whose account was asked to confirm as it was made answers as nobody, and as itself once confirmed; where no product asks, it answers as itself, as today', async () => {
    const account = await getDbAsSystem().insert(tables.User, {
      name: 'Signed up by the form',
      email: 'not-confirmed@test.local',
      password: 'test',
      emailVerified: false,
      emailConfirmationAsked: true,
      roles: [],
    });

    productAsksForConfirmation(false);
    expect((await userCache.create('a-session', 'not-confirmed@test.local')).id).toBe(account.id);

    productAsksForConfirmation(true);
    const heldBack = await userCache.create('a-session', 'not-confirmed@test.local');
    expect(heldBack.id).toBe('guest');
    expect(heldBack.roles).toEqual([]);

    await getDbAsSystem().update(tables.User, { id: account.id, emailVerified: true });
    const confirmed = await userCache.create('a-session', 'not-confirmed@test.local');
    expect(confirmed.id).toBe(account.id);
    expect(confirmed.email).toBe('not-confirmed@test.local');
  });

  it('where the product asks for it, an account made before it asked answers as itself, whatever its confirmed mark says: not confirmed, or never written', async () => {
    const db = getDbAsSystem();
    const notConfirmed = await db.insert(tables.User, {
      name: 'Made before, not confirmed',
      email: 'made-before-not-confirmed@test.local',
      password: 'test',
      emailVerified: false,
      roles: [],
    });
    const neverWritten = await db.insert(tables.User, {
      name: 'Made before, mark never written',
      email: 'made-before-never-written@test.local',
      password: 'test',
      roles: [],
    } as never);

    const rows = async () => [
      await db.get(tables.User, { id: notConfirmed.id }),
      await db.get(tables.User, { id: neverWritten.id }),
    ];
    const before = await rows();

    productAsksForConfirmation(true);
    expect((await userCache.create('a-session', 'made-before-not-confirmed@test.local')).id).toBe(notConfirmed.id);
    expect((await userCache.create('a-session', 'made-before-never-written@test.local')).id).toBe(neverWritten.id);
    // Neither row was written by being asked who it is.
    expect(await rows()).toEqual(before);
  });

  it('a default admin whose name is written with capitals answers as the admin in a session bound in lower case', async () => {
    const credentials = DefaultAdminCredentials as unknown as DefaultAdminCredentialsInternals;
    credentials.CREDENTIALS = { username: 'Admin@Test.Local', password: 'a password' };
    try {
      // The session as the one place a session is made binds it (establishSession): the address in lower case.
      const user = await userCache.create('admin-session', 'admin@test.local');

      expect(user.id).toBe('admin');
      expect(user.roles).toEqual(['admin']);
    } finally {
      credentials.CREDENTIALS = undefined;
    }
  });

  /**
   * The roles an account holds by rule: the record a request builds carries them in `derivedRoles`,
   * beside `roles` (given by hand, as the row stores them). One registered source answers them, and
   * the library keeps only a role the catalog knows and does not hold administrative
   * (`RolesCatalog.isAdministrative`: break-glass, admin-grant-only, or marked administrative).
   */
  describe('the roles an account holds by rule', () => {
    const DERIVED_ROLES_SOURCE = '@proteinjs/user/DerivedRolesSource';
    const ROLE_CATALOG_ENTRY = '@proteinjs/user/RoleCatalogEntry';
    const objectCache = () =>
      (SourceRepository.get() as unknown as { objectCache: Record<string, unknown[]> }).objectCache;
    const builtFor = async (email: string) =>
      (await userCache.create('a-session', email)) as User & { derivedRoles?: string[] };

    /** Registers the one source, answering `roles` for every account; returns its one method. */
    const registerSource = (roles: string[]) => {
      const getDerivedRoles = jest.fn(async (_account: Partial<User>) => roles);
      objectCache()[DERIVED_ROLES_SOURCE] = [{ getDerivedRoles }];
      return getDerivedRoles;
    };

    beforeAll(() => {
      objectCache()[ROLE_CATALOG_ENTRY] = [
        { role: 'reports', description: 'Read the reports' },
        { role: 'data-access', description: 'Compliance decrypt grant', adminGrantOnly: true },
        { role: 'roles-desk', description: 'Grant and revoke roles', administrative: true },
      ];
    });

    afterEach(() => {
      objectCache()[DERIVED_ROLES_SOURCE] = [];
    });

    afterAll(() => {
      delete objectCache()[DERIVED_ROLES_SOURCE];
      delete objectCache()[ROLE_CATALOG_ENTRY];
    });

    it('the record a request builds carries what a registered source answers, beside the roles given by hand', async () => {
      const account = await testEnv.createUser({ name: 'Holder', email: 'holds-by-rule@test.local', roles: ['dev'] });
      const asked = registerSource(['reports']);

      const user = await builtFor('holds-by-rule@test.local');

      expect(user.derivedRoles).toEqual(['reports']);
      expect(user.roles).toEqual(['dev']);
      // The source is asked about the account as the record holds it: by its id, without its password.
      expect(asked).toHaveBeenCalledTimes(1);
      expect(asked.mock.calls[0][0]).toMatchObject({ id: account.id, email: 'holds-by-rule@test.local' });
      expect(asked.mock.calls[0][0].password).toBeUndefined();
    });

    it('admin, an admin-grant-only role, a role marked administrative and a role the catalog does not know are dropped, whatever the source answers', async () => {
      await testEnv.createUser({ name: 'Answered much', email: 'answered-much@test.local' });
      registerSource(['admin', 'reports', 'data-access', 'roles-desk', 'never-declared']);

      const user = await builtFor('answered-much@test.local');

      expect(user.derivedRoles).toEqual(['reports']);
      expect(user.roles).toEqual([]);
    });

    it('a machine account is asked of no source', async () => {
      const machine = await testEnv.createUser({ name: 'A machine', email: 'machine-by-rule@test.local' });
      await getDbAsSystem().update(tables.User, { id: machine.id, isLoadedFromSource: true });
      const asked = registerSource(['reports']);

      const user = await builtFor('machine-by-rule@test.local');

      expect(user.derivedRoles).toEqual([]);
      expect(asked).not.toHaveBeenCalled();
    });
  });
});
