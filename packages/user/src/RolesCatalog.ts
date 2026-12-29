import { Loadable, SourceRepository } from '@proteinjs/reflection';

/**
 * A role known to the product. Consumers register entries by implementing this Loadable; admin
 * surfaces render the catalog as a pick-list instead of free text, and the Roles service refuses
 * to grant a role the catalog does not know.
 */
export interface RoleCatalogEntry extends Loadable {
  /** Stable role name stored on user records (e.g. 'ops'). */
  role: string;
  /** What holding this role means, in plain words — shown in admin pick-lists. */
  description: string;
  /**
   * Break-glass roles pass every role and permission check (see `UserAuth`) and are meant to be
   * held by NOBODY day-to-day. Only 'admin' ships with this flag.
   */
  breakGlass?: boolean;
  /**
   * Admin-grant-only roles can be GRANTED only by a caller holding the 'admin' role — the
   * ordinary 'roles' grant does not cover them (the Roles service refuses, fail-closed).
   * For roles whose power exceeds the people-management trust that day-to-day role granting
   * carries (e.g. a consumer's compliance data-access grant). Revoking stays open to 'roles'
   * holders: de-escalation should ride the audited path, the break-glass precedent.
   */
  adminGrantOnly?: boolean;
  /**
   * An operator role — one whose holder runs the product's people, roles, sessions or machinery
   * (a consumer's 'users', 'roles', 'ops') — that is neither break-glass nor admin-grant-only and
   * is administrative all the same: an account that holds it is guarded as one that holds 'admin'
   * is ({@link RolesCatalog.isAdministrative}). Granting it stays the 'roles' grant's.
   */
  administrative?: boolean;
  /**
   * Holding this role does not, by itself, ask an account for a second factor. For a role that
   * only an admin grants and that opens nothing. Honored only on an entry that is admin-grant-only,
   * not break-glass and not marked `administrative`; on any other entry it changes nothing. The
   * role stays administrative for every guard ({@link RolesCatalog.isAdministrative}): this fact
   * is read by the second factor's owner alone (user-server `SecondFactorGate`), through
   * {@link RolesCatalog.needsSecondFactor}.
   */
  secondFactorExempt?: boolean;
}

export const getRoleCatalogEntries = () =>
  SourceRepository.get().objects<RoleCatalogEntry>('@proteinjs/user/RoleCatalogEntry');

/**
 * The built-in break-glass role: passes every role and permission check. Day-to-day access rides
 * permission-mapped roles; admin exists for bootstrap and emergencies.
 */
export class AdminRole implements RoleCatalogEntry {
  role = 'admin';
  description = 'Break-glass superuser: passes every permission check. Held by nobody day-to-day.';
  breakGlass = true;
}

/**
 * The registry of known roles: the built-in 'admin' plus consumer-registered `RoleCatalogEntry`
 * implementations, deduped by role name (first registration wins; 'admin' cannot be redefined).
 */
export class RolesCatalog {
  static getEntries(): RoleCatalogEntry[] {
    const entries: RoleCatalogEntry[] = [new AdminRole()];
    for (const entry of getRoleCatalogEntries()) {
      if (!entries.some((existing) => existing.role === entry.role)) {
        entries.push(entry);
      }
    }

    return entries;
  }

  static getEntry(role: string): RoleCatalogEntry | undefined {
    return RolesCatalog.getEntries().find((entry) => entry.role === role);
  }

  static isKnownRole(role: string): boolean {
    return !!RolesCatalog.getEntry(role);
  }

  /**
   * Whether `role` is administrative: break-glass, admin-grant-only, or marked `administrative` —
   * the catalog's three marks of a power past the people-management trust. An account holding one
   * is guarded past the `users` door: its identity (its sign-in address, a machine's credential)
   * is an admin's alone to act on (user-server `AdministrativeAccountGuard`). A role the catalog
   * does not know (a retired one) is not.
   */
  static isAdministrative(role: string): boolean {
    const entry = RolesCatalog.getEntry(role);
    return entry?.breakGlass === true || entry?.adminGrantOnly === true || entry?.administrative === true;
  }

  /**
   * Whether holding `role` asks an account for a second factor. Every administrative role does
   * ({@link RolesCatalog.isAdministrative}), except an admin-grant-only role that is neither
   * break-glass nor marked `administrative` and whose entry says `secondFactorExempt`. Asked by
   * the second factor's owner (user-server `SecondFactorGate`) and by nothing else: a guard asks
   * `isAdministrative`.
   */
  static needsSecondFactor(role: string): boolean {
    const entry = RolesCatalog.getEntry(role);
    const exempt =
      entry?.secondFactorExempt === true &&
      entry.adminGrantOnly === true &&
      entry.breakGlass !== true &&
      entry.administrative !== true;
    return !exempt && RolesCatalog.isAdministrative(role);
  }
}
