import { createHash } from 'crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { User } from '@proteinjs/user';
import { AccountLinking } from '../src/authentication/providers/AccountLinking';
import { GoogleSignInProvider } from '../src/authentication/providers/GoogleSignInProvider';
import { IdTokenVerifier, SignedAnswerVerdict } from '../src/authentication/providers/IdTokenVerifier';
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
 * descriptions are the two companies' own at the suite's addresses, the suite signs every answer
 * and plays both companies (`PlayedCompany`), and the importer runs as it is. Each case reads what
 * a sign-in would be handed (what the company proved, or that it was refused and for which
 * reason) and what reached the company.
 */
describe('signing in with a company: its description and the check of its signed answer', () => {
  const CLIENT = { id: 'this-site-at-the-company', secret: 'the-secret-of-this-suite' };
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
  const atGoogle = new GoogleSignInProvider().at(google.endpoints);
  const atMicrosoft = new MicrosoftSignInProvider().at(microsoft.endpoints);

  let googleKey: SigningKey;
  let forEveryTenant: SigningKey;
  let forPersonalAccounts: SigningKey;
  let forNoIssuer: SigningKey;
  let forAnotherAlgorithm: SigningKey;
  let stranger: SigningKey;

  const now = () => Math.floor(Date.now() / 1000);
  const microsoftIssuer = (tenant: string) => `https://login.microsoftonline.com/${tenant}/v2.0`;
  const googleAnswer = (claims: Claims = {}): Claims => ({
    iss: 'https://accounts.google.com',
    aud: CLIENT.id,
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
      aud: CLIENT.id,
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

  /** The exchange as a sign-in runs it, with the company handing back `signedAnswer` for the code. */
  const exchanged = async (
    company: PlayedCompany,
    provider: SignInProvider,
    signedAnswer: string,
    returned = RETURNED
  ): Promise<SignedAnswerVerdict> => {
    company.hands({ id_token: signedAnswer });
    return await new IdTokenVerifier().exchange(provider, CLIENT, returned);
  };
  const fromGoogle = async (claims: Claims = {}) =>
    await exchanged(google, atGoogle, await googleKey.sign(googleAnswer(claims)));
  const fromMicrosoft = async (claims: Claims = {}, key = forEveryTenant) =>
    await exchanged(microsoft, atMicrosoft, await key.sign(microsoftAnswer(claims)));
  const proven = (verdict: SignedAnswerVerdict): ProvenIdentity => {
    expect(verdict.verified).toBe(true);
    return (verdict as { proven: ProvenIdentity }).proven;
  };
  const refusedFor = (reason: string) => ({ verified: false, reason });

  beforeAll(async () => {
    PlayedCompany.play();
    googleKey = await google.publishes('google-1', 'RS256', { alg: 'RS256' });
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
    expect(await fromGoogle({ aud: [CLIENT.id, 'another-site-at-the-company'] })).toEqual(
      refusedFor(REFUSALS.audience)
    );
    expect(await fromGoogle({ azp: 'another-site-at-the-company' })).toEqual(refusedFor(REFUSALS.audience));
    expect((await fromGoogle({ aud: [CLIENT.id], azp: CLIENT.id })).verified).toBe(true);

    // Outside its time: sixty seconds are allowed for a clock that is off, and no more; no expiry is no answer.
    expect((await fromGoogle({ exp: now() - 30 })).verified).toBe(true);
    expect(await fromGoogle({ exp: now() - 90 })).toEqual(refusedFor(REFUSALS.time));
    expect(await fromGoogle({ nbf: now() + 90 })).toEqual(refusedFor(REFUSALS.time));
    expect(await fromGoogle({ exp: undefined })).toEqual(refusedFor(REFUSALS.time));

    // For another try: the nonce is the try's own.
    expect(await fromGoogle({ nonce: 'the-nonce-of-another-try' })).toEqual(refusedFor(REFUSALS.nonce));
    expect(await fromGoogle({ nonce: undefined })).toEqual(refusedFor(REFUSALS.nonce));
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
      clientId: CLIENT.id,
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
      client_id: CLIENT.id,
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
          client_id: CLIENT.id,
          client_secret: CLIENT.secret,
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
