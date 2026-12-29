import { SourceRepository } from '@proteinjs/reflection';
import { Session, type SessionData, type SessionDataStorage } from '@proteinjs/server-api';
import { RoleCatalogEntry, User, UserRepo } from '@proteinjs/user';
import { SecondFactorGate } from '../src/authentication/SecondFactorGate';
import { AdministrativeAccountGuard } from '../src/authorization/AdministrativeAccountGuard';
import { LogCapture } from './LogCapture';

/**
 * The server's seam on the roles catalog: the two classes that ask it about an administrative
 * role, each with its own question. The second-factor gate asks whether a role needs a second
 * factor (`RolesCatalog.needsSecondFactor`); the account guard asks whether it is administrative
 * (`RolesCatalog.isAdministrative`). One kind of role answers the first no and the second yes: an
 * admin-grant-only role whose entry says it is exempt.
 *
 * No rows are read here: each answer is a function of the catalog, the declared relying party and
 * the caller's roles, seeded where the generated source graph would put them. The suites that
 * drive the two classes through their doors (the log-in route, the account services) read rows.
 */

/** In-memory session storage: the caller's account is read from the session's data. */
class MemorySessionDataStorage implements SessionDataStorage {
  environment = 'node' as const;
  private data?: SessionData;

  setData(data: SessionData) {
    this.data = data;
  }

  getData(): SessionData {
    return this.data as SessionData;
  }
}

describe('the roles catalog, as the second-factor gate and the account guard ask it', () => {
  const objectCache = (SourceRepository.get() as unknown as { objectCache: Record<string, unknown[]> }).objectCache;
  const seeded: Record<string, unknown[]> = {
    '@proteinjs/server-api/SessionDataStorage': [new MemorySessionDataStorage()],
    '@proteinjs/user-auth/AuthenticatedUserRepo': [new UserRepo()],
    // Beside the built-in admin: an admin-grant-only role that says it is exempt, a plain
    // admin-grant-only role, and an ordinary one.
    '@proteinjs/user/RoleCatalogEntry': [
      { role: 'pilot', description: 'Named by an admin', adminGrantOnly: true, secondFactorExempt: true },
      { role: 'data-access', description: 'Read compliance data', adminGrantOnly: true },
      { role: 'people-desk', description: 'Manage user records' },
    ] as RoleCatalogEntry[],
    '@proteinjs/user-server/PasskeyRelyingParty': [
      { getRelyingParty: () => ({ id: 'example.test', origin: 'https://app.example.test', name: 'Example' }) },
    ],
  };
  const before: Record<string, unknown[]> = {};
  const actAs = (caller: Pick<User, 'id' | 'roles'>) => new UserRepo().setUser(caller as User);

  beforeAll(() => {
    for (const key of Object.keys(seeded)) {
      before[key] = objectCache[key];
      objectCache[key] = seeded[key];
    }
    Session.setData({ sessionId: 'test-session', user: 'guest', data: {} });
  });

  afterAll(() => {
    for (const key of Object.keys(seeded)) {
      objectCache[key] = before[key];
    }
  });

  it('where a relying party is declared, the gate asks no second factor of an account whose only role says it is exempt, and asks one of an account holding that role beside a role that needs one', () => {
    const gate = new SecondFactorGate();

    expect(gate.mustUse({ roles: ['pilot'] })).toBe(false);
    expect(gate.mustUse({ roles: ['pilot', 'people-desk'] })).toBe(false);
    expect(gate.mustUse({ roles: ['pilot', 'data-access'] })).toBe(true);
    expect(gate.mustUse({ roles: ['data-access'] })).toBe(true);
  });

  it('the guard counts a role that says it is exempt as administrative: an address change on an account holding it alone is refused for a caller without admin', async () => {
    actAs({ id: 'people-desk-account', roles: ['people-desk'] });

    await LogCapture.during(async () => {
      expect(() =>
        new AdministrativeAccountGuard().refuseUnlessAllowed('address change', {
          id: 'pilot-account',
          roles: ['pilot'],
        })
      ).toThrow(/only an admin/i);
    });
  });
});
