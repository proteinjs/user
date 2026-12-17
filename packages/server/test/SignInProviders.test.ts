import { createHash, generateKeyPairSync, KeyObject } from 'crypto';
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { User } from '@proteinjs/user';
import { SignInProviderClient } from '../src/authentication/EnabledSignInMethods';
import { AccountLinking } from '../src/authentication/providers/AccountLinking';
import { AppleSignInProvider } from '../src/authentication/providers/AppleSignInProvider';
import { GoogleSignInProvider } from '../src/authentication/providers/GoogleSignInProvider';
import { IdTokenVerifier, SignedAnswerFor, SignedAnswerVerdict } from '../src/authentication/providers/IdTokenVerifier';
import { MicrosoftSignInProvider } from '../src/authentication/providers/MicrosoftSignInProvider';
import {
  ProvenIdentity,
  SignInProvider,
  SignInProviderEndpoints,
} from '../src/authentication/providers/SignInProvider';

type Claims = Record<string, unknown>;
type Asked = { address: string; method: string | undefined; form: Record<string, string> };
type SigningKey = {
  /** An answer with these claims, signed with this key; `as` names another key's id in its header. */
  sign: (claims: Claims, how?: { algorithm?: string; as?: string }) => Promise<string>;
};

/**
 * A company, played by the suite at addresses of its own. It signs answers with keys the suite
 * makes, publishes their public halves at its keys address, and hands back what a case told it to
 * at its token address. It keeps what it was asked, so a case reads what reached the company.
 * Every `fetch` of this file is answered here (`play`): no case opens a socket.
 */
class PlayedCompany {
  private static readonly ALL: PlayedCompany[] = [];

  /** Everything this company was asked, in order. */
  readonly asked: Asked[] = [];
  private readonly published: Record<string, unknown>[] = [];
  private handsBack: (init: RequestInit) => Promise<Response> = async () => new Response('{}', { status: 200 });

  constructor(readonly endpoints: SignInProviderEndpoints) {
    PlayedCompany.ALL.push(this);
  }

  /** The suite's `fetch` for the whole file: an address is answered by the company it belongs to, or by nobody. */
  static play(): void {
    jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input, init) => await PlayedCompany.platform(String(input), init ?? {}));
  }

  /** A key of this company's own, published in its keys document with whatever else the company says of it there. */
  async publishes(id: string, algorithm: 'RS256' | 'PS256', says: Record<string, unknown> = {}): Promise<SigningKey> {
    const key = await PlayedCompany.key(id, algorithm);
    this.published.push({ ...key.entry, ...says });
    return key;
  }

  /** A key nobody published. */
  static async stranger(): Promise<SigningKey> {
    return await PlayedCompany.key('a-stranger', 'RS256');
  }

  /** What the token address hands back from now on: a status, and a body or the address it sends on to. */
  hands(body: Record<string, unknown>, status = 200, location?: string): void {
    this.handsBack = async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: location ? { 'content-type': 'application/json', location } : { 'content-type': 'application/json' },
      });
  }

  /** The token address never answers: the request ends only when its caller gives it up. */
  neverAnswers(): void {
    this.handsBack = (init) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('given up', 'AbortError')));
      });
  }

  /** The platform's own `fetch`, played: a redirect is followed unless the caller said not to. */
  private static async platform(address: string, init: RequestInit): Promise<Response> {
    const company = PlayedCompany.ALL.find((played) => Object.values(played.endpoints).includes(address));
    if (!company) {
      throw new TypeError('fetch failed');
    }

    const response = await company.answers(address, init);
    const location = response.headers.get('location');
    return location && response.status >= 300 && response.status < 400 && init.redirect !== 'manual'
      ? await PlayedCompany.platform(location, init)
      : response;
  }

  private async answers(address: string, init: RequestInit): Promise<Response> {
    const form: Record<string, string> = {};
    new URLSearchParams(typeof init.body === 'string' ? init.body : '').forEach((value, name) => (form[name] = value));
    this.asked.push({ address, method: init.method, form });
    return address === this.endpoints.keys
      ? new Response(JSON.stringify({ keys: this.published }), { status: 200 })
      : await this.handsBack(init);
  }

  private static async key(
    id: string,
    algorithm: 'RS256' | 'PS256'
  ): Promise<SigningKey & { entry: Record<string, unknown> }> {
    const { publicKey, privateKey } = await generateKeyPair(algorithm);
    return {
      entry: { ...(await exportJWK(publicKey)), kid: id, use: 'sig' },
      sign: async (claims, how = {}) =>
        await new SignJWT(claims)
          .setProtectedHeader({ alg: how.algorithm ?? algorithm, kid: how.as ?? id })
          .sign(privateKey),
    };
  }
}

/**
 * A company's description, the check of its signed answer and the exchange, with no database: the
 * descriptions are the companies' own at the suite's addresses, the suite signs every answer and
 * plays each company (`PlayedCompany`), and the importer runs as it is. Each case reads what a
 * sign-in would be handed (what the company proved, or that it was refused and for which reason)
 * and what reached the company.
 */
