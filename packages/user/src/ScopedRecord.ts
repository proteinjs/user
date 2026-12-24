import {
  Columns,
  StringColumn,
  Record,
  withRecordColumns,
  getDb,
  Table,
  getColumnByName,
  getDerivedTables,
  getTables,
  Db,
} from '@proteinjs/db';
import { UserRepo } from './UserRepo';

export interface ScopedRecord extends Record {
  scope: string;
}

export const getScopedDb = getDb<ScopedRecord>;

export const getScopedDbAsSystem = <R extends ScopedRecord = ScopedRecord>() =>
  new Db<R>(undefined, undefined, undefined, true);

/**
 * The current user's id, for use as a scope value. Throws a NAMED error when there is no user in
 * the current context: `UserRepo.getUser()` degrades to `{ roles: [] }` when the session storage
 * has no data (e.g. a call outside a request's async context), and silently threading that
 * `undefined` into a scoped query produces a driver-level cryptic failure (Spanner:
 * "Value of type undefined not recognized" from `scope IN UNNEST([undefined])`) — hours of
 * misdirection, observed repeatedly in test-order sensitivity debugging. Fail loudly at the seam
 * that knows what went wrong instead.
 */
const requireScopeUserId = (operation: string): string => {
  const userId = new UserRepo().getUser().id;
  if (!userId) {
    throw new Error(
      `No user in scope context for a scoped ${operation}: Session data has no user in the current ` +
        `async context. Run as system for system-owned work, or ensure the caller runs within a ` +
        `session-seeded context (request handler / test environment).`
    );
  }
  return userId;
};

const getScopedRecordColumns = (accessibleScopes: string[] = []) => {
  return {
    scope: new StringColumn('scope', {
      defaultValue: async () => requireScopeUserId('write'),
      forceDefaultValue: (runAsSystem) => !runAsSystem,
      // Scope is write-once for non-system callers: forced on insert (above), and stripped from
      // update payloads — without this, a client-path update could reassign a row the caller owns
      // into ANOTHER user's scope (the row then acts under the victim: e.g. an executable routine
      // ticking in their session). System callers (reapers, migrations) may still move rows.
      immutable: (runAsSystem) => !runAsSystem,
      // A scoped row is its scope's own. A delete made as the system that takes, with a row, the rows that row
      // names takes only those of the row's own scope (`ColumnOptions.owner`).
      owner: true,
      // A caller READS the rows of their own scope and of the table's accessible scopes. A caller's update and
      // delete reach the rows of their own scope alone: the accessible scopes are for reading, and a row of one
      // is changed or removed by the system.
      addToQuery: async (qb, runAsSystem, operation) => {
        if (!runAsSystem) {
          const ownScope = requireScopeUserId('query');
          qb.condition({
            field: 'scope',
            operator: 'IN',
            value: operation === 'read' ? [ownScope, ...accessibleScopes] : [ownScope],
          });
        }
      },
      ui: { hidden: true },
    }),
  };
};

/**
 * Every scoped table: the ones declared in source, and the ones the database library made from a
 * declaration through `withScopedRecordColumns` (`getDerivedTables`: a property index's two
 * tables). A made table is no part of `getTables()`, and its rows are a scope's own all the same,
 * so code that reaches every scoped table (an account's erasure) reaches these with the rest.
 */
export function getScopedTables() {
  return [...getTables<ScopedRecord>(), ...getDerivedTables()].filter((table) => isScopedTable(table));
}

export function isScopedTable(table: Table<any>) {
  const scopeColumn = getColumnByName(table, getScopedRecordColumns().scope.name);
  return !!scopeColumn;
}

/** Declares a scoped table whose rows deliberately SURVIVE account purge (billing ledger,
 *  ops records — casing §7.2/§7.4). Rows become pseudonymous when the user row purges
 *  (scope keeps the bare 36-char id). Default is PURGE: a new scoped table is erased unless
 *  it declares otherwise — the safe default for a privacy obligation. */
export interface AccountPurgePolicy {
  readonly retainOnAccountPurge: true;
}
export function retainedOnAccountPurge(table: Table<any>): boolean {
  return (table as Table<any> & Partial<AccountPurgePolicy>).retainOnAccountPurge === true;
}

/**
 * Wrapper function to add default ScopedRecord columns to your table's columns.
 *
 * Note: using this requires an explicit dependency on moment@2.29.4 in your package (since transient dependencies are brittle by typescript's standards)
 *
 * @param columns your columns
 * @param accessibleScopes scopes whose rows every caller of the table may READ beside their own (rows the system
 *   writes for everyone). They are for reading: a caller's update and delete reach the caller's own scope alone.
 * @returns recordColumns & sourceRecordColumns & your columns
 */
export function withScopedRecordColumns<T extends ScopedRecord>(
  columns: Columns<Omit<T, keyof ScopedRecord>>,
  accessibleScopes?: string[]
): Columns<ScopedRecord> & Columns<Omit<T, keyof ScopedRecord>> {
  return Object.assign(
    Object.assign({}, getScopedRecordColumns(accessibleScopes)),
    withRecordColumns<Record>(columns) as any
  );
}

/**
 * Adds the `scope` column as the first column to the provided index.
 *
 * @param args Index to create (`unique: true` for a scoped UNIQUE index — name it with a
 * `_unique` suffix, matching schema-metadata classification)
 * @returns Index with `scope` column added first
 */
export function createScopedIndex<T extends ScopedRecord>(args: {
  columns: (keyof T)[];
  name?: string;
  unique?: boolean;
}): { columns: (keyof T)[]; name?: string; unique?: boolean } {
  if (args.columns.includes('scope')) {
    return args;
  }

  return { columns: ['scope', ...args.columns], name: args.name, ...(args.unique ? { unique: true } : {}) };
}
