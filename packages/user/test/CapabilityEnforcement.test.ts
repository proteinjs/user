import { UserRepo } from '../src/UserRepo';

import moment from 'moment';
import {
  Db,
  DbDriver,
  getDb,
  getDbAsSystem,
  ObjectColumn,
  QueryBuilder,
  QueryBuilderFactory,
  Reference,
  ReferenceArray,
  ReferenceArrayColumn,
  StringColumn,
  Table,
  TableServiceAuth,
} from '@proteinjs/db';
import { KnexDriver } from '@proteinjs/db-driver-knex';
import {
  addScopeRootDeleteAccess,
  getSharedDb,
  getSharedDbAsSystem,
  SharedRecord,
  withSharedRecordColumns,
} from '../src/SharedRecord';
import { AccessGrant, AccessGrantTable } from '../src/tables/AccessGrantTable';
import { AccessInvite, AccessInviteTable } from '../src/tables/AccessInviteTable';
import { Session, SessionData, SessionDataStorage } from '@proteinjs/server-api';
import { SourceRepository } from '@proteinjs/reflection';
import { tables } from '../src/tables/tables';

/**
 * Capability-enforcement floor (the sharing-capability bug set, 2026-08-20). A live probe on the
 * dev server proved four ways a caller could exceed their granted capability; these tests pin the
 * server-side floor that closes them, at the layer that owns each hole.
 *
 * HOLE 1 — privilege escalation: any caller who knows a resource id could insert an admin/owner
 *   AccessGrant for THEMSELVES (from a read grant, or from zero/revoked access), because
 *   AccessGrantTable.onBeforeInsert opened with a read-scoped `resource.get()` escape hatch that
 *   returned undefined for a no-access caller and SKIPPED the admin check.
 * HOLE 2 — row injection: a SharedRecord insert had no capability check at all; supplying
 *   `permissionSource` explicitly skipped the owner-grant default, so any authenticated caller
 *   could attach a row into ANY resource's permission scope.
 * DEFECT 3 — silent refusal: a read holder's id-targeted content write matched 0 rows and returned
 *   a silent 0, indistinguishable from a legit no-op — a tool reports false success. It must now
 *   surface a typed RecordAccessError, WITHOUT mis-flagging a genuine 0-row write.
 *
 * Outcome bar: assertions are against real grant state / persisted rows read back as system, never
 * against a call merely "succeeding".
 */

export interface SharedItem extends SharedRecord {
  name: string;
  /** ReferenceArrayColumn — exercises the updateArrayMembership write shape. */
  related?: ReferenceArray<SharedItem>;
  /** Plain-JSON ObjectColumn — exercises the updatePreserving write shape. */
  meta?: any;
}

class TestSessionDataStorage implements SessionDataStorage {
  environment = 'node' as 'node';
  static SESSION_DATA: { [id: string]: SessionData } = {};
  setData(data: SessionData) {
    TestSessionDataStorage.SESSION_DATA['sessionData'] = data;
  }
  getData(): SessionData {
    return TestSessionDataStorage.SESSION_DATA['sessionData'];
  }
}

const users = [0, 1, 2].map((i) => ({
  name: `Test user${i}`,
  email: `test.user${i}`,
  password: 'test',
  emailVerified: false,
  roles: [] as string[],
  created: moment(),
  updated: moment(),
  id: `user${i}`,
}));

export class SharedItemTable extends Table<SharedItem> {
  name = 'user_test_shared_item';
  auth: Table<SharedItem>['auth'] = {
    db: { all: 'authenticated' },
    service: { all: 'authenticated' },
  };
  columns = withSharedRecordColumns<SharedItem>({
    name: new StringColumn('name'),
    related: new ReferenceArrayColumn<SharedItem>('related', 'user_test_shared_item', false),
    meta: new ObjectColumn<any>('meta'),
  });
}

export interface ChoosingItem extends SharedRecord {
  name: string;
}

