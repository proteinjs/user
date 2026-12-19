import { SessionDataCache } from '@proteinjs/server-api';
import { getDbAsSystem } from '@proteinjs/db';
import { Logger } from '@proteinjs/logger';
import { RequestDigests } from '@proteinjs/util-node';
import { SessionUser, User, tables, guestUser, USER_SESSION_CACHE_KEY } from '@proteinjs/user';
import { DefaultAdminCredentials } from '../authentication/DefaultAdminCredentials';
import { SecondFactorGate } from '../authentication/SecondFactorGate';
import { EmailConfirmation } from '../services/EmailConfirmation';

const logger = new Logger({ name: 'userCache' });

/**
 * The per-request session-cache build: resolves the session's email to the account row every
 * request that rides a session cookie (wrapRoute), and every socket event (util-server's
 * SocketSessionContext). It resolves IDENTITY only — it does not write the presence stamp
 * (`user_activity`, UserActivityTable's contract): this build runs for an idle tab's polls, a
 * socket's room re-joins on every reconnect, the reload a deploy pushes onto every open tab —
 * transport, not a person. Presence is written from the page's human-input report alone
 * (UserPresence.recordPresence).
 *
 * THE RECORD of an account that resolves is made by the one builder of it (`SessionUser.from`,
 * @proteinjs/user): the row without its password, with the roles the account holds by rule beside
 * the roles given to it by hand.
 *
 * THE SECOND FACTOR, on every request: an identity that must use one (`SecondFactorGate.mustUse` —
 * a person's account holding an administrative role, where the deployment declares a relying
 * party) resolves only on a session whose stored data carries the record of it; any other session
 * of that account resolves as the unauthenticated guest. So a role granted to a person who is
 * signed in, a session older than the rule, and a session opened where the rule was not yet in
 * force all stop resolving at their next request — the person signs in again, with the passkey.
 * One more point read of the session row, for those accounts only.
 *
 * WHEN THIS BUILD REJECTS. An account that is gone or deactivated is not a failure: it resolves as
 * the guest. A read that fails is one, and it is not caught here — a database read that rejects,
 * a source of the roles held by rule that rejects, or a session row whose stored data the session
 * store cannot read (`DbSessionStore.liveSession`, asked by the second factor's check): the build
 * rejects, loudly, and never answers "the guest" for a session it could not read. On a routed
 * request the framework answers that request 500 and logs it against the request's id
 * (@proteinjs/server `loadRoutes`: the build's rejection is wrapped and the request failed outside
 * its route — not the process's fatal boundary). On a socket event the rejection goes to whoever
 * asked for the socket's session context; that road's rejection has not been driven.
 *
 * Its lines name the account by digest and never carry the session id: the consumer's log writer
 * places every line written inside a request by the session's digest already, and a raw session
 * id in a line is a session token in a log.
 */
export const userCache: SessionDataCache<User> = {
  key: USER_SESSION_CACHE_KEY,
  create: async (sessionId: string, userEmail: string): Promise<User> => {
    let user: User = guestUser;
    if (userEmail) {
      const defaultAdmin = DefaultAdminCredentials.identityOf(userEmail);
      if (defaultAdmin) {
        user = defaultAdmin;
      } else {
        const accountUser = await getDbAsSystem().get(tables.User, { email: userEmail.toLowerCase() });
        if (accountUser && accountUser.status === 'deactivated') {
          // The session half of the deactivation gate (login half in authenticate): the session
          // cache is rebuilt per request, so a live session stops resolving the moment the
          // account is deactivated — every request runs as the unauthenticated guest.
          logger.warn({
            message: `Session references a deactivated account; resolving as unauthenticated`,
            obj: { account: new RequestDigests().account(userEmail) },
          });
        } else if (accountUser && new EmailConfirmation().holdsBack(accountUser)) {
          // The mandatory email confirmation's one branch (EmailConfirmation): where the product asks
          // for it, a session whose account's address is not confirmed runs as the unauthenticated
          // guest until the address is confirmed. A deactivated account is judged first, above. No
          // line is logged here: this runs on every request.
        } else if (accountUser) {
          user = await SessionUser.from(accountUser);
        } else {
          // A session can outlive its account (row deleted, or a dev auto-login for a never-created
          // email). Resolve it to the unauthenticated guest session — the client sees no
          // authenticated user and re-logs. Throwing here would fail every request of a session
          // whose only fault is an account that is gone (see "when this build rejects" above).
          logger.warn({
            message: `Session references an account that does not exist; resolving as unauthenticated`,
            obj: { account: new RequestDigests().account(userEmail) },
          });
        }
      }
    }

    const gate = new SecondFactorGate();
    if (user !== guestUser && gate.mustUse(user) && !(await gate.sessionMet(sessionId))) {
      logger.warn({
        message: `Session of an account that must use a second factor carries no record of one; resolving as unauthenticated`,
        obj: { account: new RequestDigests().account(userEmail) },
      });
      user = guestUser;
    }

    return user;
  },
};
