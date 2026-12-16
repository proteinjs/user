import type { SignInProviderClient } from '../EnabledSignInMethods';
import { ProvenIdentity, SignedAnswerClaims, SigningKeyEntry, SignInProvider } from './SignInProvider';

/** What a try came back from a company with, and what the try kept for its return. */
export type ReturnedTry = {
  /** The code the company answered the try with. */
  code: string;
  /** The try's code verifier: handed to the company only where its address for the try carried the challenge. */
  codeVerifier: string;
  /** The try's nonce, which the company's signed answer must repeat. */
  nonce: string;
  /** The one return address, as the company's address for the try named it. */
  returnAddress: string;
  /**
   * Whether the company may be told, after this exchange, to take its tokens back
   * (`takeTokensBack`). Only then is the access token of the exchange read, and it is held inside
   * the instance that made the exchange and nowhere else.
   */
  mayTakeTokensBack?: boolean;
};

/**
 * Who a signed answer may be for: the ids it may be for, of which its one audience must be one,
 * and the parties it may name as the one it was issued to. With no party handed, an answer names
 * no party or the very id it is for.
 */
export type SignedAnswerFor = {
  audiences: readonly string[];
  parties?: readonly string[];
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
 * The library is imported INSIDE each method that uses it: it is published as an ES module only,
 * this package is loaded by processes and suites that never sign in with a company, and none of
 * them should load it.
 *
 * WHAT THIS SITE'S CLIENT PROVES ITSELF WITH at the exchange, and where a company is told to take
 * its tokens back, is the product's to hand, whole, in one of two kinds (`secretOf`). A client
 * that holds the secret its company gave it sends that
 * secret as it is, to every company. A client that holds a signing key has a secret minted here
 * for that ONE use, only for a company whose description names the audience of a signed secret.
 * A minted secret is a token signed with ES256 and nothing else: the key's id in its head, and in
 * its claims the signer's id as its issuer, the client's id as its subject, the company's own
 * audience, the time it was made and its end, five minutes on. The key is read as a key here, at
 * the mint, from the text the product handed. Neither the key nor a minted secret is kept, and
 * neither reaches a caller, a log line or an error's words.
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
 * A SIGNED ANSWER THAT WAS HANDED (`checkHanded`) is one this site did not fetch: the answer of a
 * sheet of the device's own, which a page hands on. Nothing is exchanged for it: no code is
 * redeemed, no secret is made or sent, and no token is held or taken back. It is checked by the
 * same check as a fetched answer, with the same algorithm, against the same description, at the
 * company's keys address. What differs is who it may be for, which the caller hands: its one
 * audience is one of the ids the product handed for such an answer, and no other; where the
 * product handed the parties such an answer may name, it names one of them, and an answer that
 * names another party, or none, is refused; where it handed none, the answer names no party or
 * the very id it is for. Its nonce is the one the sheet was asked with: an answer that carries no
 * nonce is refused.
 *
 * The exchange is one POST with a limit of ten seconds that follows no redirect. It hands the
 * company the try's code verifier only where the company's address for the try carried the
 * challenge of it. From what comes back only the signed answer is read: any other token there is
 * never held, written or used, with ONE exception. Every address called is https, or stands on a
 * loopback host.
 *
 * THE ONE EXCEPTION: A COMPANY IS TOLD TO TAKE ITS TOKENS BACK (`takeTokensBack`). Only where the
 * caller says so with the exchange (`ReturnedTry.mayTakeTokensBack`), and the answer verified, the
 * access token of that same exchange is held inside this instance, which lives for the one request
 * that made the exchange. It is posted once, with this site's client and what the client proves
 * itself with, to the address where the company's description says it takes its tokens back: one
 * POST of the exchange's own limit that follows no redirect, whose answer is read for its status
 * alone. With that post, made or not, the instance holds the token no more. The token is never
 * returned, written, logged, or put in a row or a cookie, and no refresh token is read. A company
 * whose description names no such address is called at none.
 *
 * It raises one thing: a token library that cannot be loaded. That is a fault of the deployment
 * and not of an answer, so it is not answered as a refusal. Everything else is a verdict, and a
 * refusal carries a reason from the closed list below: nothing of the answer, of the company's
 * words, of a key or of what the library raised about an answer or at a mint reaches a caller or
 * a log line from here.
 */
export class IdTokenVerifier {
  static readonly REFUSALS = {
    address: 'an address of the company may not be called',
    secret: 'the secret of this site at the company could not be made',
    exchange: 'the exchange was refused',
    unreachable: 'the exchange could not be completed',
    noAnswer: 'the exchange handed back no signed answer',
    signature: 'the answer is not signed by the company',
    keyIssuer: 'the answer is signed by a key of another issuer',
    issuer: 'the answer names another issuer',
    audience: 'the answer is for another site',
    party: 'the answer names no party that it may name',
    time: 'the answer is outside its time',
    nonce: 'the answer is for another try',
    person: 'the answer names no person',
    keys: 'the keys of the company could not be read',
    unreadable: 'the answer could not be read',
    noToken: 'the exchange handed back no token for the company to take back',
    notTakenBack: 'the company did not take its tokens back',
    takeBackUnreachable: 'the company could not be asked to take its tokens back',
  } as const;

  /** The limit of the exchange, whole, and of the one POST that tells a company to take its tokens back. */
  private static readonly EXCHANGE_LIMIT_MS = 10_000;
  /** The most characters an access token may have; a longer one is read as nothing. */
  private static readonly ACCESS_TOKEN_MAX_LENGTH = 4_096;
  /** How far a clock may be off when an answer's time is read. */
  private static readonly CLOCK_TOLERANCE_SECONDS = 60;
  /** The one algorithm a secret is minted with. */
  private static readonly MINT_ALGORITHM = 'ES256';
  /** How long a minted secret lives. */
  private static readonly MINTED_SECRET_LIFE_SECONDS = 300;
  private static readonly LOOPBACK_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
  /** The library's remote key set for each keys address, kept for the life of the process: its cache is the keys' cache. */
  private static readonly KEY_SETS = new Map<string, RemoteKeys>();

  /**
   * The access token of the exchange this instance made, held for `takeTokensBack` alone: the one
   * exception of the class comment. It leaves this field for the one POST and for nothing else.
   */
  private heldForTakeBack?: string;

  /**
   * Exchange the code a try came back with for the company's signed answer, and check the answer.
   * `provider` is the description of the company the try was begun with, and `client` this site's
   * client there, as the product handed it.
   */
  async exchange(
    provider: SignInProvider,
    client: SignInProviderClient,
    returned: ReturnedTry
  ): Promise<SignedAnswerVerdict> {
    this.heldForTakeBack = undefined;
    const tokenAddress = IdTokenVerifier.callable(provider.endpoints.token);
    const keysAddress = IdTokenVerifier.callable(provider.endpoints.keys);
    if (!tokenAddress || !keysAddress) {
      return IdTokenVerifier.refused(IdTokenVerifier.REFUSALS.address);
    }

    const secret = await this.secretOf(provider, client);
    if (secret === undefined) {
      return IdTokenVerifier.refused(IdTokenVerifier.REFUSALS.secret);
    }

    const exchanged = await this.signedAnswer(tokenAddress, provider, client.clientId, secret, returned);
    if ('reason' in exchanged) {
      return IdTokenVerifier.refused(exchanged.reason);
    }

    const verdict = await this.check(
      provider,
      keysAddress,
      { audiences: [client.clientId] },
      exchanged.signedAnswer,
      returned.nonce
    );
    if (verdict.verified) {
      this.heldForTakeBack = exchanged.accessToken;
    }
    return verdict;
  }

  /**
   * Check a signed answer that was handed to this site and not fetched by it. `provider` is the
   * description of the company the try was begun with, `mayBeFor` who the product says such an
   * answer may be for here, and `nonce` the value the answer must repeat. Nothing is exchanged,
   * no secret is made, and nothing is held for `takeTokensBack`.
   */
  async checkHanded(
    provider: SignInProvider,
    mayBeFor: SignedAnswerFor,
    signedAnswer: string,
    nonce: string
  ): Promise<SignedAnswerVerdict> {
    const keysAddress = IdTokenVerifier.callable(provider.endpoints.keys);
    if (!keysAddress) {
      return IdTokenVerifier.refused(IdTokenVerifier.REFUSALS.address);
    }

    return await this.check(provider, keysAddress, mayBeFor, signedAnswer, nonce);
  }

  /**
   * Tell the company to take back the tokens of the exchange this instance made: the one exception
   * of the class comment. `provider` and `client` are the ones the exchange was made with. Where
   * the description names an address at which the company takes its tokens back, that address is
   * posted, once, the access token the exchange was handed, with the word that says it is one,
   * this site's client and what the client proves itself with, made anew for this use.
   *
   * Resolves to nothing where the company answered 200, and where its description names no such
   * address: nothing is posted then, and nothing is amiss. Otherwise it resolves to why the
   * company was not told, an entry of the closed list. What the company answers is read for its
   * status alone. Whatever comes of it, the instance holds the token no more.
   */
  async takeTokensBack(
    provider: SignInProvider,
    client: SignInProviderClient
  ): Promise<SignedAnswerRefusal | undefined> {
    const token = this.heldForTakeBack;
    this.heldForTakeBack = undefined;
    if (provider.endpoints.revocation === undefined) {
      return undefined;
    }

    const address = IdTokenVerifier.callable(provider.endpoints.revocation);
    if (!address) {
      return IdTokenVerifier.REFUSALS.address;
    }
    if (token === undefined) {
      return IdTokenVerifier.REFUSALS.noToken;
    }

    const secret = await this.secretOf(provider, client);
    if (secret === undefined) {
      return IdTokenVerifier.REFUSALS.secret;
    }

    const form = new URLSearchParams({
      client_id: client.clientId,
      client_secret: secret,
      token,
      token_type_hint: 'access_token',
    });
    const status = await this.posted(address, form, (response) => response.status);
    if (status === undefined) {
      return IdTokenVerifier.REFUSALS.takeBackUnreachable;
    }

    return status === 200 ? undefined : IdTokenVerifier.REFUSALS.notTakenBack;
  }

  /**
   * What this site's client proves itself with at the company, for ONE use, by the kind of client
   * the product handed. A client that holds the secret its company gave it: that secret, as it
   * is, at every company. A client that holds a signing key: a secret minted here from that key,
   * only for a company whose description names the audience of a signed secret. Undefined where
   * a client holds a signing key for a company that names no such audience, where a part of the
   * key's facts is not a text, where the key cannot be read as a key, and where the library fails
   * at the signing: nothing of the key and nothing the library raised leaves this method.
   */
  private async secretOf(provider: SignInProvider, client: SignInProviderClient): Promise<string | undefined> {
    const signingKey = SignInProvider.signingKeyOf(client);
    if (signingKey === undefined) {
      return 'clientSecret' in client ? client.clientSecret : undefined;
    }

    const audience = provider.signedSecretAudience;
    if (audience === undefined) {
      return undefined;
    }

    const { keyId, signerId, key } = signingKey;
    const { clientId } = client;
    if (
      !IdTokenVerifier.isText(clientId) ||
      !IdTokenVerifier.isText(keyId) ||
      !IdTokenVerifier.isText(signerId) ||
      !IdTokenVerifier.isText(key)
    ) {
      return undefined;
    }

    // The one thing raised: where the library cannot be loaded, no secret can be made at all.
    const jose = await import('jose');
    try {
      const madeAt = Math.floor(Date.now() / 1000);
      return await new jose.SignJWT({})
        .setProtectedHeader({ alg: IdTokenVerifier.MINT_ALGORITHM, kid: keyId })
        .setIssuer(signerId)
        .setSubject(clientId)
        .setAudience(audience)
        .setIssuedAt(madeAt)
        .setExpirationTime(madeAt + IdTokenVerifier.MINTED_SECRET_LIFE_SECONDS)
        .sign(await jose.importPKCS8(key, IdTokenVerifier.MINT_ALGORITHM));
    } catch {
      return undefined;
    }
  }

  /**
   * The one POST of the exchange. The try's code verifier rides it only where the company's
   * address for the try carried its challenge. Only the signed answer is read from what comes
   * back, and beside it, only where the try says the company may be told to take its tokens back
   * (`ReturnedTry.mayTakeTokensBack`), the access token: a text of at most its own length, or nothing.
   */
  private async signedAnswer(
    tokenAddress: URL,
    provider: SignInProvider,
    clientId: string,
    secret: string,
    returned: ReturnedTry
  ): Promise<{ signedAnswer: string; accessToken?: string } | { reason: SignedAnswerRefusal }> {
    const form = new URLSearchParams({ grant_type: 'authorization_code', code: returned.code });
    if (provider.carriesCodeChallenge) {
      form.set('code_verifier', returned.codeVerifier);
    }
    form.set('redirect_uri', returned.returnAddress);
    form.set('client_id', clientId);
    form.set('client_secret', secret);

    const exchanged = await this.posted(tokenAddress, form, async (response) => {
      if (response.status !== 200) {
        return { reason: IdTokenVerifier.REFUSALS.exchange };
      }

      const answered = (await response.json()) as { id_token?: unknown; access_token?: unknown } | null;
      const signedAnswer = answered?.id_token;
      if (typeof signedAnswer !== 'string') {
        return { reason: IdTokenVerifier.REFUSALS.noAnswer };
      }

      const accessToken = returned.mayTakeTokensBack === true ? answered?.access_token : undefined;
      return typeof accessToken === 'string' &&
        accessToken.length > 0 &&
        accessToken.length <= IdTokenVerifier.ACCESS_TOKEN_MAX_LENGTH
        ? { signedAnswer, accessToken }
        : { signedAnswer };
    });
    return exchanged ?? { reason: IdTokenVerifier.REFUSALS.unreachable };
  }

  /**
   * ONE POST of a form to an address of a company, for the exchange and for the one that tells a
   * company to take its tokens back: with the limit of ten seconds, whole, and following no
   * redirect. `read` reads what the company answered, inside the same limit. Resolves to what
   * `read` made of the answer, or to undefined where no answer came inside the limit or it could
   * not be read.
   */
  private async posted<Read>(
    address: URL,
    form: URLSearchParams,
    read: (response: Response) => Read | Promise<Read>
  ): Promise<Read | undefined> {
    const limit = new AbortController();
    const timer = setTimeout(() => limit.abort(), IdTokenVerifier.EXCHANGE_LIMIT_MS);
    try {
      const response = await fetch(address.href, {
        method: 'POST',
        redirect: 'manual',
        signal: limit.signal,
        headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' },
        body: form.toString(),
      });
      return await read(response);
    } catch {
      return undefined;
    } finally {
      clearTimeout(timer);
      limit.abort();
    }
  }

  /**
   * The check of a signed answer against the company's description, for who `mayBeFor` says it
   * may be for: one check, for an answer this site fetched and for one that was handed.
   */
  private async check(
    provider: SignInProvider,
    keysAddress: URL,
    mayBeFor: SignedAnswerFor,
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
        audience: [...mayBeFor.audiences],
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
    const notFor = IdTokenVerifier.notFor(claims, mayBeFor);
    if (notFor) {
      return IdTokenVerifier.refused(notFor);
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

  /** Whether `value` is a text that is not empty. */
  private static isText(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0;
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
   * What the library has no option for, of who an answer is for: why the answer is refused, or
   * nothing where it is for who it may be for. The library holds the answer's audience to one of
   * the ids it may be for; this holds that the answer names no second audience, and the party it
   * may name. Where parties were handed, the answer names one of them: another party, or none, is
   * refused. Where none was, its authorized party, where it names one, is the very id it is for:
   * for an answer this site fetched, this site's one client.
   */
  private static notFor(claims: SignedAnswerClaims, mayBeFor: SignedAnswerFor): SignedAnswerRefusal | undefined {
    const { aud, azp } = claims;
    if (Array.isArray(aud) && aud.length !== 1) {
      return IdTokenVerifier.REFUSALS.audience;
    }

    const parties = mayBeFor.parties ?? [];
    if (parties.length > 0) {
      return typeof azp === 'string' && parties.includes(azp) ? undefined : IdTokenVerifier.REFUSALS.party;
    }

    const itsOwn = Array.isArray(aud) ? aud[0] : aud;
    return azp === undefined || azp === itsOwn ? undefined : IdTokenVerifier.REFUSALS.audience;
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
