import { createHash, generateKeyPairSync, KeyObject, randomBytes } from 'crypto';
import { exportJWK, generateKeyPair, jwtVerify, SignJWT } from 'jose';
import { SignInProviderKey } from '@proteinjs/user';
import { SignInProviderClient } from '../src/authentication/EnabledSignInMethods';

type Claims = Record<string, unknown>;

/** What a played company holds for a code it sent a browser back with: the signed answer, and what the try asked. */
type IssuedCode = { signedAnswer: string; challenge: string | null; returnAddress: string | null };

/**
 * A company a person signs in with, played by a suite for the routes of such a sign-in. It stands
 * at addresses of the suite's own on this machine, the only kind a product may hand the library
 * for a company, so the library's own description of the company runs at them with every rule
 * kept. It signs its answers with a key the suite makes, publishes the public half at its keys
 * address, and exchanges a code for the signed answer at its token address as a company does: once,
 * for this site's client and its secret, for the return address the try named, and only where the
 * code verifier it is handed is the one the try's address carried the challenge of; where the
 * address carried no challenge, only where it is handed no verifier. Every `fetch` of the suite is
 * answered here while companies are played (`play`): no case opens a socket.
 *
 * APPLE IS PLAYED AS APPLE STANDS: this site's client there holds a signing key and no fixed
 * secret, made in the suite's own run, and its token address takes a secret only where it is a
 * token signed with that key, for Apple's own audience, by this site's signer for this site's client.
 * It alone has a fourth address, where it takes its tokens back: it takes one only from this
 * site's client with such a secret, keeps what it was asked, and answers 200 with no body unless a
 * case has it answer otherwise (`takesTokensBackAs`).
 *
 * Each exchange hands back, beside the signed answer, an access token and a refresh token of its
 * own, so a case reads which token reached the company afterwards.
 */
export class PlayedSignInCompany {
  /** This site's own address, as the product declares it. */
  static readonly SITE = 'https://site.test';
  /** A tenant of work accounts, for a company whose answers name one. */
  static readonly WORK_TENANT = 'aaaabbbb-0000-4ccc-8111-dddd2222eeee';
  /** The page a sign-in that confirms an act returns to, as the product names it. */
  static readonly ACT_PAGE = '/account';
  /** The audience a secret signed for Apple names. */
  private static readonly APPLE = 'https://appleid.apple.com';
  /**
   * What the product says of an app of its own, while a case has it say anything: that its pages
   * also run inside one, and the app's scheme where the case has it hand one. It is what `on`
   * hands, as it stands when the answer is asked.
   */
  static appReturn?: { scheme?: unknown };

  private static playing: PlayedSignInCompany[] = [];
  private static fetching?: jest.SpyInstance;

  /** This site's client at the company, as a product hands it. */
  readonly client: SignInProviderClient;
  /** The company's three addresses, on this machine, and for Apple its fourth. */
  readonly addresses: { authorization: string; token: string; keys: string; revocation?: string };
  /** What the company's token address was asked, in order: the form of each exchange. */
  readonly exchanges: Record<string, string>[] = [];
  /** What each exchange that was taken handed back beside the signed answer, in order. */
  readonly handedBack: { accessToken: string; refreshToken: string }[] = [];
  /** What the address where the company takes its tokens back was asked, in order: the form of each call. */
  readonly takeBacks: Record<string, string>[] = [];
  /** Whether the product says a sign-in with this company may confirm the deletion of an account here: what `on` hands. */
  confirmsDeletion = false;
  /**
   * What the product hands for a sheet of the device's own at this company, while a case has it
   * hand any: the ids the sheet's signed answer may be for, and the parties it may name. It is what
   * `on` hands, as it stands when the answer is asked.
   */
  sheet?: { audiences: unknown; parties?: unknown };
  private takesBack: () => Promise<Response> = PlayedSignInCompany.takenBack;
  private readonly issued = new Map<string, IssuedCode>();
  /** The public half of the key this site's client signs its secret with, for a company that takes a signed one. */
  private readonly secretsPublicHalf?: KeyObject;
  private published: Record<string, unknown> = {};
  private sign: (claims: Claims) => Promise<string> = async () => {
    throw new Error('the company is not played yet');
  };

  constructor(readonly provider: SignInProviderKey) {
    const clientId = `this-site-at-${provider}`;
    if (provider === 'apple') {
      const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
      this.secretsPublicHalf = publicKey;
      this.client = {
        clientId,
        signingKey: {
          keyId: 'the-suites-key-id',
          signerId: 'the-suites-signer-id',
          key: privateKey.export({ type: 'pkcs8', format: 'pem' }) as string,
        },
      };
    } else {
      this.client = { clientId, clientSecret: `the-suite's-secret-at-${provider}` };
    }
    this.addresses = {
      authorization: `http://127.0.0.1:1/${provider}/authorize`,
      token: `http://127.0.0.1:1/${provider}/token`,
      keys: `http://127.0.0.1:1/${provider}/keys`,
      ...(provider === 'apple' ? { revocation: `http://127.0.0.1:1/${provider}/revoke` } : {}),
    };
  }

