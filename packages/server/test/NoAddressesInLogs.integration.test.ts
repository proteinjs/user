import moment from 'moment';
import { getDbAsSystem } from '@proteinjs/db';
import { SourceRecordSyncRunner } from '@proteinjs/db/source';
import { EmailSender, MailSink } from '@proteinjs/email-server';
import { SourceRepository } from '@proteinjs/reflection';
import {
  KEPT_FOR_LOG_IN_SHOWN_HEADER,
  MachineAccount,
  RoleCatalogEntry,
  UserRepo,
  guestUser,
  tables,
} from '@proteinjs/user';
import { RequestDigests } from '@proteinjs/util-node';
import { authenticate } from '../src/authentication/authenticate';
import { AuthChallenges } from '../src/authentication/passkeys/AuthChallenges';
import { WebAuthnVerifier } from '../src/authentication/passkeys/WebAuthnVerifier';
import { IdTokenVerifier } from '../src/authentication/providers/IdTokenVerifier';
import { KeptForLogIn } from '../src/authentication/providers/KeptForLogIn';
import { LinkedIdentities } from '../src/authentication/providers/LinkedIdentities';
import { ProviderSignIn } from '../src/authentication/providers/ProviderSignIn';
import { SignInAddedEmails } from '../src/emails/SignInAddedEmails';
import { PasswordHasher } from '../src/authentication/PasswordHasher';
import { PasswordResetToken } from '../src/authentication/PasswordResetToken';
import { UserStatusTableWatcher } from '../src/authentication/UserStatusTableWatcher';
import { userCache } from '../src/authorization/userCache';
import { executePasswordReset } from '../src/routes/executePasswordReset';
import { initiatePasswordReset } from '../src/routes/initiatePasswordReset';
import { login } from '../src/routes/login';
import { passkeyLogin } from '../src/routes/passkeyLogin';
import { providerAppReturn, providerCallback, providerCallbackByQuery } from '../src/routes/providerCallback';
import { providerSignIn } from '../src/routes/providerSignIn';
import { validateResetPasswordToken } from '../src/routes/validateResetPasswordToken';
import { signup } from '../src/routes/signup';
import { AccountDeletion } from '../src/services/AccountDeletion';
import { MachineCredentials } from '../src/services/MachineCredentials';
import { Passkeys } from '../src/services/Passkeys';
import { Signup } from '../src/services/Signup';
import { invokeDevLogin } from './devLoginHarness';
import { createPassportRequest } from './passportSessionHarness';
import { PlayedSignInCompany } from './PlayedSignInCompany';
import { SoftwareAuthenticator } from './SoftwareAuthenticator';
import { LogCapture } from './LogCapture';
import { UserServerTestEnvironment } from './UserServerTestEnvironment';

const testEnv = new UserServerTestEnvironment();

/**
 * No e-mail address reaches the server log from the doors that handle one — every line that names
 * a person names them by a keyed digest (`RequestDigests`, from `@proteinjs/util-node`): the
 * account digest for an account (or the address a sign-in or reset door was asked about), the
 * address digest for a bare address (an invitee); the mail lines beside them (the email server's)
 * add the recipient's domain. Driven end to end against the Spanner emulator and the mail sink, the log captured as
 * the default writer emits it (every console level, every logger), on every path through:
 * - the reset door: an unknown address, a mailed link, a repeat inside five minutes, a failed send;
 * - the reset link: redeemed, presented again, expired, and an expired link validated;
 * - an invite: sent, re-sent, a send that fails, a re-send that fails;
 * - signup: an account created, then the same address again;
 * - sign-in and sessions: a deactivated account refused, a session on a deactivated account, a
 *   session on a missing account;
 * - the sessions a deactivation kills, and a minted machine credential;
 * - the sign-in's passkey step: a refused second step;
 * - a log-in by a passkey alone: a refused try, before and after its answer verified;
 * - a sign-in at a company: a try that reached an account and was refused, one that reached none,
 *   a company's error, a start and an answer with no try, an answer that comes after its try
 *   lapsed, and a failure inside the callback;
 * - a sign-in at a company that makes an account: one made at once, one made by the door's third
 *   body, a sign-up the product's check refuses or drops, a rule that rejects in words that name the
 *   address, and a third body with nothing kept;
 * - a sign-in at a company that sent the person's name beside its answer, on those same roads: the
 *   capture holds nothing of the name or of the field it came in;
 * - a sign-in through a sheet of the device's own: an account made, one asked first, a start where
 *   no sheet is handed, and each answer that is refused; the capture holds nothing of a signed
 *   answer that was handed on, of the nonce, of the try's cookie or of the name handed beside it;
 * - a sign-in that returns to the product's own app: a try that is asked first, a finish by the
 *   value alone and one by the other road than its try returns by, a start and a finish where no
 *   return is handed, a try whose return is no longer handed when its answer arrives, and a load of
 *   the address such a try returns to, which writes no line; the capture holds nothing of the value
 *   that address carries;
 * - a sign-in at a company that is to confirm an act of a signed-in person: a start that is not
 *   begun, a finish that hands nothing, a company that did not take its tokens back, and a
 *   confirmation that is not taken; the same capture holds nothing of the confirmation, of a token
 *   of the company's or of what this site's client proved itself with;
 * - what a sign-in at a company kept for one log-in, at that log-in: tied, and tied to nothing; the
 *   same capture holds no id at a company and nothing of the cookie's value either;
 * - a password handed as the confirmation of an add or a removal of a passkey: the same capture
 *   holds nothing of the password either, neither itself, nor the form a row keeps, nor its size;
 * - the dev doors: a missing test account created, the first-admin grant, a session established;
 * - a caught error whose words name an address: a double sign-up's unique-index refusal (the
 *   database's own words), an invite whose send or write fails with the address in its error.
 *
 * The one line that keeps an address is the dev role-bootstrap door's `[dev-bootstrap]` marker —
 * development only, and read back by address by the development tooling — so it is closed here.
 */

type RouteOutcome = { status: number; body?: any };

const invoke = async (
  route: { onRequest: (request: never, response: never) => Promise<void> },
  request: Record<string, unknown>
): Promise<RouteOutcome> => {
  const outcome: RouteOutcome = { status: 200 };
  const response = {
    status(code: number) {
      outcome.status = code;
      return this;
    },
    send(body?: unknown) {
      outcome.body = body;
    },
  };
  await route.onRequest(request as never, response as never);
  return outcome;
};

type SourceRepositoryInternals = {
  objectCache: Record<string, unknown[]>;
  namedObjectCache: Record<string, { qualifiedName: string; packageName: string; object: unknown }[]>;
};

const objectCache = () => (SourceRepository.get() as unknown as SourceRepositoryInternals).objectCache;
const namedObjectCache = () => (SourceRepository.get() as unknown as SourceRepositoryInternals).namedObjectCache;

/** The deactivation watcher map is built once per process from the cache; rebuild it from what is seeded now. */
const resetTableWatcherMap = () => {
  const runner = (getDbAsSystem() as unknown as { tableWatcherRunner: object }).tableWatcherRunner;
  (runner.constructor as { tableWatcherMap?: unknown }).tableWatcherMap = undefined;
};

class OpsRole implements RoleCatalogEntry {
  role = 'ops';
  description = 'Operational machinery';
}

class LogsMachineAccount extends MachineAccount {
  id = 'machine-logs-ops';
  email = 'machine-logs@test.local';
  accountName = 'Logs ops machine';
  roles = ['ops'];
  secretName = 'logs-ops-secret';
}

const DEV_ENV = ['DEVELOPMENT', 'DEV_AUTO_LOGIN_EMAIL', 'DEV_BOOTSTRAP_ADMIN_EMAIL', 'DEV_BOOTSTRAP_ROLES'] as const;