/** A shared table that chooses `writersDeleteAttachedRows`. Its rows' scopes are rows of this same table. */
export class ChoosingItemTable extends Table<ChoosingItem> {
  name = 'user_test_choosing_item';
  auth: Table<ChoosingItem>['auth'] = {
    db: { all: 'authenticated' },
    service: { all: 'authenticated' },
  };
  columns = withSharedRecordColumns<ChoosingItem>(
    { name: new StringColumn('name') },
    { writersDeleteAttachedRows: true }
  );
}

export interface ChoosingNote extends SharedRecord {
  text: string;
}

/** A shared table that chooses it too, and whose rows' scopes are rows of ANOTHER table: the one above. */
export class ChoosingNoteTable extends Table<ChoosingNote> {
  name = 'user_test_choosing_note';
  auth: Table<ChoosingNote>['auth'] = {
    db: { all: 'authenticated' },
    service: { all: 'authenticated' },
  };
  columns = withSharedRecordColumns<ChoosingNote>(
    { text: new StringColumn('text') },
    { permissionSourceTableName: 'user_test_choosing_item', writersDeleteAttachedRows: true }
  );
}

const dbDriver = new KnexDriver({ host: 'localhost', user: 'root', password: '', dbName: 'test' });
const userRepo = new UserRepo();
const sharedItemTable = new SharedItemTable() as Table<SharedItem>;
const choosingItemTable = new ChoosingItemTable() as Table<ChoosingItem>;
const choosingNoteTable = new ChoosingNoteTable() as Table<ChoosingNote>;

const dropTable = async (table: Table<any>) => {
  if (await dbDriver.getKnex().schema.withSchema(dbDriver.getDbName()).hasTable(table.name)) {
    await dbDriver.getKnex().schema.withSchema(dbDriver.getDbName()).dropTable(table.name);
  }
};

const runAs = (userIndex: number) => userRepo.setUser(users[userIndex]);

const grantsFor = async (userId: string, resourceId: string): Promise<AccessGrant[]> => {
  const qb = new QueryBuilderFactory()
    .getQueryBuilder(tables.AccessGrant)
    .condition({ field: 'principal', operator: '=', value: userId })
    .condition({ field: 'resource', operator: '=', value: resourceId })
    .condition({ field: 'resourceTable', operator: '=', value: sharedItemTable.name });
  return await getDbAsSystem().query(tables.AccessGrant, qb);
};

const levelsFor = async (userId: string, resourceId: string) =>
  (await grantsFor(userId, resourceId)).map((grant) => grant.accessLevel).sort();