  /** From here on every `fetch` of the suite is answered by the company the address belongs to, or by nobody. */
  static async play(...companies: PlayedSignInCompany[]): Promise<void> {
    for (const company of companies) {
      await company.makeKey();
    }
    PlayedSignInCompany.playing = companies;
    PlayedSignInCompany.fetching = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(async (input, init) => await PlayedSignInCompany.answer(String(input), init ?? {}));
  }

  /** The suite's `fetch` is the platform's own again. */
  static stop(): void {
    PlayedSignInCompany.fetching?.mockRestore();
    PlayedSignInCompany.fetching = undefined;
    PlayedSignInCompany.playing = [];
  }

  /**
   * A product's registered answer that has `companies` on, each with this site's client there and
   * the played addresses. It names the page a sign-in that confirms an act returns to, and says of
   * each company, as it stands when the answer is asked, whether it confirms a deletion here.
   */
  static on(...companies: PlayedSignInCompany[]) {
    return {
      passkeysForEveryone: async () => false,
      providers: async () => {
        const providers: Partial<
          Record<
            SignInProviderKey,
            {
              client: object;
              addresses: object;
              confirmsDeletion: boolean;
              sheetAudiences?: unknown;
              sheetParties?: unknown;
            }
          >
        > = {};
        for (const company of companies) {
          providers[company.provider] = {
            client: company.client,
            addresses: company.addresses,
            confirmsDeletion: company.confirmsDeletion,
            ...(company.sheet ? { sheetAudiences: company.sheet.audiences } : {}),
            ...(company.sheet && 'parties' in company.sheet ? { sheetParties: company.sheet.parties } : {}),
          };
        }
        return {
          siteAddress: PlayedSignInCompany.SITE,
          providers,
          actReturnPage: PlayedSignInCompany.ACT_PAGE,
          ...(PlayedSignInCompany.appReturn ? { appReturn: PlayedSignInCompany.appReturn } : {}),
        };
      },
    };
  }

  /**
   * How the address where the company takes its tokens back answers from now on; with nothing
   * handed, as the company itself does: 200 with no body.
   */
  takesTokensBackAs(answers: () => Promise<Response> = PlayedSignInCompany.takenBack): void {
    this.takesBack = answers;
  }

  /**
   * What the company says of a person in its signed answer: its id for them (`sub`), and an email
   * address where one is named. `proven` has the company stand behind that address by its own rule
   * (an organization it hosts; a member of a work tenant with the company's own word on the
   * address; the company's word that it verified the address); without it the address is shared
   * and not proven.
   */
  person(sub: string, shares: { email?: string; proven?: boolean } = {}): Claims {
    const { email, proven } = shares;
    if (!email) {
      return { sub };
    }
    if (this.provider === 'google') {
      return proven
        ? { sub, email, email_verified: true, hd: email.split('@')[1].toLowerCase() }
        : { sub, email, email_verified: true };
    }
    if (this.provider === 'apple') {
      return proven ? { sub, email, email_verified: true } : { sub, email, email_verified: false };
    }
    return proven ? { sub, email, xms_edov: true, acct: 0 } : { sub, email };
  }

  /** The company's id for a person as the library forms it for this company, from the `sub` an answer names. */
  subjectOf(sub: string): string {
    return this.provider === 'microsoft' ? `${PlayedSignInCompany.WORK_TENANT}:${sub}` : sub;
  }

  /**
   * The company's answer to the try `address` began (the address a start answered): it signs what
   * it says of the person for that try and this site's client, and resolves to what it sends the
   * browser back with: the value it carried, and a code its token address exchanges once for the
   * signed answer.
   */
  async sendsBack(address: string, person: Claims): Promise<{ state: string; code: string }> {
    const asked = new URL(address).searchParams;
    const now = Math.floor(Date.now() / 1000);
    const tenant = PlayedSignInCompany.WORK_TENANT;
    const signedAnswer = await this.sign({
      iss: this.issuer(),
      aud: asked.get('client_id'),
      iat: now,
      exp: now + 300,
      nonce: asked.get('nonce'),
      ...(this.provider === 'microsoft' ? { tid: tenant } : {}),
      ...person,
    });
    const code = randomBytes(24).toString('hex');
    this.issued.set(code, {
      signedAnswer,
      challenge: asked.get('code_challenge'),
      returnAddress: asked.get('redirect_uri'),
    });
    return { state: asked.get('state') ?? '', code };
  }

