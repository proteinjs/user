import { ProvenIdentity, SignedAnswerClaims, SigningKeyEntry, SignInProvider } from './SignInProvider';

/** This site's client at a company: its id there, and the secret the company gave it. */
export type SignInClient = { id: string; secret: string };

/** What a try came back from a company with, and what the try kept for its return. */
export type ReturnedTry = {
  /** The code the company answered the try with. */
  code: string;
  /** The try's code verifier. */
  codeVerifier: string;
  /** The try's nonce, which the company's signed answer must repeat. */
  nonce: string;
  /** The one return address, as the company's address for the try named it. */
  returnAddress: string;
};

/** Why a company's answer was refused: one entry of the importer's own closed list. */
export type SignedAnswerRefusal = (typeof IdTokenVerifier.REFUSALS)[keyof typeof IdTokenVerifier.REFUSALS];

export type SignedAnswerVerdict =
  | { verified: true; proven: ProvenIdentity }
  | { verified: false; reason: SignedAnswerRefusal };

type TokenLibrary = typeof import('jose');
type RemoteKeys = ReturnType<TokenLibrary['createRemoteJWKSet']>;

/**
 * The ONE importer of `jose`, and the one home of the exchange: a code a try came back with goes
 * to the company's token address with what the try kept, and the signed answer that comes back
 * is checked against the company's description (`SignInProvider`) alone. What it answers is what
 * the company proved of a person, or that the answer was refused.
 *
 * The library is imported INSIDE the method that uses it: it is published as an ES module only,
 * this package is loaded by processes and suites that never sign in with a company, and none of
 * them should load it.
 *
 * The check asks, every time, whatever the answer says of itself:
 * - who signed it: one of the company's published keys, fetched and renewed by the library's own
 *   remote key set at its defaults, with RS256 and nothing else;
 * - who issued it: one of the issuers the description gives for the answer, and where the
 *   company's keys document names the issuer a key signs for, that key's own;
 * - who it is for: this site's one client id at the company and no other audience, and the same
 *   id where the answer names an authorized party;
 * - its time, read by the library with sixty seconds for a clock that is off; an answer with no
 *   expiry is refused;
 * - its nonce: the try's own.
 * The library is asked for everything it has an option for. Written here is only what it has
 * none for: the single audience, the nonce, and the issuer of the key.
 *
 * The exchange is one POST with a limit of ten seconds that follows no redirect. From what comes
 * back only the signed answer is read: any other token there is never held, written or used.
 * Every address called is https, or stands on a loopback host.
 *
 * It raises one thing: a token library that cannot be loaded. That is a fault of the deployment
 * and not of an answer, so it is not answered as a refusal. Everything else is a verdict, and a
 * refusal carries a reason from the closed list below: nothing of the answer, of the company's
 * words or of what the library raised about an answer reaches a caller or a log line from here.
 */
export class IdTokenVerifier {
  static readonly REFUSALS = {
    address: 'an address of the company may not be called',
    exchange: 'the exchange was refused',
    unreachable: 'the exchange could not be completed',
    noAnswer: 'the exchange handed back no signed answer',
    signature: 'the answer is not signed by the company',
    keyIssuer: 'the answer is signed by a key of another issuer',
    issuer: 'the answer names another issuer',
    audience: 'the answer is for another site',
    time: 'the answer is outside its time',
    nonce: 'the answer is for another try',
    person: 'the answer names no person',
    keys: 'the keys of the company could not be read',
    unreadable: 'the answer could not be read',
  } as const;

  /** The limit of the exchange, whole. */
  private static readonly EXCHANGE_LIMIT_MS = 10_000;
  /** How far a clock may be off when an answer's time is read. */
  private static readonly CLOCK_TOLERANCE_SECONDS = 60;
  private static readonly LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
  /** The library's remote key set for each keys address, kept for the life of the process: its cache is the keys' cache. */
  private static readonly KEY_SETS = new Map<string, RemoteKeys>();

  /**
   * Exchange the code a try came back with for the company's signed answer, and check the answer.
   * `provider` is the description of the company the try was begun with, and `client` this site's
   * client there.
   */
  async exchange(provider: SignInProvider, client: SignInClient, returned: ReturnedTry): Promise<SignedAnswerVerdict> {
    const tokenAddress = IdTokenVerifier.callable(provider.endpoints.token);
    const keysAddress = IdTokenVerifier.callable(provider.endpoints.keys);
    if (!tokenAddress || !keysAddress) {
      return IdTokenVerifier.refused(IdTokenVerifier.REFUSALS.address);
    }

    const exchanged = await this.signedAnswer(tokenAddress, client, returned);
    if ('reason' in exchanged) {
      return IdTokenVerifier.refused(exchanged.reason);
    }

    return await this.check(provider, keysAddress, client.id, exchanged.signedAnswer, returned.nonce);
  }

  /** The one POST of the exchange. Only the signed answer is read from what comes back. */
  private async signedAnswer(
    tokenAddress: URL,
    client: SignInClient,
    returned: ReturnedTry
  ): Promise<{ signedAnswer: string } | { reason: SignedAnswerRefusal }> {
    const limit = new AbortController();
    const timer = setTimeout(() => limit.abort(), IdTokenVerifier.EXCHANGE_LIMIT_MS);
    try {
      const response = await fetch(tokenAddress.href, {
        method: 'POST',
        redirect: 'manual',
        signal: limit.signal,
        headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: returned.code,
          code_verifier: returned.codeVerifier,
          redirect_uri: returned.returnAddress,
          client_id: client.id,
          client_secret: client.secret,
        }).toString(),
      });
      if (response.status !== 200) {
        return { reason: IdTokenVerifier.REFUSALS.exchange };
      }

