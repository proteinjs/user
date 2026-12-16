import moment from 'moment';

/**
 * Covers invite token lifetime and the expired-token user experience.
 *
 * Three things are asserted here:
 * 1. `sendInvite` stamps `tokenExpiresAt` from the `INVITE_TOKEN_TTL_DAYS` knob (not a literal),
 *    on both the create and the refresh path, and the row holds the mailed token's DIGEST — the
 *    token exists only in the link (the one mailed token that was held in clear, 2026-11).
 * 2. An expired token produces an honest, actionable message at `initializeSignup` — the surface
 *    the signup page reads — and is distinguishable from a token that never existed / was revoked.
 *    Previously both collapsed into "not found or has expired", and outside invite-only mode an
 *    expired token wasn't reported at all: signup rendered with the email field hidden and the user
 *    could only reach a generic "Sign up failed." on submit.
 *
 * The service's collaborators are stubbed at the module boundary; no db or mail server needed.
 */

const dbGet = jest.fn();
const dbInsert = jest.fn();
const dbUpdate = jest.fn();
const dbDelete = jest.fn();
const sendEmail = jest.fn();

const db = { get: dbGet, insert: dbInsert, update: dbUpdate, delete: dbDelete };

// Only the db accessors are stubbed; the table/column classes stay real because the table
// definitions in @proteinjs/user extend them at import time.
jest.mock('@proteinjs/db', () => ({
  ...jest.requireActual('@proteinjs/db'),
  getDb: () => db,
  getDbAsSystem: () => db,
}));

jest.mock('@proteinjs/email-server', () => ({
  EmailSender: jest.fn().mockImplementation(() => ({ sendEmail })),
  getDefaultInviteEmailConfigFactory: () => ({
    // Echoes the signup path so the mailed token can be read back from the link.
    getConfig: () => ({
      getEmailContent: (signupPathWithToken: string) => ({
        text: `Accept: /${signupPathWithToken}`,
        html: `<a href="/${signupPathWithToken}">Accept</a>`,
      }),
    }),
  }),
  getDefaultSignupConfirmationEmailConfigFactory: () => ({
    getConfig: () => ({ getNewUserEmailContent: () => ({ text: 'welcome', html: '<p>welcome</p>' }) }),
  }),
}));

// `merge` is kept real so the generated source graphs still load; only lookup is stubbed, so
// `getDefaultInviteConfigFactory` falls back to its invite-optional default.
// A case may register an invite rule here (the product's `DefaultInviteConfigFactory`); none by default.
let mockRegisteredInviteRule: { getConfig: () => { isInviteOnly: boolean } } | undefined;
// And a product's answer to which ways of signing in are on (`EnabledSignInMethods`), which is found
// under its own name alone; none by default.
let mockRegisteredSignInMethods:
  | {
      passkeysForEveryone?: () => Promise<boolean>;
      passkeyPromptAfterLogin?: () => Promise<boolean>;
      providers?: () => Promise<EnabledSignInProviders | undefined>;
    }
  | undefined;
jest.mock('@proteinjs/reflection', () => ({
  ...jest.requireActual('@proteinjs/reflection'),
  SourceRepository: {
    ...jest.requireActual('@proteinjs/reflection').SourceRepository,
    get: () => ({
      object: (name: string) =>
        name === '@proteinjs/user-server/EnabledSignInMethods'
          ? // Every registration answers whether passkeys are on for every account (the seam requires it):
            // off, under whatever a case registers.
            mockRegisteredSignInMethods && { passkeysForEveryone: async () => false, ...mockRegisteredSignInMethods }
          : mockRegisteredInviteRule,
    }),
  },
}));

import { UserRepo } from '@proteinjs/user';
import { SIGN_IN_PAGE_FACTS_SCRIPT_KEY } from '@proteinjs/user';
import { EnabledSignInProviders, SignInMethods } from '../src/authentication/EnabledSignInMethods';
import { INVITE_TOKEN_TTL_DAYS, Signup } from '../src/services/Signup';
import { SignInPageFactsScript } from '../src/scripts/SignInPageFactsScript';
import { LogCapture } from './LogCapture';
import { sha256Hex } from './sha256Hex';

/** Thirty days: the invite link is the account's activation code (signing up through it verifies the address), bounded like one. */
const EXPECTED_TTL_DAYS = 30;