describe('Sharing capability enforcement floor', () => {
  beforeAll(async () => {
    (SourceRepository.get() as any).objectCache['@proteinjs/db/DefaultDbDriverFactory'] = [
      { getDbDriver: () => dbDriver },
    ];
    (SourceRepository.get() as any).objectCache['@proteinjs/server-api/SessionDataStorage'] = [
      new TestSessionDataStorage(),
    ];
    (SourceRepository.get() as any).objectCache['@proteinjs/db/Table'] = [
      tables.AccessGrant,
      tables.AccessInvite,
      sharedItemTable,
      choosingItemTable,
      choosingNoteTable,
    ];
    (SourceRepository.get() as any).objectCache['@proteinjs/user-auth/AuthenticatedUserRepo'] = [userRepo];

    Session.setData({ sessionId: 'test-session', user: 'guest', data: {} });
    runAs(0);

    if (dbDriver.start) {
      await dbDriver.start();
    }

    jest.spyOn(Db, 'getDefaultDbDriver').mockImplementation(() => dbDriver);
  });

  beforeEach(async () => {
    await dbDriver.getTableManager().loadTable(sharedItemTable);
    await dbDriver.getTableManager().loadTable(choosingItemTable);
    await dbDriver.getTableManager().loadTable(choosingNoteTable);
    await dbDriver.getTableManager().loadTable(tables.AccessGrant);
    await dbDriver.getTableManager().loadTable(tables.AccessInvite);
  });

  afterEach(async () => {
    await dropTable(sharedItemTable);
    await dropTable(choosingItemTable);
    await dropTable(choosingNoteTable);
    await dropTable(new AccessGrantTable());
    await dropTable(new AccessInviteTable());
  });

  afterAll(() => {
    if (dbDriver.stop) {
      dbDriver.stop();
    }
  });

  // ————————————————————————————————— HOLE 1 —————————————————————————————————

  it('HOLE 1 — a zero-access caller cannot self-grant admin', async () => {
    runAs(0);
    const item = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'owned by user0' });

    // user1 holds NO grant and only knows the id.
    runAs(1);
    await expect(
      getDb().insert(tables.AccessGrant, {
        principal: new Reference('user', users[1].id),
        resource: new Reference(sharedItemTable.name, item.id),
        resourceTable: sharedItemTable.name,
        accessLevel: 'admin',
      })
    ).rejects.toThrow();

    expect(await levelsFor(users[1].id, item.id)).toEqual([]);
  });

  it('HOLE 1 — a read holder cannot self-escalate to admin (grant stays read)', async () => {
    runAs(0);
    const item = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'owned by user0' });
    // Owner grants user1 read.
    await getDb().insert(tables.AccessGrant, {
      principal: new Reference('user', users[1].id),
      resource: new Reference(sharedItemTable.name, item.id),
      resourceTable: sharedItemTable.name,
      accessLevel: 'read',
    });

    runAs(1);
    await expect(
      getDb().insert(tables.AccessGrant, {
        principal: new Reference('user', users[1].id),
        resource: new Reference(sharedItemTable.name, item.id),
        resourceTable: sharedItemTable.name,
        accessLevel: 'admin',
      })
    ).rejects.toThrow();

    expect(await levelsFor(users[1].id, item.id)).toEqual(['read']);
  });

  it('HOLE 1 — a revoked caller (grants still owned by the real owner) cannot self-grant admin', async () => {
    runAs(0);
    const item = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'owned by user0' });

    // user1 once had write, now revoked — the owner's grant still exists, so this is not a fresh
    // bootstrap; the caller must not be able to re-mint themselves any access.
    runAs(1);
    await expect(
      getDb().insert(tables.AccessGrant, {
        principal: new Reference('user', users[1].id),
        resource: new Reference(sharedItemTable.name, item.id),
        resourceTable: sharedItemTable.name,
        accessLevel: 'admin',
      })
    ).rejects.toThrow();

    expect(await levelsFor(users[1].id, item.id)).toEqual([]);
  });

  // ————————————————————————————————— HOLE 2 —————————————————————————————————

  it('HOLE 2 — a caller cannot inject a row into a resource scope it lacks write on', async () => {
    runAs(0);
    const victim = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'user0 doc' });

    // user1 has no grant on the victim doc; it explicitly points a NEW row at the victim's
    // permission scope (the explicit permissionSource is what skips the owner-grant default).
    runAs(1);
    await expect(
      getSharedDb().insert(sharedItemTable, {
        name: 'injected row',
        permissionSource: new Reference(sharedItemTable.name, victim.id),
        permissionSourceTable: sharedItemTable.name,
      } as Partial<SharedItem> as SharedItem)
    ).rejects.toThrow();

    // Nothing landed in the victim's scope as system truth.
    const rowsInVictimScope = await getSharedDbAsSystem().query(sharedItemTable, {
      permissionSource: victim.id,
    } as any);
    expect(rowsInVictimScope.map((r) => r.name)).not.toContain('injected row');
  });

  it('HOLE 2 — a write holder CAN insert a row into a scope it has write on (positive path)', async () => {
    runAs(0);
    const doc = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'user0 doc' });
    await getDb().insert(tables.AccessGrant, {
      principal: new Reference('user', users[1].id),
      resource: new Reference(sharedItemTable.name, doc.id),
      resourceTable: sharedItemTable.name,
      accessLevel: 'write',
    });

    runAs(1);
    const child = await getSharedDb().insert(sharedItemTable, {
      name: 'legit child',
      permissionSource: new Reference(sharedItemTable.name, doc.id),
      permissionSourceTable: sharedItemTable.name,
    } as Partial<SharedItem> as SharedItem);

    const persisted = await getSharedDbAsSystem().get(sharedItemTable, { id: child.id });
    expect(persisted?.name).toBe('legit child');
  });

  // ————————————————————————————————— DEFECT 3 —————————————————————————————————

  it('DEFECT 3 — a read holder id-targeted write surfaces a typed RecordAccessError', async () => {
    runAs(0);
    const item = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'original' });
    await getDb().insert(tables.AccessGrant, {
      principal: new Reference('user', users[1].id),
      resource: new Reference(sharedItemTable.name, item.id),
      resourceTable: sharedItemTable.name,
      accessLevel: 'read',
    });

    runAs(1);
    let caught: any;
    try {
      await getSharedDb().update(sharedItemTable, { id: item.id, name: 'hacked' });
    } catch (e) {
      caught = e;
    }
    expect(caught).toBeDefined();
    expect(caught?.name).toBe('RecordAccessError');

    // And nothing was persisted.
    const persisted = await getSharedDbAsSystem().get(sharedItemTable, { id: item.id });
    expect(persisted?.name).toBe('original');
  });

  it('DEFECT 3 — a genuinely absent-row write is NOT mis-flagged (legit 0, no throw)', async () => {
    runAs(0);
    // Owner updates an id that does not exist — a real no-op, must return 0 and not throw.
    const count = await getSharedDb().update(sharedItemTable, { id: 'does-not-exist', name: 'x' });
    expect(count).toBe(0);
  });

  it('DEFECT 3 — a write holder updating a row it can write is NOT mis-flagged', async () => {
    runAs(0);
    const item = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'original' });
    await getDb().insert(tables.AccessGrant, {
      principal: new Reference('user', users[1].id),
      resource: new Reference(sharedItemTable.name, item.id),
      resourceTable: sharedItemTable.name,
      accessLevel: 'write',
    });

    runAs(1);
    // Same-value update: MySQL may report 0 changed rows — must NOT be flagged as a denial.
    await expect(getSharedDb().update(sharedItemTable, { id: item.id, name: 'original' })).resolves.not.toThrow?.();
    // A real edit persists.
    await getSharedDb().update(sharedItemTable, { id: item.id, name: 'edited by writer' });
    const persisted = await getSharedDbAsSystem().get(sharedItemTable, { id: item.id });
    expect(persisted?.name).toBe('edited by writer');
  });

  it('DEFECT 3 — a read holder updateArrayMembership is a typed refusal, not a silent 0', async () => {
    runAs(0);
    const item = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'original' });
    await getDb().insert(tables.AccessGrant, {
      principal: new Reference('user', users[1].id),
      resource: new Reference(sharedItemTable.name, item.id),
      resourceTable: sharedItemTable.name,
      accessLevel: 'read',
    });

    runAs(1);
    let caught: any;
    try {
      await getSharedDb().updateArrayMembership(sharedItemTable, {
        recordId: item.id,
        columnPropertyName: 'related',
        ops: [{ op: 'add', id: 'some-ref-id', afterId: null }],
      });
    } catch (e) {
      caught = e;
    }
    // Before the fix this bailed with a silent `return 0` (row filtered out by the write scope),
    // indistinguishable from a legit no-op. It must now surface the same typed refusal as update.
    expect(caught?.name).toBe('RecordAccessError');

    const persisted = await getSharedDbAsSystem().get(sharedItemTable, { id: item.id });
    expect(persisted?.related?._ids ?? []).toEqual([]);
  });

  it('DEFECT 3 — a read holder updatePreserving is a typed refusal, not a silent 0', async () => {
    runAs(0);
    const item = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'original', meta: { a: 1 } });
    await getDb().insert(tables.AccessGrant, {
      principal: new Reference('user', users[1].id),
      resource: new Reference(sharedItemTable.name, item.id),
      resourceTable: sharedItemTable.name,
      accessLevel: 'read',
    });

    runAs(1);
    let caught: any;
    try {
      await getSharedDb().updatePreserving(sharedItemTable, { id: item.id, meta: { a: 2 } } as Partial<SharedItem>, [
        { columnPropertyName: 'meta', paths: ['a'] },
      ]);
    } catch (e) {
      caught = e;
    }
    expect(caught?.name).toBe('RecordAccessError');

    const persisted = await getSharedDbAsSystem().get(sharedItemTable, { id: item.id });
    expect(persisted?.meta).toEqual({ a: 1 });
  });

  it('DEFECT 3 — a write holder updateArrayMembership is NOT mis-flagged (positive path)', async () => {
    runAs(0);
    const item = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'original' });
    await getDb().insert(tables.AccessGrant, {
      principal: new Reference('user', users[1].id),
      resource: new Reference(sharedItemTable.name, item.id),
      resourceTable: sharedItemTable.name,
      accessLevel: 'write',
    });

    runAs(1);
    await getSharedDb().updateArrayMembership(sharedItemTable, {
      recordId: item.id,
      columnPropertyName: 'related',
      ops: [{ op: 'add', id: 'ref-a', afterId: null }],
    });
    const persisted = await getSharedDbAsSystem().get(sharedItemTable, { id: item.id });
    expect(persisted?.related?._ids ?? []).toEqual(['ref-a']);
  });

  // ————————————————————————————————— AN INVITE'S ROW —————————————————————————————————

  it("an access invite's row at the table's own doors: a signed-in caller's own Db mints through the mint's check, and the break-glass admin's also reads; nobody's changes or removes; the table service's gate admits the admin's reads and nothing more", async () => {
    runAs(0);
    const item = await getSharedDb().insert(sharedItemTable, { name: 'user0 doc' });
    /** A mint as the invite service makes one: an insert through the caller's own Db. */
    const mint = async () =>
      await getDb().insert(tables.AccessInvite, {
        resource: new Reference(sharedItemTable.name, item.id),
        resourceTable: sharedItemTable.name,
        accessLevel: 'read',
        tokenExpiresAt: moment().add(7, 'days'),
      } as Partial<AccessInvite> as AccessInvite);
    const asAdmin = () => userRepo.setUser({ ...users[2], roles: ['admin'] });
    const callers: [string, () => void, boolean][] = [
      ['a person who holds nothing on the resource', () => runAs(1), false],
      ['the minter', () => runAs(0), false],
      // A role that is not the admin's reads nothing: the read is the break-glass admin's alone.
      ['a person with another role', () => userRepo.setUser({ ...users[2], roles: ['people-desk'] }), false],
      ['the break-glass admin', asAdmin, true],
    ];
    const roads: [string, 'reads' | 'writes', (invite: AccessInvite) => Promise<unknown>][] = [
      ['a read', 'reads', () => getDb().query(tables.AccessInvite, {})],
      ['a read by id', 'reads', (invite) => getDb().get(tables.AccessInvite, { id: invite.id })],
      ['a count', 'reads', () => getDb().getRowCount(tables.AccessInvite)],
      ['a change', 'writes', (invite) => getDb().update(tables.AccessInvite, { id: invite.id, accessLevel: 'write' })],
      ['a removal', 'writes', (invite) => getDb().delete(tables.AccessInvite, { id: invite.id })],
    ];

    // Each caller on each road, one invite a try: what the caller is told, and whether the row stands as minted.
    // A read is the admin's alone; a change and a removal are nobody's but the system's.
    const outcomes: [string, string, string | undefined, boolean][] = [];
    const expected: typeof outcomes = [];
    for (const [caller, act, isAdmin] of callers) {
      for (const [road, kind, take] of roads) {
        runAs(0);
        const invite = await mint();
        act();
        let refusal: string | undefined;
        try {
          await take(invite);
        } catch (error) {
          refusal = (error as Error).name;
        }
        const kept = await getDbAsSystem().get(tables.AccessInvite, { id: invite.id });
        outcomes.push([caller, road, refusal, kept?.accessLevel === 'read' && kept?.token === invite.token]);
        expected.push([caller, road, isAdmin && kind === 'reads' ? undefined : 'TableAuthError', true]);
      }
    }
    expect(outcomes).toEqual(expected);

    // The mint's own check stands: a person who holds nothing on the resource mints nothing.
    runAs(1);
    await expect(mint()).rejects.toThrow();

    // The table service's gate, asked before anything is run: a signed-in person is told no for every method,
    // by the table's name; the admin's reads are admitted and the admin's writes are told no the same way.
    const gate = new TableServiceAuth();
    const row = { id: 'any', accessLevel: 'write' };
    const methods: [string, 'reads' | 'writes', unknown[]][] = [
      ['query', 'reads', [tables.AccessInvite, {}]],
      ['get', 'reads', [tables.AccessInvite, { id: 'any' }]],
      ['getRowCount', 'reads', [tables.AccessInvite]],
      ['insert', 'writes', [tables.AccessInvite, row]],
      ['update', 'writes', [tables.AccessInvite, row]],
      ['updatePreserving', 'writes', [tables.AccessInvite, row, []]],
      [
        'updateArrayMembership',
        'writes',
        [tables.AccessInvite, { recordId: 'any', columnPropertyName: 'acceptedBy', ops: [] }],
      ],
      ['delete', 'writes', [tables.AccessInvite, { id: 'any' }]],
    ];
    const told: [string, string, string][] = [];
    const due: typeof told = [];
    for (const [who, act, isAdmin] of [
      ['a person', () => runAs(1), false],
      ['the break-glass admin', asAdmin, true],
    ] as const) {
      act();
      for (const [method, kind, args] of methods) {
        let answer: string;
        try {
          answer = gate.canAccess(method, args as any[]) ? 'admitted' : 'not admitted';
        } catch (error) {
          const refusal = error as Error;
          answer = `${refusal.name}, naming the table: ${refusal.message.includes(tables.AccessInvite.name)}`;
        }
        told.push([who, method, answer]);
        due.push([who, method, isAdmin && kind === 'reads' ? 'admitted' : 'ServiceError, naming the table: true']);
      }
    }
    expect(told).toEqual(due);
  });

  // ————————————————————————————————— REGRESSIONS —————————————————————————————————

  it('REGRESSION — owner create/update/delete positive path still works', async () => {
    runAs(0);
    const item = await getSharedDb().insert(sharedItemTable, { name: 'owner doc' });
    // Bootstrap owner grant exists.
    expect(await levelsFor(users[0].id, item.id)).toEqual(['owner']);

    const updated = await getSharedDb().update(sharedItemTable, { id: item.id, name: 'owner edit' });
    expect(updated).toBe(1);

    const deleted = await getSharedDb().delete(sharedItemTable, { id: item.id });
    expect(deleted).toBe(1);
  });

  it('REGRESSION — an admin can still grant access to another user', async () => {
    runAs(0);
    const item = await getSharedDb().insert(sharedItemTable, { name: 'owner doc' });

    const grant = await getDb().insert(tables.AccessGrant, {
      principal: new Reference('user', users[1].id),
      resource: new Reference(sharedItemTable.name, item.id),
      resourceTable: sharedItemTable.name,
      accessLevel: 'write',
    });
    expect(grant.id).toBeDefined();
    expect(await levelsFor(users[1].id, item.id)).toEqual(['write']);
  });

  it('REGRESSION — system-context writes (maintenance) still succeed for any actor', async () => {
    runAs(1);
    // A non-admin actor's system-context write (e.g. an op-ledger journal) is unaffected.
    const item = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'system row' });
    const count = await getSharedDbAsSystem().update(sharedItemTable, { id: item.id, name: 'system edit' });
    expect(count).toBe(1);
    const persisted = await getSharedDbAsSystem().get(sharedItemTable, { id: item.id });
    expect(persisted?.name).toBe('system edit');
  });

  // ————————————————————————————————— WHO DELETES A ROW ATTACHED TO A SCOPE —————————————————————————————————
  //
  // `writersDeleteAttachedRows` (SharedRecord's options): a table's own choice. Left out, a delete reaches a row
  // only for a caller who holds admin or owner on the row's permission source, whatever the row is. Chosen, a row
  // ATTACHED to a scope is also reached for a caller who holds write on that scope, and a SCOPE ROOT is reached as
  // before. Every outcome below is a row read back as the system.

  /** A grant written as the system: the level `userIndex` holds on a scope that is a row of `sourceTable`. */
  const grantOn = async (
    userIndex: number,
    sourceTable: Table<any>,
    resourceId: string,
    accessLevel: AccessGrant['accessLevel']
  ) => {
    await getDbAsSystem().insert(tables.AccessGrant, {
      principal: new Reference('user', users[userIndex].id),
      resource: new Reference(sourceTable.name, resourceId),
      resourceTable: sourceTable.name,
      accessLevel,
    });
  };

  /** What a query that names no id asks for: every row attached to this scope, the scope's own row among them. */
  const everyRowOfTheScope = <T extends SharedRecord>(table: Table<T>, scopeId: string) =>
    new QueryBuilderFactory()
      .getQueryBuilder(table)
      .condition({ field: 'permissionSource', operator: '=', value: scopeId as any });

  const refusalOf = async (attempt: () => Promise<unknown>): Promise<string | undefined> => {
    try {
      await attempt();
      return undefined;
    } catch (error: any) {
      return error?.name;
    }
  };

  it('ATTACHED ROWS: a table that makes no choice keeps its rule, and a write holder deletes neither an attached row nor the scope root', async () => {
    runAs(0);
    const root = await getSharedDbAsSystem().insert(sharedItemTable, { name: 'root' });
    const attached = await getSharedDbAsSystem().insert(sharedItemTable, {
      name: 'attached',
      permissionSource: new Reference(sharedItemTable.name, root.id),
      permissionSourceTable: sharedItemTable.name,
    } as Partial<SharedItem> as SharedItem);
    await grantOn(1, sharedItemTable, root.id, 'write');

    runAs(1);
    expect(await getSharedDb().delete(sharedItemTable, { id: attached.id })).toBe(0);
    expect(await getSharedDb().delete(sharedItemTable, everyRowOfTheScope(sharedItemTable, root.id))).toBe(0);

    const standing = await getSharedDbAsSystem().query(sharedItemTable, everyRowOfTheScope(sharedItemTable, root.id));
    expect(standing.map((row) => row.name).sort()).toEqual(['attached', 'root']);
  });

  it('ATTACHED ROWS: a table that chooses writersDeleteAttachedRows lets a write holder delete a row attached to the scope, by its id and by a query that names no id, and never the scope root; a read holder deletes nothing; the owner still deletes the root', async () => {
    runAs(0);
    const root = await getSharedDbAsSystem().insert(choosingItemTable, { name: 'root' });
    const attach = async (name: string) =>
      await getSharedDbAsSystem().insert(choosingItemTable, {
        name,
        permissionSource: new Reference(choosingItemTable.name, root.id),
        permissionSourceTable: choosingItemTable.name,
      } as Partial<ChoosingItem> as ChoosingItem);
    const first = await attach('first');
    await attach('second');
    await attach('third');
    // A row attached to the scope that is ALSO named by a grant of the write holder's own: the choice leaves it to
    // the rule a scope root has, because a row whose own id is among the caller's grants is never reached by it.
    const granted = await attach('named by a grant');
    await grantOn(1, choosingItemTable, root.id, 'write');
    await grantOn(1, choosingItemTable, granted.id, 'write');
    await grantOn(2, choosingItemTable, root.id, 'read');
    const names = async () =>
      (await getSharedDbAsSystem().query(choosingItemTable, everyRowOfTheScope(choosingItemTable, root.id)))
        .map((row) => row.name)
        .sort();

    // A read holder: refused by name for a row by its id, and a query that names no id reaches nothing.
    runAs(2);
    expect(await refusalOf(() => getSharedDb().delete(choosingItemTable, { id: first.id }))).toBe('RecordAccessError');
    expect(await getSharedDb().delete(choosingItemTable, everyRowOfTheScope(choosingItemTable, root.id))).toBe(0);
    expect(await names()).toEqual(['first', 'named by a grant', 'root', 'second', 'third']);

    // A write holder: the attached row by its id, and never the scope root by its id.
    runAs(1);
    expect(await getSharedDb().delete(choosingItemTable, { id: first.id })).toBe(1);
    expect(await getSharedDb().delete(choosingItemTable, { id: root.id })).toBe(0);
    expect(await names()).toEqual(['named by a grant', 'root', 'second', 'third']);

    // A write holder, by a query that names no id: every attached row it may reach, and never the scope root.
    expect(await getSharedDb().delete(choosingItemTable, everyRowOfTheScope(choosingItemTable, root.id))).toBe(2);
    expect(await names()).toEqual(['named by a grant', 'root']);

    // The owner: the rule a scope root has is as it was.
    runAs(0);
    expect(await getSharedDb().delete(choosingItemTable, { id: granted.id })).toBe(1);
    expect(await getSharedDb().delete(choosingItemTable, { id: root.id })).toBe(1);
    expect(await names()).toEqual([]);
  });

  it('ATTACHED ROWS: a table that chooses it and whose scopes are rows of another table lets a write holder on the scope delete its rows; a read holder deletes nothing; the scope stands', async () => {
    runAs(0);
    const root = await getSharedDbAsSystem().insert(choosingItemTable, { name: 'root' });
    const note = async (text: string) =>
      await getSharedDbAsSystem().insert(choosingNoteTable, {
        text,
        permissionSource: new Reference(choosingItemTable.name, root.id),
      } as Partial<ChoosingNote> as ChoosingNote);
    const first = await note('first');
    await note('second');
    await grantOn(1, choosingItemTable, root.id, 'write');
    await grantOn(2, choosingItemTable, root.id, 'read');
    const texts = async () =>
      (await getSharedDbAsSystem().query(choosingNoteTable, everyRowOfTheScope(choosingNoteTable, root.id)))
        .map((row) => row.text)
        .sort();

    runAs(2);
    expect(await refusalOf(() => getSharedDb().delete(choosingNoteTable, { id: first.id }))).toBe('RecordAccessError');
    expect(await getSharedDb().delete(choosingNoteTable, everyRowOfTheScope(choosingNoteTable, root.id))).toBe(0);
    expect(await texts()).toEqual(['first', 'second']);

    runAs(1);
    expect(await getSharedDb().delete(choosingNoteTable, { id: first.id })).toBe(1);
    expect(await getSharedDb().delete(choosingNoteTable, everyRowOfTheScope(choosingNoteTable, root.id))).toBe(1);
    expect(await texts()).toEqual([]);
    expect((await getSharedDbAsSystem().get(choosingItemTable, { id: root.id }))?.name).toBe('root');
  });

  it('ATTACHED ROWS: what a delete of a scope root asks is handed out on its own, and it is admin or owner whatever the table chose', async () => {
    runAs(0);
    const root = await getSharedDbAsSystem().insert(choosingItemTable, { name: 'root' });
    const attached = await getSharedDbAsSystem().insert(choosingItemTable, {
      name: 'attached',
      permissionSource: new Reference(choosingItemTable.name, root.id),
      permissionSourceTable: choosingItemTable.name,
    } as Partial<ChoosingItem> as ChoosingItem);
    await grantOn(1, choosingItemTable, root.id, 'write');
    /** How many of the rows named are reached under the scope root's own rule, counted as the system. */
    const reachedUnderTheRootsRule = async (ids: string[]) => {
      const qb = new QueryBuilder<ChoosingItem>(choosingItemTable.name).condition({
        field: 'id',
        operator: 'IN',
        value: ids as any,
      });
      await addScopeRootDeleteAccess(qb);
      return await getDbAsSystem().getRowCount(choosingItemTable, qb);
    };

    runAs(1);
    expect(await reachedUnderTheRootsRule([root.id, attached.id])).toBe(0);
    runAs(0);
    expect(await reachedUnderTheRootsRule([root.id, attached.id])).toBe(2);
  });
});
