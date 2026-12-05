import {
  Columns,
  Db,
  QueryBuilder,
  Record,
  RecordAccessError,
  Table,
  getColumnByName,
  getDb,
  getDbAsSystem,
  getDefaultTransactionContextFactory,
  getTables,
  withRecordColumns,
  Reference,
  DynamicReferenceColumn,
  DynamicReferenceTableNameColumn,
} from '@proteinjs/db';
import { Logger } from '@proteinjs/logger';

import { AccessGrant, AccessGrantTable } from './tables/AccessGrantTable';
import { NoPrincipalError } from './NoPrincipalError';
import { UserRepo } from './UserRepo';
import { UserTable } from './tables/UserTable';
import { tables } from './tables/tables';

/** Levels that satisfy a WRITE capability on a permission source (read ⊂ write ⊂ admin ⊂ owner). */
const WRITE_ACCESS_LEVELS: AccessGrant['accessLevel'][] = ['write', 'admin', 'owner'];

/** Levels that satisfy a DELETE of a scope root: ending a scope is its admins' and its owners'. */
const SCOPE_ROOT_DELETE_ACCESS_LEVELS: AccessGrant['accessLevel'][] = ['admin', 'owner'];

/**
 * The resources of `resourceTable` on which `principal` holds a grant at one of `levels`: the
 * subquery a row's permission source (or its own id) is compared with. A new builder on every
 * call, because a builder is one node of the query it is put into.
 */
function resourcesGrantedAt(
  principal: string,
  levels: AccessGrant['accessLevel'][],
  resourceTable: string
): QueryBuilder {
  const subQuery = new QueryBuilder(tables.AccessGrant.name);
  subQuery.select({
    fields: ['resource'],
  });

  subQuery.condition({
    field: 'principal',
    operator: '=',
    value: principal,
  });

  subQuery.condition({
    field: 'accessLevel',
    operator: 'IN',
    value: levels,
  });

  subQuery.condition({
    field: 'resourceTable',
    operator: '=',
    value: resourceTable,
  });

  return subQuery;
}

/**
 * The caller's principal for a grant-scoped `operation` on `table`: the session user's id. With
 * access grants enforced there is no grant-scoped operation without one — a context with no session
 * user (a background executor, a boot- or deploy-time migration, a socket event callback, a startup
 * task's timer) refuses HERE, by name, instead of threading `undefined` into the grant subquery and
 * failing in the query builder with a message that names neither the table nor the caller
 * (`Must not pass in undefined for value in condition … principal` — a stack-walk to attribute,
 * every time). Only reached with grants enforced and outside a system
 * db: every caller below checks both first, so a session user and a skipped-grants run see no change.
 */
function requirePrincipal(table: string, operation: string): string {
  const principal = new UserRepo().getUser().id;
  if (!principal) {
    throw new NoPrincipalError({ table, operation });
  }
  return principal;
}

/**
 * Does the CURRENT caller hold a write-or-greater grant on the given permission source? Queries
 * the caller's own grants directly as SYSTEM — never through the read-scoped `resource.get()` that
 * let a no-access caller's undefined fetch skip the check (the escalation-hole shape). This is the
 * one owner for "can this caller write into this permission scope", shared by the insert guard and
 * the zero-row write refusal below. `on` names the table and operation being guarded, for the
 * no-principal refusal.
 */
async function callerHasWriteAccess(
  permissionSourceId: string,
  permissionSourceTableName: string,
  on: { table: string; operation: string }
): Promise<boolean> {
  const principal = requirePrincipal(on.table, on.operation);
  const memo = transactionGrantMemo();
  const key = `${principal}|${permissionSourceTableName}|${permissionSourceId}`;
  const proven = memo?.get(key);
  if (proven !== undefined) {
    return proven;
  }
  const qb = new QueryBuilder(tables.AccessGrant.name);
  qb.condition({ field: 'principal', operator: '=', value: principal });
  qb.condition({ field: 'resource', operator: '=', value: permissionSourceId });
  qb.condition({ field: 'resourceTable', operator: '=', value: permissionSourceTableName });
  qb.condition({ field: 'accessLevel', operator: 'IN', value: WRITE_ACCESS_LEVELS });
  const grants = await getDbAsSystem<AccessGrant>().query(tables.AccessGrant, qb);
  const held = grants.length > 0;
  memo?.set(key, held);
  return held;
}

