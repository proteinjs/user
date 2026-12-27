import moment from 'moment';

/**
 * `POST /user/signup` — signup with auto-login. Signup used to be an RPC service, and services
 * never see the request, so the client was bounced to the login form to type the credentials it
 * had JUST submitted. Session establishment is a request-level concern; signup now lives at the
 * route layer beside its siblings (login, dev login) and mints the session through the same
 * single owner (`establishSession`) in the same request.
 *
 * Covered here, outcomes only (rows written, session minted), against the Spanner emulator:
 * - plain signup: account row created, session established in the same request;
 * - invited signup: email resolved from the invite, invite consumed, session established;
 * - already-registered email: response body indistinguishable from success, but NO session —
 *   auto-login must never hand out a session for an account the caller didn't just create;
 * - the built-in default admin's address is an address in use, though no row holds it: a sign-up
 *   under it, direct or by invite, is answered the same way and writes no account;
 * - invalid token / invite-only violations: honest error, no session, no account row;
 * - an invite row the previous release minted holds the token ITSELF: once DigestStandingInviteTokens
 *   has run, the link mailed back then still redeems it (nothing dies at the deploy);
 * - the invite row holds the mailed token's DIGEST, never the token: the link's token redeems it,
 *   the digest presented as a token does not;
 * - a password the server's rules refuse (too short, too common) is refused before any write.
 *
 * The email transport is stubbed at the module boundary (SignupInvite.test.ts pattern); the db
 * stays real.
 */

const sendEmail = jest.fn();

jest.mock('@proteinjs/email-server', () => ({
  EmailSender: jest.fn().mockImplementation(() => ({ sendEmail })),
  getDefaultInviteEmailConfigFactory: () => ({
    getConfig: () => ({ getEmailContent: () => ({ text: 'invite', html: '<p>invite</p>' }) }),
  }),
  getDefaultSignupConfirmationEmailConfigFactory: () => ({
    getConfig: () => ({
      getNewUserEmailContent: () => ({ text: 'welcome', html: '<p>welcome</p>' }),
      getExistingUserEmailContent: () => ({ text: 'exists', html: '<p>exists</p>' }),
    }),
  }),
}));

import { getDbAsSystem, Reference } from '@proteinjs/db';
import { Method, SourceRepository } from '@proteinjs/reflection';
import { Session } from '@proteinjs/server-api';
import { ServiceAuth } from '@proteinjs/service/dist/src/ServiceAuth';
import {
  MachineAccount,
  NOT_AN_EMAIL_ADDRESS_SENTENCE,
  PasswordPolicy,
  tables,
  uiRoutes,
  UserRepo,
} from '@proteinjs/user';
import { AccountAddresses } from '../src/authentication/AccountAddresses';
import { authenticate } from '../src/authentication/authenticate';
import { BlankCredentials } from '../src/authentication/BlankCredentials';
import { DefaultAdminCredentials } from '../src/authentication/DefaultAdminCredentials';
import { EmailVerificationToken } from '../src/authentication/EmailVerificationToken';
import { MailedTokenValue } from '../src/authentication/MailedTokenValue';
import { PasswordHasher } from '../src/authentication/PasswordHasher';
import { PasswordSession } from '../src/authentication/PasswordSession';
import { AuthChallenges } from '../src/authentication/passkeys/AuthChallenges';
import { UserPasskeys } from '../src/authentication/passkeys/UserPasskeys';
import { LinkedIdentities } from '../src/authentication/providers/LinkedIdentities';
import { signup } from '../src/routes/signup';
import { EMAIL_VERIFICATION_RESEND_GAP_MINUTES, Signup } from '../src/services/Signup';
import { UserPresence } from '../src/services/UserPresence';
import {
  CONFIRMATION_MAIL,
  productAsksForConfirmation,
  productWordsNoConfirmationMail,
  requestFrom,
} from './emailConfirmationHarness';
import { createPassportRequest } from './passportSessionHarness';
import { sha256Hex } from './sha256Hex';
import { UserServerTestEnvironment } from './UserServerTestEnvironment';
import { DigestStandingInviteTokens } from '../src/migrations/DigestStandingInviteTokens';

/** A well-formed invite token (what the mailed link carries) and the digest its row holds — computed here, independently of the owner. */
const INVITE_TOKEN = 'a1'.repeat(32);
const INVITE_TOKEN_DIGEST = sha256Hex(INVITE_TOKEN);
const DECLARED_INVITE_TOKEN = 'b2'.repeat(32);
/** More well-formed invite tokens, one a case: each case's row holds its token's digest, and its request carries the token. */
const BLANK_NAME_INVITE_TOKEN = 'd4'.repeat(32);
const RULE_INVITE_TOKEN = 'e5'.repeat(32);
const SHAPE_INVITE_TOKEN = 'f6'.repeat(32);
const NEVER_WAITS_INVITE_TOKEN = '17'.repeat(32);

const testEnv = new UserServerTestEnvironment();

const INVITE_CONFIG_KEY = '@proteinjs/user-server/DefaultInviteConfigFactory';
const GUARD_KEY = '@proteinjs/user-server/DefaultSignupGuard';

type ObjectCache = { objectCache: Record<string, unknown[]> };
type NamedObjectCache = {
  namedObjectCache: Record<string, { qualifiedName: string; packageName: string; object: unknown }[]>;
};

/** A code-declared machine account owning an address (the declaration only — never booted here). */
class DeclaredMachineAccount extends MachineAccount {
  id = 'declared-machine';
  email = 'declared.machine@test.local';
  accountName = 'Declared machine';
  roles = [];
  secretName = 'declared-machine-secret';
}

const LOADER_KEY = '@proteinjs/db/SourceRecordLoader';

/** Seed the build's source-record declarations (the machine-account read resolves them by name). */
const setDeclarations = (declarations: unknown[]) => {
  (SourceRepository.get() as unknown as NamedObjectCache).namedObjectCache[LOADER_KEY] = declarations.map(
    (object, i) => ({
      qualifiedName: `@proteinjs/user-server-test/Declared${i}`,
      packageName: '@test/declarer',
      object,
    })
  );
};

/** Seed the invite-config lookup (tests don't load the generated source graph). */
const setInviteConfig = (factories: unknown[]) => {
  (SourceRepository.get() as unknown as ObjectCache).objectCache[INVITE_CONFIG_KEY] = factories;
};

type RouteOutcome = {
  loggedInAs?: string;
  /**
   * 'regenerate' / 'login' / 'save' in call order — recorded by the REAL passport 0.6 login
   * machinery (see passportSessionHarness): regenerate FIRST (a fresh session id on privilege
   * change, so an attacker-planted pre-auth sid never survives signup/login: session fixation),
   * then the bind of the account onto the fresh session, then save (the row must commit before
   * the response). Exactly one of each — a wrapper-level regenerate or save around
   * `request.login` would double up and break the single-owner contract.
   */
  sessionEvents: string[];
  status?: number;
  body?: { error?: string };
  /** How many mails had been sent by the time the door answered. */
  mailsBeforeTheAnswer?: number;
};

