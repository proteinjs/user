import {
  Db,
  ObjectColumn,
  StringColumn,
  Table,
  Record,
  ReferenceArray,
  ReferenceArrayColumn,
  withRecordColumns,
} from '@proteinjs/db';
import { KnexDriver } from '@proteinjs/db-driver-knex';
import { SourceRepository } from '@proteinjs/reflection';
import { Session, SessionData, SessionDataStorage } from '@proteinjs/server-api';
import { ScopedRecord, getScopedTables, withScopedRecordColumns } from '../src/ScopedRecord';
import { User } from '../src/tables/UserTable';
import { UserRepo } from '../src/UserRepo';

export interface Favorite extends Record {
  name: string;
  scope?: string;
}

const veronicaUser = { name: 'Veronica', email: 'veroni@cake.com' };
const kevinUser = { name: 'Kevin', email: 'kev@tron.com' };
const veronicaScope = 'vvvveronica';
const kevinScope = 'kevinnn';
export class FavoriteTable extends Table<Favorite> {
  name = 'user_test_user';
  // The suite pins scope-column query injection with NO user in context at all; UserAuth is
  // fail-closed, so the table door must not consult it. Public keeps the subject under test
  // (the scope column) the only filter.
  auth: Table<Favorite>['auth'] = {
    db: { all: 'public' },
    service: { all: 'public' },
  };
  columns: Table<Favorite>['columns'] = withRecordColumns<Favorite>({
    name: new StringColumn('name'),
    scope: new StringColumn('scope', {
      defaultValue: async (table: any, favorite: Favorite) =>
        favorite.name.startsWith(veronicaUser.name) ? veronicaScope : kevinScope,
      addToQuery: async (qb) => {
        qb.condition({
          field: 'scope',
          operator: 'IN',
          value: [veronicaScope],
        });
      },
    }),
  });
}

interface Clipping extends ScopedRecord {
  text: string;
}

interface Folder extends ScopedRecord {
  name: string;
  clippings?: ReferenceArray<Clipping> | null;
}

/** A scoped table, declared the way a consumer declares one. */
class ClippingTable extends Table<Clipping> {
  name = 'user_test_scoped_clipping';
  auth: Table<Clipping>['auth'] = {
    db: { all: 'public' },
    service: { all: 'public' },
  };
  columns = withScopedRecordColumns<Clipping>({
    text: new StringColumn('text'),
  });
}

/** A scoped table whose rows name clippings, and take them along when they are deleted. */
class FolderTable extends Table<Folder> {
  name = 'user_test_scoped_folder';
  auth: Table<Folder>['auth'] = {
    db: { all: 'public' },
    service: { all: 'public' },
  };
  columns = withScopedRecordColumns<Folder>({
    name: new StringColumn('name'),
    clippings: new ReferenceArrayColumn<Clipping>('clippings', 'user_test_scoped_clipping', true),
  });
}

interface Notice extends ScopedRecord {
  text: string;
}

/** The scope of rows the system writes for every caller of a table to read. */
const everyonesScope = 'everyones';

/** A scoped table that names an accessible scope, declared the way a consumer declares rows every caller reads. */
class NoticeTable extends Table<Notice> {
  name = 'user_test_scoped_notice';
  auth: Table<Notice>['auth'] = {
    db: { all: 'public' },
    service: { all: 'public' },
  };
  columns = withScopedRecordColumns<Notice>(
    {
      text: new StringColumn('text'),
    },
    [everyonesScope]
  );
}

interface Ledger extends ScopedRecord {
  facts?: { [property: string]: unknown } | null;
}

/** A scoped table whose JSON column asks the database library for an index, made as scoped tables too. */
class LedgerTable extends Table<Ledger> {
  name = 'user_test_scoped_ledger';
  columns = withScopedRecordColumns<Ledger>({
    facts: new ObjectColumn<Ledger['facts']>('facts', { propertyIndex: { columns: withScopedRecordColumns } }),
  });
  indexes: Table<Ledger>['indexes'] = [{ columns: ['scope'], name: 'user_test_scoped_ledger_scope' }];
}

/** The session a suite's caller stands in: the scope column asks it who the caller is. */
class TestSessionDataStorage implements SessionDataStorage {
  environment = 'node' as const;
  private data: SessionData | undefined;

  setData(data: SessionData) {
    this.data = data;
  }

  getData(): SessionData {
    return this.data as SessionData;
  }
}

const getTable = (tableName: string) => {
  for (const table of [new FavoriteTable(), new ClippingTable(), new FolderTable(), new NoticeTable()]) {
    if (table.name == tableName) {
      return table;
    }
  }

  throw new Error('Cannot find test table');
};

const dbDriver = new KnexDriver(
  {
    host: 'localhost',
    user: 'root',
    password: '',
    dbName: 'test',
  },
  getTable
);

const dropTable = async (table: Table<any>) => {
  if (await dbDriver.getKnex().schema.withSchema(dbDriver.getDbName()).hasTable(table.name)) {
    await dbDriver.getKnex().schema.withSchema(dbDriver.getDbName()).dropTable(table.name);
  }
};

const db = new Db(dbDriver, getTable);

