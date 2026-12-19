import { Loadable, SourceRepository } from '@proteinjs/reflection';
import { RolesCatalog } from './RolesCatalog';
import { User } from './tables/UserTable';

/**
 * The consumer app's answer to "which roles does this account hold by rule": roles an account
 * holds because of something the consumer knows about it, not because someone granted them. A role
 * held by rule is never stored on the account's record and has no grant to audit: it is worked out
 * each time the session's record of the user is built ({@link SessionUser.from}), so it is held
 * exactly as long as the rule answers it.
 *
 * Register exactly one implementation from the consuming app. With none registered, no account
 * holds a role by rule.
 */
export interface DerivedRolesSource extends Loadable {
  /**
   * @param account the account's stored record, without its password
   * @return the roles the account holds by rule at this moment, by their names in the roles catalog
   */
  getDerivedRoles(account: User): Promise<string[]>;
}

export const getDerivedRolesSource = () =>
  SourceRepository.get().object<DerivedRolesSource | undefined>('@proteinjs/user/DerivedRolesSource');

/**
 * The ONE builder of the session's record of a user from the account's stored record. Whatever
 * puts an account into a session builds through it — the per-request session cache, the profile
 * service's refresh and its writes, a consumer that seeds a session of its own — so the record is
 * the same wherever it was built:
 * - the stored record, without its password;
 * - `roles`, given to the account by hand, as stored;
 * - `derivedRoles`, the roles the account holds by rule: what the one registered
 *   {@link DerivedRolesSource} answers, keeping only a role the roles catalog knows and does not
 *   hold administrative ({@link RolesCatalog.isAdministrative}, the catalog's one read of that).
 *   Made at every build, never taken from the record handed in.
 *
 * A machine account (`isLoadedFromSource`) holds the roles its declaration names and no others: no
 * source is asked about it. None is asked where none is registered. A source that rejects rejects
 * the build: no record is made from an answer that was not read.
 */
export class SessionUser {
  /**
   * @param account the account's stored record, as read
   * @return the session's record of it — a new object: the record handed in is left as it was
   */
  static async from(account: User): Promise<User & { derivedRoles: string[] }> {
    const { password, ...record } = account;
    return { ...record, derivedRoles: await SessionUser.derivedRolesOf(record) };
  }

  private static async derivedRolesOf(account: User): Promise<string[]> {
    if (account.isLoadedFromSource === true) {
      return [];
    }

    const source = getDerivedRolesSource();
    if (!source) {
      return [];
    }

    return (await source.getDerivedRoles(account)).filter((role) => SessionUser.mayBeHeldByRule(role));
  }

  private static mayBeHeldByRule(role: string): boolean {
    return RolesCatalog.isKnownRole(role) && !RolesCatalog.isAdministrative(role);
  }
}