/**
 * THE GRANTS ONE TRANSACTION HAS ALREADY PROVEN: {@link callerHasWriteAccess} is answered once per
 * (principal, permission source) inside a transaction and reused for every later row of the same
 * transaction — a transaction that attaches many rows to one scope (a document's whole subtree
 * written in one unit) asks the grant table once, not once per row. Inside a read-write transaction
 * every ask is a serial round trip, so the row count was the trip count. Keyed by the transaction's
 * own object, a memo lives exactly as long as its transaction and never crosses one (a WeakMap,
 * released with it). Outside a transaction nothing is memoized — every lone insert asks, as it
 * always has.
 *
 * The one window the memo opens: a grant revoked inside the same transaction, after it was proven,
 * is not asked again — the transaction's own earlier proof stands until it commits or aborts.
 */
const grantsProvenInTransaction = new WeakMap<object, Map<string, boolean>>();

/** The current transaction's memo, created on first use; undefined outside a transaction. */
function transactionGrantMemo(): Map<string, boolean> | undefined {
  const transaction = getDefaultTransactionContextFactory()?.getTransactionContext().currentTransaction;
  if (!transaction || typeof transaction !== 'object') {
    return undefined;
  }
  let memo = grantsProvenInTransaction.get(transaction);
  if (!memo) {
    memo = new Map();
    grantsProvenInTransaction.set(transaction, memo);
  }
  return memo;
}

/**
 * Is this insert a SCOPE ROOT — a row that is its OWN permission source, in its own table? The
 * one shape that creates a brand-new permission scope (vs. attaching a row to an existing one).
 * Both halves matter: a derived-source row (a Task carrying its Thought's scope) can share the
 * root's id without being a root, and a row pointing at a same-id record in another table is an
 * attach, not a birth.
 */
function isScopeRootInsert(table: Table<any>, insertObj: any, sourceId: string, sourceTable: string): boolean {
  return sourceId === insertObj.id && sourceTable === table.name;
}

export interface SharedRecord<T extends SharedRecord = any> extends Record {
  permissionSource: Reference<T>;
  permissionSourceTable: string;
}

export const getSharedDb = getDb<SharedRecord>;
export const getSharedDbWithOverride = getDb<Omit<SharedRecord, 'permissionSource'>>;

export const getSharedDbAsSystem = <R extends SharedRecord = SharedRecord>() =>
  new Db<R>(undefined, undefined, undefined, true);

/**
 * When true, skips AccessGrant creation during inserts and skips the
 * permission subquery filter on reads. Use in test environments where
 * AccessGrant accumulation degrades Spanner emulator performance.
 *
 * The flag lives on the global object (window in browser, globalThis elsewhere) rather than in
 * module scope: per-package installs can put multiple live copies of @proteinjs/user in one
 * process (each sibling package's nested node_modules hosts its own copy), and module-scoped
 * state splits per copy — a caller toggling one copy while the AccessGrant closures enforce
 * from another (silent authz-toggle no-op, 2026-08-14 incident). Anchoring on the global gives
 * every copy the same state — same pattern as reflection's SourceRepository and db's
 * ReferenceCache.
 */
const SKIP_ACCESS_GRANTS_GLOBAL_KEY = '__proteinjs_user_skipAccessGrants';

const getGlobal = (): any => (typeof window !== 'undefined' ? window : globalThis);

export function setSkipAccessGrants(value: boolean) {
  getGlobal()[SKIP_ACCESS_GRANTS_GLOBAL_KEY] = value;
}

export function skipAccessGrantsEnabled(): boolean {
  return getGlobal()[SKIP_ACCESS_GRANTS_GLOBAL_KEY] === true;
}