const invokeSignup = async (
  body: Record<string, unknown>,
  headers: Record<string, string | undefined> = {}
): Promise<RouteOutcome> => {
  const { request, events } = await createPassportRequest({ body, headers });
  const outcome: RouteOutcome = { sessionEvents: events };
  const mailsAtTheStart = sendEmail.mock.calls.length;
  const response = {
    status(code: number) {
      outcome.status = code;
      return this;
    },
    send(body?: unknown) {
      outcome.body = body as RouteOutcome['body'];
      outcome.mailsBeforeTheAnswer = sendEmail.mock.calls.length - mailsAtTheStart;
    },
  };
  await signup.onRequest(request as never, response as never);
  // The OUTCOME of establishment: the account email bound onto the (post-regeneration) session.
  outcome.loggedInAs = request.session.passport?.user;
  return outcome;
};

const getUserRow = async (email: string) => await getDbAsSystem().get(tables.User, { email });
const userRowCount = async (email: string) => (await getDbAsSystem().query(tables.User, { email })).length;

type PasswordSessionInternals = { accountStillHolds(): Promise<boolean> };

/**
 * Whether a call for signed-in people is admitted for the request last seeded (`requestFrom`): the
 * service layer's own gate, asked of a service of this library that is for every signed-in person.
 */
const admitsACallForSignedInPeople = (): boolean =>
  ServiceAuth.canRunService(new UserPresence(), { name: 'recordPresence' } as Method, []);

/** The mail a sign-up's confirmation link is in: the product's words around the page's path and a token. */
const CONFIRMATION_MAIL_TEXT = new RegExp(
  `^Confirm: ${CONFIRMATION_MAIL.linkBase.replace(/[.]/g, '\\.')}${uiRoutes.account.verifyEmail}\\?token=[0-9a-f]{64}$`
);

/** What an earlier try may have left on an account beside its password: a tie to a sign-in with a company, and a passkey. */
const leaveATieAndAPasskey = async (userId: string) => {
  expect(await new LinkedIdentities().tie(userId, { provider: 'google', subject: `left-on-${userId}` })).toBe(true);
  await getDbAsSystem().insert(tables.UserPasskey, {
    scope: userId,
    credentialId: `left-on-${userId}`,
    publicKey: 'bGVmdC1vbi1hbi1hY2NvdW50',
    counter: 0,
    transports: ['internal'],
    aaguid: '00000000-0000-0000-0000-000000000000',
    deviceType: 'singleDevice',
    backedUp: false,
    name: 'Passkey',
  });
};

/** How many ties to a sign-in with a company, and how many passkeys, an account holds. */
const tiesAndPasskeysOf = async (userId: string) => ({
  ties: (await new LinkedIdentities().providersOf(userId)).length,
  passkeys: (await getDbAsSystem().query(tables.UserPasskey, { scope: userId })).length,
});

/** Moves an account's last link back past the gap between two mails. */
const ageLastLink = async (email: string) => {
  const row = await getUserRow(email);
  await getDbAsSystem().update(tables.User, {
    id: row!.id,
    emailVerificationTokenExpiration: moment()
      .add(EmailVerificationToken.LIFETIME_DAYS, 'days')
      .subtract(EMAIL_VERIFICATION_RESEND_GAP_MINUTES + 1, 'minutes'),
  });
};

