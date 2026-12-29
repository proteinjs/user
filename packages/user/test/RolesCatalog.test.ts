import { SourceRepository } from '@proteinjs/reflection';
import { AdminRole, RoleCatalogEntry, RolesCatalog } from '../src/RolesCatalog';

/**
 * The roles catalog backs the admin pick-list and the Roles service's grant validation: known
 * roles are the built-in break-glass 'admin' plus consumer-registered `RoleCatalogEntry`
 * implementations. Registration rides the SourceRepository like every Loadable; tests seed the
 * objectCache the same way the shared-record suite does.
 */

const ROLE_CATALOG_ENTRY = '@proteinjs/user/RoleCatalogEntry';

const registerEntries = (entries: RoleCatalogEntry[]) => {
  (SourceRepository.get() as any).objectCache[ROLE_CATALOG_ENTRY] = entries;
};

describe('RolesCatalog', () => {
  afterEach(() => {
    registerEntries([]);
  });

  it(`always contains the built-in break-glass admin role, even with nothing registered`, () => {
    registerEntries([]);
    const admin = RolesCatalog.getEntry('admin');
    expect(admin).toBeDefined();
    expect(admin!.breakGlass).toBe(true);
    expect(admin!.description.length).toBeGreaterThan(0);
  });

  it('lists consumer-registered roles beside admin', () => {
    registerEntries([
      { role: 'ops', description: 'Run the ops cockpit' },
      { role: 'dev', description: 'Use dev tools' },
    ]);
    const roles = RolesCatalog.getEntries().map((entry) => entry.role);
    expect(roles).toEqual(['admin', 'ops', 'dev']);
    expect(RolesCatalog.isKnownRole('ops')).toBe(true);
    expect(RolesCatalog.isKnownRole('made-up')).toBe(false);
  });

  it(`admin cannot be redefined by a consumer entry (the built-in wins)`, () => {
    registerEntries([{ role: 'admin', description: 'not break-glass', breakGlass: false }]);
    const entries = RolesCatalog.getEntries().filter((entry) => entry.role === 'admin');
    expect(entries).toHaveLength(1);
    expect(entries[0].breakGlass).toBe(true);
  });

  it('break-glass and admin-grant-only roles are administrative; a flagged role is; an unflagged role and an unknown string are not', () => {
    registerEntries([
      { role: 'data-access', description: 'Read compliance data', adminGrantOnly: true },
      { role: 'users', description: 'Manage people', administrative: true },
      { role: 'dev', description: 'Use dev tools' },
    ]);
    expect(RolesCatalog.isAdministrative('admin')).toBe(true);
    expect(RolesCatalog.isAdministrative('data-access')).toBe(true);
    expect(RolesCatalog.isAdministrative('users')).toBe(true);
    expect(RolesCatalog.isAdministrative('dev')).toBe(false);
    expect(RolesCatalog.isAdministrative('a-retired-role')).toBe(false);
  });

  it('an admin-grant-only role that says it is exempt needs no second factor and stays administrative; every other role needs one exactly when it is administrative', () => {
    registerEntries([
      { role: 'pilot', description: 'Named by an admin', adminGrantOnly: true, secondFactorExempt: true },
      { role: 'data-access', description: 'Read compliance data', adminGrantOnly: true },
      { role: 'users', description: 'Manage people', administrative: true },
      { role: 'dev', description: 'Use dev tools' },
    ]);
    expect(RolesCatalog.needsSecondFactor('pilot')).toBe(false);
    expect(RolesCatalog.isAdministrative('pilot')).toBe(true);
    expect(RolesCatalog.needsSecondFactor('admin')).toBe(true);
    expect(RolesCatalog.needsSecondFactor('data-access')).toBe(true);
    expect(RolesCatalog.needsSecondFactor('users')).toBe(true);
    expect(RolesCatalog.needsSecondFactor('dev')).toBe(false);
    expect(RolesCatalog.needsSecondFactor('a-retired-role')).toBe(false);
  });

  it('a role that says it is exempt still needs a second factor when it is break-glass, when it is not admin-grant-only, and when it is marked administrative', () => {
    registerEntries([
      {
        role: 'break-glass-too',
        description: 'A second break-glass role',
        breakGlass: true,
        adminGrantOnly: true,
        secondFactorExempt: true,
      },
      { role: 'users', description: 'Manage people', administrative: true, secondFactorExempt: true },
      {
        role: 'data-access',
        description: 'Read compliance data',
        adminGrantOnly: true,
        administrative: true,
        secondFactorExempt: true,
      },
    ]);
    const needs = (role: string) => [role, RolesCatalog.needsSecondFactor(role)];
    expect([needs('break-glass-too'), needs('users'), needs('data-access')]).toEqual([
      ['break-glass-too', true],
      ['users', true],
      ['data-access', true],
    ]);
  });

  it(`the reflection registration of the built-in AdminRole dedupes against the built-in`, () => {
    // In a real bundle the source graph registers AdminRole itself; the catalog must not list
    // admin twice.
    registerEntries([new AdminRole()]);
    expect(RolesCatalog.getEntries().filter((entry) => entry.role === 'admin')).toHaveLength(1);
  });
});
