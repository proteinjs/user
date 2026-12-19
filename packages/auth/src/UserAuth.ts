import { Loadable, SourceRepository } from '@proteinjs/reflection';
import { guestUser } from './guestUser';
import { PermissionRolesMapping, getPermissionRolesMapping } from './PermissionRolesMapping';

export interface AuthenticatedUser {
  email: string;
  /** The roles given to the account by hand, as its stored record holds them. */
  roles: string[];
  /**
   * The roles the account holds by rule: worked out when the session's record of the user is
   * built, never stored. Absent where no rule answers any.
   */
  derivedRoles?: string[];
}

export interface AuthenticatedUserRepo extends Loadable {
  getUser(): AuthenticatedUser;
}

export const getAuthenticatedUserRepo = () =>
  SourceRepository.get().object<AuthenticatedUserRepo | undefined>('@proteinjs/user-auth/AuthenticatedUserRepo');

/**
 * The auth primitive every gate funnels through (ServiceAuth, TableAuth, page auth).
 *
 * FAIL-CLOSED: a context with no registered `AuthenticatedUserRepo` denies everything. In-process
 * bundles register the repo through the source graph (@proteinjs/user's UserRepo); a context that
 * legitimately runs without one must register an explicit identity or use system paths
 * (`getDbAsSystem`) — never lean on the gate being open.
 *
 * 'admin' is the BREAK-GLASS role: it short-circuits every role and permission check. Day-to-day
 * access rides permissions resolved through the consumer's `PermissionRolesMapping`.
 */
export class UserAuth {
  private static userRepo?: AuthenticatedUserRepo;
  private static permissionRolesMapping?: PermissionRolesMapping;

  /**
   * True only for a session user whose email is set and is not the guest's. A context the request
   * middleware never seeded (a scheduled job, a boot-time task) has no user at all — the repo hands
   * back an empty record, or nothing — and that is nobody, not "someone other than the guest".
   */
  static isLoggedIn(): boolean {
    const userRepo = UserAuth.getUserRepo();
    if (!userRepo) {
      return false;
    }

    const user = userRepo.getUser();
    return !!user?.email && user.email !== guestUser.email;
  }

  /**
   * @return true if user has role or user has role 'admin'
   */
  static hasRole(role: string): boolean {
    const userRepo = UserAuth.getUserRepo();
    if (!userRepo) {
      return false;
    }

    const heldRoles = UserAuth.rolesOf(userRepo.getUser());
    if (heldRoles.includes('admin')) {
      return true;
    }

    return heldRoles.includes(role);
  }

  /**
   * @param has (default) `all` - return true if user has all roles
   * @param has `at least one` - return true if user has at least one role
   */
  static hasRoles(roles: string[], has: 'all' | 'at least one' = 'all'): boolean {
    const userRepo = UserAuth.getUserRepo();
    if (!userRepo) {
      return false;
    }

    for (const role of roles) {
      if (!UserAuth.hasRole(role)) {
        if (has === 'all') {
          return false;
        }
      } else {
        if (has === 'at least one') {
          return true;
        }
      }
    }

    return has === 'all';
  }

  /**
   * Resolve an abstract permission slug through the consumer-registered `PermissionRolesMapping`:
   * true if the user holds at least one of the roles the mapping names for `permission`.
   *
   * 'admin' passes every permission (break-glass). With no mapping registered, or a slug the
   * mapping does not know, everyone else is denied.
   */
  static hasPermission(permission: string): boolean {
    const userRepo = UserAuth.getUserRepo();
    if (!userRepo) {
      return false;
    }

    const heldRoles = UserAuth.rolesOf(userRepo.getUser());
    if (heldRoles.includes('admin')) {
      return true;
    }

    const mapping = UserAuth.getPermissionRolesMapping();
    if (!mapping) {
      return false;
    }

    const roles = mapping.getRoles(permission);
    if (!roles || roles.length === 0) {
      return false;
    }

    return roles.some((role) => heldRoles.includes(role));
  }

  /**
   * A user's roles: the ones given by hand and the ones held by rule, as one list — every role and
   * permission check reads this, so a role answers the same however it is held. Tolerant of a
   * NULL/absent list: rows that predate the roles backfill migration read as null, and a repo
   * implementation fed by raw session data can hand that through despite the interface's
   * `string[]` (a consumer's account-menu white-screen — every client-side gate funnels through
   * this class, so one crash here blanked the page). A null-roles user is simply role-less: every
   * check denies, nothing throws. Tolerance only — no roles are invented; UserRepo normalizes the
   * same way at its own seam.
   */
  private static rolesOf(user: AuthenticatedUser): string[] {
    return [...(user.roles ?? []), ...(user.derivedRoles ?? [])];
  }

  private static getUserRepo() {
    if (!UserAuth.userRepo) {
      UserAuth.userRepo = getAuthenticatedUserRepo();
    }

    return UserAuth.userRepo;
  }

  private static getPermissionRolesMapping() {
    if (!UserAuth.permissionRolesMapping) {
      UserAuth.permissionRolesMapping = getPermissionRolesMapping();
    }

    return UserAuth.permissionRolesMapping;
  }
}
