import { createHash } from 'crypto';

/** The three addresses a sign-in with a company runs on. */
export type SignInProviderEndpoints = {
  /** Where a person's browser is sent, to prove who they are to the company. */
  authorization: string;
  /** Where the server exchanges the code a try came back with for the company's signed answer. */
  token: string;
  /** Where the company publishes the keys it signs its answers with. */
  keys: string;
};

/** What a start hands a description for the company's address: this site's client there, and the try's own values. */
export type SignInTry = {
  /** This site's client id at the company. */
  clientId: string;
  /** The one address the company returns a person to. */
  returnAddress: string;
  /** The value the company carries back as it was sent. */
  carriedValue: string;
  /** The value the company's signed answer must repeat. */
  nonce: string;
  /** The try's code verifier. The address carries its S256 challenge, never the verifier. */
  codeVerifier: string;
};

/** The claims of a company's signed answer, by the names the company gives them. */
export type SignedAnswerClaims = Record<string, unknown>;

/** One key of a company's keys document, with whatever else the company says of it there. */
export type SigningKeyEntry = Record<string, unknown>;

/** What a company's signed answer proves of the person who signed in there. */
export type ProvenIdentity = {
  /** The company's lasting id for the person, as its description forms it. */
  personKey: string;
  /** The email the company shared, when it shared one. */
  email?: string;
  /** Whether the company proves that the email is the person's own, by the company's own rule. */
  emailProven: boolean;
};

/**
 * A company a person can sign in with, described: where it is asked, how it answers, and how its
 * signed answer is read. A description is data and rules and makes no call. Everything two
 * companies differ in stands in their descriptions and nowhere else, so what runs a sign-in holds
 * no company's name:
 * - its key, its three addresses, and the form its answer to a try comes back in;
 * - the issuer its signed answers name, and whether one of its keys may sign for that issuer;
 * - how it names a person for good, and when it proves an email is the person's own.
 *
 * A company's addresses are constants of its description, read from the company's own published
 * document on the day they were written; none is looked up while a sign-in runs. A product may
 * hand other addresses for a company (`at`), for a development provider that answers in the
 * company's place: the description at those addresses is the same company's, with every rule kept.
 */
export abstract class SignInProvider {
  /** An email address is at most 254 characters long. */
  private static readonly EMAIL_MAX_LENGTH = 254;

  /** What every company is asked for: that the person signed in, their email and their name. */
  readonly scopes: readonly string[] = ['openid', 'email', 'profile'];

  /** The company's key: the one word that names it in a request, a row and a log line. */
  abstract readonly key: string;
  /** The form the company's answer to a try comes back in: in the address, or as a posted form. */
  abstract readonly answerForm: 'query' | 'form_post';
  /** The word the company's answer carries when the person declined on the company's own page. */
  abstract readonly cancelWord: string;

  protected constructor(readonly endpoints: SignInProviderEndpoints) {}

  /** This company's description at the addresses a product handed. Its rules are the company's own and stay. */
  abstract at(endpoints: SignInProviderEndpoints): SignInProvider;

  /**
   * The issuers an answer with these claims may name, for the check to hold the answer to; or
   * undefined when the claims allow none. It is asked before the answer's signature is checked,
   * so it decides nothing by itself: it says which issuer the check then asks for.
   */
  abstract issuers(claims: SignedAnswerClaims): string[] | undefined;

  /** Whether `named` is an issuer of this company: for an answer that names its issuer beside its code. */
  abstract isIssuer(named: string): boolean;

  /**
   * The company's address for a try, whole: the code flow alone, this site's client, the one
   * return address, the scopes, the carried value, the nonce, the S256 challenge of the try's
   * code verifier, the form the answer is to come back in, and the ask for the company's account
   * chooser. The chooser is asked for at every try, of every company: the person picks, on the
   * company's own page, the account they come back with, also when they are signed in to only
   * one account there. It is a fixed part of the address, and no caller chooses it for one try.
   */
  authorizationAddress(attempt: SignInTry): string {
    const address = new URL(this.endpoints.authorization);
    const asked: [string, string][] = [
      ['response_type', 'code'],
      ['client_id', attempt.clientId],
      ['redirect_uri', attempt.returnAddress],
      ['scope', this.scopes.join(' ')],
      ['state', attempt.carriedValue],
      ['nonce', attempt.nonce],
      ['code_challenge', SignInProvider.challengeOf(attempt.codeVerifier)],
      ['code_challenge_method', 'S256'],
      ['response_mode', this.answerForm],
      ['prompt', 'select_account'],
    ];
    for (const [name, value] of asked) {
      address.searchParams.set(name, value);
    }
    return address.href;
  }

  /**
   * Whether the key that signed an answer may sign for the issuer the answer names, from the
   * key's own entry in the company's keys document (undefined when the document holds no one
   * entry for it). A company whose document names no issuer for a key holds no key to one.
   */
  keySignsFor(_entry: SigningKeyEntry | undefined, _claims: SignedAnswerClaims): boolean {
    return true;
  }

  /**
   * What a checked answer proves of the person: the company's lasting id for them, the email it
   * shared if it shared one, and whether the company proves that email. Undefined when the answer
   * does not name a person.
   */
  proves(claims: SignedAnswerClaims): ProvenIdentity | undefined {
    const personKey = this.personKey(claims);
    if (!personKey) {
      return undefined;
    }

    const email = SignInProvider.text(claims.email, SignInProvider.EMAIL_MAX_LENGTH);
    return email
      ? { personKey, email, emailProven: this.provesEmail(claims, email) }
      : { personKey, emailProven: false };
  }

  /** How the company names a person for good, from a checked answer; undefined when the answer names nobody. */
  protected abstract personKey(claims: SignedAnswerClaims): string | undefined;

  /** The company's own rule on a proven email: whether a checked answer proves `email` is the person's own. */
  protected abstract provesEmail(claims: SignedAnswerClaims, email: string): boolean;

  /** A claim's value when it is text of at most `maxLength` characters and not empty; undefined for anything else. */
  protected static text(value: unknown, maxLength: number): string | undefined {
    return typeof value === 'string' && value.length > 0 && value.length <= maxLength ? value : undefined;
  }

  /** Whether a company said yes: the value true, or the exact text `true`. */
  protected static saysTrue(value: unknown): boolean {
    return value === true || value === 'true';
  }

  /** The S256 challenge of a code verifier: its SHA-256, base64url-encoded without padding. */
  private static challengeOf(codeVerifier: string): string {
    return createHash('sha256')
      .update(codeVerifier)
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }
}