describe('signing in with a company: its description and the check of its signed answer', () => {
  const CLIENT = { clientId: 'this-site-at-the-company', clientSecret: 'the-secret-of-this-suite' };
  const RETURNED = {
    code: 'the-code-the-company-answered-with',
    codeVerifier: 'f'.repeat(64),
    nonce: 'the-nonce-of-this-try',
    returnAddress: 'https://site.test/return',
  };
  const WORK = 'aaaabbbb-0000-4ccc-8111-dddd2222eeee';
  const OTHER_WORK = 'bbbbcccc-1111-4ddd-8222-eeee3333ffff';
  const PERSONAL = '9188040d-6c67-4c5b-b112-36a304b66dad';
  const REFUSALS = IdTokenVerifier.REFUSALS;

  const google = new PlayedCompany({
    authorization: 'https://google.test/authorize',
    token: 'https://google.test/token',
    keys: 'https://google.test/keys',
  });
  const microsoft = new PlayedCompany({
    authorization: 'https://microsoft.test/authorize',
    token: 'https://microsoft.test/token',
    keys: 'https://microsoft.test/keys',
  });
  const apple = new PlayedCompany({
    authorization: 'https://apple.test/authorize',
    token: 'https://apple.test/token',
    keys: 'https://apple.test/keys',
  });
  const atGoogle = new GoogleSignInProvider().at(google.endpoints);
  const atMicrosoft = new MicrosoftSignInProvider().at(microsoft.endpoints);
  const atApple = new AppleSignInProvider().at(apple.endpoints);
  /** A key pair made in this run, for a client whose secret is signed at each use: its private half as text. */
  const signing = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const SIGNING_CLIENT = {
    clientId: CLIENT.clientId,
    signingKey: {
      keyId: 'the-id-of-the-key',
      signerId: 'the-id-of-the-signer',
      key: signing.privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
    },
  };
  const signingPublicHalf: KeyObject = signing.publicKey;

  let googleKey: SigningKey;
  let appleKey: SigningKey;
  let forEveryTenant: SigningKey;
  let forPersonalAccounts: SigningKey;
  let forNoIssuer: SigningKey;
  let forAnotherAlgorithm: SigningKey;
  let stranger: SigningKey;

  const now = () => Math.floor(Date.now() / 1000);
  const microsoftIssuer = (tenant: string) => `https://login.microsoftonline.com/${tenant}/v2.0`;
  const googleAnswer = (claims: Claims = {}): Claims => ({
    iss: 'https://accounts.google.com',
    aud: CLIENT.clientId,
    sub: '110169484474386276334',
    iat: now(),
    exp: now() + 300,
    nonce: RETURNED.nonce,
    email: 'nora@gmail.com',
    email_verified: true,
    ...claims,
  });
  const microsoftAnswer = (claims: Claims = {}): Claims => {
    const tid = 'tid' in claims ? claims.tid : WORK;
    return {
      iss: microsoftIssuer(String(tid)),
      aud: CLIENT.clientId,
      sub: 'AAAAAAAAAAAAAAAAAAAAAIkzqFVrSaSaFHy782bbtaQ',
      tid,
      iat: now(),
      exp: now() + 300,
      nonce: RETURNED.nonce,
      email: 'nora@contoso.test',
      xms_edov: true,
      acct: 0,
      ...claims,
    };
  };
  const appleAnswer = (claims: Claims = {}): Claims => ({
    iss: 'https://appleid.apple.com',
    aud: CLIENT.clientId,
    sub: '001234.0a1b2c3d4e5f60718293a4b5c6d7e8f9.0612',
    iat: now(),
    exp: now() + 300,
    nonce: RETURNED.nonce,
    email: 'nora@field.example',
    email_verified: true,
    ...claims,
  });

  /**
   * The exchange as a sign-in runs it, with the company handing back `signedAnswer` for the code.
   * `client` is this site's client at the company, as a product hands one.
   */
  const exchanged = async (
    company: PlayedCompany,
    provider: SignInProvider,
    signedAnswer: string,
    returned = RETURNED,
    client: SignInProviderClient = CLIENT
  ): Promise<SignedAnswerVerdict> => {
    company.hands({ id_token: signedAnswer });
    return await new IdTokenVerifier().exchange(provider, client, returned);
  };
  const fromGoogle = async (claims: Claims = {}) =>
    await exchanged(google, atGoogle, await googleKey.sign(googleAnswer(claims)));
  const fromMicrosoft = async (claims: Claims = {}, key = forEveryTenant) =>
    await exchanged(microsoft, atMicrosoft, await key.sign(microsoftAnswer(claims)));
  const fromApple = async (claims: Claims = {}) =>
    await exchanged(apple, atApple, await appleKey.sign(appleAnswer(claims)), RETURNED, SIGNING_CLIENT);
  /** What a company's token address was asked since `from`: the form of each exchange, in order. */
  const exchangesSince = (company: PlayedCompany, from: number) =>
    company.asked
      .slice(from)
      .filter((request) => request.address === company.endpoints.token)
      .map((request) => request.form);
  const proven = (verdict: SignedAnswerVerdict): ProvenIdentity => {
    expect(verdict.verified).toBe(true);
    return (verdict as { proven: ProvenIdentity }).proven;
  };
  const refusedFor = (reason: string) => ({ verified: false, reason });

  beforeAll(async () => {
    PlayedCompany.play();
    googleKey = await google.publishes('google-1', 'RS256', { alg: 'RS256' });
    appleKey = await apple.publishes('apple-1', 'RS256', { alg: 'RS256' });
    forEveryTenant = await microsoft.publishes('microsoft-1', 'RS256', { issuer: microsoftIssuer('{tenantid}') });
    forPersonalAccounts = await microsoft.publishes('microsoft-2', 'RS256', { issuer: microsoftIssuer(PERSONAL) });
    forNoIssuer = await microsoft.publishes('microsoft-3', 'RS256');
    forAnotherAlgorithm = await microsoft.publishes('microsoft-4', 'PS256', { issuer: microsoftIssuer('{tenantid}') });
    stranger = await PlayedCompany.stranger();
  });

  afterAll(() => {
    jest.restoreAllMocks();
  });

  it("refuses an answer that is not the company's, not for this site, outside its time or for another try, each for its own reason", async () => {
    // The answer these rows start from verifies, under either spelling of the company's issuer.
    expect(proven(await fromGoogle()).personKey).toBe('110169484474386276334');
    expect((await fromGoogle({ iss: 'accounts.google.com' })).verified).toBe(true);

    // Not the company's: another signer under the company's key id, another issuer, another algorithm.
    expect(await exchanged(google, atGoogle, await stranger.sign(googleAnswer(), { as: 'google-1' }))).toEqual(
      refusedFor(REFUSALS.signature)
    );
    expect(await exchanged(google, atGoogle, await stranger.sign(googleAnswer()))).toEqual(
      refusedFor(REFUSALS.signature)
    );
    expect(await fromGoogle({ iss: 'https://accounts.google.com.example' })).toEqual(refusedFor(REFUSALS.issuer));
    expect(await fromGoogle({ iss: undefined })).toEqual(refusedFor(REFUSALS.issuer));
    expect(await fromMicrosoft({}, forAnotherAlgorithm)).toEqual(refusedFor(REFUSALS.signature));

    // Not for this site: another audience, a second audience beside this site's, another authorized party.
    expect(await fromGoogle({ aud: 'another-site-at-the-company' })).toEqual(refusedFor(REFUSALS.audience));
    expect(await fromGoogle({ aud: [CLIENT.clientId, 'another-site-at-the-company'] })).toEqual(
      refusedFor(REFUSALS.audience)
    );
    expect(await fromGoogle({ azp: 'another-site-at-the-company' })).toEqual(refusedFor(REFUSALS.audience));
    expect((await fromGoogle({ aud: [CLIENT.clientId], azp: CLIENT.clientId })).verified).toBe(true);

    // Outside its time: sixty seconds are allowed for a clock that is off, and no more; no expiry is no answer.
    expect((await fromGoogle({ exp: now() - 30 })).verified).toBe(true);
    expect(await fromGoogle({ exp: now() - 90 })).toEqual(refusedFor(REFUSALS.time));
    expect(await fromGoogle({ nbf: now() + 90 })).toEqual(refusedFor(REFUSALS.time));
    expect(await fromGoogle({ exp: undefined })).toEqual(refusedFor(REFUSALS.time));

    // For another try: the nonce is the try's own.
    expect(await fromGoogle({ nonce: 'the-nonce-of-another-try' })).toEqual(refusedFor(REFUSALS.nonce));
    expect(await fromGoogle({ nonce: undefined })).toEqual(refusedFor(REFUSALS.nonce));
  });

  it('a signed answer that was handed, and not fetched, is checked as a fetched one is and exchanged for nothing: it is taken only for one of the ids it may be for and for no second one; where parties were handed it names one of them, and where none was it names no party or the very id it is for; it repeats the whole nonce it was asked with, and one that carries none is refused; and an answer outside its time, of another issuer, of another signer or of another algorithm is refused for the reason a fetched one is', async () => {
    const APP = 'the-app-of-this-site-at-the-company';
    const NONCE = 'the-nonce-the-sheet-was-asked-with';
    const FOR_EITHER: SignedAnswerFor = { audiences: [APP, CLIENT.clientId] };
    const FROM_A_PARTY: SignedAnswerFor = { audiences: [APP], parties: ['the-app-as-registered', 'its-other-build'] };
    const asked = google.asked.length;
    /** The check of an answer that was handed: Google's, for the app, repeating the nonce, but for what `claims` say. */
    const handed = async (claims: Claims = {}, mayBeFor = FOR_EITHER, nonce = NONCE, key = googleKey) =>
      await new IdTokenVerifier().checkHanded(
        atGoogle,
        mayBeFor,
        await key.sign(googleAnswer({ aud: APP, nonce: NONCE, ...claims })),
        nonce
      );

    // The answer these rows start from verifies, for either id it may be for, and proves what a fetched one does.
    expect(proven(await handed())).toEqual({
      personKey: '110169484474386276334',
      email: 'nora@gmail.com',
      emailProven: true,
    });
    expect((await handed({ aud: CLIENT.clientId })).verified).toBe(true);
    expect((await handed({ aud: [APP] })).verified).toBe(true);

    // Who it is for: an id that was not handed, a second id beside one that was, no id at all; and with no id handed, none is taken.
    expect(await handed({ aud: 'another-app-at-the-company' })).toEqual(refusedFor(REFUSALS.audience));
    expect(await handed({ aud: [APP, CLIENT.clientId] })).toEqual(refusedFor(REFUSALS.audience));
    expect(await handed({ aud: [APP, 'another-app-at-the-company'] })).toEqual(refusedFor(REFUSALS.audience));
    expect(await handed({ aud: undefined })).toEqual(refusedFor(REFUSALS.audience));
    expect(await handed({}, { audiences: [] })).toEqual(refusedFor(REFUSALS.audience));
    // The website's one client is not an id a handed answer may be for, unless it was handed as one.
    expect(await handed({ aud: CLIENT.clientId }, { audiences: [APP] })).toEqual(refusedFor(REFUSALS.audience));

    // The party it names, where none was handed: no party, or the very id the answer is for, and no other id.
    expect((await handed({ azp: APP })).verified).toBe(true);
    expect(await handed({ azp: CLIENT.clientId })).toEqual(refusedFor(REFUSALS.audience));
    expect(await handed({ azp: 'the-app-as-registered' })).toEqual(refusedFor(REFUSALS.audience));
    expect((await handed({ azp: APP }, { audiences: [APP], parties: [] })).verified).toBe(true);

    // Where parties were handed: one of them, and neither another party, nor the answer's own id, nor none.
    expect((await handed({ azp: 'the-app-as-registered' }, FROM_A_PARTY)).verified).toBe(true);
    expect((await handed({ azp: 'its-other-build' }, FROM_A_PARTY)).verified).toBe(true);
    expect(await handed({ azp: 'another-party' }, FROM_A_PARTY)).toEqual(refusedFor(REFUSALS.party));
    expect(await handed({ azp: APP }, FROM_A_PARTY)).toEqual(refusedFor(REFUSALS.party));
    expect(await handed({}, FROM_A_PARTY)).toEqual(refusedFor(REFUSALS.party));
    expect(await handed({ azp: ['the-app-as-registered'] }, FROM_A_PARTY)).toEqual(refusedFor(REFUSALS.party));
    // A party that was handed does not stand in for an id: the audience is asked first.
    expect(await handed({ aud: 'the-app-as-registered', azp: 'the-app-as-registered' }, FROM_A_PARTY)).toEqual(
      refusedFor(REFUSALS.audience)
    );

    // The nonce, whole: another try's, one a character short, one a character long, none, and none asked with.
    expect(await handed({ nonce: 'the-nonce-of-another-try' })).toEqual(refusedFor(REFUSALS.nonce));
    expect(await handed({ nonce: NONCE.slice(0, -1) })).toEqual(refusedFor(REFUSALS.nonce));
    expect(await handed({ nonce: `${NONCE}x` })).toEqual(refusedFor(REFUSALS.nonce));
    expect(await handed({ nonce: undefined })).toEqual(refusedFor(REFUSALS.nonce));
    expect(await handed({ nonce: '' }, FOR_EITHER, '')).toEqual(refusedFor(REFUSALS.nonce));
    expect(await handed({ nonce: undefined }, FOR_EITHER, '')).toEqual(refusedFor(REFUSALS.nonce));

    // Its time, its issuer, its signer and its algorithm, as for an answer this site fetched.
    expect(await handed({ exp: now() - 90 })).toEqual(refusedFor(REFUSALS.time));
    expect(await handed({ exp: undefined })).toEqual(refusedFor(REFUSALS.time));
    expect(await handed({ iss: 'https://accounts.google.com.example' })).toEqual(refusedFor(REFUSALS.issuer));
    expect(await handed({}, FOR_EITHER, NONCE, stranger)).toEqual(refusedFor(REFUSALS.signature));
    expect(
      await new IdTokenVerifier().checkHanded(
        atGoogle,
        FOR_EITHER,
        await stranger.sign(googleAnswer({ aud: APP, nonce: NONCE }), { as: 'google-1' }),
        NONCE
      )
    ).toEqual(refusedFor(REFUSALS.signature));
    expect(
      await new IdTokenVerifier().checkHanded(
        atMicrosoft,
        FOR_EITHER,
        await forAnotherAlgorithm.sign(microsoftAnswer({ aud: APP, nonce: NONCE })),
        NONCE
      )
    ).toEqual(refusedFor(REFUSALS.signature));
    expect(
      (
        await new IdTokenVerifier().checkHanded(
          atMicrosoft,
          FOR_EITHER,
          await forEveryTenant.sign(microsoftAnswer({ aud: APP, nonce: NONCE })),
          NONCE
        )
      ).verified
    ).toBe(true);

    // The company's keys are read at an address that may be called, and nowhere else.
    const elsewhere = new GoogleSignInProvider().at({ ...google.endpoints, keys: 'http://google.test/keys' });
    expect(
      await new IdTokenVerifier().checkHanded(elsewhere, FOR_EITHER, await googleKey.sign(googleAnswer()), NONCE)
    ).toEqual(refusedFor(REFUSALS.address));

    // Nothing was exchanged: the company was asked for its keys, and for nothing else.
    expect(exchangesSince(google, asked)).toEqual([]);
    expect(google.asked.slice(asked).filter((request) => request.address !== google.endpoints.keys)).toEqual([]);
  });

  it('Google proves an email only at gmail.com or for an account of an organization it hosts, and only where it says it verified the address', async () => {
    const provenEmail = async (claims: Claims) => proven(await fromGoogle(claims)).emailProven;

    expect(await provenEmail({ email: 'nora@gmail.com', email_verified: true })).toBe(true);
    expect(await provenEmail({ email: 'Nora@GMAIL.com', email_verified: 'true' })).toBe(true);
    expect(await provenEmail({ email: 'nora@field.example', email_verified: true, hd: 'field.example' })).toBe(true);

    // Google says it did not verify the address, or says it in other words than true.
    expect(await provenEmail({ email: 'nora@gmail.com', email_verified: false })).toBe(false);
    expect(await provenEmail({ email: 'nora@gmail.com', email_verified: undefined })).toBe(false);
    expect(await provenEmail({ email: 'nora@gmail.com', email_verified: 'True' })).toBe(false);
    expect(await provenEmail({ email: 'nora@gmail.com', email_verified: 1 })).toBe(false);
    expect(await provenEmail({ email: 'nora@field.example', email_verified: false, hd: 'field.example' })).toBe(false);

    // Verified once, at an address Google does not host: not proven.
    expect(await provenEmail({ email: 'nora@field.example', email_verified: true })).toBe(false);
    expect(await provenEmail({ email: 'nora@field.example', email_verified: true, hd: '' })).toBe(false);
    expect(await provenEmail({ email: 'nora@gmail.com.example', email_verified: true })).toBe(false);
    expect(await provenEmail({ email: 'nora@notgmail.com', email_verified: true })).toBe(false);

    // The email is handed on as the company shared it, and an answer that shares none proves none.
    expect(proven(await fromGoogle({ email: 'Nora@Field.Example', hd: 'field.example' }))).toEqual({
      personKey: '110169484474386276334',
      email: 'Nora@Field.Example',
      emailProven: true,
    });
    expect(proven(await fromGoogle({ email: undefined, hd: 'field.example' }))).toEqual({
      personKey: '110169484474386276334',
      emailProven: false,
    });
  });

  it('Microsoft proves an email only where its own value says yes, the answer says the person is a member of its tenant, and that tenant is not the one of personal accounts', async () => {
    const SUB = 'AAAAAAAAAAAAAAAAAAAAAIkzqFVrSaSaFHy782bbtaQ';
    // Each row: what the answer says, and whether its email is proven. An answer says the value
    // (`xms_edov`) and that the person is a member (`acct` 0) unless the row says otherwise.
    const rows: [string, Claims, boolean, SigningKey?][] = [
      // A member of a work tenant, with the value: proven. Yes is true or the exact text true; a member is 0 or the exact text 0.
      ['a member of a work tenant, with the value', { tid: WORK, acct: 0, xms_edov: true }, true],
      ['the same, each said as text', { tid: WORK, acct: '0', xms_edov: 'true' }, true],
      ['a member of another work tenant, with the value', { tid: OTHER_WORK }, true],
      // A guest of the tenant, with the value: not proven.
      ['a guest, with the value', { acct: 1 }, false],
      ['a guest said as text, with the value', { acct: '1' }, false],
      // No word on whether the person is a member, with the value: not proven. Nothing but 0 says member.
      ['no acct, with the value', { acct: undefined }, false],
      ['acct false, with the value', { acct: false }, false],
      ['acct null, with the value', { acct: null }, false],
      ['acct an empty text, with the value', { acct: '' }, false],
      ['acct 00, with the value', { acct: '00' }, false],
      // The tenant of personal accounts, with the value: not proven, whichever key signed.
      ['the tenant of personal accounts, with the value', { tid: PERSONAL }, false],
      ['the tenant of personal accounts, signed by its own key', { tid: PERSONAL }, false, forPersonalAccounts],
      // No value: not proven. Nothing but true says yes, and another company's words say nothing here.
      ['no value', { xms_edov: undefined }, false],
      ['the value false', { xms_edov: false }, false],
      ['the value in other words than true', { xms_edov: 'True' }, false],
      ['the value 1', { xms_edov: 1 }, false],
      ['no value, and another company says it verified', { xms_edov: undefined, email_verified: true }, false],
      [
        'no value, at an address another company hosts',
        { xms_edov: undefined, email: 'nora@gmail.com', hd: 'gmail.com' },
        false,
      ],
    ];
    const read: Record<string, boolean> = {};
    const ruled: Record<string, boolean> = {};
    for (const [row, claims, isProven, key] of rows) {
      read[row] = proven(await fromMicrosoft(claims, key)).emailProven;
      ruled[row] = isProven;
    }

    expect(read).toEqual(ruled);

    // What is handed on is the person's key and the email as the company shared it; the value with no email proves none.
    expect(proven(await fromMicrosoft())).toEqual({
      personKey: `${WORK}:${SUB}`,
      email: 'nora@contoso.test',
      emailProven: true,
    });
    expect(proven(await fromMicrosoft({ tid: PERSONAL }, forPersonalAccounts))).toEqual({
      personKey: `${PERSONAL}:${SUB}`,
      email: 'nora@contoso.test',
      emailProven: false,
    });
    expect(proven(await fromMicrosoft({ email: undefined }))).toEqual({
      personKey: `${WORK}:${SUB}`,
      emailProven: false,
    });
  });

  it("Microsoft's issuer is the one of the answer's own tenant, for a work account and for a personal account, and a key signs only for the issuer its document names for it", async () => {
    // A work account's tenant and the tenant of personal accounts, each under its own issuer.
    expect((await fromMicrosoft({ tid: WORK })).verified).toBe(true);
    expect((await fromMicrosoft({ tid: PERSONAL }, forPersonalAccounts)).verified).toBe(true);
    // A key the document names for every tenant signs for any tenant.
    expect((await fromMicrosoft({ tid: OTHER_WORK })).verified).toBe(true);
    expect((await fromMicrosoft({ tid: PERSONAL })).verified).toBe(true);

    // The answer names an issuer that is not its own tenant's, or a tenant that is not a tenant's id.
    expect(await fromMicrosoft({ tid: WORK, iss: microsoftIssuer(OTHER_WORK) })).toEqual(refusedFor(REFUSALS.issuer));
    expect(await fromMicrosoft({ tid: WORK, iss: `https://login.example/${WORK}/v2.0` })).toEqual(
      refusedFor(REFUSALS.issuer)
    );
    expect(await fromMicrosoft({ tid: 'common' })).toEqual(refusedFor(REFUSALS.issuer));
    expect(await fromMicrosoft({ tid: '{tenantid}' })).toEqual(refusedFor(REFUSALS.issuer));
    expect(await fromMicrosoft({ tid: WORK.toUpperCase() })).toEqual(refusedFor(REFUSALS.issuer));
    expect(await fromMicrosoft({ tid: undefined, iss: microsoftIssuer(WORK) })).toEqual(refusedFor(REFUSALS.issuer));

    // A key the document names for one issuer signs for that issuer alone, and a key it names for none signs for none.
    expect(await fromMicrosoft({ tid: WORK }, forPersonalAccounts)).toEqual(refusedFor(REFUSALS.keyIssuer));
    expect(await fromMicrosoft({ tid: WORK }, forNoIssuer)).toEqual(refusedFor(REFUSALS.keyIssuer));
    expect(await fromMicrosoft({ tid: PERSONAL }, forNoIssuer)).toEqual(refusedFor(REFUSALS.keyIssuer));

    // An issuer named beside a code is the company's only in the same form.
    expect(atMicrosoft.isIssuer(microsoftIssuer(WORK))).toBe(true);
    expect(atMicrosoft.isIssuer(microsoftIssuer(PERSONAL))).toBe(true);
    expect(atMicrosoft.isIssuer(microsoftIssuer('common'))).toBe(false);
    expect(atMicrosoft.isIssuer(microsoftIssuer('{tenantid}'))).toBe(false);
    expect(atMicrosoft.isIssuer(`https://login.example/${WORK}/v2.0`)).toBe(false);
    expect(atMicrosoft.isIssuer('https://accounts.google.com')).toBe(false);
    expect(atGoogle.isIssuer('https://accounts.google.com')).toBe(true);
    expect(atGoogle.isIssuer('accounts.google.com')).toBe(true);
    expect(atGoogle.isIssuer(microsoftIssuer(WORK))).toBe(false);
  });

  it('Google names a person by its sub, and Microsoft by the tenant with the sub: one sub under two tenants is two people', async () => {
    expect(proven(await fromGoogle({ sub: 'one-person' })).personKey).toBe('one-person');

    const underOneTenant = proven(await fromMicrosoft({ tid: WORK, sub: 'one-sub' })).personKey;
    const underAnother = proven(await fromMicrosoft({ tid: OTHER_WORK, sub: 'one-sub' })).personKey;
    expect(underOneTenant).toBe(`${WORK}:one-sub`);
    expect(underAnother).toBe(`${OTHER_WORK}:one-sub`);
    expect(underAnother).not.toBe(underOneTenant);

    // An answer that names nobody proves nothing.
    expect(await fromGoogle({ sub: undefined })).toEqual(refusedFor(REFUSALS.person));
    expect(await fromGoogle({ sub: 'x'.repeat(256) })).toEqual(refusedFor(REFUSALS.person));
    expect(await fromMicrosoft({ sub: undefined })).toEqual(refusedFor(REFUSALS.person));
  });

  it("a description at addresses a product handed is the same company's: only the three addresses change", async () => {
    const handed = {
      authorization: 'http://localhost:4010/a-provider/authorize',
      token: 'http://localhost:4010/a-provider/token',
      keys: 'http://localhost:4010/a-provider/keys',
    };
    const answers: Claims[] = [
      { sub: 'a-person', email: 'nora@field.example', email_verified: true },
      { sub: 'a-person', email: 'nora@field.example', email_verified: true, hd: 'field.example' },
      { sub: 'a-person', email: 'nora@gmail.com', email_verified: true },
      { sub: 'a-person', tid: WORK, email: 'nora@field.example' },
      { sub: 'a-person', tid: WORK, email: 'nora@field.example', xms_edov: true, iss: microsoftIssuer(WORK) },
      { sub: 'a-person', tid: 'common', email: 'nora@field.example', xms_edov: true },
      { sub: 'a-person' },
      { sub: 'a-person', tid: WORK, email: 'nora@field.example', xms_edov: true, acct: 0, iss: microsoftIssuer(WORK) },
      { sub: 'a-person', tid: WORK, email: 'nora@field.example', xms_edov: true, acct: 1, iss: microsoftIssuer(WORK) },
    ];
    const keyOfEveryTenant = { issuer: microsoftIssuer('{tenantid}') };

    for (const own of [new GoogleSignInProvider(), new MicrosoftSignInProvider()]) {
      const moved = own.at(handed);

      expect(moved.endpoints).toEqual(handed);
      expect(moved.endpoints).not.toEqual(own.endpoints);
      expect(moved.constructor).toBe(own.constructor);
      expect([moved.key, moved.answerForm, moved.cancelWord, moved.scopes]).toEqual([
        own.key,
        own.answerForm,
        own.cancelWord,
        own.scopes,
      ]);
      for (const claims of answers) {
        expect(moved.proves(claims)).toEqual(own.proves(claims));
        expect(moved.issuers(claims)).toEqual(own.issuers(claims));
        expect(moved.keySignsFor(keyOfEveryTenant, claims)).toBe(own.keySignsFor(keyOfEveryTenant, claims));
        expect(moved.keySignsFor(undefined, claims)).toBe(own.keySignsFor(undefined, claims));
      }
    }

    // And the company's rule still decides there: an email the company does not prove is not proven.
    expect(new GoogleSignInProvider().at(handed).proves(answers[0])).toEqual({
      personKey: 'a-person',
      email: 'nora@field.example',
      emailProven: false,
    });
    expect(new MicrosoftSignInProvider().at(handed).proves(answers[3])).toEqual({
      personKey: `${WORK}:a-person`,
      email: 'nora@field.example',
      emailProven: false,
    });
  });

  it("the address a description builds for a try asks for a code alone, carries the try's values and the challenge of its verifier, asks every company for its account chooser, and asks a posted form only of a company that answers by one", () => {
    const attempt = {
      clientId: CLIENT.clientId,
      returnAddress: RETURNED.returnAddress,
      carriedValue: 'the-value-the-company-carries-back',
      nonce: RETURNED.nonce,
      codeVerifier: RETURNED.codeVerifier,
    };
    const challenge = createHash('sha256')
      .update(attempt.codeVerifier)
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const asked = (provider: SignInProvider) => {
      const address = new URL(provider.authorizationAddress(attempt));
      const parameters: Record<string, string> = {};
      address.searchParams.forEach((value, name) => (parameters[name] = value));
      return { at: `${address.origin}${address.pathname}`, parameters, whole: address.href };
    };
    const everyCompanyIsAsked = {
      response_type: 'code',
      client_id: CLIENT.clientId,
      redirect_uri: RETURNED.returnAddress,
      scope: 'openid email profile',
      state: attempt.carriedValue,
      nonce: attempt.nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    };

    for (const provider of [new GoogleSignInProvider(), new MicrosoftSignInProvider(), atGoogle, atMicrosoft]) {
      const built = asked(provider);

      expect(built.at).toBe(provider.endpoints.authorization);
      expect(built.parameters).toEqual({ ...everyCompanyIsAsked, response_mode: provider.answerForm });
      expect(built.whole).not.toContain(attempt.codeVerifier);
    }
    expect(asked(new GoogleSignInProvider()).parameters.response_mode).toBe('query');
    expect(asked(new MicrosoftSignInProvider()).parameters.response_mode).toBe('form_post');
    // Every address of a company's own description is one the exchange may call.
    for (const provider of [new GoogleSignInProvider(), new MicrosoftSignInProvider()]) {
      expect(Object.values(provider.endpoints).every((address) => address.startsWith('https://'))).toBe(true);
    }
  });

  it('the exchange is one POST with what the try kept, follows no redirect, gives up after ten seconds, reads only the signed answer, and calls no address that is neither https nor on this machine', async () => {
    // One POST to the token address, with the code, the try's verifier, the return address and this site's client.
    const before = google.asked.length;
    google.hands({
      id_token: await googleKey.sign(googleAnswer()),
      access_token: 'a-token-nobody-asked-for',
      refresh_token: 'another-token-nobody-asked-for',
    });
    const verdict = await new IdTokenVerifier().exchange(atGoogle, CLIENT, RETURNED);

    expect(verdict).toEqual({
      verified: true,
      proven: { personKey: '110169484474386276334', email: 'nora@gmail.com', emailProven: true },
    });
    expect(google.asked.slice(before).filter((request) => request.address !== google.endpoints.keys)).toEqual([
      {
        address: google.endpoints.token,
        method: 'POST',
        form: {
          grant_type: 'authorization_code',
          code: RETURNED.code,
          code_verifier: RETURNED.codeVerifier,
          redirect_uri: RETURNED.returnAddress,
          client_id: CLIENT.clientId,
          client_secret: CLIENT.clientSecret,
        },
      },
    ]);

    // What comes back without a signed answer, or with anything but a plain answer, is refused.
    google.hands({ access_token: 'a-token-nobody-asked-for' });
    expect(await new IdTokenVerifier().exchange(atGoogle, CLIENT, RETURNED)).toEqual(refusedFor(REFUSALS.noAnswer));
    google.hands({ id_token: await googleKey.sign(googleAnswer()) }, 400);
    expect(await new IdTokenVerifier().exchange(atGoogle, CLIENT, RETURNED)).toEqual(refusedFor(REFUSALS.exchange));

    // A token address that sends the request on is not followed: nothing is asked of where it points.
    const elsewhere = new PlayedCompany({
      authorization: 'https://elsewhere.test/authorize',
      token: 'https://elsewhere.test/token',
      keys: 'https://elsewhere.test/keys',
    });
    elsewhere.hands({ id_token: await googleKey.sign(googleAnswer()) });
    google.hands({}, 302, elsewhere.endpoints.token);
    expect(await new IdTokenVerifier().exchange(atGoogle, CLIENT, RETURNED)).toEqual(refusedFor(REFUSALS.exchange));
    expect(elsewhere.asked).toEqual([]);

    // A token address that does not answer is given up at ten seconds, not before.
    let givenUp: SignedAnswerVerdict | undefined;
    jest.useFakeTimers();
    try {
      google.neverAnswers();
      void new IdTokenVerifier().exchange(atGoogle, CLIENT, RETURNED).then((answered) => (givenUp = answered));
      await jest.advanceTimersByTimeAsync(9_999);
      expect(givenUp).toBeUndefined();
      await jest.advanceTimersByTimeAsync(1);
    } finally {
      jest.useRealTimers();
    }
    await new Promise((resolve) => setImmediate(resolve));
    expect(givenUp).toEqual(refusedFor(REFUSALS.unreachable));

    // Plain http is called on this machine alone; anywhere else nothing is asked at all.
    const onThisMachine = new PlayedCompany({
      authorization: 'http://localhost:4010/authorize',
      token: 'http://127.0.0.1:4010/token',
      keys: 'http://[::1]:4010/keys',
    });
    const itsKey = await onThisMachine.publishes('local-1', 'RS256');
    expect(
      (
        await exchanged(
          onThisMachine,
          new GoogleSignInProvider().at(onThisMachine.endpoints),
          await itsKey.sign(googleAnswer())
        )
      ).verified
    ).toBe(true);

    for (const plain of ['token', 'keys'] as const) {
      const overPlainHttp = new PlayedCompany({
        authorization: `https://plain-${plain}.test/authorize`,
        token: `https://plain-${plain}.test/token`,
        keys: `https://plain-${plain}.test/keys`,
        [plain]: `http://plain-${plain}.test/${plain}`,
      });
      const key = await overPlainHttp.publishes('plain-1', 'RS256');

      expect(
        await exchanged(
          overPlainHttp,
          new GoogleSignInProvider().at(overPlainHttp.endpoints),
          await key.sign(googleAnswer())
        )
      ).toEqual(refusedFor(REFUSALS.address));
      expect(overPlainHttp.asked).toEqual([]);
    }
  });

  it('a token library that cannot be loaded is raised, and is never answered as a refusal', async () => {
    const cannotBeLoaded = new Error('the token library cannot be loaded here');
    google.hands({ id_token: await googleKey.sign(googleAnswer()) });
    jest.doMock('jose', () => {
      throw cannotBeLoaded;
    });
    try {
      const outcome = await new IdTokenVerifier().exchange(atGoogle, CLIENT, RETURNED).then(
        (answered) => ({ answered }),
        (raised: unknown) => ({ raised })
      );

      expect(outcome).toEqual({ raised: cannotBeLoaded });
    } finally {
      jest.dontMock('jose');
    }

    // Once it loads again, the same answer verifies.
    expect((await fromGoogle()).verified).toBe(true);
  });

  it('Apple names a person by its sub, whatever email it shares, issues its answers under its one issuer, and asks for its answer to a try as a posted form', async () => {
    // The person's key is the sub, the same whatever address the answer shares; an answer that names nobody proves nothing.
    expect(proven(await fromApple({ sub: 'one-person' })).personKey).toBe('one-person');
    expect(proven(await fromApple({ sub: 'one-person', email: 'another@field.example' })).personKey).toBe('one-person');
    expect(proven(await fromApple({ sub: 'one-person', email: undefined })).personKey).toBe('one-person');
    expect(await fromApple({ sub: undefined })).toEqual(refusedFor(REFUSALS.person));
    expect(await fromApple({ sub: 'x'.repeat(256) })).toEqual(refusedFor(REFUSALS.person));

    // Its one issuer: no other spelling of it, and no other company's.
    expect((await fromApple()).verified).toBe(true);
    const others = [
      'appleid.apple.com',
      'https://appleid.apple.com/',
      'https://appleid.apple.com.example',
      'https://accounts.google.com',
      undefined,
    ];
    for (const iss of others) {
      expect([iss, await fromApple({ iss })]).toEqual([iss, refusedFor(REFUSALS.issuer)]);
    }
    expect(atApple.isIssuer('https://appleid.apple.com')).toBe(true);
    expect(atApple.isIssuer('appleid.apple.com')).toBe(false);
    expect(atApple.isIssuer('https://accounts.google.com')).toBe(false);
    expect(atGoogle.isIssuer('https://appleid.apple.com')).toBe(false);

    // Its answer to a try comes back as a posted form: the address asks for that form.
    const address = atApple.authorizationAddress({
      clientId: CLIENT.clientId,
      returnAddress: RETURNED.returnAddress,
      carriedValue: 'the-value-the-company-carries-back',
      nonce: RETURNED.nonce,
      codeVerifier: RETURNED.codeVerifier,
    });
    expect(new URL(address).searchParams.get('response_mode')).toBe('form_post');
  });

  it('Apple proves an email only where its answer says it verified the address, as the value true or the exact text true, at a relay address as at any other', async () => {
    const RELAY = 'a1b2c3d4e5@privaterelay.appleid.com';
    // Each row: what the answer says, and whether its email is proven. An answer says it verified
    // the address (`email_verified` true) unless the row says otherwise.
    const rows: [string, Claims, boolean][] = [
      ['verified, as the value true', { email_verified: true }, true],
      ['verified, as the exact text true', { email_verified: 'true' }, true],
      ['a relay address, verified', { email: RELAY, email_verified: 'true', is_private_email: 'true' }, true],
      ['a relay address, verified, with no word that it is one', { email: RELAY, email_verified: true }, true],
      ['not verified, as the value false', { email_verified: false }, false],
      ['not verified, as the text false', { email_verified: 'false' }, false],
      ['no word on it', { email_verified: undefined }, false],
      ['in other words than true', { email_verified: 'True' }, false],
      ['the value 1', { email_verified: 1 }, false],
      ['a relay address, not verified', { email: RELAY, email_verified: false, is_private_email: true }, false],
      [
        'a relay address with no word on it',
        { email: RELAY, email_verified: undefined, is_private_email: 'true' },
        false,
      ],
      [
        'no word on it, and the words of other companies',
        { email_verified: undefined, xms_edov: true, acct: 0, hd: 'field.example' },
        false,
      ],
    ];
    const read: Record<string, boolean> = {};
    const ruled: Record<string, boolean> = {};
    for (const [row, claims, isProven] of rows) {
      read[row] = proven(await fromApple(claims)).emailProven;
      ruled[row] = isProven;
    }

    expect(read).toEqual(ruled);

    // The email is handed on as the signed answer shared it, and an answer that shares none proves none.
    const SUB = '001234.0a1b2c3d4e5f60718293a4b5c6d7e8f9.0612';
    expect(proven(await fromApple({ email: 'Nora@Field.Example' }))).toEqual({
      personKey: SUB,
      email: 'Nora@Field.Example',
      emailProven: true,
    });
    expect(proven(await fromApple({ email: undefined }))).toEqual({ personKey: SUB, emailProven: false });
  });

  it("the address Apple's description builds for a try asks what Apple's own page names and nothing more: a code alone, this site's client, the return address, the name and the email, the try's two values and the answer as a posted form", () => {
    const attempt = {
      clientId: CLIENT.clientId,
      returnAddress: RETURNED.returnAddress,
      carriedValue: 'the-value-the-company-carries-back',
      nonce: RETURNED.nonce,
      codeVerifier: RETURNED.codeVerifier,
    };
    const asked = (provider: SignInProvider) => {
      const address = new URL(provider.authorizationAddress(attempt));
      const parameters: Record<string, string> = {};
      address.searchParams.forEach((value, name) => (parameters[name] = value));
      return { at: `${address.origin}${address.pathname}`, parameters, whole: address.href };
    };

    for (const provider of [new AppleSignInProvider(), atApple]) {
      const built = asked(provider);

      expect(built.at).toBe(provider.endpoints.authorization);
      expect(built.parameters).toEqual({
        response_type: 'code',
        client_id: CLIENT.clientId,
        redirect_uri: RETURNED.returnAddress,
        scope: 'name email',
        state: attempt.carriedValue,
        nonce: attempt.nonce,
        response_mode: 'form_post',
      });
      // The two things asked for are written as Apple's page writes them: one space, percent-encoded.
      expect(built.whole).toContain('scope=name%20email');
      expect(built.whole).not.toContain('+');
      expect(built.whole).not.toContain(attempt.codeVerifier);
    }
    // Every address of Apple's own description is one the exchange may call.
    expect(Object.values(new AppleSignInProvider().endpoints).every((address) => address.startsWith('https://'))).toBe(
      true
    );
  });

  it("the address a description builds for a try that is to confirm an act asks each company in that company's own way, in the place of the ask for its account chooser, and changes nothing else of the address: Microsoft for a fresh sign-in, Google for its account chooser, and Apple for nothing", () => {
    const attempt = {
      clientId: CLIENT.clientId,
      returnAddress: RETURNED.returnAddress,
      carriedValue: 'the-value-the-company-carries-back',
      nonce: RETURNED.nonce,
      codeVerifier: RETURNED.codeVerifier,
    };
    /** What the address a description builds asks, by name, and what it asks in the chooser's place (`prompt`), apart. */
    const asked = (provider: SignInProvider, toConfirmAnAct: boolean) => {
      const address = new URL(
        provider.authorizationAddress(toConfirmAnAct ? { ...attempt, confirmsAnAct: true } : attempt)
      );
      const everythingElse: Record<string, string> = {};
      address.searchParams.forEach((value, name) => {
        if (name !== 'prompt') {
          everythingElse[name] = value;
        }
      });
      return { prompt: address.searchParams.get('prompt') ?? undefined, everythingElse };
    };
    // Each row: a description, what its address asks of a try that logs a person in, and what it
    // asks of a try that is to confirm an act. A description at addresses a product handed asks as
    // the company's own does.
    const rows: [SignInProvider, string | undefined, string | undefined][] = [
      [new GoogleSignInProvider(), 'select_account', 'select_account'],
      [atGoogle, 'select_account', 'select_account'],
      [new MicrosoftSignInProvider(), 'select_account', 'login'],
      [atMicrosoft, 'select_account', 'login'],
      [new AppleSignInProvider(), undefined, undefined],
      [atApple, undefined, undefined],
    ];

    for (const [provider, toLogIn, toConfirm] of rows) {
      const where = `${provider.key} at ${provider.endpoints.authorization}`;
      const logsIn = asked(provider, false);
      const confirms = asked(provider, true);

      expect([where, logsIn.prompt, confirms.prompt]).toEqual([where, toLogIn, toConfirm]);
      expect([where, confirms.everythingElse]).toEqual([where, logsIn.everythingElse]);
    }
  });

  it("a client that holds a signing key posts a secret signed for that one exchange, which verifies under the public half of its key and names the key, the signer, the company's audience and the client; a client that holds the secret its company gave it posts that secret as it is, at every company; and a key that cannot be read, or a signing key at a company that takes no signed secret, is refused for one reason with nothing asked of the company", async () => {
    const AUDIENCE = 'https://appleid.apple.com';
    const signedAnswer = async () => await appleKey.sign(appleAnswer());
    const { signingKey } = SIGNING_CLIENT;

    // One POST to the token address: the code, the return address, this site's client and a secret
    // made for this exchange. No code verifier: the address this company is asked at carries no challenge.
    let from = apple.asked.length;
    expect((await exchanged(apple, atApple, await signedAnswer(), RETURNED, SIGNING_CLIENT)).verified).toBe(true);
    const [posted, ...more] = exchangesSince(apple, from);
    expect(more).toEqual([]);
    const { client_secret: secret, ...rest } = posted;
    expect(rest).toEqual({
      grant_type: 'authorization_code',
      code: RETURNED.code,
      redirect_uri: RETURNED.returnAddress,
      client_id: SIGNING_CLIENT.clientId,
    });

    // The secret verifies under the public half of the client's key, with ES256, and names the
    // key, the signer, the company's audience and the client. It lives five minutes from now.
    const read = await jwtVerify(secret, signingPublicHalf, {
      algorithms: ['ES256'],
      issuer: signingKey.signerId,
      subject: SIGNING_CLIENT.clientId,
      audience: AUDIENCE,
      requiredClaims: ['iat', 'exp'],
    });
    expect(read.protectedHeader).toEqual({ alg: 'ES256', kid: signingKey.keyId });
    expect(read.payload).toEqual({
      iss: signingKey.signerId,
      sub: SIGNING_CLIENT.clientId,
      aud: AUDIENCE,
      iat: expect.any(Number),
      exp: Number(read.payload.iat) + 300,
    });
    expect(Math.abs(Number(read.payload.iat) - now())).toBeLessThanOrEqual(5);
    // The key itself rides nowhere in what is posted.
    const keyLines = signingKey.key.split('\n').filter((line) => line.length > 0 && !line.startsWith('-----'));
    expect(keyLines.length).toBeGreaterThan(0);
    expect(keyLines.some((line) => JSON.stringify(posted).includes(line))).toBe(false);

    // The next exchange posts a secret of its own.
    from = apple.asked.length;
    expect((await exchanged(apple, atApple, await signedAnswer(), RETURNED, SIGNING_CLIENT)).verified).toBe(true);
    const [next] = exchangesSince(apple, from);
    expect(next.client_secret).not.toBe(secret);
    await expect(jwtVerify(next.client_secret, signingPublicHalf, { algorithms: ['ES256'] })).resolves.toBeDefined();

    // A client that holds the secret its company gave it posts that secret as it is: at a company
    // that takes no other, and at one that takes a signed secret too, as a development provider
    // that answers in a company's place is handed one.
    from = google.asked.length;
    expect((await fromGoogle()).verified).toBe(true);
    expect(exchangesSince(google, from).map((form) => form.client_secret)).toEqual([CLIENT.clientSecret]);
    from = apple.asked.length;
    expect((await exchanged(apple, atApple, await signedAnswer(), RETURNED, CLIENT)).verified).toBe(true);
    expect(exchangesSince(apple, from)).toEqual([{ ...rest, client_secret: CLIENT.clientSecret }]);

    // Refused for one reason of the closed list, with nothing asked of the company: a key that is
    // no key, a key of another kind, a part of the key's facts that is not a text, and a signing
    // key at a company that takes no signed secret.
    const anotherKindOfKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({
      type: 'pkcs8',
      format: 'pem',
    }) as string;
    const unable: [string, PlayedCompany, SignInProvider, SignInProviderClient][] = [
      ['a text that is no key', apple, atApple, { ...SIGNING_CLIENT, signingKey: { ...signingKey, key: 'not a key' } }],
      [
        'a key of another kind',
        apple,
        atApple,
        { ...SIGNING_CLIENT, signingKey: { ...signingKey, key: anotherKindOfKey } },
      ],
      ['no id of the key', apple, atApple, { ...SIGNING_CLIENT, signingKey: { ...signingKey, keyId: '' } }],
      ['no id of the signer', apple, atApple, { ...SIGNING_CLIENT, signingKey: { ...signingKey, signerId: '' } }],
      ['a signing key, where the company takes no signed secret', google, atGoogle, SIGNING_CLIENT],
    ];
    for (const [row, company, provider, client] of unable) {
      const asked = company.asked.length;
      const verdict = await exchanged(company, provider, await signedAnswer(), RETURNED, client);

      expect([row, verdict, company.asked.length - asked]).toEqual([row, refusedFor(REFUSALS.secret), 0]);
    }
  });

  it('a company is asked to take its tokens back only at the address its description names for that: a description that names none is asked nowhere, and so is the description of a company that names one, at addresses a product handed with no fourth among them; at addresses handed with a fourth, that fourth is asked once', async () => {
    /**
     * An exchange after which the company may be told, and then the telling: what the telling
     * came to, and every address of the company that was asked but for its keys, in order.
     */
    const told = async (
      company: PlayedCompany,
      provider: SignInProvider,
      signedAnswer: string,
      client: SignInProviderClient = CLIENT
    ) => {
      const from = company.asked.length;
      company.hands({
        id_token: signedAnswer,
        access_token: 'the-access-token-of-this-exchange',
        refresh_token: 'a-refresh-token-of-this-exchange',
      });
      const importer = new IdTokenVerifier();
      expect((await importer.exchange(provider, client, { ...RETURNED, mayTakeTokensBack: true })).verified).toBe(true);
      const cameTo = await importer.takeTokensBack(provider, client);
      const asked = company.asked.slice(from).filter((request) => request.address !== company.endpoints.keys);
      return { cameTo, asked: asked.map((request) => request.address) };
    };

    // A description that names no such address: the exchange is all the company is asked.
    const atACompanyThatNamesNone = await told(google, atGoogle, await googleKey.sign(googleAnswer()));
    expect([atACompanyThatNamesNone.cameTo, atACompanyThatNamesNone.asked]).toEqual([
      undefined,
      [google.endpoints.token],
    ]);

    // The description of a company that names one, at three handed addresses: it names none there.
    const atThreeHanded = await told(apple, atApple, await appleKey.sign(appleAnswer()), SIGNING_CLIENT);
    expect([atThreeHanded.cameTo, atThreeHanded.asked]).toEqual([undefined, [apple.endpoints.token]]);

    // At four handed addresses, the fourth is asked once, after the exchange.
    const withAFourth = new PlayedCompany({
      authorization: 'https://four.test/authorize',
      token: 'https://four.test/token',
      keys: 'https://four.test/keys',
      revocation: 'https://four.test/revoke',
    });
    const itsKey = await withAFourth.publishes('four-1', 'RS256', { alg: 'RS256' });
    const atFourHanded = await told(
      withAFourth,
      new AppleSignInProvider().at(withAFourth.endpoints),
      await itsKey.sign(appleAnswer())
    );
    expect([atFourHanded.cameTo, atFourHanded.asked]).toEqual([
      undefined,
      [withAFourth.endpoints.token, withAFourth.endpoints.revocation],
    ]);
  });
});

