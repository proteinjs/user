import moment from 'moment';
import { Db, Table, getDbAsSystem } from '@proteinjs/db';
import { SpannerDriver } from '@proteinjs/db-driver-spanner';
import { SpannerEmulatorProvisioner, getDropTestTable } from '@proteinjs/db-driver-spanner/test';
import { tables as fileTables } from '@proteinjs/db-file';
import { Session, type SessionData, type SessionDataStorage } from '@proteinjs/server-api';
import { SourceRepository } from '@proteinjs/reflection';
import { tables as userTables, User, UserRepo } from '@proteinjs/user';

/** In-memory SessionDataStorage seeded into the SourceRepository cache (tests don't load the
 *  generated source graph, so `Session` would otherwise find no implementation). */
class TestSessionDataStorage implements SessionDataStorage {
  environment = 'node' as const;
  private static data: SessionData;

  setData(data: SessionData) {
    TestSessionDataStorage.data = data;
  }

  getData(): SessionData {
    return TestSessionDataStorage.data;
  }
}

type SourceRepositoryInternals = { objectCache: Record<string, unknown[]> };

/**
 * Emulator-backed test environment for user-server integration tests (Spanner emulator on
 * SPANNER_EMULATOR_HOST, provisioned on demand). Same shape as chat-server's ChatTestEnvironment:
 * seed deterministic session storage + db driver into the SourceRepository cache, load the tables
 * the suites touch, drop them on the way out.
 */
export class UserServerTestEnvironment {
  readonly spannerDriver = new SpannerDriver({
    projectId: 'proteinjs-test',
    instanceName: 'proteinjs-test',
    databaseName: 'test',
  });
  private dropTestTable = getDropTestTable(this.spannerDriver);
  private userRepo = new UserRepo();

  async beforeAll() {
    // The emulator wipes its in-memory instances on any container restart (and CI service
    // containers start empty) — self-provision so suites never depend on out-of-band setup.
    await SpannerEmulatorProvisioner.ensureProvisioned({
      projectId: 'proteinjs-test',
      instanceName: 'proteinjs-test',
      databaseName: 'test',
    });
    const objectCache = (SourceRepository.get() as unknown as SourceRepositoryInternals).objectCache;
    objectCache['@proteinjs/server-api/SessionDataStorage'] = [new TestSessionDataStorage()];
    objectCache['@proteinjs/db/DefaultDbDriverFactory'] = [{ getDbDriver: () => this.spannerDriver }];
    // No shared window store registered: the counted throttle windows use the library's own
    // per-process store (the suites load src, never the generated source graph).
    objectCache['@proteinjs/user-server/DefaultThrottleWindowStoreFactory'] = [];
    // No sign-up guard registered: the signup route's no-invite road allows every submission
    // (the library's own default), as a deployment with no registration does — a suite that
    // registers one seeds this key itself.
    objectCache['@proteinjs/user-server/DefaultSignupGuard'] = [];
    // No relying party declared: no passkey second factor, as a deployment that declares none
    // has none — a suite that declares one seeds this key itself.
    objectCache['@proteinjs/user-server/PasskeyRelyingParty'] = [];
    // No email-confirmation rule registered: the confirmation is not asked (the library's own
    // default), as in a deployment with no registration — a suite that registers one seeds this key
    // itself (emailConfirmationHarness).
    objectCache['@proteinjs/user-server/DefaultEmailConfirmationConfigFactory'] = [];
    // No product answer registered: no way of signing in is on for every account, as in a
    // deployment that registers none — a suite that turns one on seeds this key itself.
    objectCache['@proteinjs/user-server/EnabledSignInMethods'] = [];
    Session.setData({
      sessionId: 'test-session',
      user: 'guest',
      data: {},
    });

    await this.loadTables(userTables);
    await this.loadTables(fileTables);
  }

  async afterAll() {
    await this.dropTables(fileTables);
    await this.dropTables(userTables);
    SpannerEmulatorProvisioner.release();
  }

  /** Insert a user row (as system) and return it. */
  async createUser(args: { name: string; email: string; roles?: string[] }): Promise<User> {
    return await getDbAsSystem().insert(userTables.User, {
      name: args.name,
      email: args.email,
      password: 'test',
      emailVerified: true,
      roles: args.roles ?? [],
    });
  }

  /** Seed the session cache with `user` — the identity service calls and scoped db ops run under. */
  actAs(user: User) {
    this.userRepo.setUser(user);
  }

  private async loadTables(tables: { [key: string]: Table<any> }) {
    const dbDriver = Db.getDefaultDbDriver();
    for (const table of Object.values(tables)) {
      await dbDriver.getTableManager().loadTable(table);
    }
  }

  private async dropTables(tables: { [key: string]: Table<any> }) {
    for (const table of Object.values(tables)) {
      await this.dropTestTable(table);
    }
  }
}