describe('signup route — auto-login after signup', () => {
  beforeAll(async () => {
    await testEnv.beforeAll();
    setInviteConfig([]); // default config: invite optional
  }, 120000);

  afterAll(async () => {
    delete (SourceRepository.get() as unknown as NamedObjectCache).namedObjectCache[LOADER_KEY];
    productAsksForConfirmation(false);
    await testEnv.afterAll();
  });

  beforeEach(async () => {
    jest.clearAllMocks();
    setInviteConfig([]);
    productAsksForConfirmation(false);
    (SourceRepository.get() as unknown as ObjectCache).objectCache[GUARD_KEY] = [];
    // Every case starts signed out (the signed-in case leaves its person on the session).
    Session.setData({ sessionId: 'test-session', user: 'guest', data: {} });
    setDeclarations([]);
    const db = getDbAsSystem();
    await db.delete(tables.Invite, {});
    await db.delete(tables.User, {});
    await db.delete(tables.Session, {});
  });

  it('plain signup creates the account and establishes the session in the same request', async () => {
    const outcome = await invokeSignup({
      name: 'Plain Signup',
      email: 'Signup.Plain@Test.local',
      password: 'pw-plain-1',
    });

    expect(outcome.body).toEqual({});
    expect(outcome.loggedInAs).toBe('signup.plain@test.local');
    // Fresh id on privilege change (fixation), then login, then commit-before-response (the
    // client's follow-up navigation must never race the store write and land on /login).
    expect(outcome.sessionEvents).toEqual(['regenerate', 'login', 'save']);

    const created = await getUserRow('signup.plain@test.local');
    expect(created).toBeDefined();
    // At-rest contract: argon2id from the first write (the per-login-migration KDF stores
    // new credentials as argon2id directly — never a legacy sha256 row).
    expect(created!.password).toMatch(/^\$argon2id\$/);
    expect(created!.password).not.toContain('pw-plain-1');
    expect(created!.emailVerified).toBe(false);
    // No product asks for the email confirmation here: the account is not written as asked.
    expect(created!.emailConfirmationAsked).not.toBe(true);
    expect(created!.roles).toEqual([]);
    expect(sendEmail).toHaveBeenCalledTimes(1); // welcome email still goes out
  });

  it('invited signup resolves the email from the invite, consumes it, and establishes the session', async () => {
    const db = getDbAsSystem();
    await db.insert(tables.Invite, {
      email: 'invited@test.local',
      token: INVITE_TOKEN_DIGEST,
      tokenExpiresAt: moment().add(1, 'day'),
      invitedBy: new Reference(tables.User.name, 'inviter-1'),
    });

    const outcome = await invokeSignup({
      name: 'Invited Signup',
      password: 'pw-invited-1',
      token: INVITE_TOKEN,
    });

    expect(outcome.body).toEqual({});
    expect(outcome.loggedInAs).toBe('invited@test.local');
    expect(outcome.sessionEvents).toEqual(['regenerate', 'login', 'save']);

    const created = await getUserRow('invited@test.local');
    expect(created).toBeDefined();
    expect(created!.emailVerified).toBe(true); // the email came from the invite record
    // The inviter carries over from the invite as a reference to the user record — the stored
    // bytes stay the raw id, so it reads back as a reference to the same id.
    expect(created!.invitedBy?._table).toBe(tables.User.name);
    expect(created!.invitedBy?._id).toBe('inviter-1');
    expect(await db.get(tables.Invite, { token: INVITE_TOKEN_DIGEST })).toBeUndefined();
  });

  it(`an invite row minted before the digest-at-rest change holds the token in clear: after DigestStandingInviteTokens runs, the link mailed back then still redeems it`, async () => {
    const db = getDbAsSystem();
    // The row as the previous release stored it — the mailed token itself — beside a row already at rest as a digest.
    await db.insert(tables.Invite, {
      email: 'standing.invited@test.local',
      token: INVITE_TOKEN,
      tokenExpiresAt: moment().add(20, 'days'),
      invitedBy: new Reference(tables.User.name, 'inviter-1'),
    });
    const alreadyDigested = 'c3'.repeat(32);
    await db.insert(tables.Invite, {
      email: 'fresh.invited@test.local',
      token: sha256Hex(alreadyDigested),
      tokenExpiresAt: moment().add(20, 'days'),
      invitedBy: new Reference(tables.User.name, 'inviter-1'),
    });

    // Every standing row is digested in place, in one pass; the row count and expiries stand.
    expect(await new DigestStandingInviteTokens().record.run()).toEqual({ digested: 2 });
    expect((await db.get(tables.Invite, { email: 'standing.invited@test.local' })).token).toBe(INVITE_TOKEN_DIGEST);
    expect((await db.query(tables.Invite, {})).length).toBe(2);

    const outcome = await invokeSignup({ name: 'Standing Invitee', password: 'pw-standing-1', token: INVITE_TOKEN });

    expect(outcome.body).toEqual({});
    expect(outcome.loggedInAs).toBe('standing.invited@test.local');
    expect((await getUserRow('standing.invited@test.local'))!.emailVerified).toBe(true);
    expect(await db.get(tables.Invite, { email: 'standing.invited@test.local' })).toBeUndefined(); // consumed
  });

  it('the invite row holds the digest, never the token: the stored digest presented as a token redeems nothing', async () => {
    const db = getDbAsSystem();
    await db.insert(tables.Invite, {
      email: 'digest.invited@test.local',
      token: INVITE_TOKEN_DIGEST,
      tokenExpiresAt: moment().add(1, 'day'),
      invitedBy: new Reference(tables.User.name, 'inviter-1'),
    });
    // The stored value is what the owner stores for this token, and it is not the token.
    expect(MailedTokenValue.digest(INVITE_TOKEN)).toBe(INVITE_TOKEN_DIGEST);
    expect(INVITE_TOKEN_DIGEST).not.toBe(INVITE_TOKEN);

    const outcome = await invokeSignup({ name: 'Digest Reader', password: 'pw-digest-1', token: INVITE_TOKEN_DIGEST });

    expect(outcome.body?.error).toMatch(/no longer valid/i);
    expect(outcome.loggedInAs).toBeUndefined();
    expect(outcome.sessionEvents).toEqual([]);
    expect(await getUserRow('digest.invited@test.local')).toBeUndefined();
    expect(await db.get(tables.Invite, { token: INVITE_TOKEN_DIGEST })).toBeDefined(); // untouched
  });

  it(`a password under the minimum, or on the common-passwords list, is refused in the policy's words before any write — no account, no session`, async () => {
    const short = await invokeSignup({
      name: 'Short',
      email: 'short@test.local',
      password: 'a'.repeat(PasswordPolicy.MIN_LENGTH - 1),
    });
    expect(short.body).toEqual({ error: PasswordPolicy.TOO_SHORT });
    expect(short.loggedInAs).toBeUndefined();
    expect(short.sessionEvents).toEqual([]);

    const common = await invokeSignup({ name: 'Common', email: 'common@test.local', password: 'Password1' });
    expect(common.body).toEqual({ error: PasswordPolicy.TOO_COMMON });
    expect(common.loggedInAs).toBeUndefined();
    expect(common.sessionEvents).toEqual([]);

    expect((await getDbAsSystem().query(tables.User, {})).length).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('an already-registered email answers indistinguishably but mints NO session', async () => {
    await testEnv.createUser({ name: 'Existing User', email: 'existing@test.local' });

    const outcome = await invokeSignup({
      name: 'Existing User',
      email: 'existing@test.local',
      password: 'pw-existing-1',
    });

    // The response body must be exactly the success shape (anti-enumeration: existence is
    // reported to the mailbox owner by email, never to the caller)...
    expect(outcome.body).toEqual({});
    // ...but auto-login must never mint a session for an account the caller didn't just create.
    expect(outcome.loggedInAs).toBeUndefined();
    expect(outcome.sessionEvents).toEqual([]);

    expect(await userRowCount('existing@test.local')).toBe(1);
    const existing = await getUserRow('existing@test.local');
    expect(existing!.password).toBe('test'); // untouched — seeded by testEnv.createUser
    expect(sendEmail).toHaveBeenCalledTimes(1); // "account already exists" email
  });

  it(`the built-in default admin's address is an address in use, however it is typed: a sign-up under it — direct or by invite — is answered as success is, with no account and no session`, async () => {
    const credentials = DefaultAdminCredentials as unknown as {
      CREDENTIALS?: { username: string; password: string };
    };
    credentials.CREDENTIALS = { username: 'Built-In.Admin@test.local', password: 'a-bootstrap-password' };
    try {
      const direct = await invokeSignup({
        name: 'Squatter',
        email: 'built-in.ADMIN@test.local',
        password: 'pw-squat-admin-1',
      });
      expect(direct.body).toEqual({});
      expect(direct.loggedInAs).toBeUndefined();
      expect(direct.sessionEvents).toEqual([]);

      await getDbAsSystem().insert(tables.Invite, {
        email: 'built-in.admin@test.local',
        token: sha256Hex(DECLARED_INVITE_TOKEN),
        tokenExpiresAt: moment().add(1, 'day'),
        invitedBy: new Reference(tables.User.name, 'inviter-1'),
      });
      const invited = await invokeSignup({
        name: 'Squatter',
        password: 'pw-squat-admin-2',
        token: DECLARED_INVITE_TOKEN,
      });
      expect(invited.body).toEqual({});
      expect(invited.loggedInAs).toBeUndefined();
      expect(invited.sessionEvents).toEqual([]);

      expect(await getDbAsSystem().query(tables.User, {})).toEqual([]);
    } finally {
      credentials.CREDENTIALS = undefined;
    }

    // Where no default admin is declared, the same address registers as any other.
    const free = await invokeSignup({ name: 'Anyone', email: 'built-in.admin@test.local', password: 'pw-anyone-1' });
    expect(free.loggedInAs).toBe('built-in.admin@test.local');
    expect(await userRowCount('built-in.admin@test.local')).toBe(1);
  });

  it(`an address a machine-account declaration owns can't be registered — by signup or by invite: plain words, no account, no session`, async () => {
    setDeclarations([new DeclaredMachineAccount()]);

    const direct = await invokeSignup({
      name: 'Squatter',
      email: 'Declared.Machine@test.local',
      password: 'pw-squat-1',
    });
    expect(direct.body).toEqual({ error: "This address can't be registered." });
    expect(direct.loggedInAs).toBeUndefined();
    expect(direct.sessionEvents).toEqual([]);

    await getDbAsSystem().insert(tables.Invite, {
      email: 'declared.machine@test.local',
      token: sha256Hex(DECLARED_INVITE_TOKEN),
      tokenExpiresAt: moment().add(1, 'day'),
      invitedBy: new Reference(tables.User.name, 'inviter-1'),
    });
    const invited = await invokeSignup({ name: 'Squatter', password: 'pw-squat-2', token: DECLARED_INVITE_TOKEN });
    expect(invited.body).toEqual({ error: "This address can't be registered." });
    expect(invited.loggedInAs).toBeUndefined();

    expect(await getUserRow('declared.machine@test.local')).toBeUndefined();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('an unknown invite token gets the honest error — no session, no account', async () => {
    const outcome = await invokeSignup({
      name: 'Token Guess',
      password: 'pw-guess-1',
      token: 'c3'.repeat(32), // well formed, never issued
    });

    expect(outcome.body?.error).toMatch(/no longer valid/i);
    expect(outcome.loggedInAs).toBeUndefined();
    expect(outcome.sessionEvents).toEqual([]);
    expect((await getDbAsSystem().query(tables.User, {})).length).toBe(0);
  });

  it('invite-only mode refuses a tokenless signup — no session, no account', async () => {
    setInviteConfig([{ getConfig: () => ({ isInviteOnly: true }) }]);

    const outcome = await invokeSignup({
      name: 'No Invite',
      email: 'no.invite@test.local',
      password: 'pw-noinvite-1',
    });

    expect(outcome.body?.error).toMatch(/invite is required/i);
    expect(outcome.loggedInAs).toBeUndefined();
    expect(outcome.sessionEvents).toEqual([]);
    expect(await getUserRow('no.invite@test.local')).toBeUndefined();
  });

  it('without an invite a blank email or password is refused before any write; with an invite a blank name is refused, as today', async () => {
    const missingPassword = await invokeSignup({ email: 'blank@test.local' });
    expect(missingPassword.body).toEqual({ error: BlankCredentials.REFUSAL });
    expect(missingPassword.sessionEvents).toEqual([]);

    const missingEmail = await invokeSignup({ password: 'pw-blank-1' });
    expect(missingEmail.body).toEqual({ error: BlankCredentials.REFUSAL });
    expect(missingEmail.sessionEvents).toEqual([]);

    await getDbAsSystem().insert(tables.Invite, {
      email: 'blank.invited@test.local',
      token: sha256Hex(BLANK_NAME_INVITE_TOKEN),
      tokenExpiresAt: moment().add(1, 'day'),
      invitedBy: new Reference(tables.User.name, 'inviter-1'),
    });
    const missingName = await invokeSignup({ password: 'pw-blank-2', token: BLANK_NAME_INVITE_TOKEN });
    expect(missingName.body?.error).toBeTruthy();
    expect(missingName.sessionEvents).toEqual([]);

    expect((await getDbAsSystem().query(tables.User, {})).length).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('a name or a password that is not text is refused in plain words before any write, with an invite and without one', async () => {
    // A JSON number where the password goes: the same refusal as a blank one, not a failure inside the rules.
    const numberPassword = await invokeSignup({ name: 'Blank', email: 'blank@test.local', password: 12345678 });
    expect(numberPassword.body?.error).toBe(BlankCredentials.REFUSAL);
    expect(numberPassword.sessionEvents).toEqual([]);

    // Without an invite the name is not asked; one that is sent and is not text is refused all the same.
    const numberName = await invokeSignup({ name: 42, email: 'blank@test.local', password: 'pw-blank-1' });
    expect(numberName.body?.error).toBe(BlankCredentials.REFUSAL);
    expect(numberName.sessionEvents).toEqual([]);

    // With an invite both are asked, and refused in the one sentence that names both.
    const invitedNumberPassword = await invokeSignup({ name: 'Blank', password: 12345678, token: INVITE_TOKEN });
    expect(invitedNumberPassword.body?.error).toBe('Name and password cannot be blank');
    expect(invitedNumberPassword.sessionEvents).toEqual([]);

    const invitedNumberName = await invokeSignup({ name: 42, password: 'pw-blank-1', token: INVITE_TOKEN });
    expect(invitedNumberName.body?.error).toBe('Name and password cannot be blank');
    expect(invitedNumberName.sessionEvents).toEqual([]);

    expect(await getUserRow('blank@test.local')).toBeUndefined();
  });

  it('a sign-up with an email and a password and no name makes the account, its name empty, and its session', async () => {
    const outcome = await invokeSignup({ email: 'no.name@test.local', password: 'pw-no-name-1' });

    expect(outcome.body).toEqual({});
    expect(outcome.loggedInAs).toBe('no.name@test.local');
    const created = await getUserRow('no.name@test.local');
    expect(created).toBeDefined();
    expect(created!.name).toBe('');
  });

  it("a welcome mail that cannot be sent still leaves the person signed in to the new account, with the link's token withdrawn", async () => {
    sendEmail.mockRejectedValueOnce(new Error('transport refused'));

    const outcome = await invokeSignup({ email: 'mail.down@test.local', password: 'pw-mail-down-1' });

    expect(outcome.body).toEqual({});
    expect(outcome.loggedInAs).toBe('mail.down@test.local');
    const created = await getUserRow('mail.down@test.local');
    expect(created).toBeDefined();
    expect(created!.emailVerificationToken ?? null).toBeNull();
  });

  it('a request that is already signed in and carries no invite makes no account and keeps its session', async () => {
    const signedIn = await testEnv.createUser({ name: 'Signed In', email: 'signed.in@test.local' });
    const objectCache = (SourceRepository.get() as unknown as ObjectCache).objectCache;
    objectCache['@proteinjs/user-auth/AuthenticatedUserRepo'] = [new UserRepo()];
    testEnv.actAs(signedIn);
    try {
      const outcome = await invokeSignup({ email: 'second.account@test.local', password: 'pw-second-1' });

      expect(outcome.body).toEqual({});
      expect(outcome.sessionEvents).toEqual([]);
      expect(await getUserRow('second.account@test.local')).toBeUndefined();
      expect(sendEmail).not.toHaveBeenCalled();
    } finally {
      delete objectCache['@proteinjs/user-auth/AuthenticatedUserRepo'];
    }
  });

  it("a sign-up without an invite is asked of the invite rule with its address before anything else; where it requires an invite, the rule's sentence answers with no account, session or mail, and neither the throwaway-mail list nor the check was asked; an invited sign-up is not asked about its address", async () => {
    const RULE_SENTENCE = 'Only the listed may sign up here.';
    const askedAbout: string[] = [];
    setInviteConfig([
      {
        getConfig: () => ({ isInviteOnly: false }),
        getConfigFor: async (email: string) => {
          askedAbout.push(email);
          return { isInviteOnly: true, inviteRequiredSentence: RULE_SENTENCE };
        },
      },
    ]);
    // The check refuses with words of its own: had it been asked first, its sentence would answer.
    (SourceRepository.get() as unknown as ObjectCache).objectCache[GUARD_KEY] = [
      { check: () => ({ verdict: 'refuse', sentence: 'The check answered first.' }) },
    ];

    // A throwaway address: had the list been asked first, its own sentence would answer.
    const refused = await invokeSignup({ email: 'Someone@Mailinator.com', password: 'pw-rule-1' });

    expect(refused.body).toEqual({ error: RULE_SENTENCE });
    expect(askedAbout).toEqual(['someone@mailinator.com']);
    expect(refused.loggedInAs).toBeUndefined();
    expect(refused.sessionEvents).toEqual([]);
    expect(await getUserRow('someone@mailinator.com')).toBeUndefined();
    expect(sendEmail).not.toHaveBeenCalled();

    await getDbAsSystem().insert(tables.Invite, {
      email: 'rule.invited@test.local',
      token: sha256Hex(RULE_INVITE_TOKEN),
      tokenExpiresAt: moment().add(1, 'day'),
      invitedBy: new Reference(tables.User.name, 'inviter-1'),
    });
    const invited = await invokeSignup({ name: 'Invited', password: 'pw-rule-2', token: RULE_INVITE_TOKEN });

    expect(invited.body).toEqual({});
    expect(invited.loggedInAs).toBe('rule.invited@test.local');
    expect(askedAbout).toEqual(['someone@mailinator.com']);
  });

  it('an invite rule that rejects makes no account: the sign-up is answered an error, as a failure to make the account is, with no session and no mail', async () => {
    setInviteConfig([
      {
        getConfig: () => ({ isInviteOnly: false }),
        getConfigFor: async () => {
          throw new Error('The rule could not be asked.');
        },
      },
    ]);

    const failed = await invokeSignup({ email: 'rule.rejects@test.local', password: 'pw-rule-3' });

    expect(typeof failed.body?.error).toBe('string');
    expect(failed.loggedInAs).toBeUndefined();
    expect(failed.sessionEvents).toEqual([]);
    expect(await getUserRow('rule.rejects@test.local')).toBeUndefined();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('a sign-up whose body was not sent as JSON is answered 415 and nothing of it is read: no account, no session, no mail; sent as JSON, it is carried out', async () => {
    const submission = { email: 'not.sent.as.json@test.local', password: 'pw-not-json-1' };
    for (const contentType of ['application/x-www-form-urlencoded', 'text/plain', undefined]) {
      const outcome = await invokeSignup(submission, { 'content-type': contentType });

      expect(outcome.status).toBe(415);
      expect(typeof outcome.body?.error).toBe('string');
      expect(outcome.loggedInAs).toBeUndefined();
      expect(outcome.sessionEvents).toEqual([]);
    }
    expect(await userRowCount('not.sent.as.json@test.local')).toBe(0);
    expect(sendEmail).not.toHaveBeenCalled();

    // As a browser sends JSON, its character set named after the type.
    const asJson = await invokeSignup(submission, { 'content-type': 'application/json; charset=utf-8' });
    expect(asJson.status).toBeUndefined();
    expect(asJson.body).toEqual({});
    expect(asJson.loggedInAs).toBe('not.sent.as.json@test.local');
  });

  it("without an invite an email that is not an email address is refused with the sign-up form's own sentence before anything is written; an invited sign-up's address is its invite's", async () => {
    for (const email of ['not an address', 'no-domain@', 'a@b', 'a<b>@test.local', 'a@test.local</script>']) {
      const outcome = await invokeSignup({ email, password: 'pw-shape-1' });

      expect(outcome.body).toEqual({ error: NOT_AN_EMAIL_ADDRESS_SENTENCE });
      expect(outcome.loggedInAs).toBeUndefined();
      expect(outcome.sessionEvents).toEqual([]);
    }
    expect(await getDbAsSystem().query(tables.User, {})).toHaveLength(0);
    expect(sendEmail).not.toHaveBeenCalled();

    await getDbAsSystem().insert(tables.Invite, {
      email: 'shape.invited@test.local',
      token: sha256Hex(SHAPE_INVITE_TOKEN),
      tokenExpiresAt: moment().add(1, 'day'),
      invitedBy: new Reference(tables.User.name, 'inviter-1'),
    });
    const invited = await invokeSignup({
      name: 'Invited',
      email: 'not an address',
      password: 'pw-shape-2',
      token: SHAPE_INVITE_TOKEN,
    });
    expect(invited.body).toEqual({});
    expect(invited.loggedInAs).toBe('shape.invited@test.local');
  });

  describe('where the product asks for the email confirmation', () => {
    beforeEach(() => {
      productAsksForConfirmation(true);
    });

    it('a sign-up without an invite ends signed in and waiting: a call for signed-in people is refused, and the one mail is the confirmation mail', async () => {
      const outcome = await invokeSignup({ email: 'Waits@Test.local', password: 'pw-waits-1' });

      // Answered with the address the mail went to, in lower case: the page shows the waiting screen for it.
      expect(outcome.body).toEqual({ sentTo: 'waits@test.local' });
      // The mail goes once the answer is sent.
      expect(outcome.mailsBeforeTheAnswer).toBe(0);
      expect(outcome.loggedInAs).toBe('waits@test.local');
      expect(outcome.sessionEvents).toEqual(['regenerate', 'login', 'save']);
      // The account is written as asked to confirm, as it is made.
      expect((await getUserRow('waits@test.local'))!.emailConfirmationAsked).toBe(true);
      await requestFrom('waits@test.local');
      expect(admitsACallForSignedInPeople()).toBe(false);

      expect(sendEmail).toHaveBeenCalledTimes(1);
      const [mail] = sendEmail.mock.calls[0];
      expect(mail).toMatchObject({ to: 'waits@test.local', subject: CONFIRMATION_MAIL.subject });
      expect(mail.text).toMatch(CONFIRMATION_MAIL_TEXT);

      // Once its address is confirmed, the same session's request is admitted.
      const waiting = await getUserRow('waits@test.local');
      await getDbAsSystem().update(tables.User, { id: waiting!.id, emailVerified: true });
      await requestFrom('waits@test.local');
      expect(admitsACallForSignedInPeople()).toBe(true);

      // A product that words no mail of its own: the library's plain mail carries the link.
      productWordsNoConfirmationMail();
      await requestFrom(undefined);
      await invokeSignup({ email: 'plain.mail@test.local', password: 'pw-waits-2' });
      const [plain] = sendEmail.mock.lastCall!;
      expect(plain.to).toBe('plain.mail@test.local');
      expect(plain.subject).toBeTruthy();
      expect(plain.text).toMatch(new RegExp(`${uiRoutes.account.verifyEmail}\\?token=[0-9a-f]{64}`));
    });

    it('a sign-up for an address held by a waiting account starts it over: the new password logs in, the old does not, a session made before it is ended, and no tie to a sign-in with a company, no passkey of the earlier try and nothing it kept of where its sign-in returns to stays on it; a second one inside five minutes sends no second mail; and where a removal fails the start-over fails, and the account is as it was', async () => {
      const db = getDbAsSystem();
      await invokeSignup({ email: 'start.over@test.local', password: 'pw-first-1' });
      const first = await getUserRow('start.over@test.local');
      await leaveATieAndAPasskey(first!.id);
      // What the first try kept of where its sign-in returns to, while it waited.
      await new AuthChallenges().keepForConfirmation(first!.id, '/document?id=42&invite=abc');
      // A session of the first sign-up, as the session store keeps one; and another account's.
      const expires = moment().add(1, 'day').toDate();
      await db.insert(tables.Session, {
        sessionId: 'the-first-sign-ups-session',
        session: '{}',
        expires,
        userEmail: 'start.over@test.local',
      });
      await db.insert(tables.Session, {
        sessionId: 'another-accounts-session',
        session: '{}',
        expires,
        userEmail: 'someone.else@test.local',
      });
      await ageLastLink('start.over@test.local');

      const again = await invokeSignup({ email: 'Start.Over@Test.local', password: 'pw-second-2' });

      expect(again.body).toEqual({ sentTo: 'start.over@test.local' });
      expect(again.loggedInAs).toBe('start.over@test.local');
      expect(again.sessionEvents).toEqual(['regenerate', 'login', 'save']);
      expect(await userRowCount('start.over@test.local')).toBe(1);
      const startedOver = await getUserRow('start.over@test.local');
      expect(startedOver!.id).toBe(first!.id);
      expect(await authenticate('start.over@test.local', 'pw-second-2')).toBe(true);
      expect(await authenticate('start.over@test.local', 'pw-first-1')).not.toBe(true);
      expect(await db.get(tables.Session, { sessionId: 'the-first-sign-ups-session' })).toBeUndefined();
      expect(await db.get(tables.Session, { sessionId: 'another-accounts-session' })).toBeDefined();
      // The earlier try's tie and passkey are gone, and the removal of the passkey is on the account's trail, as its own act.
      expect(await tiesAndPasskeysOf(first!.id)).toEqual({ ties: 0, passkeys: 0 });
      expect(
        (await db.query(tables.UserAccountEvent, { target: first!.id })).map((event) => [
          event.actor,
          event.field,
          event.value,
        ])
      ).toEqual([[first!.id, 'passkeys', 'reset']]);
      // Nothing the earlier try kept of where its sign-in returns to is answered to the account's new holder.
      expect(await new AuthChallenges().claimKeptForConfirmation(first!.id)).toBeUndefined();
      // One link at each: the first sign-up's, and the start-over's, which replaces it.
      expect(sendEmail).toHaveBeenCalledTimes(2);
      expect(sendEmail.mock.calls[1][0]).toMatchObject({
        to: 'start.over@test.local',
        subject: CONFIRMATION_MAIL.subject,
      });
      expect(startedOver!.emailVerificationToken).not.toBe(first!.emailVerificationToken);
      expect(startedOver!.emailVerified).toBe(false);

      // Again inside five minutes: started over once more, and the link in the mailbox stands.
      const third = await invokeSignup({ email: 'start.over@test.local', password: 'pw-third-3' });

      expect(third.loggedInAs).toBe('start.over@test.local');
      expect(await authenticate('start.over@test.local', 'pw-third-3')).toBe(true);
      expect(await authenticate('start.over@test.local', 'pw-second-2')).not.toBe(true);
      expect(sendEmail).toHaveBeenCalledTimes(2);
      expect((await getUserRow('start.over@test.local'))!.emailVerificationToken).toBe(
        startedOver!.emailVerificationToken
      );

      // A removal that fails fails the start-over: no session is made, and the account is as it
      // was, with its password, its tie and its passkey.
      await leaveATieAndAPasskey(first!.id);
      const asItWas = await getUserRow('start.over@test.local');
      const removal = jest.spyOn(UserPasskeys.prototype, 'removeAllIn').mockRejectedValueOnce(new Error('not removed'));
      const failed = await invokeSignup({ email: 'start.over@test.local', password: 'pw-fourth-4' }).finally(() =>
        removal.mockRestore()
      );

      expect(failed.loggedInAs).toBeUndefined();
      expect(failed.sessionEvents).toEqual([]);
      expect(await getUserRow('start.over@test.local')).toEqual(asItWas);
      expect(await authenticate('start.over@test.local', 'pw-third-3')).toBe(true);
      expect(await tiesAndPasskeysOf(first!.id)).toEqual({ ties: 1, passkeys: 1 });
    });

    it('an insert that loses the race for a new address starts the waiting account over and mails no You already have an account', async () => {
      // The winner of the race: its account waits, its link is in the mailbox.
      await invokeSignup({ email: 'raced@test.local', password: 'pw-winner-1' });
      expect(sendEmail).toHaveBeenCalledTimes(1);

      // The loser asked whether the address was in use before the winner wrote: the answer was no
      // (`AccountAddresses.held`, the one answer to that), and the unique index refuses its insert.
      const read = jest.spyOn(AccountAddresses.prototype, 'held').mockResolvedValueOnce(false);
      let loser: RouteOutcome;
      try {
        loser = await invokeSignup({ email: 'raced@test.local', password: 'pw-loser-2' });
      } finally {
        read.mockRestore();
      }

      // Two at the same instant end as two in a row: the second starts the waiting account over.
      expect(loser.body).toEqual({ sentTo: 'raced@test.local' });
      expect(loser.loggedInAs).toBe('raced@test.local');
      expect(await userRowCount('raced@test.local')).toBe(1);
      expect(await authenticate('raced@test.local', 'pw-loser-2')).toBe(true);
      // The winner's link is inside the gap, so it stands: nothing more is mailed, least of all the
      // notice an existing account's owner gets.
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendEmail.mock.calls[0][0].subject).toBe(CONFIRMATION_MAIL.subject);
    });

    it('a second sign-up for one address that lands while the first is still at work ends as two in a row: the second is signed in, the password is the second one, and the first ends signed out', async () => {
      const endsAsTwoInARow = async (address: string, first: RouteOutcome, second: RouteOutcome) => {
        // Each is answered as a sign-up is. The second started the account over, so the account is its own.
        expect(first.body).toEqual({ sentTo: address });
        expect(second.body).toEqual({ sentTo: address });
        expect(second.loggedInAs).toBe(address);
        expect(await userRowCount(address)).toBe(1);
        expect(await authenticate(address, 'pw-second-2')).toBe(true);
        expect(await authenticate(address, 'pw-first-1')).not.toBe(true);
        // In a row, the second would have ended the first's session: the first's request leaves none.
        expect(first.loggedInAs).toBeUndefined();
      };

      // The first sign-up has written its account and is about to make its session: the second sign-up
      // runs whole there.
      const establish = PasswordSession.prototype.establish;
      let goOnEstablishing!: () => void;
      let establishing!: jest.SpyInstance;
      const theFirstIsBeforeItsSession = new Promise<void>((arrived) => {
        establishing = jest.spyOn(PasswordSession.prototype, 'establish').mockImplementationOnce(async function (
          this: PasswordSession,
          ...args: Parameters<PasswordSession['establish']>
        ) {
          arrived();
          await new Promise<void>((released) => (goOnEstablishing = released));
          return await establish.apply(this, args);
        });
      });
      let first: Promise<RouteOutcome>;
      let second: RouteOutcome;
      try {
        first = invokeSignup({ email: 'during.the.making@test.local', password: 'pw-first-1' });
        await theFirstIsBeforeItsSession;
        second = await invokeSignup({ email: 'During.The.Making@Test.local', password: 'pw-second-2' });
        goOnEstablishing();

        await endsAsTwoInARow('during.the.making@test.local', await first, second);
      } finally {
        establishing.mockRestore();
      }
      // One mail: a second link inside the gap is not sent, so the one in the mailbox stands.
      expect(sendEmail).toHaveBeenCalledTimes(1);

      // Later still: the first's session is made, and it is being asked whether the account still holds
      // its password, when the second runs whole.
      const ask = (PasswordSession.prototype as unknown as PasswordSessionInternals).accountStillHolds;
      let goOnAsking!: () => void;
      let asking!: jest.SpyInstance;
      const theFirstIsAsking = new Promise<void>((arrived) => {
        asking = jest
          .spyOn(PasswordSession.prototype as unknown as PasswordSessionInternals, 'accountStillHolds')
          .mockImplementationOnce(async function (this: PasswordSessionInternals) {
            arrived();
            await new Promise<void>((released) => (goOnAsking = released));
            return await ask.call(this);
          });
      });
      try {
        first = invokeSignup({ email: 'during.the.asking@test.local', password: 'pw-first-1' });
        await theFirstIsAsking;
        second = await invokeSignup({ email: 'during.the.asking@test.local', password: 'pw-second-2' });
        goOnAsking();

        await endsAsTwoInARow('during.the.asking@test.local', await first, second);
      } finally {
        asking.mockRestore();
      }
    });

    it('the same sign-up sent twice at the same moment leaves its person signed in: the account still holds the password each was made on', async () => {
      // The first is still at its mail when the second, with the same password, runs whole.
      let sendTheFirstMail!: () => void;
      const theFirstIsAtItsMail = new Promise<void>((arrived) => {
        sendEmail.mockImplementationOnce(() => {
          arrived();
          return new Promise<void>((sent) => (sendTheFirstMail = sent));
        });
      });
      const first = invokeSignup({ email: 'sent.twice@test.local', password: 'pw-same-1' });
      await theFirstIsAtItsMail;
      const second = await invokeSignup({ email: 'sent.twice@test.local', password: 'pw-same-1' });
      sendTheFirstMail();

      expect((await first).loggedInAs).toBe('sent.twice@test.local');
      expect(second.loggedInAs).toBe('sent.twice@test.local');
      expect(await userRowCount('sent.twice@test.local')).toBe(1);
      expect(await authenticate('sent.twice@test.local', 'pw-same-1')).toBe(true);
    });

    it("an address confirmed while a sign-up for it is still at work is answered as an account's address is: the account keeps its password, its sessions, its tie to a sign-in with a company and its passkey, and the sign-up ends with no session", async () => {
      const db = getDbAsSystem();
      await invokeSignup({ email: 'confirmed.meanwhile@test.local', password: 'pw-first-1' });
      const waiting = await getUserRow('confirmed.meanwhile@test.local');
      await leaveATieAndAPasskey(waiting!.id);
      const token = /token=([0-9a-f]{64})$/.exec(sendEmail.mock.calls[0][0].text)![1];
      await db.insert(tables.Session, {
        sessionId: 'a-session-of-the-confirmed-account',
        session: '{}',
        expires: moment().add(1, 'day').toDate(),
        userEmail: 'confirmed.meanwhile@test.local',
      });
      // Another account that still waits: nothing of it is the sign-up's to write.
      await invokeSignup({ email: 'another.waiting@test.local', password: 'pw-other-9' });
      sendEmail.mockClear();

      // The second sign-up has read the account, which still waits, and is storing its password when the
      // account's link is opened.
      const hash = PasswordHasher.prototype.hash;
      let goOnStoring!: () => void;
      let storing!: jest.SpyInstance;
      const theSecondIsStoring = new Promise<void>((arrived) => {
        storing = jest.spyOn(PasswordHasher.prototype, 'hash').mockImplementationOnce(async function (
          this: PasswordHasher,
          password: string
        ) {
          arrived();
          await new Promise<void>((released) => (goOnStoring = released));
          return await hash.call(this, password);
        });
      });
      try {
        const second = invokeSignup({ email: 'Confirmed.Meanwhile@Test.local', password: 'pw-second-2' });
        await theSecondIsStoring;
        expect(await new EmailVerificationToken().confirm(waiting!, token)).toBe(true);
        goOnStoring();
        const outcome = await second;

        expect(outcome.body).toEqual({ sentTo: 'confirmed.meanwhile@test.local' });
        expect(outcome.loggedInAs).toBeUndefined();
        expect(outcome.sessionEvents).toEqual([]);
        const confirmed = await getUserRow('confirmed.meanwhile@test.local');
        expect(confirmed!.emailVerified).toBe(true);
        expect(confirmed!.password).toBe(waiting!.password);
        expect(await authenticate('confirmed.meanwhile@test.local', 'pw-first-1')).toBe(true);
        expect(await authenticate('confirmed.meanwhile@test.local', 'pw-second-2')).not.toBe(true);
        expect(await db.get(tables.Session, { sessionId: 'a-session-of-the-confirmed-account' })).toBeDefined();
        expect(await tiesAndPasskeysOf(waiting!.id)).toEqual({ ties: 1, passkeys: 1 });
        expect(await authenticate('another.waiting@test.local', 'pw-other-9')).toBe(true);
        // The one mail is the one any address that has an account is sent.
        expect(sendEmail).toHaveBeenCalledTimes(1);
        expect(sendEmail.mock.calls[0][0].text).toBe('exists');
      } finally {
        storing.mockRestore();
      }
    });

    it("an address held by an account made before the product asked is answered as an account's address is: the account is not started over, whatever its confirmed mark says, and its sessions stand", async () => {
      const db = getDbAsSystem();
      await db.insert(tables.User, {
        name: 'Made before',
        email: 'made.before@test.local',
        password: 'test',
        emailVerified: false,
        roles: [],
      });
      const madeBefore = await getUserRow('made.before@test.local');
      await db.insert(tables.Session, {
        sessionId: 'a-session-of-the-account-made-before',
        session: '{}',
        expires: moment().add(1, 'day').toDate(),
        userEmail: 'made.before@test.local',
      });

      const outcome = await invokeSignup({ email: 'Made.Before@Test.local', password: 'pw-other-3' });

      expect(outcome.body).toEqual({ sentTo: 'made.before@test.local' });
      expect(outcome.loggedInAs).toBeUndefined();
      expect(outcome.sessionEvents).toEqual([]);
      expect(await getUserRow('made.before@test.local')).toEqual(madeBefore);
      expect(await db.get(tables.Session, { sessionId: 'a-session-of-the-account-made-before' })).toBeDefined();
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendEmail.mock.calls[0][0].text).toBe('exists');
    });

    it("a confirmed account's address is answered as before, and so is a deactivated account's", async () => {
      await testEnv.createUser({ name: 'Confirmed', email: 'confirmed@test.local' });

      const hashes = jest.spyOn(PasswordHasher.prototype, 'hash');
      let confirmed: RouteOutcome;
      try {
        confirmed = await invokeSignup({ email: 'confirmed@test.local', password: 'pw-other-1' });
        // The typed password is hashed once, as where an account is made.
        expect(hashes).toHaveBeenCalledTimes(1);
      } finally {
        hashes.mockRestore();
      }

      // Answered as a new address is: the address the mail went to, and the mail goes once it is sent.
      expect(confirmed.body).toEqual({ sentTo: 'confirmed@test.local' });
      expect(confirmed.mailsBeforeTheAnswer).toBe(0);
      expect(confirmed.loggedInAs).toBeUndefined();
      expect(confirmed.sessionEvents).toEqual([]);
      expect((await getUserRow('confirmed@test.local'))!.password).toBe('test');
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendEmail.mock.calls[0][0].text).toBe('exists');

      // An account that never confirmed and was deactivated is not started over.
      await getDbAsSystem().insert(tables.User, {
        name: 'Deactivated',
        email: 'deactivated@test.local',
        password: 'test',
        emailVerified: false,
        emailConfirmationAsked: true,
        status: 'deactivated',
        roles: [],
      });

      const deactivated = await invokeSignup({ email: 'deactivated@test.local', password: 'pw-other-2' });

      expect(deactivated.body).toEqual({ sentTo: 'deactivated@test.local' });
      expect(deactivated.loggedInAs).toBeUndefined();
      expect((await getUserRow('deactivated@test.local'))!.password).toBe('test');
      expect(sendEmail.mock.lastCall![0].text).toBe('exists');
    });

    it("the built-in default admin's address is answered as an address in use, also where a row that still waits carries it: the row is not started over, its sessions stand, and the sign-up ends with no session", async () => {
      const credentials = DefaultAdminCredentials as unknown as {
        CREDENTIALS?: { username: string; password: string };
      };
      credentials.CREDENTIALS = { username: 'built-in.waiting@test.local', password: 'a-bootstrap-password' };
      try {
        const db = getDbAsSystem();
        await db.insert(tables.User, {
          name: 'A row under that address',
          email: 'built-in.waiting@test.local',
          password: 'test',
          emailVerified: false,
          emailConfirmationAsked: true,
          roles: [],
        });
        const row = await getUserRow('built-in.waiting@test.local');
        await db.insert(tables.Session, {
          sessionId: 'a-session-under-that-address',
          session: '{}',
          expires: moment().add(1, 'day').toDate(),
          userEmail: 'built-in.waiting@test.local',
        });

        const outcome = await invokeSignup({ email: 'Built-In.Waiting@test.local', password: 'pw-other-4' });

        expect(outcome.body).toEqual({ sentTo: 'built-in.waiting@test.local' });
        expect(outcome.loggedInAs).toBeUndefined();
        expect(outcome.sessionEvents).toEqual([]);
        expect(await getUserRow('built-in.waiting@test.local')).toEqual(row);
        expect(await db.get(tables.Session, { sessionId: 'a-session-under-that-address' })).toBeDefined();
      } finally {
        credentials.CREDENTIALS = undefined;
      }
    });

    it('an invited sign-up never waits', async () => {
      await getDbAsSystem().insert(tables.Invite, {
        email: 'invited.never.waits@test.local',
        token: sha256Hex(NEVER_WAITS_INVITE_TOKEN),
        tokenExpiresAt: moment().add(1, 'day'),
        invitedBy: new Reference(tables.User.name, 'inviter-1'),
      });

      const outcome = await invokeSignup({
        name: 'Invited',
        password: 'pw-invited-9',
        token: NEVER_WAITS_INVITE_TOKEN,
      });

      // The invite road keeps its empty answer: the page loads where the person was going.
      expect(outcome.body).toEqual({});
      expect(outcome.loggedInAs).toBe('invited.never.waits@test.local');
      expect((await getUserRow('invited.never.waits@test.local'))!.emailVerified).toBe(true);
      expect((await getUserRow('invited.never.waits@test.local'))!.emailConfirmationAsked).not.toBe(true);
      await requestFrom('invited.never.waits@test.local');
      expect(admitsACallForSignedInPeople()).toBe(true);
      // Its one mail is the welcome, as before: it has no address left to confirm.
      expect(sendEmail).toHaveBeenCalledTimes(1);
      expect(sendEmail.mock.calls[0][0].text).toBe('welcome');
    });
  });
});