describe('no e-mail address reaches the server log', () => {
  const digests = new RequestDigests();
  const originalEnv: Record<string, string | undefined> = {};

  beforeAll(async () => {
    await testEnv.beforeAll();
    for (const key of ['EMAIL_TRANSPORT', ...DEV_ENV]) {
      originalEnv[key] = process.env[key];
    }
    process.env.EMAIL_TRANSPORT = 'sink';
    const cache = objectCache();
    cache['@proteinjs/email-server/DefaultEmailConfigFactory'] = [
      {
        getEmailConfig: () => ({
          host: 'smtp.test.local',
          port: 465,
          secure: true,
          from: '"Example" <hi@example.com>',
        }),
      },
    ];
    cache['@proteinjs/email-server/DefaultPasswordResetEmailConfigFactory'] = [
      { getConfig: () => ({ getEmailContent: (path: string) => ({ text: `Reset: https://app.test.local/${path}` }) }) },
    ];
    cache['@proteinjs/email-server/DefaultInviteEmailConfigFactory'] = [
      {
        getConfig: () => ({
          options: { subject: 'Your invite' },
          getEmailContent: (path: string) => ({ text: `Accept: /${path}`, html: `<a href="/${path}">Accept</a>` }),
        }),
      },
    ];
    cache['@proteinjs/email-server/DefaultSignupConfirmationEmailConfigFactory'] = [
      { getConfig: () => ({ getNewUserEmailContent: () => ({ text: 'welcome', html: '<p>welcome</p>' }) }) },
    ];
    // Invite-optional, the library default — the suites load src, never the generated source graph.
    cache['@proteinjs/user-server/DefaultInviteConfigFactory'] = [{ getConfig: () => ({ isInviteOnly: false }) }];
    cache['@proteinjs/user-auth/AuthenticatedUserRepo'] = [new UserRepo()];
    cache['@proteinjs/user/RoleCatalogEntry'] = [new OpsRole()];
    cache['@proteinjs/db/TableWatcher'] = [new UserStatusTableWatcher()];
    resetTableWatcherMap();
  }, 120000);

  afterAll(async () => {
    const cache = objectCache();
    for (const key of [
      '@proteinjs/email-server/DefaultEmailConfigFactory',
      '@proteinjs/email-server/DefaultPasswordResetEmailConfigFactory',
      '@proteinjs/email-server/DefaultInviteEmailConfigFactory',
      '@proteinjs/email-server/DefaultSignupConfirmationEmailConfigFactory',
      '@proteinjs/user-server/DefaultInviteConfigFactory',
      '@proteinjs/user-auth/AuthenticatedUserRepo',
      '@proteinjs/user/RoleCatalogEntry',
      '@proteinjs/db/TableWatcher',
      '@proteinjs/db/SourceRecordLoader',
    ]) {
      delete cache[key];
    }
    delete namedObjectCache()['@proteinjs/db/SourceRecordLoader'];
    resetTableWatcherMap();
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    await testEnv.afterAll();
  });

  beforeEach(() => {
    MailSink.get().clear();
  });

  it('the reset door: an unknown address, a mailed link, a repeat inside five minutes, a failed send', async () => {
    await testEnv.createUser({ name: 'Reset Mailed', email: 'reset-mailed@test.local' });
    await testEnv.createUser({ name: 'Reset Fails', email: 'reset-fails@test.local' });

    const log = await LogCapture.during(async () => {
      await invoke(initiatePasswordReset, { body: { email: 'reset-nobody@test.local' } });
      await invoke(initiatePasswordReset, { body: { email: 'Reset-Mailed@test.local' } });
      await invoke(initiatePasswordReset, { body: { email: 'reset-mailed@test.local' } });
      const failing = jest
        .spyOn(EmailSender.prototype, 'sendEmail')
        .mockRejectedValueOnce(new Error('Failed to send email'));
      try {
        await invoke(initiatePasswordReset, { body: { email: 'reset-fails@test.local' } });
      } finally {
        failing.mockRestore();
      }
    });

    expect(MailSink.get().list()).toHaveLength(1);
    expect(log.addresses).toEqual([]);
    for (const address of ['reset-nobody@test.local', 'reset-mailed@test.local', 'reset-fails@test.local']) {
      expect(log.text).toContain(digests.account(address));
    }
  });

  it('the reset link: redeemed, presented again, expired, and an expired link validated', async () => {
    const redeemer = await testEnv.createUser({ name: 'Reset Redeemer', email: 'reset-redeem@test.local' });
    const token = await new PasswordResetToken().mint(redeemer);
    const lapsed = await testEnv.createUser({ name: 'Reset Lapsed', email: 'reset-lapsed@test.local' });
    const lapsedToken = await new PasswordResetToken().mint(lapsed);
    await getDbAsSystem().update(tables.User, {
      id: lapsed.id,
      passwordResetTokenExpiration: moment().subtract(1, 'hour'),
    });

    const log = await LogCapture.during(async () => {
      expect((await invoke(executePasswordReset, { body: { token, newPassword: 'fresh-password' } })).status).toBe(200);
      expect((await invoke(executePasswordReset, { body: { token, newPassword: 'again-password' } })).status).toBe(400);
      expect(
        (await invoke(executePasswordReset, { body: { token: lapsedToken, newPassword: 'late-password' } })).status
      ).toBe(400);
      expect((await invoke(validateResetPasswordToken, { query: { token: lapsedToken } })).body.isValid).toBe(false);
    });

    expect(log.addresses).toEqual([]);
    expect(log.text).toContain(digests.account('reset-redeem@test.local'));
    expect(log.text).toContain(digests.account('reset-lapsed@test.local'));
  });

  it('an invite: sent, re-sent, a send that fails, a re-send that fails — the invitee by its address digest', async () => {
    const inviter = await testEnv.createUser({ name: 'Inviter', email: 'logs-inviter@test.local', roles: ['admin'] });
    testEnv.actAs(inviter);

    const log = await LogCapture.during(async () => {
      expect(await new Signup().sendInvite('Invitee@Example.invalid')).toEqual({ sent: true });
      expect(await new Signup().resendInvite('invitee@example.invalid')).toEqual({ sent: true });
      const failing = jest
        .spyOn(EmailSender.prototype, 'sendEmail')
        .mockRejectedValue(new Error('Failed to send email'));
      try {
        expect((await new Signup().sendInvite('invitee-fails@example.invalid')).sent).toBe(false);
        expect((await new Signup().resendInvite('invitee@example.invalid')).sent).toBe(false);
      } finally {
        failing.mockRestore();
      }
    });

    expect(MailSink.get().list()).toHaveLength(2);
    expect(log.addresses).toEqual([]);
    expect(log.text).toContain(digests.address('invitee-fails@example.invalid'));
    expect(log.text).toContain(digests.address('invitee@example.invalid'));
  });

  it('signup: an account created, then the same address again', async () => {
    const log = await LogCapture.during(async () => {
      const user = { name: 'Signer', email: 'Logs-Signup@test.local', password: 'a-password' };
      expect((await new Signup().createUser(user)).outcome).toBe('created');
      expect((await new Signup().createUser(user)).outcome).toBe('exists');
    });

    expect(log.addresses).toEqual([]);
    expect(log.text).toContain(digests.account('logs-signup@test.local'));
  });

  it("a double sign-up race: the loser answers 'exists' — the same bytes, no session, no refusal line, no address", async () => {
    // Both requests pass the existence check before either writes: each one's password hash is held
    // until both have arrived, so both inserts race and the unique index on the address refuses one —
    // the refusal's own words name the address it refused.
    const hash = PasswordHasher.prototype.hash;
    let arrived = 0;
    let bothArrived!: () => void;
    const both = new Promise<void>((resolve) => (bothArrived = resolve));
    const held = jest.spyOn(PasswordHasher.prototype, 'hash').mockImplementation(async function (
      this: PasswordHasher,
      password: string
    ) {
      const hashed = await hash.call(this, password);
      if (++arrived === 2) {
        bothArrived();
      }
      await both;
      return hashed;
    });
    const body = { name: 'Racer', email: 'Logs-Race@test.local', password: 'a-password' };
    // A sign-up comes from a signed-out request (an earlier case left the inviter signed in, and a
    // signed-in request makes no account).
    testEnv.actAs(guestUser);

    let outcomes: (RouteOutcome & { loggedInAs?: string })[] = [];
    const log = await LogCapture.during(async () => {
      try {
        outcomes = await Promise.all(
          [0, 1].map(async () => {
            const { request } = await createPassportRequest({ body });
            const outcome = await invoke(signup, request);
            return { ...outcome, loggedInAs: request.session.passport?.user };
          })
        );
      } finally {
        held.mockRestore();
      }
    });

    // One account, one session; the loser's refused insert re-read the address and answered 'exists':
    // both bodies are the existing-address response (`{}`), no refusal line is written, and the two
    // account lines carry the account digest.
    expect((await getDbAsSystem().query(tables.User, { email: 'logs-race@test.local' })).length).toBe(1);
    expect(outcomes.filter((outcome) => outcome.loggedInAs === 'logs-race@test.local')).toHaveLength(1);
    expect(outcomes.map((outcome) => outcome.body)).toEqual([{}, {}]);
    expect(log.linesContaining('Signup failed').lines).toHaveLength(0);
    expect(log.linesContaining('already exists').text).toContain(digests.account('logs-race@test.local'));
    expect(log.linesContaining('Created user').text).toContain(digests.account('logs-race@test.local'));
    // The database driver's own line for the refused statement is the driver's (the version a
    // package lock pins decides whether it prints bound values); this door's lines are the ones above.
    expect(log.linesContaining('[signup]').addresses).toEqual([]);
    expect(log.linesContaining('[Signup.createUser]').addresses).toEqual([]);
  });

  it('an invite whose send or write fails with the address in its error: the invitee by its digest, the error too', async () => {
    const inviter = await testEnv.createUser({ name: 'Inviter', email: 'logs-inviter-2@test.local', roles: ['admin'] });
    testEnv.actAs(inviter);
    await new Signup().sendInvite('invitee-standing@example.invalid');
    // What a caught error looks like when its words are the address's: a refusal naming the key.
    const naming = (address: string) =>
      Object.assign(new Error(`6 ALREADY_EXISTS: Row [${address}] in table Invite already exists`), {
        code: 6,
        details: `Row [${address}] in table Invite already exists`,
      });

    const log = await LogCapture.during(async () => {
      const failing = jest
        .spyOn(EmailSender.prototype, 'sendEmail')
        .mockImplementation(async (options) => Promise.reject(naming(String(options.to))));
      try {
        expect((await new Signup().sendInvite('Invitee-Named@Example.invalid')).sent).toBe(false);
        expect((await new Signup().resendInvite('invitee-standing@example.invalid')).sent).toBe(false);
      } finally {
        failing.mockRestore();
      }
    });

    expect(log.text).toContain('Error sending invite');
    expect(log.text).toContain('Error re-sending invite');
    expect(log.text).toContain('in table Invite already exists');
    expect(log.addresses).toEqual([]);
    expect(log.text).toContain(digests.address('invitee-named@example.invalid'));
    expect(log.text).toContain(digests.address('invitee-standing@example.invalid'));
  });

  it('sign-in and sessions: a deactivated account refused, a session on a deactivated account, a session on a missing account', async () => {
    await getDbAsSystem().insert(tables.User, {
      name: 'Deactivated',
      email: 'logs-deactivated@test.local',
      password: await new PasswordHasher().hash('correct-password'),
      emailVerified: true,
      roles: [],
      status: 'deactivated',
    });

    const log = await LogCapture.during(async () => {
      expect(await authenticate('Logs-Deactivated@test.local', 'correct-password')).toBe(
        'This account has been deactivated'
      );
      expect((await userCache.create('logs-session-1', 'logs-deactivated@test.local')).id).toBe('guest');
      expect((await userCache.create('logs-session-2', 'logs-missing@test.local')).id).toBe('guest');
    });

    expect(log.addresses).toEqual([]);
    expect(log.text).toContain(digests.account('logs-deactivated@test.local'));
    expect(log.text).toContain(digests.account('logs-missing@test.local'));
  });

  it(`the sign-in's passkey step: a refused second step is one "Sign-in refused" line carrying the account's digest, never the address`, async () => {
    const origin = 'https://app.example.test';
    objectCache()['@proteinjs/user-server/PasskeyRelyingParty'] = [
      { getRelyingParty: () => ({ id: 'example.test', origin, name: 'Example' }) },
    ];
    await getDbAsSystem().insert(tables.User, {
      name: 'Passkey Admin',
      email: 'logs-passkey-admin@test.local',
      password: await new PasswordHasher().hash('correct-password'),
      emailVerified: true,
      roles: ['admin'],
    });
    // One browser at the door: its cookies ride each request and follow what each response sets and clears.
    const jar: Record<string, string> = {};
    const post = async (body: unknown): Promise<any> => {
      let sent: any;
      const response: any = {
        status: () => response,
        send: (answer: unknown) => {
          sent = answer;
        },
        cookie: (name: string, value: string) => {
          jar[name] = value;
        },
        clearCookie: (name: string) => {
          delete jar[name];
        },
      };
      const { request } = await createPassportRequest({
        body,
        headers: {},
        cookies: { ...jar },
        socket: { remoteAddress: '198.18.20.1' },
        app: { get: () => false },
      });
      await login.onRequest(request, response);
      return sent;
    };

    try {
      const log = await LogCapture.during(async () => {
        const step = await post({ email: 'Logs-Passkey-Admin@test.local', password: 'correct-password' });
        expect(step.secondStep?.kind).toBe('addPasskey');
        const unverified = new SoftwareAuthenticator().register(step.secondStep.options, {
          origin,
          userVerified: false,
        });
        expect((await post({ addPasskey: unverified })).restart).toBe(true);
      });

      const refusals = log.linesContaining('Sign-in refused');
      expect(refusals.lines).toHaveLength(1);
      expect(refusals.text).toContain(digests.account('logs-passkey-admin@test.local'));
      expect(log.addresses).toEqual([]);
    } finally {
      objectCache()['@proteinjs/user-server/PasskeyRelyingParty'] = [];
    }
  });

  it(`a log-in by a passkey alone: each refused try is one "Sign-in refused" line, carrying the account's digest once its answer has verified, never the address`, async () => {
    const origin = 'https://app.example.test';
    objectCache()['@proteinjs/user-server/PasskeyRelyingParty'] = [
      { getRelyingParty: () => ({ id: 'example.test', origin, name: 'Example' }) },
    ];
    objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [{ passkeysForEveryone: async () => true }];
    testEnv.actAs(guestUser as never);
    // An account that is deactivated holds a passkey: its answer verifies, and it is the session that is refused.
    const holder = await getDbAsSystem().insert(tables.User, {
      name: 'Passkey Login Deactivated',
      email: 'logs-passkey-login-deactivated@test.local',
      password: await new PasswordHasher().hash('correct-password'),
      emailVerified: true,
      roles: [],
      status: 'deactivated',
    });
    const key = new SoftwareAuthenticator();
    const verifier = WebAuthnVerifier.forDeclaredRelyingParty();
    const registration = await verifier.registrationOptions(holder, []);
    const verdict = await verifier.verifyRegistration(key.register(registration, { origin }), registration.challenge);
    if (!verdict.verified) {
      throw new Error(`the suite's own registration did not verify: ${verdict.reason}`);
    }
    await getDbAsSystem().insert(tables.UserPasskey, { ...verdict.credential, scope: holder.id, name: 'Passkey' });
    const userHandle = Buffer.from(holder.id, 'utf8')
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    // One browser at the route: its cookies ride each request and follow what each response sets and clears.
    const jar: Record<string, string> = {};
    const post = async (body: unknown): Promise<any> => {
      let sent: any;
      const response: any = {
        status: () => response,
        send: (answer: unknown) => {
          sent = answer;
        },
        cookie: (name: string, value: string) => {
          jar[name] = value;
        },
        clearCookie: (name: string) => {
          delete jar[name];
        },
      };
      const { request } = await createPassportRequest({
        body,
        headers: {},
        cookies: { ...jar },
        socket: { remoteAddress: '198.18.20.2' },
        app: { get: () => false },
      });
      await passkeyLogin.onRequest(request, response);
      return sent;
    };

    try {
      const log = await LogCapture.during(async () => {
        const first = await post({});
        expect(await post({ passkey: key.assert(first.options, { origin, userHandle }) })).toEqual({
          error: expect.any(String),
        });
        const second = await post({});
        expect(
          await post({ passkey: new SoftwareAuthenticator().assert(second.options, { origin, userHandle }) })
        ).toEqual({ ending: 'unknown-passkey' });
      });

      const refusals = log.linesContaining('Sign-in refused');
      expect(refusals.lines).toHaveLength(2);
      expect(refusals.lines[0]).toContain(digests.account('logs-passkey-login-deactivated@test.local'));
      expect(refusals.lines[1]).not.toContain(digests.account('logs-passkey-login-deactivated@test.local'));
      expect(log.addresses).toEqual([]);
    } finally {
      objectCache()['@proteinjs/user-server/PasskeyRelyingParty'] = [];
      objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [];
    }
  });

  it(`a sign-in at a company: each try that opened no session is one "Sign-in refused" line with a reason of the route's own, naming the company by its key once the try or the product has named it and the account by its digest only once the answer verified and reached an account; an answer that comes after its try lapsed is one such line with a reason of its own, which names no company and no account and holds nothing of the try's landing; a failure inside the callback is one error line of the same kind; and no line carries an address, an id at the company, a value of the try, a code, or a word of the company's or of the request's that the route does not list`, async () => {
    const google = new PlayedSignInCompany('google');
    await PlayedSignInCompany.play(google);
    objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [PlayedSignInCompany.on(google)];
    testEnv.actAs(guestUser as never);
    // An account that is deactivated: a company's answer reaches it, and it is the session that is refused.
    await getDbAsSystem().insert(tables.User, {
      name: 'Company Deactivated',
      email: 'logs-company-deactivated@field.example',
      password: await new PasswordHasher().hash('correct-password'),
      emailVerified: true,
      roles: [],
      status: 'deactivated',
    });
    const plain = (text: string) => text.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '');
    /** Every value of a try that a browser, a company or a row holds: none of them may reach a line. */
    const values: string[] = [];
    // One browser at the routes: its cookies ride each request and follow what each response sets and clears.
    const jar: Record<string, string> = {};
    const ask = async (
      route: { onRequest: (request: never, response: never) => Promise<void> },
      body: unknown,
      query: Record<string, unknown> = {}
    ): Promise<any> => {
      let sent: any;
      const response: any = {
        status: () => response,
        set: () => response,
        end: () => undefined,
        send: (answer: unknown) => {
          sent = answer;
        },
        cookie: (name: string, value: string) => {
          jar[name] = value;
          values.push(value);
        },
        clearCookie: (name: string) => {
          delete jar[name];
        },
      };
      const { request } = await createPassportRequest({
        body,
        query,
        headers: {},
        cookies: { ...jar },
        socket: { remoteAddress: '198.18.20.3' },
        app: { get: () => false },
      });
      await route.onRequest(request as never, response as never);
      return sent;
    };
    /** One try from its start to its finish; `carried` is what the browser carries back in place of the company's answer. */
    const tried = async (
      claims: Record<string, unknown>,
      carried?: (answer: { state: string; code: string }) => Record<string, unknown>
    ) => {
      const begun = await ask(providerSignIn, { provider: 'google', landing: '/login' });
      const asked = new URL(begun.address).searchParams;
      const answer = await google.sendsBack(begun.address, claims);
      values.push(answer.state, answer.code, String(asked.get('nonce')));
      await ask(providerCallbackByQuery, undefined, carried ? carried(answer) : answer);
      return await ask(providerSignIn, {});
    };

    try {
      const log = await LogCapture.during(async () => {
        // The answer verified and reached an account, which the log-in's own words then refuse.
        expect(
          await tried(
            google.person('logs-company-person-1', { email: 'Logs-Company-Deactivated@Field.Example', proven: true })
          )
        ).toEqual({ error: expect.any(String) });
        // The answer verified and reached no account, where one may be made: the page asks first.
        expect(
          await tried(
            google.person('logs-company-person-2', { email: 'logs-company-nobody@field.example', proven: true })
          )
        ).toMatchObject({ ending: 'can-create-account' });
        // The company answered with an error: a word the route lists, with a sentence beside it, and a word it does not list.
        expect(
          await tried(google.person('logs-company-person-3'), ({ state }) => ({
            state,
            error: 'server_error',
            error_description: 'a sentence of the company for logs-company-described@field.example',
          }))
        ).toMatchObject({ ending: 'did-not-finish' });
        expect(
          await tried(google.person('logs-company-person-4'), ({ state }) => ({
            state,
            error: 'a_word_of_the_companys_own',
          }))
        ).toMatchObject({ ending: 'did-not-finish' });
        // A start that names no company that is on, and an answer that finds no try.
        expect(await ask(providerSignIn, { provider: 'a-company-that-is-not-on', landing: '/login' })).toEqual({
          error: expect.any(String),
        });
        await ask(providerCallbackByQuery, undefined, { state: 'a-value-no-try-has', code: 'a-code-of-no-try' });
        // An answer that comes after its try lapsed. The try began on a landing that carries a word of
        // its own, and its row's time is put a second into the past by one write, as system.
        const known = (await getDbAsSystem().query(tables.AuthChallenge, {})).map((row) => row.id);
        const lapsing = await ask(providerSignIn, { provider: 'google', landing: '/login?from=a-word-of-the-landing' });
        const lapsed = await google.sendsBack(lapsing.address, google.person('logs-company-person-6'));
        values.push(lapsed.state, lapsed.code, String(new URL(lapsing.address).searchParams.get('nonce')));
        const [row, ...others] = (await getDbAsSystem().query(tables.AuthChallenge, {})).filter(
          (made) => !known.includes(made.id)
        );
        expect(others).toEqual([]);
        expect(row.payload).toMatchObject({ landing: '/login?from=a-word-of-the-landing' });
        await getDbAsSystem().update(tables.AuthChallenge, { id: row.id, expiresAt: moment().subtract(1, 'second') });
        await ask(providerCallbackByQuery, undefined, lapsed);
        // The callback fails inside, and what was raised names an address.
        const check = jest
          .spyOn(IdTokenVerifier.prototype, 'exchange')
          .mockRejectedValueOnce(new Error('raised for logs-company-raised@field.example'));
        expect(
          await tried(
            google.person('logs-company-person-5', { email: 'logs-company-nobody@field.example', proven: true })
          )
        ).toMatchObject({ ending: 'did-not-finish' });
        check.mockRestore();
      });

      const refusals = log.linesContaining('Sign-in refused').lines.map(plain);
      expect(refusals).toHaveLength(7);
      const digest = digests.account('logs-company-deactivated@field.example');
      expect(refusals[0]).toContain(digest);
      expect(refusals.slice(1).join('\n')).not.toContain('account:');
      // The company's key stands on the four lines whose try named it, and on none of the three whose
      // answer or start took no try: the last of them is the answer that came after its try lapsed.
      expect(refusals.map((line) => line.includes("provider: 'google'"))).toEqual([
        true,
        true,
        true,
        true,
        false,
        false,
        false,
      ]);
      expect(refusals.slice(4).join('\n')).not.toContain('provider:');
      expect(refusals.every((line) => /reason: '[^']+'/.test(line))).toBe(true);
      // An answer that finds no try and one that comes after its try lapsed each carry a reason of their own.
      expect(refusals.slice(5).map((line) => /reason: '([^']+)'/.exec(line)?.[1])).toEqual([
        ProviderSignIn.REFUSALS.noOpenTry,
        ProviderSignIn.REFUSALS.lapsed,
      ]);
      expect(refusals[2]).toContain("companyError: 'server_error'");
      expect(refusals[3]).toContain("companyError: 'other'");
      const failures = log.linesContaining('Sign-in failed').lines.map(plain);
      expect(failures).toHaveLength(1);
      expect(failures[0]).toContain("provider: 'google'");
      expect(failures[0]).toMatch(/reason: '[^']+'/);

      expect(log.addresses).toEqual([]);
      const said = [
        'logs-company-person',
        'a_word_of_the_companys_own',
        'a sentence of the company',
        'a-company-that-is-not-on',
        'a-value-no-try-has',
        'a-code-of-no-try',
        'a-word-of-the-landing',
        'raised for',
      ];
      for (const never of said) {
        expect(log.text).not.toContain(never);
      }
      expect(values.length).toBeGreaterThan(15);
      for (const value of values) {
        log.expectFreeOf(value);
      }
    } finally {
      PlayedSignInCompany.stop();
      objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [];
    }
  });

  it(`a sign-in at a company that makes an account: the account that is made is named by its digest, each sign-up that is not let through and each third body that finds nothing kept is one "Sign-in refused" line with a reason of the route's own, a making that fails inside is one error line of the same kind, and no line carries an address, an id at the company, a value of the try or of what was kept, or a word that was thrown`, async () => {
    // The check of a signed answer keeps each company's keys for the life of the process, and this
    // case plays the company with a key of its own: the keys kept from an earlier case are let go.
    (IdTokenVerifier as unknown as { KEY_SETS: Map<string, unknown> }).KEY_SETS.clear();
    const google = new PlayedSignInCompany('google');
    await PlayedSignInCompany.play(google);
    const cache = objectCache();
    const inviteRule = cache['@proteinjs/user-server/DefaultInviteConfigFactory'];
    cache['@proteinjs/user-server/EnabledSignInMethods'] = [PlayedSignInCompany.on(google)];
    // The product's check refuses one address and drops another; its invite rule rejects a third, in words that name it.
    cache['@proteinjs/user-server/DefaultSignupGuard'] = [
      {
        check: (facts: { email: string }) =>
          facts.email.includes('refused')
            ? { verdict: 'refuse', sentence: 'The sentence of the check of the suite.' }
            : { verdict: facts.email.includes('dropped') ? 'drop' : 'allow' },
      },
    ];
    cache['@proteinjs/user-server/DefaultInviteConfigFactory'] = [
      {
        getConfig: () => ({ isInviteOnly: false }),
        getConfigFor: (email: string) => {
          if (email.includes('raised')) {
            throw new Error(`raised for ${email}`);
          }
          return { isInviteOnly: false };
        },
      },
    ];
    testEnv.actAs(guestUser as never);
    /** Every value of a try, or of what was kept, that a browser, a company or a row holds: none of them may reach a line. */
    const values: string[] = [];
    /** One request of a browser that holds `jar`: its cookies ride the request and follow what the response sets and clears. */
    const ask = async (
      route: { onRequest: (request: never, response: never) => Promise<void> },
      jar: Record<string, string>,
      body: unknown,
      query: Record<string, unknown> = {}
    ): Promise<any> => {
      let sent: any;
      const response: any = {
        status: () => response,
        set: () => response,
        end: () => undefined,
        send: (answer: unknown) => {
          sent = answer;
        },
        cookie: (name: string, value: string) => {
          jar[name] = value;
          values.push(value);
        },
        clearCookie: (name: string) => {
          delete jar[name];
        },
      };
      const { request } = await createPassportRequest({
        body,
        query,
        headers: {},
        cookies: { ...jar },
        socket: { remoteAddress: '198.18.20.9' },
        app: { get: () => false },
      });
      await route.onRequest(request as never, response as never);
      return sent;
    };
    /** One try that began on the page at `landing`, from its start to its finish, for a person whose company proves `email`. */
    const tried = async (person: string, email: string, landing: string, jar: Record<string, string> = {}) => {
      const begun = await ask(providerSignIn, jar, { provider: 'google', landing });
      const answer = await google.sendsBack(begun.address, google.person(person, { email, proven: true }));
      values.push(answer.state, answer.code);
      await ask(providerCallbackByQuery, jar, undefined, answer);
      return await ask(providerSignIn, jar, {});
    };

    try {
      const log = await LogCapture.during(async () => {
        // An account is made at once for a try that began on the sign-up page.
        expect(await tried('logs-made-person-1', 'Logs-Made-1@Field.Example', '/signup')).toEqual({});
        // Asked first on the log-in page, and made by the third body.
        const jar: Record<string, string> = {};
        expect(await tried('logs-made-person-2', 'logs-made-2@field.example', '/login', jar)).toMatchObject({
          ending: 'can-create-account',
        });
        expect(await ask(providerSignIn, jar, { create: true })).toEqual({});
        // A sign-up the check refuses, one it drops, and one whose rule rejects in words that name the address.
        expect(await tried('logs-made-person-3', 'logs-made-refused@field.example', '/signup')).toEqual({
          error: expect.any(String),
        });
        expect(await tried('logs-made-person-4', 'logs-made-dropped@field.example', '/signup')).toMatchObject({
          ending: 'did-not-finish',
        });
        expect(await tried('logs-made-person-5', 'logs-made-raised@field.example', '/signup')).toMatchObject({
          ending: 'no-account',
        });
        // A third body from a browser that holds nothing that was kept.
        expect(await ask(providerSignIn, {}, { create: true })).toEqual({ ending: 'did-not-finish' });
      });

      // The two accounts that were made: each is one line that names it by its digest.
      for (const address of ['logs-made-1@field.example', 'logs-made-2@field.example']) {
        expect(await getDbAsSystem().get(tables.User, { email: address })).toBeDefined();
        expect(log.linesContaining('Created user').linesContaining(digests.account(address)).lines).toHaveLength(1);
      }
      // The try that was asked first, the refusal, the drop, and the third body with nothing kept.
      const plain = (text: string) => text.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '');
      const refusals = log.linesContaining('Sign-in refused').lines.map(plain);
      expect(refusals).toHaveLength(4);
      expect(refusals.every((line) => /reason: '[^']+'/.test(line))).toBe(true);
      const failures = log.linesContaining('Sign-in failed').lines.map(plain);
      expect(failures).toHaveLength(1);
      expect(failures[0]).toMatch(/reason: '[^']+'/);

      expect(log.addresses).toEqual([]);
      for (const never of ['logs-made-person', 'raised for', 'logs-made-refused', 'logs-made-dropped']) {
        expect(log.text).not.toContain(never);
      }
      expect(values.length).toBeGreaterThan(15);
      for (const value of values) {
        log.expectFreeOf(value);
      }
    } finally {
      PlayedSignInCompany.stop();
      cache['@proteinjs/user-server/EnabledSignInMethods'] = [];
      cache['@proteinjs/user-server/DefaultSignupGuard'] = [];
      cache['@proteinjs/user-server/DefaultInviteConfigFactory'] = inviteRule;
    }
  });

  it(`a sign-in at a company that sent the person's name beside its answer: no line carries the name, or anything else of the field it came in, where the account is made at once, where the page asks first and the door's third body makes it, where the product's check refuses the sign-up, and where the making fails inside`, async () => {
    // This case plays the company with a key of its own: the keys kept from an earlier case are let go.
    (IdTokenVerifier as unknown as { KEY_SETS: Map<string, unknown> }).KEY_SETS.clear();
    const apple = new PlayedSignInCompany('apple');
    await PlayedSignInCompany.play(apple);
    const cache = objectCache();
    const inviteRule = cache['@proteinjs/user-server/DefaultInviteConfigFactory'];
    cache['@proteinjs/user-server/EnabledSignInMethods'] = [PlayedSignInCompany.on(apple)];
    // The product's check refuses one address, and its invite rule rejects another.
    cache['@proteinjs/user-server/DefaultSignupGuard'] = [
      {
        check: (facts: { email: string }) =>
          facts.email.includes('refused')
            ? { verdict: 'refuse', sentence: 'The sentence of the check of the suite.' }
            : { verdict: 'allow' },
      },
    ];
    cache['@proteinjs/user-server/DefaultInviteConfigFactory'] = [
      {
        getConfig: () => ({ isInviteOnly: false }),
        getConfigFor: (email: string) => {
          if (email.includes('raised')) {
            throw new Error('raised by the rule of the suite');
          }
          return { isInviteOnly: false };
        },
      },
    ];
    testEnv.actAs(guestUser as never);
    // The field as the company posts it beside its code: the name's two parts, and an address of the field's own.
    const field = JSON.stringify({
      name: { firstName: 'Zofia', lastName: 'Quill' },
      email: 'logs-named-in-the-field@field.example',
    });
    /** One request of a browser that holds `jar`: its cookies ride the request and follow what the response sets and clears. */
    const ask = async (
      route: { onRequest: (request: never, response: never) => Promise<void> },
      jar: Record<string, string>,
      body: unknown,
      headers: Record<string, string> = {}
    ): Promise<any> => {
      let sent: any;
      const response: any = {
        status: () => response,
        set: () => response,
        end: () => undefined,
        send: (answer: unknown) => {
          sent = answer;
        },
        cookie: (name: string, value: string) => {
          jar[name] = value;
        },
        clearCookie: (name: string) => {
          delete jar[name];
        },
      };
      const { request } = await createPassportRequest({
        body,
        query: {},
        headers,
        cookies: { ...jar },
        socket: { remoteAddress: '198.18.20.15' },
        app: { get: () => false },
      });
      await route.onRequest(request as never, response as never);
      return sent;
    };
    /** One try that began on the page at `landing`, from its start to its finish, with the field posted beside the company's answer. */
    const tried = async (person: string, email: string, landing: string, jar: Record<string, string> = {}) => {
      const begun = await ask(providerSignIn, jar, { provider: 'apple', landing });
      const answer = await apple.sendsBack(begun.address, apple.person(person, { email, proven: true }));
      const posted = { ...answer, user: field };
      await ask(providerCallback, jar, posted, {
        'content-type': 'application/x-www-form-urlencoded',
        'content-length': String(Buffer.byteLength(new URLSearchParams(posted).toString())),
      });
      return await ask(providerSignIn, jar, {});
    };

    try {
      const log = await LogCapture.during(async () => {
        // Made at once for a try that began on the sign-up page.
        expect(await tried('logs-named-person-1', 'logs-named-1@field.example', '/signup')).toEqual({});
        // Asked first on the log-in page, and made by the third body.
        const jar: Record<string, string> = {};
        expect(await tried('logs-named-person-2', 'logs-named-2@field.example', '/login', jar)).toMatchObject({
          ending: 'can-create-account',
        });
        expect(await ask(providerSignIn, jar, { create: true })).toEqual({});
        // A sign-up the check refuses, and one whose rule rejects.
        expect(await tried('logs-named-person-3', 'logs-named-refused@field.example', '/signup')).toEqual({
          error: expect.any(String),
        });
        expect(await tried('logs-named-person-4', 'logs-named-raised@field.example', '/signup')).toMatchObject({
          ending: 'no-account',
        });
      });

      // The name was in hand on these roads: the two accounts that were made carry it.
      for (const address of ['logs-named-1@field.example', 'logs-named-2@field.example']) {
        expect((await getDbAsSystem().get(tables.User, { email: address }))?.name).toBe('Zofia Quill');
      }
      // And the roads wrote their lines, none of which carries the name or anything else of its field.
      expect(log.linesContaining('Sign-in refused').lines.length).toBeGreaterThan(0);
      expect(log.linesContaining('Sign-in failed').lines.length).toBeGreaterThan(0);
      for (const never of ['Zofia', 'Quill', 'firstName', 'logs-named-in-the-field']) {
        expect(log.text).not.toContain(never);
      }
    } finally {
      PlayedSignInCompany.stop();
      // The keys this case's company was played with are let go, for the case that plays the company next.
      (IdTokenVerifier as unknown as { KEY_SETS: Map<string, unknown> }).KEY_SETS.clear();
      cache['@proteinjs/user-server/EnabledSignInMethods'] = [];
      cache['@proteinjs/user-server/DefaultSignupGuard'] = [];
      cache['@proteinjs/user-server/DefaultInviteConfigFactory'] = inviteRule;
    }
  });

  it(`a sign-in through a sheet of the device's own: each try that opened no session, and each start where no sheet is handed, is one "Sign-in refused" line with a reason of the route's own or of the check's, naming the company by its key once the try's row or the product's answer has named it; and no line carries anything of a signed answer that was handed on, of the nonce the sheet was asked with, of the try's cookie, of an id at the company, or of the name handed on beside the answer`, async () => {
    // This case plays the company with a key of its own: the keys kept from an earlier case are let go.
    (IdTokenVerifier as unknown as { KEY_SETS: Map<string, unknown> }).KEY_SETS.clear();
    const apple = new PlayedSignInCompany('apple');
    await PlayedSignInCompany.play(apple);
    const APP = 'the-app-of-this-site-at-apple';
    apple.sheet = { audiences: [APP] };
    objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [PlayedSignInCompany.on(apple)];
    testEnv.actAs(guestUser as never);
    const plain = (text: string) => text.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '');
    /** Every value of a try that a browser, a page or a row holds, and each part of every signed answer: none may reach a line. */
    const values: string[] = [];
    /** The name's two parts, as a page hands them on beside the signed answer. */
    const name = { first: 'Zofia', last: 'Quill' };
    /** One request of a browser that holds `jar`: its cookies ride the request and follow what the response sets and clears. */
    const ask = async (jar: Record<string, string>, body: unknown): Promise<any> => {
      let sent: any;
      const response: any = {
        status: () => response,
        set: () => response,
        end: () => undefined,
        send: (answer: unknown) => {
          sent = answer;
        },
        cookie: (cookie: string, value: string) => {
          jar[cookie] = value;
          values.push(value);
        },
        clearCookie: (cookie: string) => {
          delete jar[cookie];
        },
      };
      const { request } = await createPassportRequest({
        body,
        query: {},
        headers: {},
        cookies: { ...jar },
        socket: { remoteAddress: '198.18.20.21' },
        app: { get: () => false },
      });
      await providerSignIn.onRequest(request as never, response as never);
      return sent;
    };
    /**
     * One try through the sheet from the page at `landing`, from its start to its answer, with the
     * name handed on beside it. `says` is what the signed answer says in place of what the try
     * asked for.
     */
    const tried = async (
      person: string,
      email: string,
      landing: string,
      says: Record<string, unknown> = {},
      jar: Record<string, string> = {}
    ) => {
      const begun = await ask(jar, { provider: 'apple', landing, sheet: true });
      const nonce: string = begun.sheet.nonce;
      const answer = await apple.sheetAnswers(APP, nonce, apple.person(person, { email, proven: true }), says);
      values.push(nonce, ...answer.split('.'));
      return await ask(jar, { sheetAnswer: answer, name });
    };

    try {
      const log = await LogCapture.during(async () => {
        // Made at once for a try that began on the sign-up page.
        expect(await tried('logs-sheet-person-1', 'Logs-Sheet-1@Field.Example', '/signup')).toEqual({});
        // Asked first on the log-in page, and made by the third body.
        const jar: Record<string, string> = {};
        expect(await tried('logs-sheet-person-2', 'logs-sheet-2@field.example', '/login', {}, jar)).toMatchObject({
          ending: 'can-create-account',
        });
        expect(await ask(jar, { create: true })).toEqual({});
        // An answer for an id the product did not hand, one that repeats another nonce, and one from a party that is not its own id.
        for (const says of [
          { aud: 'another-app-at-the-company' },
          { nonce: 'c'.repeat(64) },
          { azp: 'another-party' },
        ]) {
          expect(await tried('logs-sheet-person-3', 'logs-sheet-3@field.example', '/login', says)).toEqual({
            ending: 'did-not-finish',
            provider: 'apple',
          });
        }
        // An answer that is no signed answer, in words of the request's own.
        const unsigned: Record<string, string> = {};
        values.push((await ask(unsigned, { provider: 'apple', landing: '/login', sheet: true })).sheet.nonce);
        expect(await ask(unsigned, { sheetAnswer: 'words-of-the-request-that-are-no-signed-answer', name })).toEqual({
          ending: 'did-not-finish',
          provider: 'apple',
        });
        // A signed answer from a browser that holds no try.
        const stray = await apple.sheetAnswers(
          APP,
          'd'.repeat(64),
          apple.person('logs-sheet-person-4', { email: 'logs-sheet-4@field.example', proven: true })
        );
        values.push(...stray.split('.'));
        expect(await ask({}, { sheetAnswer: stray, name })).toEqual({ ending: 'did-not-finish' });
        // A start that asks for a sheet where the product hands none for the company.
        apple.sheet = undefined;
        expect(await ask({}, { provider: 'apple', landing: '/login', sheet: true })).toBeUndefined();
        apple.sheet = { audiences: [APP] };
      });

      // The name was in hand on these roads: the two accounts that were made carry it.
      for (const address of ['logs-sheet-1@field.example', 'logs-sheet-2@field.example']) {
        expect((await getDbAsSystem().get(tables.User, { email: address }))?.name).toBe('Zofia Quill');
      }
      // The try that was asked first, the three answers that were refused, the answer that was no
      // signed answer, the answer with no open try and the start with no sheet: one line each,
      // with a reason, and the company's key on every one but the answer whose try no row named.
      const refusals = log.linesContaining('Sign-in refused').lines.map(plain);
      expect(refusals).toHaveLength(7);
      expect(refusals.every((line) => /reason: '[^']+'/.test(line))).toBe(true);
      expect(refusals.map((line) => line.includes("provider: 'apple'"))).toEqual([
        true,
        true,
        true,
        true,
        true,
        false,
        true,
      ]);
      expect(log.linesContaining('Sign-in failed').lines).toEqual([]);

      expect(log.addresses).toEqual([]);
      const never = [
        'Zofia',
        'Quill',
        'logs-sheet-person',
        'another-app-at-the-company',
        'another-party',
        'words-of-the-request',
        APP,
      ];
      for (const said of never) {
        expect(log.text).not.toContain(said);
      }
      expect(values.length).toBeGreaterThan(20);
      for (const value of values) {
        log.expectFreeOf(value);
      }
    } finally {
      PlayedSignInCompany.stop();
      // The keys this case's company was played with are let go, for the case that plays the company next.
      (IdTokenVerifier as unknown as { KEY_SETS: Map<string, unknown> }).KEY_SETS.clear();
      objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [];
    }
  });

  it(`a sign-in that returns to the product's own app: each try that opened no session, each start and each finish that asks for a return the product does not hand, and each try whose return is no longer handed when its answer arrives is one "Sign-in refused" line with a reason of the route's own; a load of the address such a try returns to writes no line at all; and no line carries the value that address carries, or any other value of a try`, async () => {
    // This case plays the company with a key of its own: the keys kept from an earlier case are let go.
    (IdTokenVerifier as unknown as { KEY_SETS: Map<string, unknown> }).KEY_SETS.clear();
    const google = new PlayedSignInCompany('google');
    await PlayedSignInCompany.play(google);
    PlayedSignInCompany.appReturn = {};
    objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [PlayedSignInCompany.on(google)];
    testEnv.actAs(guestUser as never);
    const plain = (text: string) => text.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '');
    /** Every value of a try that a browser, a window, a company or a row holds: none of them may reach a line. */
    const values: string[] = [];
    /**
     * One request of a browser that holds `jar`: its cookies ride the request and follow what the
     * response sets and clears. Resolves to what the route sent, and to where it sent the browser on.
     */
    const ask = async (
      route: { onRequest: (request: never, response: never) => Promise<void> },
      jar: Record<string, string>,
      body: unknown,
      query: Record<string, unknown> = {}
    ): Promise<{ sent: any; sentTo?: string }> => {
      const answered: { sent: any; sentTo?: string } = { sent: undefined };
      const response: any = {
        status: () => response,
        set: (header: string, value: string) => {
          if (header.toLowerCase() === 'location') {
            answered.sentTo = value;
          }
          return response;
        },
        end: () => undefined,
        send: (answer: unknown) => {
          answered.sent = answer;
        },
        cookie: (cookie: string, value: string) => {
          jar[cookie] = value;
          values.push(value);
        },
        clearCookie: (cookie: string) => {
          delete jar[cookie];
        },
      };
      const { request } = await createPassportRequest({
        body,
        query,
        headers: {},
        cookies: { ...jar },
        socket: { remoteAddress: '198.18.20.25' },
        app: { get: () => false },
      });
      await route.onRequest(request as never, response as never);
      return answered;
    };
    /**
     * One try as far as its return: begun by the page that holds `jar`, for the app's road unless
     * `forThePage`, and the company's answer carried back by a browser that holds `carriedBy`.
     * Resolves to where that browser was sent on, and to the value that address carries, if any.
     */
    const returned = async (
      person: string,
      jar: Record<string, string>,
      carriedBy: Record<string, string>,
      forThePage = false
    ) => {
      const start = { provider: 'google', landing: '/login', ...(forThePage ? {} : { app: true }) };
      const begun = (await ask(providerSignIn, jar, start)).sent;
      const email = `${person}@field.example`;
      const answer = await google.sendsBack(begun.address, google.person(person, { email, proven: true }));
      values.push(answer.state, answer.code, String(new URL(begun.address).searchParams.get('nonce')));
      const { sentTo } = await ask(providerCallbackByQuery, carriedBy, undefined, answer);
      const value = new URL(sentTo ?? '/', PlayedSignInCompany.SITE).searchParams.get('return_token');
      if (value) {
        values.push(value);
      }
      return { sentTo, value };
    };

    try {
      let aValue = '';
      const log = await LogCapture.during(async () => {
        // Finished by the page that holds the try's cookie, with the value in its body: asked first.
        const page: Record<string, string> = {};
        const first = await returned('logs-app-person-1', page, {});
        expect(first.sentTo).toContain('/user/provider-app-return?return_token=');
        expect((await ask(providerSignIn, page, { handed: first.value })).sent).toMatchObject({
          ending: 'can-create-account',
        });
        // The value alone, from a browser that holds no cookie of the try.
        const second = await returned('logs-app-person-2', {}, {});
        expect((await ask(providerSignIn, {}, { handed: second.value })).sent).toEqual({ ending: 'did-not-finish' });
        // A try that returns to its page, finished by its second value in the body: the value of
        // the second of its browser's two cookies.
        const paged: Record<string, string> = {};
        await returned('logs-app-person-3', paged, paged, true);
        expect(Object.keys(paged)).toHaveLength(2);
        expect((await ask(providerSignIn, paged, { handed: Object.values(paged)[1] })).sent).toEqual({
          ending: 'did-not-finish',
        });

        // Where the product hands no return to an app: a start that asks for one, a finish that
        // carries a value, and a try begun before, whose answer arrives now.
        const third = await returned('logs-app-person-4', {}, {});
        aValue = third.value as string;
        const before: Record<string, string> = {};
        const begunBefore = (await ask(providerSignIn, before, { provider: 'google', landing: '/login', app: true }))
          .sent;
        PlayedSignInCompany.appReturn = undefined;
        expect(
          (await ask(providerSignIn, {}, { provider: 'google', landing: '/login', app: true })).sent
        ).toBeUndefined();
        expect((await ask(providerSignIn, {}, { handed: third.value })).sent).toBeUndefined();
        const late = await google.sendsBack(
          begunBefore.address,
          google.person('logs-app-person-5', { email: 'logs-app-person-5@field.example', proven: true })
        );
        values.push(late.state, late.code);
        expect((await ask(providerCallbackByQuery, {}, undefined, late)).sentTo).toBe('/login');
      });

      // A load of the address a try returns to, with a try's value in it, writes no line at all.
      const loaded = await LogCapture.during(async () => {
        expect((await ask(providerAppReturn, {}, undefined, { return_token: aValue })).sentTo).toBe('/login');
      });
      expect(aValue).toMatch(/^[0-9a-f]{64}$/);
      expect(loaded.lines).toEqual([]);
      // The try that was asked first, the value alone, the other road, the start and the finish
      // where no return is handed, and the try whose return was no longer handed: one line each,
      // with a reason, and the company's key wherever a row or the product's answer named it.
      const refusals = log.linesContaining('Sign-in refused').lines.map(plain);
      expect(refusals).toHaveLength(6);
      expect(refusals.every((line) => /reason: '[^']+'/.test(line))).toBe(true);
      expect(refusals.map((line) => line.includes("provider: 'google'"))).toEqual([
        true,
        false,
        true,
        true,
        false,
        true,
      ]);
      expect(log.linesContaining('Sign-in failed').lines).toEqual([]);

      expect(log.addresses).toEqual([]);
      expect(log.text).not.toContain('logs-app-person');
      expect(values.length).toBeGreaterThan(20);
      for (const value of values) {
        log.expectFreeOf(value);
      }
    } finally {
      PlayedSignInCompany.appReturn = undefined;
      PlayedSignInCompany.stop();
      // The keys this case's company was played with are let go, for the case that plays the company next.
      (IdTokenVerifier as unknown as { KEY_SETS: Map<string, unknown> }).KEY_SETS.clear();
      objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [];
    }
  });

  it(`a sign-in that is to confirm an act: each start that is not begun and each finish that hands nothing is one "Sign-in refused" line with a reason of the route's own, naming the company by its key once it is known and the account by its digest once one is known; a company that did not take its tokens back is one error line of the same kind; a confirmation that is not taken is one line of its owner's; and no line carries an address, an id at the company, a value of the try, the confirmation, what this site's client proved itself with, or a token of the company's`, async () => {
    const apple = new PlayedSignInCompany('apple');
    await PlayedSignInCompany.play(apple);
    apple.confirmsDeletion = true;
    objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [PlayedSignInCompany.on(apple)];
    const person = async (email: string) =>
      await getDbAsSystem().insert(tables.User, {
        name: 'Company Confirms',
        email,
        password: await new PasswordHasher().hash('correct-password'),
        emailVerified: true,
        roles: [],
      });
    const tied = await person('logs-confirm-tied@field.example');
    const untied = await person('logs-confirm-untied@field.example');
    const sub = 'logs-confirm-person-1';
    expect(await new LinkedIdentities().tie(tied.id, { provider: 'apple', subject: sub })).toBe(true);
    const plain = (text: string) => text.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '');
    const nobody = () => testEnv.actAs(guestUser as never);
    /** Every value of a try that a browser, a company or a row holds, and every confirmation: none of them may reach a line. */
    const values: string[] = [];
    // One browser at the routes: its cookies ride each request and follow what each response sets and clears.
    const jar: Record<string, string> = {};
    /** One request at a route: its body as JSON, or, with `asForm`, as the posted form a company's own page sends. */
    const ask = async (
      route: { onRequest: (request: never, response: never) => Promise<void> },
      body: Record<string, unknown>,
      asForm = false
    ): Promise<any> => {
      let sent: any;
      const response: any = {
        status: () => response,
        set: () => response,
        end: () => undefined,
        send: (answer: unknown) => {
          sent = answer;
        },
        cookie: (name: string, value: string) => {
          jar[name] = value;
          values.push(value);
        },
        clearCookie: (name: string) => {
          delete jar[name];
        },
      };
      const length = Buffer.byteLength(new URLSearchParams(body as Record<string, string>).toString());
      const { request } = await createPassportRequest({
        body,
        query: {},
        headers: asForm
          ? { 'content-type': 'application/x-www-form-urlencoded', 'content-length': String(length) }
          : {},
        cookies: { ...jar },
        socket: { remoteAddress: '198.18.20.4' },
        app: { get: () => false },
      });
      await route.onRequest(request as never, response as never);
      return sent;
    };
    const start = { provider: 'apple', landing: PlayedSignInCompany.ACT_PAGE, act: 'delete' };
    /**
     * One try that is to confirm the deletion of the tied account, from its start to its finish:
     * begun by that account, the company's answer for `claims` carried back with no session, and
     * finished with `finishedBy` signed in.
     */
    const tried = async (claims: Record<string, unknown>, finishedBy = tied) => {
      testEnv.actAs(tied);
      const begun = await ask(providerSignIn, start);
      const answer = await apple.sendsBack(begun.address, claims);
      values.push(answer.state, answer.code, String(new URL(begun.address).searchParams.get('nonce')));
      nobody();
      await ask(providerCallback, answer, true);
      testEnv.actAs(finishedBy);
      return await ask(providerSignIn, {});
    };
    /** Time for a line that follows an answer of the company's to be written. */
    const aMoment = async () => await new Promise((resolve) => setTimeout(resolve, 100));

    try {
      const log = await LogCapture.during(async () => {
        // A start with nobody signed in, and one by an account that may not give the company.
        nobody();
        expect(await ask(providerSignIn, start)).toEqual({ ending: 'did-not-finish' });
        testEnv.actAs(untied);
        expect(await ask(providerSignIn, start)).toEqual({ ending: 'did-not-finish' });
        // A return as another account of the company, which shares the tied account's own address.
        expect(await tried(apple.person('logs-confirm-person-other', { email: tied.email, proven: true }))).toEqual({
          ending: 'other-account',
          provider: 'apple',
        });
        // A finish by another account than the one that began the try.
        expect(await tried(apple.person(sub), untied)).toEqual({ ending: 'did-not-finish', provider: 'apple' });
        // The company does not take its tokens back, and the confirmation is handed all the same.
        apple.takesTokensBackAs(
          async () => new Response(JSON.stringify({ error: 'invalid_request' }), { status: 400 })
        );
        const confirmed = await tried(apple.person(sub));
        expect(Object.keys(confirmed).sort()).toEqual(['confirmation', 'provider']);
        values.push(confirmed.confirmation);
        await aMoment();
        // The confirmation deletes the account; presented again, it is not taken.
        const confirmation = { providerConfirmation: confirmed.confirmation };
        await new AccountDeletion().requestDeletion(confirmation);
        await expect(new AccountDeletion().requestDeletion(confirmation)).rejects.toThrow();
      });

      const refusals = log.linesContaining('Sign-in refused').lines.map(plain);
      expect(refusals).toHaveLength(4);
      expect(refusals.every((line) => /reason: '[^']+'/.test(line))).toBe(true);
      // The company's key stands on every line but the first, whose start named no account to ask the owner for.
      expect(refusals.map((line) => line.includes("provider: 'apple'"))).toEqual([false, true, true, true]);
      // The account's digest stands where the account that is signed in is the one the line is about.
      expect(refusals[0]).not.toContain('account:');
      expect(refusals[1]).toContain(digests.account(untied.email));
      expect(refusals[2]).toContain(digests.account(tied.email));
      expect(refusals[3]).not.toContain('account:');
      const failures = log.linesContaining('Sign-in failed').lines.map(plain);
      expect(failures).toHaveLength(1);
      expect(failures[0]).toContain("provider: 'apple'");
      expect(failures[0]).toMatch(/reason: '[^']+'/);
      const notTaken = log.linesContaining('Passkey confirmation refused').lines.map(plain);
      expect(notTaken).toHaveLength(1);
      expect(notTaken[0]).toContain(digests.account(tied.email));
      expect(notTaken[0]).toMatch(/reason: '[^']+'/);

      expect(log.addresses).toEqual([]);
      expect(log.text).not.toContain('logs-confirm-person');
      // Three tries were exchanged, and the company was asked to take its tokens back after the
      // two whose answer named the tied account's own tie.
      const tokens = [
        ...apple.handedBack.map((handed) => handed.accessToken),
        ...apple.handedBack.map((handed) => handed.refreshToken),
      ];
      const secrets = [...apple.exchanges, ...apple.takeBacks].map((form) => form.client_secret);
      expect([tokens.length, secrets.length, apple.takeBacks.length]).toEqual([6, 5, 2]);
      expect(values.length).toBeGreaterThan(15);
      for (const value of [...values, ...tokens, ...secrets]) {
        log.expectFreeOf(value);
      }
    } finally {
      nobody();
      PlayedSignInCompany.stop();
      objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [];
    }
  });

  it(`what a sign-in at a company kept for one log-in, at that log-in: an id that is tied is one line that says so, with the account's digest and the company's key; that line, and each line of what was kept and tied nothing, holds no address, no id at a company and nothing of the cookie's value`, async () => {
    const address = 'logs-kept-for-log-in@test.local';
    await getDbAsSystem().insert(tables.User, {
      name: 'Kept For Log In',
      email: address,
      password: await new PasswordHasher().hash('correct-password'),
      emailVerified: true,
      roles: [],
    });
    // What two answers of a company proved, each kept with the address the company shared.
    const idAtTheCompany = 'logs-kept-id-at-the-company';
    const challenges = new AuthChallenges();
    const shown = await challenges.mintKeptForLogIn({
      provider: 'google',
      subject: `${idAtTheCompany}-1`,
      email: 'logs-kept-shared-1@test.local',
    });
    const unshown = await challenges.mintKeptForLogIn({
      provider: 'microsoft',
      subject: `${idAtTheCompany}-2`,
      email: 'logs-kept-shared-2@test.local',
    });
    /** One log-in from a browser that presents `kept`, from the page that showed it or from one that did not. */
    const logIn = async (kept: string, headers: Record<string, string>): Promise<any> => {
      let sent: any;
      const response: any = {
        status: () => response,
        send: (answer: unknown) => {
          sent = answer;
        },
        cookie: () => undefined,
        clearCookie: () => undefined,
      };
      const { request } = await createPassportRequest({
        body: { email: 'Logs-Kept-For-Log-In@test.local', password: 'correct-password' },
        headers,
        cookies: { [KeptForLogIn.COOKIE]: kept },
        socket: { remoteAddress: '198.18.20.3' },
        app: { get: () => false },
      });
      await login.onRequest(request, response);
      return sent;
    };

    // The mail a tie sends, in the library's own words: started by the log-in and not waited for,
    // so the capture waits for it and holds its lines too.
    const SIGN_IN_ADDED_MAIL_KEY = '@proteinjs/user-server/DefaultSignInAddedEmailConfigFactory';
    objectCache()[SIGN_IN_ADDED_MAIL_KEY] = [];
    const tellings = jest.spyOn(SignInAddedEmails.prototype, 'tell');
    let log: LogCapture;
    try {
      log = await LogCapture.during(async () => {
        // Tied; then presented again, with nothing left to claim; then from a page that did not show it.
        expect(await logIn(shown.token, { [KEPT_FOR_LOG_IN_SHOWN_HEADER]: '1' })).toEqual({});
        expect(await logIn(shown.token, { [KEPT_FOR_LOG_IN_SHOWN_HEADER]: '1' })).toEqual({});
        expect(await logIn(unshown.token, {})).toEqual({});
        await Promise.all(tellings.mock.results.map((telling) => telling.value));
      });
    } finally {
      tellings.mockRestore();
      delete objectCache()[SIGN_IN_ADDED_MAIL_KEY];
    }

    // The tie's mail was handed over inside the capture, so its lines are among the lines read below.
    expect(
      MailSink.get()
        .list()
        .map((mail) => mail.to)
    ).toEqual([[address]]);
    const tied = log.linesContaining('Company sign-in tied');
    expect(tied.lines).toHaveLength(1);
    expect(tied.text).toContain(digests.account(address));
    expect(tied.text).toContain('google');
    const untied = log.linesContaining('Company sign-in not tied');
    expect(untied.lines).toHaveLength(2);
    expect(untied.lines[1]).toContain(digests.account(address));
    expect(untied.lines[1]).toContain('microsoft');
    expect(log.addresses).toEqual([]);
    expect(log.text).not.toContain(idAtTheCompany);
    log.expectFreeOf(shown.token);
    log.expectFreeOf(unshown.token);
  });

  it('a password handed as the confirmation of an add or a removal reaches no line: taken, not the account’s, at the limit and refused unread, the log holds neither the password, nor the form its row keeps, nor its size; each refusal is one line that names the account by its digest and a fixed reason', async () => {
    const origin = 'https://app.example.test';
    objectCache()['@proteinjs/user-server/PasskeyRelyingParty'] = [
      { getRelyingParty: () => ({ id: 'example.test', origin, name: 'Example' }) },
    ];
    objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [{ passkeysForEveryone: async () => true }];
    // Each is longer than any number a line's time holds, so its size in a line would be read as its size.
    const password = `the-own-password-of-the-account-${'x'.repeat(35)}`;
    const wrong = `not-the-password-of-the-account-${'y'.repeat(39)}`;
    const sizes = new RegExp(`\\b(${password.length}|${wrong.length})\\b`);
    const account = async (email: string, roles: string[]) =>
      await getDbAsSystem().insert(tables.User, {
        name: 'Password Proof',
        email,
        password: await new PasswordHasher().hash(password),
        emailVerified: true,
        roles,
      });
    const person = await account('logs-password-proof@test.local', []);
    const admin = await account('logs-password-proof-admin@test.local', ['admin']);
    const passkeys = new Passkeys();

    try {
      const log = await LogCapture.during(async () => {
        // Taken: the person's first passkey is added on the password.
        testEnv.actAs(person);
        const step = await passkeys.beginAdd({ password });
        const added = await passkeys.finishAdd(
          step.token,
          new SoftwareAuthenticator().register(step.options, { origin })
        );
        // Not the account's, ten times; then the account's own, at the limit.
        for (let attempt = 1; attempt <= 10; attempt++) {
          await expect(passkeys.remove(added.id, { password: wrong })).rejects.toThrow('Password incorrect');
        }
        await expect(passkeys.remove(added.id, { password })).rejects.toThrow('Too many attempts');
        // Refused unread: an account that must use a passkey.
        testEnv.actAs(admin);
        await expect(passkeys.remove(added.id, { password })).rejects.toThrow();
      });

      expect([password.length, wrong.length]).toEqual([67, 71]);
      log.expectFreeOf(password);
      log.expectFreeOf(wrong);
      // The sizes are looked for in every line that names the passkey, the first line of a failure
      // with its own words included, and a stack's frame lines are passed over, as the capture
      // holds them: a frame names a place in a file, and a size can stand in a line's words or
      // fields and never in a frame.
      const colours = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
      const underTheRule = log
        .linesContaining('Passkey')
        .text.split('\n')
        .filter((line) => !/^\s+at /.test(line.replace(colours, '')));
      expect(underTheRule.join('\n')).not.toMatch(sizes);
      const refusals = log.linesContaining('Passkey confirmation refused');
      expect(refusals.lines).toHaveLength(12);
      expect(refusals.linesContaining(digests.account(person.email)).lines).toHaveLength(11);
      expect(refusals.linesContaining(digests.account(admin.email)).lines).toHaveLength(1);
      expect(refusals.linesContaining('the password is not the account’s').lines).toHaveLength(10);
      expect(refusals.linesContaining('the account is at the limit of password tries').lines).toHaveLength(1);
      expect(refusals.linesContaining('the account confirms with a passkey alone').lines).toHaveLength(1);
      expect(log.addresses).toEqual([]);
    } finally {
      testEnv.actAs(guestUser as never);
      objectCache()['@proteinjs/user-server/PasskeyRelyingParty'] = [];
      objectCache()['@proteinjs/user-server/EnabledSignInMethods'] = [];
    }
  });

  it('the sessions a deactivation kills, and a minted machine credential', async () => {
    const human = await testEnv.createUser({ name: 'Soon Deactivated', email: 'logs-kill@test.local' });
    const expires = new Date(Date.now() + 60 * 60 * 1000);
    await getDbAsSystem().insert(tables.Session, {
      sessionId: 'logs-kill',
      session: '{}',
      expires,
      userEmail: human.email,
    });
    const declarations = [new LogsMachineAccount()];
    objectCache()['@proteinjs/db/SourceRecordLoader'] = declarations;
    namedObjectCache()['@proteinjs/db/SourceRecordLoader'] = declarations.map((object) => ({
      qualifiedName: '@proteinjs/user-server-test/LogsMachineAccount',
      packageName: '@proteinjs/user-server',
      object,
    }));
    await new SourceRecordSyncRunner().load();

    const log = await LogCapture.during(async () => {
      await getDbAsSystem().update(tables.User, { id: human.id, status: 'deactivated' });
      expect((await new MachineCredentials().mintCredential('machine-logs@test.local')).secretName).toBe(
        'logs-ops-secret'
      );
    });

    expect(await getDbAsSystem().query(tables.Session, { sessionId: 'logs-kill' })).toEqual([]);
    expect(log.addresses).toEqual([]);
    expect(log.text).toContain(digests.account('logs-kill@test.local'));
    expect(log.text).toContain(digests.account('machine-logs@test.local'));
  });

  it('the dev doors: a missing test account created, the first-admin grant, a session established', async () => {
    process.env.DEVELOPMENT = 'true';
    process.env.DEV_AUTO_LOGIN_EMAIL = 'logs-dev@test.local';
    process.env.DEV_BOOTSTRAP_ADMIN_EMAIL = 'logs-dev@test.local';
    delete process.env.DEV_BOOTSTRAP_ROLES;
    // The first-admin door grants only while no account holds admin.
    const admins = await getDbAsSystem().query(tables.User, {});
    for (const admin of admins.filter((user) => (user.roles ?? []).includes('admin'))) {
      await getDbAsSystem().update(tables.User, { id: admin.id, roles: [] });
    }

    const log = await LogCapture.during(async () => {
      expect((await invokeDevLogin()).loggedInAs).toBe('logs-dev@test.local');
    });

    expect(log.text).toContain('Dev bootstrap admin door: granted');
    expect(log.addresses).toEqual([]);
    expect(log.text).toContain(digests.account('logs-dev@test.local'));
  });
});
