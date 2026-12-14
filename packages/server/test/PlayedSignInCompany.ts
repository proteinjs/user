import { createHash, randomBytes } from 'crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { SignInProviderKey } from '@proteinjs/user';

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
 * code verifier it is handed is the one the try's address carried the challenge of. Every `fetch`
 * of the suite is answered here while companies are played (`play`): no case opens a socket.
 */
export class PlayedSignInCompany {
  /** This site's own address, as the product declares it. */
  static readonly SITE = 'https://site.test';
  /** A tenant of work accounts, for a company whose answers name one. */
  static readonly WORK_TENANT = 'aaaabbbb-0000-4ccc-8111-dddd2222eeee';

  private static playing: PlayedSignInCompany[] = [];
  private static fetching?: jest.SpyInstance;

  /** This site's client at the company. */
  readonly client: { clientId: string; clientSecret: string };
  /** The company's three addresses, on this machine. */
  readonly addresses: { authorization: string; token: string; keys: string };
  /** What the company's token address was asked, in order: the form of each exchange. */
  readonly exchanges: Record<string, string>[] = [];
  private readonly issued = new Map<string, IssuedCode>();
  private published: Record<string, unknown> = {};
  private sign: (claims: Claims) => Promise<string> = async () => {
    throw new Error('the company is not played yet');
  };

  constructor(readonly provider: SignInProviderKey) {
    this.client = { clientId: `this-site-at-${provider}`, clientSecret: `the-suite's-secret-at-${provider}` };
    this.addresses = {
      authorization: `http://127.0.0.1:1/${provider}/authorize`,
      token: `http://127.0.0.1:1/${provider}/token`,
      keys: `http://127.0.0.1:1/${provider}/keys`,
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

  /** A product's registered answer that has `companies` on, each with this site's client there and the played addresses. */
  static on(...companies: PlayedSignInCompany[]) {
    const providers: Partial<Record<SignInProviderKey, { client: object; addresses: object }>> = {};
    for (const company of companies) {
      providers[company.provider] = { client: company.client, addresses: company.addresses };
    }
    return {
      passkeysForEveryone: async () => false,
      providers: async () => ({ siteAddress: PlayedSignInCompany.SITE, providers }),
    };
  }

  /**
   * What the company says of a person in its signed answer: its id for them (`sub`), and an email
   * address where one is named. `proven` has the company stand behind that address by its own rule
   * (an organization it hosts; a member of a work tenant with the company's own word on the
   * address); without it the address is shared and not proven.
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
      iss:
        this.provider === 'microsoft'
          ? `https://login.microsoftonline.com/${tenant}/v2.0`
          : 'https://accounts.google.com',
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

    return address === company.addresses.keys
      ? new Response(JSON.stringify({ keys: [company.published] }), { status: 200 })
      : company.exchange(init);
  }

  /** The token address: a code is exchanged once, by this site's client, for the try it was issued to. */
  private exchange(init: RequestInit): Response {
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
      form.client_secret === this.client.clientSecret &&
      form.redirect_uri === issued.returnAddress &&
      challenge === issued.challenge;
    return taken
      ? new Response(JSON.stringify({ id_token: issued.signedAnswer, access_token: 'never-read' }), { status: 200 })
      : new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
  }
}
