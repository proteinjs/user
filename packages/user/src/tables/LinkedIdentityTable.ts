import { StringColumn, Table } from '@proteinjs/db';
import { ScopedRecord, withScopedRecordColumns } from '../ScopedRecord';

/**
 * A sign-in at a company, tied to one account: the company's own id for a person, and the account
 * that id signs in. One row per id; `scope` is the account's id, so the rows purge with the account
 * (a scoped table with no retain policy), and an account may hold several of them, two ids at one
 * company among them.
 *
 * A row holds the company's key and that id, and nothing else of what the company answered: no
 * address, no name, no time of use.
 *
 * The company and the id are unique TOGETHER and alone, not within a scope: one id at one company
 * reaches one account.
 *
 * No door on either api, the admin included (`query: []` admits nobody, and the other operations of
 * a declared block stay closed): every read and write is the server's own, made as system. An
 * insert made as system sets `scope` itself — the scope column forces its default only for a caller
 * that is not the system.
 */
export type LinkedIdentity = ScopedRecord & {
  /** The key of the company the id is at. */
  provider: string;
  /** The company's stable id for the person, as the library forms it for that company. */
  subject: string;
};

export class LinkedIdentityTable extends Table<LinkedIdentity> {
  name = 'linked_identity';
  auth: Table<LinkedIdentity>['auth'] = {
    db: {
      query: [],
    },
    service: {
      query: [],
    },
  };
  indexes = [
    {
      name: 'linked_identity_provider_subject_unique',
      columns: ['provider', 'subject'] as (keyof LinkedIdentity)[],
      unique: true,
    },
    // An account's rows, read by scope: what goes when the account is purged.
    { name: 'linked_identity_scope', columns: ['scope'] as (keyof LinkedIdentity)[] },
  ];
  columns: Table<LinkedIdentity>['columns'] = withScopedRecordColumns<LinkedIdentity>({
    provider: new StringColumn('provider', {}, 32),
    // A subject identifier is at most 255 ASCII characters (OpenID Connect Core 1.0, section 2). The
    // width leaves room for an id formed from two parts: a tenant's id, and the person's id in it.
    subject: new StringColumn('subject', {}, 512),
  });
}
