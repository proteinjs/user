import { Route } from '@proteinjs/server-api';
import { getDbAsSystem } from '@proteinjs/db';
import { Logger } from '@proteinjs/logger';
import { tables } from '@proteinjs/user';
import { RequestDigests } from '@proteinjs/util-node';
import { emailRegex } from '@proteinjs/util';
import { establishSession } from '../authentication/establishSession';
import { EmailConfirmation } from '../services/EmailConfirmation';
import { Roles } from '../services/Roles';
import { Signup } from '../services/Signup';
import { DevBootstrapRoles } from './DevBootstrapRoles';
import { devLoopDoorsOpen } from './devLoopDoorsOpen';

const logger = new Logger({ name: 'devLogin' });

/** Lowercased domain of an email address (the whole string when there is no `@`, which can never
 *  equal a real env domain — so malformed params fall out at the domain rail). */
const emailDomain = (address: string) => address.slice(address.lastIndexOf('@') + 1).toLowerCase();

/**
 * DEV-ONLY session bootstrap: `GET /dev/login` establishes a session — no credentials involved —
 * so automated dev-loop testing (agent-driven browsers) can self-serve a session instead of
 * stalling on the login form. `?email=<addr>` selects the session's account so parallel
 * verification can fan out over distinct users; absent, the `DEV_AUTO_LOGIN_EMAIL` account is
 * used as before.
 *
 * Double-gated, acts only when BOTH hold; otherwise the path answers 404 as if unregistered:
 * 1. A dev switch (`devLoopDoorsOpen`): `DEVELOPMENT` — the whole dev-server switch, never set in a
 *    deployed image — OR `DEV_LOOP_DOORS`, the doors' own switch for a hosted development deployment,
 *    which runs the production shape and so can never carry `DEVELOPMENT`; test and prod set neither.
 * 2. `DEV_AUTO_LOGIN_EMAIL` — explicit per-launch opt-in naming the default account.
 *
 * Domain rail: `?email` must share `DEV_AUTO_LOGIN_EMAIL`'s domain — even a dev server must not
 * mint sessions (much less accounts) for arbitrary domains; anything else answers 400.
 *
 * Shape rail: `?email` must be a well-formed address (the house `emailRegex`). The domain rail
 * alone let `?email=brent+lane-a@…` through when the `+` was left unencoded — a query-string `+`
 * decodes to a SPACE, so the route minted a stray `brent lane-a@…` account. The 400 names the
 * remedy (`%2B`) because plus-addressing is the fan-out convention this door exists for.
 *
 * An existing account signs in as it stands — a person's row, or a machine account's row the boot
 * sync made from its declaration (the machine's roles ride the session; its credential is never
 * involved). A missing account is created through the normal signup creation path
 * (`Signup.createAccount`) as a normal test user — password `test`, matching the seeded
 * test-account convention, so interactive login works for the same identity — and never under an
 * address a machine-account declaration owns (the creation path refuses it in words; the door
 * answers 400 with them). Composes with userCache's missing-account→guest seam: that covers
 * sessions whose account was deleted AFTER minting; this ensures dev-minted sessions reference a
 * real account from the start.
 *
 * The door's account is never held back: a new one is made with its address confirmed, and an existing
 * one that a product holds back until its address is confirmed (`EmailConfirmation.holdsBack`: one made
 * by a sign-up that was asked to confirm) is marked confirmed, its outstanding link withdrawn, before the
 * session is made: a dev session that answers as nobody is no use to a dev loop. Every other existing
 * account signs in as it stands, its confirmed mark untouched.
 *
 * First-admin door (`DEV_BOOTSTRAP_ADMIN_EMAIL`): a dev server on a FRESH real database has no
 * privileged account and no sanctioned raw write to make one. Behind the same two gates, when
 * the resolved address equals the variable exactly (case-normalized like every account email),
 * the account this request created or loaded is granted the break-glass `admin` role — once,
 * only while no account carries it, audited like any grant (`Roles.bootstrapAdmin`). Every other
 * call is unchanged; the variable absent = nothing changes; the gates closed = 404 regardless.
 * Test and prod never set it — the omission is the safety, the same idiom as the gates. The
 * outcome is logged as ONE marker line, `Dev bootstrap admin door: <granted|admin-exists>`,
 * which a consumer's boot proof can read from the server log to PROVE the grant landed.
 *
 * Role-bootstrap door (`DEV_BOOTSTRAP_ROLES='email:role[,role];email:role…'`, the grammar in
 * DevBootstrapRoles.ts): the first-admin door leaves every OTHER account role-less, and a
 * consumer's admin-grant-only roles then need an admin's act on every fresh development database.
 * Behind the same two gates, when the resolved address is listed, the listed roles the account
 * does not hold are granted through `Roles.bootstrapRoles` — once each, audited, never revoking,
 * never break-glass (refused and named, like a role the catalog does not know); the grant precedes
 * the session so the first page load carries the roles. ONE marker line per hit for a listed
 * address, `[dev-bootstrap] <email>: granted …; held …; refused …`, is what provisioning tooling
 * reads back as proof. The variable absent = nothing changes; the gates closed = 404 regardless; a
 * deployment outside development never sets it.
 */