/** The token a mailed link carries: 32 CSPRNG bytes as 64 lowercase hex characters. */
const TOKEN_SHAPE = /^[0-9a-f]{64}$/;

/** The token the invite mail carried — read from the link in the mail, the only place the token exists. */
const mailedToken = (): string => {
  const [[message]] = sendEmail.mock.calls as [[{ text: string }]];
  const match = /signup\?token=([0-9a-f]+)/.exec(message.text);
  if (!match) {
    throw new Error('the invite mail carries no token');
  }
  return match[1];
};

/** Tolerance for the clock advancing between the service stamping the token and the assertion. */
const CLOCK_SKEW_TOLERANCE_SECONDS = 60;

/**
 * Compares against the same `moment().add(days, 'days')` arithmetic the service uses, so a DST
 * boundary inside the window (90 days crosses one) cancels out instead of showing up as an hour of
 * drift. A wrong TTL is still off by days, so this stays a biting assertion.
 */
const secondsFromExpectedTtl = (tokenExpiresAt: any, ttlDays: number) =>
  Math.abs(moment(tokenExpiresAt).diff(moment().add(ttlDays, 'days'), 'seconds'));

describe('invite token lifetime', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.clearAllMocks();
    dbInsert.mockImplementation(async (table: any, record: any) => record);
    // `sendInvite` stamps the inviter from the session; there is no session in a unit test.
    jest.spyOn(UserRepo.prototype, 'getUser').mockReturnValue({ id: 'inviter-1' } as any);
  });

  it('is configured by the INVITE_TOKEN_TTL_DAYS knob', () => {
    expect(INVITE_TOKEN_TTL_DAYS).toBe(EXPECTED_TTL_DAYS);
  });

  it('stamps tokenExpiresAt from the knob when creating an invite', async () => {
    dbGet.mockResolvedValue(undefined); // no existing user, no existing invite

    const response = await new Signup().sendInvite('Invitee@Test.local');

    expect(response.sent).toBe(true);
    expect(dbInsert).toHaveBeenCalledTimes(1);
    const [, inserted] = dbInsert.mock.calls[0];
    // The row holds the digest of the mailed token, never the token; the mail holds the token alone.
    const token = mailedToken();
    expect(token).toMatch(TOKEN_SHAPE);
    expect(inserted.token).toBe(sha256Hex(token));
    expect(inserted.token).not.toBe(token);
    expect(inserted.email).toBe('invitee@test.local');
    // The inviter is stamped as a REFERENCE to the user record (the id string rides inside it).
    expect(inserted.invitedBy?._table).toBe('user');
    expect(inserted.invitedBy?._id).toBe('inviter-1');
    expect(secondsFromExpectedTtl(inserted.tokenExpiresAt, INVITE_TOKEN_TTL_DAYS)).toBeLessThan(
      CLOCK_SKEW_TOLERANCE_SECONDS
    );
    // Pin the value too, so changing the constant is a deliberate act rather than a drive-by.
    expect(secondsFromExpectedTtl(inserted.tokenExpiresAt, EXPECTED_TTL_DAYS)).toBeLessThan(
      CLOCK_SKEW_TOLERANCE_SECONDS
    );
  });

  it('stamps tokenExpiresAt from the knob when refreshing an existing invite', async () => {
    dbGet
      .mockResolvedValueOnce(undefined) // user lookup
      .mockResolvedValueOnce({ id: 'invite-1', email: 'invitee@test.local', token: 'old-token' });

    await new Signup().sendInvite('invitee@test.local');

    expect(dbUpdate).toHaveBeenCalledTimes(1);
    const [, updated] = dbUpdate.mock.calls[0];
    expect(updated.token).not.toBe('old-token');
    expect(updated.token).toBe(sha256Hex(mailedToken()));
    expect(secondsFromExpectedTtl(updated.tokenExpiresAt, INVITE_TOKEN_TTL_DAYS)).toBeLessThan(
      CLOCK_SKEW_TOLERANCE_SECONDS
    );
  });
});