/**
 * The joining rules, with no database: the decision is handed what its caller reads (the account
 * the company's id for the person already reaches, the account that holds the shared email, and
 * what the company's answer proved), and each row reads what it decides.
 */
describe('signing in with a company: which account the sign-in reaches', () => {
  const account = (fields: Record<string, unknown>): User =>
    ({ email: 'nora@field.example', emailVerified: true, ...fields }) as unknown as User;
  const decided = (proven: Record<string, unknown>, accounts: { tied?: User; holder?: User }) =>
    new AccountLinking().decide(
      {
        personKey: 'a-person-at-the-company',
        email: 'nora@field.example',
        emailProven: true,
        ...proven,
      } as ProvenIdentity,
      accounts
    );

  it('each joining rule gives its outcome: a tie wins over any email; no email; an email that is not proven; no account; an account that has not confirmed its email; a confirmed account', () => {
    const tied = account({ id: 'the-tied-account', email: 'another@field.example', emailVerified: false });
    const confirmed = account({ id: 'the-confirmed-account' });
    const notConfirmed = account({ id: 'an-account-not-confirmed', emailVerified: false });

    // A tie wins over any email: the id reaches its account whatever the company shares now, and nothing is tied again.
    for (const shared of [{}, { emailProven: false }, { email: undefined, emailProven: false }]) {
      for (const holder of [undefined, confirmed, notConfirmed]) {
        expect(decided(shared, { tied, holder })).toEqual({ reached: tied, tie: false });
      }
    }

    // With no tie the shared email decides, in this order: none shared; not proven; held by no account.
    expect(decided({ email: undefined, emailProven: false }, {})).toEqual({ ending: 'no-email' });
    expect(decided({ email: undefined }, { holder: confirmed })).toEqual({ ending: 'no-email' });
    expect(decided({ email: '' }, { holder: confirmed })).toEqual({ ending: 'no-email' });
    expect(decided({ emailProven: false }, {})).toEqual({ ending: 'email-not-proven' });
    expect(decided({ emailProven: false }, { holder: confirmed })).toEqual({ ending: 'email-not-proven' });
    expect(decided({ emailProven: 'true' }, { holder: confirmed })).toEqual({ ending: 'email-not-proven' });
    expect(decided({}, {})).toEqual({ ending: 'no-account' });

    // The account that holds a proven email is joined only once it has confirmed that email: its
    // own emailVerified, and only the value true. Whether it was ever asked to confirm says nothing.
    for (const emailVerified of [false, null, undefined, 'true', 1]) {
      expect(decided({}, { holder: account({ id: 'an-account', emailVerified }) })).toEqual({ ending: 'not-joined' });
    }
    for (const emailConfirmationAsked of [null, false, true]) {
      expect(
        decided({}, { holder: account({ id: 'an-account', emailVerified: false, emailConfirmationAsked }) })
      ).toEqual({ ending: 'not-joined' });
    }

    // A confirmed account is reached, and is to be tied.
    expect(decided({}, { holder: confirmed })).toEqual({ reached: confirmed, tie: true });
    expect(decided({}, { holder: account({ id: 'asked-and-confirmed', emailConfirmationAsked: true }) })).toEqual({
      reached: account({ id: 'asked-and-confirmed', emailConfirmationAsked: true }),
      tie: true,
    });
  });
});