export const devLogin: Route = {
  path: '/dev/login',
  method: 'get',
  onRequest: async (request: any, response): Promise<void> => {
    const envEmail = (process.env.DEV_AUTO_LOGIN_EMAIL ?? '').trim();
    if (!devLoopDoorsOpen(process.env) || !envEmail) {
      response.status(404).send();
      return;
    }

    let email = envEmail;
    const emailParam = request.query?.email;
    if (emailParam !== undefined) {
      const requested = typeof emailParam === 'string' ? emailParam.trim() : '';
      if (emailDomain(requested) !== emailDomain(envEmail)) {
        response.status(400).send(`/dev/login only accepts accounts on the @${emailDomain(envEmail)} domain`);
        return;
      }
      if (!emailRegex.test(requested)) {
        response
          .status(400)
          .send(
            `/dev/login: "${requested}" is not a valid email address — an unencoded "+" in the query ` +
              `decodes to a space; write it as %2B (e.g. ?email=name%2Blane@${emailDomain(envEmail)})`
          );
        return;
      }
      email = requested;
    }
    email = email.toLowerCase();
    const digests = new RequestDigests();

    // An EXISTING account signs in as it stands — a person's row, or a machine account's row the boot
    // sync made from its declaration (this door exists so automated dev-loop testing can self-serve a
    // session for any account of the build). The door CREATES only a missing account, and never one
    // under an address a declaration owns: createAccount refuses that in words (a row the sync does
    // not own would make it refuse the declaration), and the door answers the way its other refusals
    // do — the words, no session, no row.
    let creation: Awaited<ReturnType<Signup['createAccount']>>;
    const existing = await getDbAsSystem().get(tables.User, { email });
    if (existing) {
      creation = 'exists';
      if (new EmailConfirmation().holdsBack(existing)) {
        await getDbAsSystem().update(tables.User, {
          id: existing.id,
          emailVerified: true,
          emailVerificationToken: null,
          emailVerificationTokenExpiration: null,
        });
      }
    } else {
      try {
        creation = await new Signup().createAccount({
          name: email.slice(0, email.indexOf('@')),
          email,
          password: 'test',
          emailVerified: true,
          invitedBy: null,
        });
      } catch (error) {
        response
          .status(400)
          .send(`/dev/login: ${error instanceof Error ? error.message : 'the account could not be created'}`);
        return;
      }
    }
    if (creation === 'created') {
      logger.info({ message: 'Dev auto-login created missing test account', obj: { account: digests.account(email) } });
    }

    const bootstrapEmail = (process.env.DEV_BOOTSTRAP_ADMIN_EMAIL ?? '').trim().toLowerCase();
    if (bootstrapEmail && email === bootstrapEmail) {
      const outcome = await new Roles().bootstrapAdmin(email);
      logger.info({ message: `Dev bootstrap admin door: ${outcome}`, obj: { account: digests.account(email) } });
    }

    const bootstrapRoles = DevBootstrapRoles.rolesFor(email);
    if (bootstrapRoles.length > 0) {
      const outcome = await new Roles().bootstrapRoles(email, bootstrapRoles);
      logger.info({ message: DevBootstrapRoles.markerLine(email, outcome) });
    }

    // establishSession commits the session row before the redirect — the redirected GET / must
    // never read the store ahead of the write (observed: first /dev/login load landed on /login).
    // The session carries this door's own record of the second factor (`dev`): where a relying
    // party is declared, an account holding an administrative role resolves only on a session that
    // carries a record, and this door proves no passkey — its record counts only on a process whose
    // development switches are set (`SecondFactorGate.sessionMet`), which is the only place it runs.
    await establishSession(request, email, { secondFactor: { method: 'dev', at: new Date().toISOString() } });
    logger.info({ message: 'Dev auto-login session established', obj: { account: digests.account(email) } });
    response.redirect('/');
  },
};