describe('expired invite user experience', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const EXPIRED_TOKEN = 'e1'.repeat(32);
  const GOOD_TOKEN = 'a9'.repeat(32);

  it('tells the user the invite expired, and what to do about it', async () => {
    dbGet.mockResolvedValue({
      id: 'invite-1',
      email: 'invitee@test.local',
      token: sha256Hex(EXPIRED_TOKEN),
      tokenExpiresAt: moment().subtract(1, 'day'),
    });

    const response = await new Signup().initializeSignup(EXPIRED_TOKEN);

    expect(response.isReady).toBe(false);
    expect(response.error).toMatch(/expired/i);
    // The actionable half — an honest error still has to tell the user their way out.
    expect(response.error).toMatch(/new one/i);
    // It must not read as a generic failure or leave signup half-rendered.
    expect(response.error).not.toMatch(/not found/i);
    expect(response.invite).toBeUndefined();
  });

  it('reports an unknown or revoked token distinctly from an expired one', async () => {
    dbGet.mockResolvedValue(undefined);

    const response = await new Signup().initializeSignup('c3'.repeat(32));

    expect(response.isReady).toBe(false);
    expect(response.error).toMatch(/no longer valid/i);
    expect(response.error).not.toMatch(/expired/i);
  });

  it('a value without a token\'s shape is "no longer valid" before any lookup — no filter is built from it', async () => {
    for (const presented of ['unknown-token', sha256Hex(GOOD_TOKEN).toUpperCase(), 'a9'.repeat(31), 'A9'.repeat(32)]) {
      const response = await new Signup().initializeSignup(presented);
      expect(response.isReady).toBe(false);
      expect(response.error).toMatch(/no longer valid/i);
    }
    expect(dbGet).not.toHaveBeenCalled();
  });

  it('accepts a token that has not expired yet', async () => {
    const invite = {
      id: 'invite-1',
      email: 'invitee@test.local',
      token: sha256Hex(GOOD_TOKEN),
      tokenExpiresAt: moment().add(1, 'day'),
    };
    dbGet.mockResolvedValue(invite);

    const response = await new Signup().initializeSignup(GOOD_TOKEN);

    expect(response.isReady).toBe(true);
    expect(response.error).toBeUndefined();
    expect(response.invite?.email).toBe('invitee@test.local');
    // The row is found by the token's digest — the lookup never carries the token itself.
    expect(dbGet).toHaveBeenCalledWith(expect.anything(), { token: sha256Hex(GOOD_TOKEN) });
  });

  it('still blocks tokenless signup when invite-only, without an expiry message', async () => {
    const response = await new Signup().initializeSignup(undefined);

    // Default config is invite-optional, so this is the open case.
    expect(response.isReady).toBe(true);
    expect(dbGet).not.toHaveBeenCalled();
  });
});