describe('Scoped Record', () => {
  beforeAll(async () => {
    if (dbDriver.start) {
      await dbDriver.start();
    }

    await dbDriver.getTableManager().loadTable(new FavoriteTable());
    await dbDriver.getTableManager().loadTable(new ClippingTable());
    await dbDriver.getTableManager().loadTable(new FolderTable());
  });

  afterAll(async () => {
    await dropTable(new FavoriteTable());
    await dropTable(new FolderTable());
    await dropTable(new ClippingTable());

    if (dbDriver.stop) {
      await dbDriver.stop();
    }
  });

  test('Query scoped records', async () => {
    const favoriteTable: Table<Favorite> = new FavoriteTable();
    await db.insert(favoriteTable, { name: `${veronicaUser.name}_favorite1` });
    await db.insert(favoriteTable, { name: `${veronicaUser.name}_favorite2` });
    await db.insert(favoriteTable, { name: `${veronicaUser.name}_favorite3` });
    await db.insert(favoriteTable, { name: `${kevinUser.name}_favorite1` });
    await db.insert(favoriteTable, { name: `${kevinUser.name}_favorite2` });
    const favorites = await db.query(favoriteTable, {});
    expect(favorites.length).toBe(3);
  });

  test('a delete made as the system takes, with a scoped row, only the rows it names in its own scope', async () => {
    const systemDb = new Db(dbDriver, getTable, undefined, true);
    const clippings: Table<Clipping> = new ClippingTable();
    const folders: Table<Folder> = new FolderTable();
    const own = await systemDb.insert(clippings, { text: 'own', scope: veronicaScope });
    const anothers = await systemDb.insert(clippings, { text: 'of another scope', scope: kevinScope });
    const folder = await systemDb.insert(folders, {
      name: 'a folder',
      scope: veronicaScope,
      clippings: new ReferenceArray<Clipping>(clippings.name, [own.id, anothers.id]),
    });

    await systemDb.delete(folders, { id: folder.id });

    expect(await systemDb.query(folders, {})).toEqual([]);
    expect((await systemDb.query(clippings, {})).map((clipping) => clipping.text)).toEqual(['of another scope']);
  });

  test('the scoped tables answer the tables the database library made through the scoped function', () => {
    const ledgers = new LedgerTable();
    // The tables one start declares in source: the ledger and nothing else.
    const objects = jest
      .spyOn(SourceRepository.get(), 'objects')
      .mockImplementation(((type: string) => (type === '@proteinjs/db/Table' ? [ledgers] : [])) as any);
    try {
      expect(getScopedTables().map((table) => table.name)).toEqual(
        expect.arrayContaining([ledgers.name, `${ledgers.name}_facts_index`, `${ledgers.name}_facts_properties`])
      );
    } finally {
      objects.mockRestore();
    }
  });

  describe('a table that names an accessible scope', () => {
    const notices: Table<Notice> = new NoticeTable();
    const systemDb = new Db<Notice>(dbDriver, getTable, undefined, true);
    const callersDb = new Db<Notice>(dbDriver, getTable);
    const texts = async (asWhom: Db<Notice>) => (await asWhom.query(notices, {})).map((notice) => notice.text).sort();

    beforeAll(async () => {
      (SourceRepository.get() as any).objectCache['@proteinjs/server-api/SessionDataStorage'] = [
        new TestSessionDataStorage(),
      ];
      Session.setData({ sessionId: 'test-session', user: 'guest', data: {} });
      new UserRepo().setUser({ ...veronicaUser, id: veronicaScope, roles: [] } as unknown as User);
      await dbDriver.getTableManager().loadTable(notices);
    });

    afterAll(async () => {
      await dropTable(notices);
    });

    test('a caller reads the rows of the accessible scope beside their own, and changes or removes only their own; the system changes and removes any', async () => {
      const everyones = await systemDb.insert(notices, { text: 'for everyone', scope: everyonesScope });
      await systemDb.insert(notices, { text: 'of another caller', scope: kevinScope });
      const own = await callersDb.insert(notices, { text: 'her own' });
      expect(own.scope).toBe(veronicaScope);

      // READ: her own row and the accessible scope's, never another caller's.
      expect(await texts(callersDb)).toEqual(['for everyone', 'her own']);

      // WRITE AND DELETE: each names the accessible scope's row by its id and reaches nothing.
      expect(await callersDb.update(notices, { id: everyones.id, text: 'changed by her' })).toBe(0);
      expect(await callersDb.update(notices, { text: 'changed by her' }, { text: 'for everyone' })).toBe(0);
      expect(await callersDb.delete(notices, { id: everyones.id })).toBe(0);
      expect(await callersDb.delete(notices, { text: 'for everyone' })).toBe(0);
      expect(await texts(systemDb)).toEqual(['for everyone', 'her own', 'of another caller']);

      // Her own row she changes and removes.
      expect(await callersDb.update(notices, { id: own.id, text: 'her own, changed' })).toBe(1);
      expect(await texts(callersDb)).toEqual(['for everyone', 'her own, changed']);
      expect(await callersDb.delete(notices, { id: own.id })).toBe(1);

      // The system changes and removes a row of the accessible scope.
      expect(await systemDb.update(notices, { id: everyones.id, text: 'for everyone, by the system' })).toBe(1);
      expect(await texts(callersDb)).toEqual(['for everyone, by the system']);
      expect(await systemDb.delete(notices, { id: everyones.id })).toBe(1);
      expect(await texts(systemDb)).toEqual(['of another caller']);
    });
  });
});