type SharedRecordOptions = {
  permissionSourceTableName?: string;
  permissionSourceDefaultValue?: (table: Table<any>, insertObj: any & Record) => Promise<any>;
  /**
   * WHO DELETES A ROW THAT IS ATTACHED TO A SCOPE. A table's own choice, and a table that leaves it
   * out keeps the rule every shared table has had.
   *
   * A shared row is one of two things. A SCOPE ROOT is its own permission source, in its own table:
   * the row grants are given on. Every other row is ATTACHED to a scope: its permission source is
   * another row, and it is read and written through that row's grants.
   *
   * Left out (the default): a delete reaches a row only for a caller who holds `admin` or `owner` on
   * the row's permission source, whether the row is a scope root or attached to one.
   *
   * `true`: a row ATTACHED to a scope is also reached by the delete of a caller who holds `write` on
   * that scope, which is what an insert of the same row asks (`onBeforeInsert`). A caller who may
   * put a row into a scope may then take it out again. A SCOPE ROOT is reached as before, for
   * `admin` or `owner` alone: deleting it ends the scope, and that is not a write into it.
   *
   * How the delete tells the two apart: it leaves out every row whose own id is among the resources
   * the caller holds `write` on. A scope root the caller could reach by `write` is always such a
   * row, so no scope root is ever reached by this choice. An attached row that a grant of the
   * caller's also names by its own id is left out with them, and keeps the `admin` or `owner` rule.
   * In a table whose rows' scopes are rows of ANOTHER table (`permissionSourceTableName`) no row is
   * a scope root, so every row is attached and `write` on its scope reaches it.
   *
   * Nothing else moves with it: reads, writes and inserts ask what they asked, a delete by one id
   * that reached no row is still refused by name only for a caller without `write`
   * (`onZeroRowFilteredWrite`), and what a delete of a scope root asks is handed out on its own for
   * a caller that needs it apart from the table's delete rule ({@link addScopeRootDeleteAccess}).
   */
  writersDeleteAttachedRows?: boolean;
};

/**
 * What a delete of a SCOPE ROOT asks of the current caller, added to `qb`: `admin` or `owner` on the
 * row's permission source. It is what every shared table's delete rule asks of a scope root,
 * whatever the table chose for its attached rows (`writersDeleteAttachedRows`), and the whole of the
 * delete rule of a table that made no such choice.
 *
 * For a caller that must know who may END a scope where its table's delete rule reaches further: it
 * adds this to a query of its own (the rows it asks about) and reads the answer as the system.
 * Adds nothing where access grants are skipped. `permissionSourceTableName` is the table the scopes
 * are rows of, when that is not `qb`'s own table.
 */
export async function addScopeRootDeleteAccess(qb: QueryBuilder, permissionSourceTableName?: string): Promise<void> {
  if (skipAccessGrantsEnabled()) {
    return;
  }

  qb.condition({
    field: 'permissionSource',
    operator: 'IN',
    value: resourcesGrantedAt(
      requirePrincipal(qb.tableName, 'delete'),
      SCOPE_ROOT_DELETE_ACCESS_LEVELS,
      permissionSourceTableName ?? qb.tableName
    ),
  });
}

/**
 * The delete rule of a table that chose `writersDeleteAttachedRows`, added to `qb` for `principal`.
 * `sourceTable` is the table the rows' scopes are rows of.
 *
 * Where that is another table, no row of `qb`'s table is a scope root: every row is attached, and
 * `write` on its scope reaches it.
 *
 * Where it is `qb`'s own table, a row is reached in one of two ways:
 *  - the caller holds `admin` or `owner` on its permission source: a scope root or a row attached
 *    to one, as in every shared table;
 *  - the caller holds `write` on its permission source AND the row's own id is not among the
 *    resources the caller holds `write` on. The second half is what keeps every scope root out: a
 *    scope root's permission source is its own id, so one that passes the first half fails the
 *    second.
 */
function addDeleteAccessWhereWritersDeleteAttachedRows(qb: QueryBuilder, principal: string, sourceTable: string): void {
  if (sourceTable !== qb.tableName) {
    qb.condition({
      field: 'permissionSource',
      operator: 'IN',
      value: resourcesGrantedAt(principal, WRITE_ACCESS_LEVELS, sourceTable),
    });
    return;
  }

  qb.or([
    {
      field: 'permissionSource',
      operator: 'IN',
      value: resourcesGrantedAt(principal, SCOPE_ROOT_DELETE_ACCESS_LEVELS, sourceTable),
    },
    {
      operator: 'AND',
      children: [
        {
          field: 'permissionSource',
          operator: 'IN',
          value: resourcesGrantedAt(principal, WRITE_ACCESS_LEVELS, sourceTable),
        },
        {
          field: 'id',
          operator: 'NOT IN',
          value: resourcesGrantedAt(principal, WRITE_ACCESS_LEVELS, sourceTable),
        },
      ],
    },
  ]);
}