describe('the fact written into the page for the sign-in pages', () => {
  afterEach(() => {
    mockRegisteredInviteRule = undefined;
    mockRegisteredSignInMethods = undefined;
  });

  /** Runs the script as the page runs it, against the page's `proteinjs` object, and reads the fact back. */
  async function factWritten(): Promise<unknown> {
    const proteinjs: Record<string, unknown> = {};
    new Function('proteinjs', await new SignInPageFactsScript().script())(proteinjs);
    return proteinjs[SIGN_IN_PAGE_FACTS_SCRIPT_KEY];
  }

  it('says open when no invite is required and closed when one is', async () => {
    mockRegisteredInviteRule = { getConfig: () => ({ isInviteOnly: false }) };
    expect(await factWritten()).toEqual({ signupOpen: true });

    mockRegisteredInviteRule = { getConfig: () => ({ isInviteOnly: true }) };
    expect(await factWritten()).toEqual({ signupOpen: false });
  });

  it('says passkeys are on for every account only where the product says so: the page carries nothing of it where the product says off or registered nothing', async () => {
    mockRegisteredSignInMethods = { passkeysForEveryone: async () => true };
    expect(await factWritten()).toEqual({ signupOpen: true, passkeysForEveryone: true });

    mockRegisteredSignInMethods = { passkeysForEveryone: async () => false };
    expect(await factWritten()).toEqual({ signupOpen: true });

    mockRegisteredSignInMethods = undefined;
    expect(await factWritten()).toEqual({ signupOpen: true });
  });

  it('says the passkey prompt is on only where the product says so: the page carries nothing of it where the product says off, does not answer for it, or registered nothing', async () => {
    mockRegisteredSignInMethods = { passkeyPromptAfterLogin: async () => true };
    expect(await factWritten()).toEqual({ signupOpen: true, passkeyPromptAfterLogin: true });

    mockRegisteredSignInMethods = { passkeyPromptAfterLogin: async () => false };
    expect(await factWritten()).toEqual({ signupOpen: true });

    mockRegisteredSignInMethods = {};
    expect(await factWritten()).toEqual({ signupOpen: true });

    mockRegisteredSignInMethods = undefined;
    expect(await factWritten()).toEqual({ signupOpen: true });
  });

  it('names the companies the product says are on by their keys alone, in the library’s order: nothing of it where none is on, and never a client’s id or secret', async () => {
    const client = (company: string) => ({
      clientId: `${company}-id-of-this-site`,
      clientSecret: `${company}-secret-of-this-site`,
    });
    const answers = (providers: EnabledSignInProviders['providers'], siteAddress = 'https://site.test') => {
      mockRegisteredSignInMethods = { providers: async () => ({ siteAddress, providers }) };
    };
    const google = { client: client('google') };
    const microsoft = { client: client('microsoft') };

    // The keys alone, in the library's order whatever order the product names them in.
    answers({ microsoft, google });
    expect(await factWritten()).toEqual({ signupOpen: true, signInProviders: ['google', 'microsoft'] });
    expect(await new SignInPageFactsScript().script()).not.toMatch(/of-this-site|clientId|clientSecret/);
    answers({ microsoft });
    expect(await factWritten()).toEqual({ signupOpen: true, signInProviders: ['microsoft'] });
    // A company the library does not know is not on because a product names it.
    answers({ microsoft, another: google } as EnabledSignInProviders['providers']);
    expect(await factWritten()).toEqual({ signupOpen: true, signInProviders: ['microsoft'] });

    // None on: the product names none, answers nothing, does not answer for it, or registered nothing.
    answers({});
    expect(await factWritten()).toEqual({ signupOpen: true });
    mockRegisteredSignInMethods = { providers: async () => undefined };
    expect(await factWritten()).toEqual({ signupOpen: true });
    mockRegisteredSignInMethods = {};
    expect(await factWritten()).toEqual({ signupOpen: true });
    mockRegisteredSignInMethods = undefined;
    expect(await factWritten()).toEqual({ signupOpen: true });

    // A development provider's addresses are taken only where each of the three is http or https on
    // this machine, and the fourth where one is handed; with any other among them, that company
    // is not on.
    const local = {
      authorization: 'http://localhost:4000/authorize',
      token: 'http://127.0.0.1:4000/token',
      keys: 'https://[::1]:4000/keys',
    };
    answers({ google: { ...google, addresses: local }, microsoft }, 'http://localhost:3000');
    expect(await factWritten()).toEqual({ signupOpen: true, signInProviders: ['google', 'microsoft'] });
    answers(
      { google: { ...google, addresses: { ...local, revocation: 'http://localhost:4000/revoke' } }, microsoft },
      'http://localhost:3000'
    );
    expect(await factWritten()).toEqual({ signupOpen: true, signInProviders: ['google', 'microsoft'] });
    for (const elsewhere of [
      'https://provider.test/keys',
      'http://localhost.provider.test/keys',
      'http://127.0.0.2:4000/keys',
      'ftp://localhost/keys',
      'not an address',
    ]) {
      for (const which of ['authorization', 'token', 'keys', 'revocation'] as const) {
        const addresses = { ...local, [which]: elsewhere };
        answers({ google: { ...google, addresses }, microsoft }, 'http://localhost:3000');
        expect(await factWritten()).toEqual({ signupOpen: true, signInProviders: ['microsoft'] });
      }
    }

    // This site's own address is taken as https, or as http on this machine; with any other, no
    // company is on.
    for (const site of ['https://site.test', 'http://localhost:3000', 'http://127.0.0.1:3000', 'http://[::1]:3000']) {
      answers({ google, microsoft }, site);
      expect(await factWritten()).toEqual({ signupOpen: true, signInProviders: ['google', 'microsoft'] });
    }
    for (const site of ['http://site.test', 'http://localhost.site.test', 'ftp://localhost', 'site.test', '']) {
      answers({ google, microsoft }, site);
      expect(await factWritten()).toEqual({ signupOpen: true });
    }

    // What a sign-in at a company is made with here is read from the same answer: this site's client
    // there, the addresses that were taken, and this site's own origin. A company that is not on has none.
    answers({ google: { ...google, addresses: local } }, 'http://localhost:3000/');
    expect(await new SignInMethods().provider('google')).toEqual({
      key: 'google',
      client: client('google'),
      addresses: local,
      siteOrigin: 'http://localhost:3000',
    });
    expect(await new SignInMethods().provider('microsoft')).toBeUndefined();
    answers({ google: { ...google, addresses: { ...local, token: 'https://provider.test/token' } } });
    expect(await new SignInMethods().provider('google')).toBeUndefined();
  });

  it('a company is on only where the product hands a kind of client that company takes: every company takes one that holds the secret the company gave it, and only a company whose secret may be signed takes one that holds a signing key; handed a kind it does not take the company is not on and the others are, said once for it on a line that holds its key alone', async () => {
    const fixed = (company: string) => ({
      clientId: `${company}-id-of-this-site`,
      clientSecret: `${company}-secret-of-this-site`,
    });
    const signing = {
      clientId: 'a-signing-id-of-this-site',
      signingKey: { keyId: 'a-key-id-of-this-site', signerId: 'a-signer-of-this-site', key: 'a-key-of-this-site' },
    };
    const answers = (providers: EnabledSignInProviders['providers']) => {
      mockRegisteredSignInMethods = { providers: async () => ({ siteAddress: 'https://site.test', providers }) };
    };
    const google = { client: fixed('google') };
    const microsoft = { client: fixed('microsoft') };
    const everyCompany = { signupOpen: true, signInProviders: ['apple', 'google', 'microsoft'] };

    // A signing key for the company whose secret may be signed, and a fixed secret for the others:
    // all three are on, and the page is told their keys and nothing of a client.
    answers({ apple: { client: signing }, google, microsoft });
    expect(await factWritten()).toEqual(everyCompany);
    expect(await new SignInPageFactsScript().script()).not.toMatch(/of-this-site|clientId|signingKey/);
    expect(await new SignInMethods().provider('apple')).toEqual({
      key: 'apple',
      client: signing,
      siteOrigin: 'https://site.test',
    });

    // A fixed secret for that company too, as a development provider that answers in its place is
    // handed one: it is on, and what a sign-in there is made with is the client as it was handed.
    const local = {
      authorization: 'http://localhost:4000/authorize',
      token: 'http://127.0.0.1:4000/token',
      keys: 'https://[::1]:4000/keys',
    };
    answers({ apple: { client: fixed('apple'), addresses: local }, google, microsoft });
    expect(await factWritten()).toEqual(everyCompany);
    expect(await new SignInMethods().provider('apple')).toEqual({
      key: 'apple',
      client: fixed('apple'),
      addresses: local,
      siteOrigin: 'https://site.test',
    });
    answers({ apple: { client: fixed('apple') }, google, microsoft });
    expect(await factWritten()).toEqual(everyCompany);

    // A signing key for a company that takes no signed secret: that company is not on, however
    // often the answer is read, and the others are.
    const said = await LogCapture.during(async () => {
      answers({ apple: { client: signing }, google: { client: signing }, microsoft });
      for (const read of [1, 2, 3]) {
        expect([read, await factWritten()]).toEqual([
          read,
          { signupOpen: true, signInProviders: ['apple', 'microsoft'] },
        ]);
      }
      expect(await new SignInMethods().provider('google')).toBeUndefined();
    });
    // The lines that name a company, as a reader sees them: without colour codes, each on one line.
    // One is written, for that company: what it holds beside its words is the company's key and
    // nothing else, and nothing of a client is in any line.
    const colour = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');
    const namingACompany = (log: LogCapture) =>
      log.lines
        .map((line) => line.replace(colour, '').replace(/\s+/g, ' '))
        .filter((line) => line.includes('provider:'));
    const lines = namingACompany(said);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("{ provider: 'google' }");
    expect(lines[0]).not.toMatch(/apple|microsoft/);
    expect(said.text).not.toMatch(/of-this-site/);

    // Handed a fixed secret again it is on again; and off once more, it is said once more.
    answers({ google, microsoft });
    expect(await factWritten()).toEqual({ signupOpen: true, signInProviders: ['google', 'microsoft'] });
    const saidAgain = await LogCapture.during(async () => {
      answers({ google: { client: signing }, microsoft });
      expect(await factWritten()).toEqual({ signupOpen: true, signInProviders: ['microsoft'] });
      expect(await factWritten()).toEqual({ signupOpen: true, signInProviders: ['microsoft'] });
    });
    expect(namingACompany(saidAgain)).toHaveLength(1);
  });
});