  /**
   * The signed answer a sheet of the device's own hands on for this company, as the company signs
   * one: what it says of the person, for `audience`, repeating `nonce`, the value the sheet was
   * asked with. `says` is what the answer says in place of any of that, or beside it. No code is
   * issued for it: the answer of a sheet is handed on, and exchanged for nothing.
   */
  async sheetAnswers(audience: string, nonce: string, person: Claims, says: Claims = {}): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return await this.sign({
      iss: this.issuer(),
      aud: audience,
      iat: now,
      exp: now + 300,
      nonce,
      ...(this.provider === 'microsoft' ? { tid: PlayedSignInCompany.WORK_TENANT } : {}),
      ...person,
      ...says,
    });
  }

  /** The issuer this company's signed answers name. */
  private issuer(): string {
    const issuers: Record<SignInProviderKey, string> = {
      apple: PlayedSignInCompany.APPLE,
      google: 'https://accounts.google.com',
      microsoft: `https://login.microsoftonline.com/${PlayedSignInCompany.WORK_TENANT}/v2.0`,
    };
    return issuers[this.provider];
  }

  private async makeKey(): Promise<void> {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const id = `${this.provider}-played-1`;
    this.published = {
      ...(await exportJWK(publicKey)),
      kid: id,
      use: 'sig',
      alg: 'RS256',
      ...(this.provider === 'microsoft' ? { issuer: 'https://login.microsoftonline.com/{tenantid}/v2.0' } : {}),
    };
    this.sign = async (claims) =>
      await new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: id }).sign(privateKey);
  }

  private static async answer(address: string, init: RequestInit): Promise<Response> {
    const company = PlayedSignInCompany.playing.find((played) => Object.values(played.addresses).includes(address));
    if (!company) {
      throw new TypeError('fetch failed');
    }

    if (address === company.addresses.keys) {
      return new Response(JSON.stringify({ keys: [company.published] }), { status: 200 });
    }

    return address === company.addresses.revocation ? await company.takeBack(init) : await company.exchange(init);
  }

  /** What the company itself answers where it takes its tokens back: 200 with no body. */
  private static async takenBack(): Promise<Response> {
    return new Response(null, { status: 200 });
  }

  /**
   * The address where the company takes its tokens back: it keeps what it was asked, and answers
   * only this site's client with what that client proves itself with, as the token address does.
   */
  private async takeBack(init: RequestInit): Promise<Response> {
    const form: Record<string, string> = {};
    new URLSearchParams(typeof init.body === 'string' ? init.body : '').forEach((value, name) => (form[name] = value));
    this.takeBacks.push(form);
    return form.client_id === this.client.clientId && (await this.takesSecret(form.client_secret))
      ? await this.takesBack()
      : new Response(JSON.stringify({ error: 'invalid_client' }), { status: 400 });
  }

  /** The token address: a code is exchanged once, by this site's client, for the try it was issued to. */
  private async exchange(init: RequestInit): Promise<Response> {
    const form: Record<string, string> = {};
    new URLSearchParams(typeof init.body === 'string' ? init.body : '').forEach((value, name) => (form[name] = value));
    this.exchanges.push(form);
    const issued = this.issued.get(form.code);
    this.issued.delete(form.code);
    const challenge = createHash('sha256')
      .update(form.code_verifier ?? '')
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    const taken =
      issued !== undefined &&
      form.grant_type === 'authorization_code' &&
      form.client_id === this.client.clientId &&
      (await this.takesSecret(form.client_secret)) &&
      form.redirect_uri === issued.returnAddress &&
      // A try whose address carried no challenge is exchanged with no verifier, and with none only.
      (issued.challenge === null ? form.code_verifier === undefined : challenge === issued.challenge);
    if (!taken) {
      return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
    }

    const handed = {
      accessToken: `an-access-token-${randomBytes(12).toString('hex')}`,
      refreshToken: `a-refresh-token-${randomBytes(12).toString('hex')}`,
    };
    this.handedBack.push(handed);
    return new Response(
      JSON.stringify({
        id_token: issued.signedAnswer,
        access_token: handed.accessToken,
        refresh_token: handed.refreshToken,
      }),
      { status: 200 }
    );
  }

  /**
   * Whether `secret` is the one this site's client proves itself with here: the fixed secret the
   * suite gave the client, as it is; or, for a client that signs its secret, a token signed with
   * that client's key with ES256, by this site's signer, for this site's client and the company's
   * own audience, with the key's id in its head, that says when it was made and when it ends.
   */
  private async takesSecret(secret: string | undefined): Promise<boolean> {
    if (!('signingKey' in this.client)) {
      return secret === this.client.clientSecret;
    }
    if (secret === undefined || !this.secretsPublicHalf) {
      return false;
    }

    try {
      const { protectedHeader } = await jwtVerify(secret, this.secretsPublicHalf, {
        algorithms: ['ES256'],
        issuer: this.client.signingKey.signerId,
        subject: this.client.clientId,
        audience: PlayedSignInCompany.APPLE,
        requiredClaims: ['iat', 'exp'],
      });
      return protectedHeader.kid === this.client.signingKey.keyId;
    } catch {
      return false;
    }
  }
}