const getSharedRecordColumns = ({
  permissionSourceTableName,
  permissionSourceDefaultValue,
  writersDeleteAttachedRows,
}: SharedRecordOptions = {}) => {
  return {
    permissionSource: new DynamicReferenceColumn('permission_source', 'permission_source_table', false, {
      // PURE default: a root shared record is its own permission source. Column defaults run
      // wherever the insert is assembled — including the browser's client `Transaction` queue,
      // which has NO db driver — so the default must never touch the db. The owner-grant
      // bootstrap that used to live here is a server-side act: see `onAfterInsert` below.
      defaultValue:
        permissionSourceDefaultValue ?? (async (table, insertObj) => new Reference(table.name, insertObj.id)),
      // ROW-INJECTION GUARD (the unguarded-insert hole): db.insert had no capability check, and
      // supplying `permissionSource` explicitly skips the self-scope default above — so any
      // authenticated caller could attach a row into ANY resource's permission scope. Require the
      // caller to hold write+ on the referenced source for every non-system insert. A SCOPE-ROOT
      // insert (the row is its own permission source, in its own table) is exempt: it creates a
      // brand-new scope rather than attaching to one, and its owner grant cannot exist yet — it
      // is minted in `onAfterInsert`, only once the row's insert actually succeeds (so an insert
      // refused here or failed at the DML, e.g. a duplicate id aimed at an existing resource, can
      // never leave a grant behind). A derived source (e.g. a Task inheriting its Thought's
      // scope) passes only for a caller who can write that Thought.
      onBeforeInsert: async (table, insertObj, runAsSystem) => {
        if (runAsSystem || skipAccessGrantsEnabled()) {
          return;
        }

        const permissionSource = insertObj.permissionSource as Reference<any> | undefined;
        const sourceId = permissionSource?._id;
        const sourceTable = permissionSourceTableName ?? (insertObj as any).permissionSourceTable;
        if (!sourceId || !sourceTable) {
          // Malformed shared record — let the serializer's missing-field failure surface it rather
          // than silently allowing an unscoped row.
          return;
        }

        if (isScopeRootInsert(table, insertObj, sourceId, sourceTable)) {
          return;
        }

        if (!(await callerHasWriteAccess(sourceId, sourceTable, { table: table.name, operation: 'insert' }))) {
          throw new RecordAccessError(
            `User does not have write access to the permission source (${sourceTable}:${sourceId})`
          );
        }
      },
      // OWNER-GRANT BOOTSTRAP (server-side, post-DML): a scope root's creator gets an `owner`
      // grant the moment the row lands. The grant is PLATFORM-CONFERRED, not something the user
      // grants themselves — written as SYSTEM, which is both correct and self-authorizing
      // (AccessGrantTable.onBeforeInsert's escalation gate short-circuits on runAsSystem; a
      // caller-context write would be refused for having no pre-existing admin grant). This hook
      // only ever runs inside `Db.insert` — the server — so the browser assembling the insert
      // (client Transaction defaults) needs no db, and it runs AFTER the DML, so no failed insert
      // can mint a grant. Runs for system-context creations too (parity with the old bootstrap):
      // server flows creating roots as system still confer the session user's owner grant.
      //
      // NO SESSION USER (background executors, boot-time migrations — `getUser()` is `{}` there):
      // there is no creator to confer to. The old bootstrap minted a grant for nobody
      // (`principal = Reference('user', undefined)` → NULL, the malformed-grant class); the
      // AccessGrant table now refuses that row, and refusing AFTER the DML would strand the
      // creator with a landed row and a thrown insert. So the case is named here: no grant,
      // one warning — the root is system-only until a grant is conferred explicitly.
      onAfterInsert: async (table, insertObj) => {
        if (skipAccessGrantsEnabled()) {
          return;
        }

        const permissionSource = insertObj.permissionSource as Reference<any> | undefined;
        const sourceId = permissionSource?._id;
        const sourceTable = permissionSourceTableName ?? (insertObj as any).permissionSourceTable;
        if (!sourceId || !sourceTable || !isScopeRootInsert(table, insertObj, sourceId, sourceTable)) {
          return;
        }

        const user = new UserRepo().getUser();
        if (!user.id) {
          new Logger({ name: 'SharedRecord' }).warn({
            message: 'Scope root created with no session user — no owner grant conferred',
            obj: { table: table.name, id: insertObj.id },
          });
          return;
        }

        await getDbAsSystem<AccessGrant>().insert(tables.AccessGrant, {
          principal: new Reference(new UserTable().name, user.id),
          resource: new Reference(table.name, insertObj.id),
          resourceTable: table.name,
          accessLevel: 'owner',
        });
      },
      // TYPED REFUSAL (silent-refusal defect): an id-targeted single-row content write by a caller
      // whose grant is insufficient matches 0 rows through the subquery below and used to return a
      // silent 0 — a tool reports false success. When such a write matches nothing AND the row in
      // fact exists (system truth) AND the caller lacks write+ on its source, surface a typed
      // error. An absent row, or a caller who DOES hold write+ (e.g. a same-value no-op), is left
      // as a legitimate 0 — never mis-flagged.
      onZeroRowFilteredWrite: async (table, id, operation, runAsSystem) => {
        if (runAsSystem || skipAccessGrantsEnabled()) {
          return;
        }

        const systemRow = await getSharedDbAsSystem().get(table as Table<SharedRecord>, { id });
        if (!systemRow) {
          return;
        }

        const sourceId = systemRow.permissionSource?._id;
        const sourceTable = permissionSourceTableName ?? systemRow.permissionSourceTable ?? table.name;
        if (!sourceId) {
          return;
        }

        if (!(await callerHasWriteAccess(sourceId, sourceTable, { table: table.name, operation }))) {
          throw new RecordAccessError(`User does not have ${operation} access to ${table.name}:${id}`);
        }
      },
      addToQuery: async (qb, runAsSystem, operation) => {
        if (runAsSystem || skipAccessGrantsEnabled()) {
          return;
        }

        const principal = requirePrincipal(qb.tableName, operation);
        const sourceTable = permissionSourceTableName ?? qb.tableName;
        if (operation === 'delete' && writersDeleteAttachedRows) {
          addDeleteAccessWhereWritersDeleteAttachedRows(qb, principal, sourceTable);
          return;
        }

        const operationToLevel: globalThis.Record<typeof operation, AccessGrant['accessLevel'][]> = {
          read: ['read', 'write', 'admin', 'owner'],
          write: WRITE_ACCESS_LEVELS,
          delete: SCOPE_ROOT_DELETE_ACCESS_LEVELS,
        };

        qb.condition({
          field: 'permissionSource',
          operator: 'IN',
          value: resourcesGrantedAt(principal, operationToLevel[operation], sourceTable),
        });
      },
    }),
    permissionSourceTable: new DynamicReferenceTableNameColumn('permission_source_table', 'permission_source', {
      defaultValue: async (table) => permissionSourceTableName ?? table.name,
      forceDefaultValue: true,
    }),
  };
};

export function getSharedTables() {
  return getTables<SharedRecord>().filter((table) => isSharedTable(table));
}

export function isSharedTable(table: Table<any>): table is Table<SharedRecord> {
  return !!getColumnByName(table, getSharedRecordColumns().permissionSource.name);
}

/**
 * Wrapper function to add default Shared columns to your table's columns.
 *
 * @param columns your columns
 * @returns recordColumns & sourceRecordColumns & your columns
 */
export function withSharedRecordColumns<T extends SharedRecord>(
  columns: Columns<Omit<T, keyof SharedRecord>>,
  options?: SharedRecordOptions
): Columns<SharedRecord> & Columns<Omit<T, keyof SharedRecord>> {
  return Object.assign(Object.assign({}, getSharedRecordColumns(options)), withRecordColumns<Record>(columns) as any);
}