      const signedAnswer = ((await response.json()) as { id_token?: unknown } | null)?.id_token;
      return typeof signedAnswer === 'string' ? { signedAnswer } : { reason: IdTokenVerifier.REFUSALS.noAnswer };
    } catch {
      return { reason: IdTokenVerifier.REFUSALS.unreachable };
    } finally {
      clearTimeout(timer);
      limit.abort();
    }
  }

  /** The check of a signed answer against the company's description. */
  private async check(
    provider: SignInProvider,
    keysAddress: URL,
    clientId: string,
    signedAnswer: string,
    nonce: string
  ): Promise<SignedAnswerVerdict> {
    // The one thing raised: where the library cannot be loaded, no answer can be judged at all.
    const jose = await import('jose');
    let claims: SignedAnswerClaims;
    let key: SigningKeyEntry | undefined;
    try {
      const issuers = provider.issuers(jose.decodeJwt(signedAnswer));
      if (!issuers) {
        return IdTokenVerifier.refused(IdTokenVerifier.REFUSALS.issuer);
      }

      const keys = IdTokenVerifier.keysAt(jose, keysAddress);
      const { payload, protectedHeader } = await jose.jwtVerify(signedAnswer, keys, {
        algorithms: ['RS256'],
        issuer: issuers,
        audience: clientId,
        clockTolerance: IdTokenVerifier.CLOCK_TOLERANCE_SECONDS,
        requiredClaims: ['exp'],
      });
      claims = payload;
      key = IdTokenVerifier.entryOf(keys, protectedHeader.kid);
    } catch (error) {
      return IdTokenVerifier.refused(IdTokenVerifier.refusalOf(error));
    }

    if (!provider.keySignsFor(key, claims)) {
      return IdTokenVerifier.refused(IdTokenVerifier.REFUSALS.keyIssuer);
    }
    if (!IdTokenVerifier.isForThisSiteAlone(claims, clientId)) {
      return IdTokenVerifier.refused(IdTokenVerifier.REFUSALS.audience);
    }
    if (nonce.length === 0 || claims.nonce !== nonce) {
      return IdTokenVerifier.refused(IdTokenVerifier.REFUSALS.nonce);
    }

    const proven = provider.proves(claims);
    return proven ? { verified: true, proven } : IdTokenVerifier.refused(IdTokenVerifier.REFUSALS.person);
  }

  private static refused(reason: SignedAnswerRefusal): SignedAnswerVerdict {
    return { verified: false, reason };
  }

  /** An address this class may call: https, or http on a loopback host. Undefined for any other. */
  private static callable(address: string): URL | undefined {
    let url: URL;
    try {
      url = new URL(address);
    } catch {
      return undefined;
    }

    const loopback = IdTokenVerifier.LOOPBACK_HOSTS.includes(url.hostname);
    return url.protocol === 'https:' || (url.protocol === 'http:' && loopback) ? url : undefined;
  }

  /** The library's remote key set for a keys address, at the library's own defaults: one for each address. */
  private static keysAt(jose: TokenLibrary, address: URL): RemoteKeys {
    let keys = IdTokenVerifier.KEY_SETS.get(address.href);
    if (!keys) {
      keys = jose.createRemoteJWKSet(address);
      IdTokenVerifier.KEY_SETS.set(address.href, keys);
    }
    return keys;
  }

  /** The one entry of the keys document that carries the id of the key that signed; undefined when there is not exactly one. */
  private static entryOf(keys: RemoteKeys, keyId: unknown): SigningKeyEntry | undefined {
    if (typeof keyId !== 'string') {
      return undefined;
    }

    const entries = (keys.jwks()?.keys ?? []).filter((entry) => entry.kid === keyId);
    return entries.length === 1 ? (entries[0] as SigningKeyEntry) : undefined;
  }

  /**
   * What the library has no option for, of who an answer is for. The library holds the answer's
   * audience to this site's client; this holds that the answer names no second audience, and
   * that its authorized party, where it names one, is the same client.
   */
  private static isForThisSiteAlone(claims: SignedAnswerClaims, clientId: string): boolean {
    const { aud, azp } = claims;
    return (!Array.isArray(aud) || aud.length === 1) && (azp === undefined || azp === clientId);
  }

  /** What a refusal by the library was about, by the library's own code for it. Nothing else of what it raised is read. */
  private static refusalOf(error: unknown): SignedAnswerRefusal {
    const { code, claim } = (error ?? {}) as { code?: unknown; claim?: unknown };
    switch (code) {
      case 'ERR_JWT_EXPIRED':
        return IdTokenVerifier.REFUSALS.time;
      case 'ERR_JWT_CLAIM_VALIDATION_FAILED':
        if (claim === 'iss') {
          return IdTokenVerifier.REFUSALS.issuer;
        }
        if (claim === 'aud') {
          return IdTokenVerifier.REFUSALS.audience;
        }
        return claim === 'exp' || claim === 'nbf' || claim === 'iat'
          ? IdTokenVerifier.REFUSALS.time
          : IdTokenVerifier.REFUSALS.unreadable;
      case 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED':
      case 'ERR_JWKS_NO_MATCHING_KEY':
      case 'ERR_JWKS_MULTIPLE_MATCHING_KEYS':
      case 'ERR_JOSE_ALG_NOT_ALLOWED':
        return IdTokenVerifier.REFUSALS.signature;
      case 'ERR_JWKS_TIMEOUT':
      case 'ERR_JWKS_INVALID':
      case 'ERR_JOSE_GENERIC':
        return IdTokenVerifier.REFUSALS.keys;
      default:
        return IdTokenVerifier.REFUSALS.unreadable;
    }
  }
}
