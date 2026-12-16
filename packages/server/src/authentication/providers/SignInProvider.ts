import { createHash } from 'crypto';
import type { SignInProviderClient, SignInProviderSigningKey } from '../EnabledSignInMethods';

/**
 * The addresses a sign-in with a company runs on: three for every company, and a fourth for a
 * company that takes its tokens back.
 */
export type SignInProviderEndpoints = {
  /** Where a person's browser is sent, to prove who they are to the company. */
  authorization: string;
  /** Where the server exchanges the code a try came back with for the company's signed answer. */
  token: string;
  /** Where the company publishes the keys it signs its answers with. */
  keys: string;
  /**
   * Where the company takes its tokens back, so that it can be told that an account joined to it
   * is going. None for a company whose description names no such address: it is then called at
   * none.
   */
  revocation?: string;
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
  /**
   * The try's code verifier. Where the company's address carries a code challenge, it is the S256
   * challenge of this verifier and never the verifier.
   */
  codeVerifier: string;
  /**
   * Present, and true, only for a try that is to confirm an act of a signed-in person: the
   * company's address then carries what its description asks of such a try
   * (`SignInProvider.confirmingAsk`), in the place of the ask for its account chooser.
   */
  confirmsAnAct?: true;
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
  /**
   * The person's name, where the company sent one beside its answer
   * (`SignInProvider.nameBesideAnswer`). No signed answer says it: it proves nothing and decides
   * nothing, and is only what an account that this sign-in makes is named.
   */
  name?: string;
};

/**
 * Where a company's answer to a try carries the person's name, for a company that sends the name
 * beside its code and not inside its signed answer: the field of the answer that holds it, and
 * where each of the name's two parts stands in that field's data.
 */
export type NameBesideAnswer = {
  /** The field of the answer that carries the name. What it holds is a text that is read as data. */
  field: string;
  /** For each of the name's two parts, in the order they are said: the members of the data that lead to it. */
  parts: readonly [first: readonly string[], second: readonly string[]];
};

/**
 * A company a person can sign in with, described: where it is asked, how it answers, and how its
 * signed answer is read. A description is data and rules and makes no call. Everything two
 * companies differ in stands in their descriptions and nowhere else, so what runs a sign-in holds
 * no company's name:
 * - its key, its three addresses, the address where it takes its tokens back if it has one, and
 *   the form its answer to a try comes back in;
 * - what its address for a try asks: its scopes, whether it carries a code challenge, the ask for
 *   its account chooser, and what it asks in that ask's place of a try that is to confirm an act;
 * - whether this site's client may prove itself to it with a secret signed at each use, and for
 *   which audience;
 * - the issuer its signed answers name, and whether one of its keys may sign for that issuer;
 * - how it names a person for good, and when it proves an email is the person's own;
 * - whether the person's name may come beside its answer to a try, and where it then stands.
 *
 * A company's addresses are constants of its description, read from the company's own published
 * document on the day they were written; none is looked up while a sign-in runs. A product may
 * hand other addresses for a company (`at`), for a development provider that answers in the
 * company's place: the description at those addresses is the same company's, with every rule kept.
 * It has exactly the addresses handed: where no fourth was handed it names none, whatever the
 * company's own description names.
 */
export abstract class SignInProvider {
  /** An email address is at most 254 characters long. */
  private static readonly EMAIL_MAX_LENGTH = 254;

  /**
   * What the company is asked for. Unless its description says otherwise: that the person signed
   * in, their email and their name.
   */
  readonly scopes: readonly string[] = ['openid', 'email', 'profile'];
  /**
   * Whether the company's address for a try carries the S256 challenge of the try's code verifier.
   * It does unless the company's description says otherwise. The exchange hands the company the
   * verifier only where its address carried the challenge.
   */
  readonly carriesCodeChallenge: boolean = true;
  /**
   * The ask for the company's account chooser, as its address for a try carries it; none for a
   * company whose address carries no such ask. Unless the description says otherwise the chooser
   * is asked for: the person picks, on the company's own page, the account they come back with,
   * also when they are signed in to only one account there.
   */
  readonly accountChooserAsk: string | undefined = 'select_account';
  /**
   * For a company where this site's client may prove itself with a secret signed at each use: the
   * audience such a secret names. None for a company that takes no signed secret, which is every
   * company whose description names none.
   */
  readonly signedSecretAudience: string | undefined = undefined;
  /**
   * Where the person's name may come beside the company's answer to a try. None for a company whose
   * description names none, which is every company unless its description says otherwise: nothing
   * beside such a company's answer is read for a name.
   */
  readonly nameBesideAnswer: NameBesideAnswer | undefined = undefined;

  /** The company's key: the one word that names it in a request, a row and a log line. */
  abstract readonly key: string;
  /** The form the company's answer to a try comes back in: in the address, or as a posted form. */
  abstract readonly answerForm: 'query' | 'form_post';
  /** The word the company's answer carries when the person declined on the company's own page. */
  abstract readonly cancelWord: string;
  /**
   * What the company's address carries for a try that is to confirm an act of a signed-in person,
   * in the place of the ask for its account chooser: the ask for a fresh sign-in where the
   * company's own page names one, and otherwise the ask that has the company show a page of its
   * own, on which the person acts. None for a company whose page names neither: its address for
   * such a try then carries no ask. Every description says which it is, from the company's own
   * page.
   */
  abstract readonly confirmingAsk: string | undefined;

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
   * return address, the scopes, the carried value, the nonce, the form the answer is to come back
   * in, and, each where the description has it, the S256 challenge of the try's code verifier and
   * the ask for the company's account chooser; for a try that is to confirm an act, what the
   * description asks of such a try stands in that ask's place (`confirmingAsk`). Each is a fixed
   * part of the company's address: the description says what it carries for each of the two
   * kinds of try, and no caller chooses any of it for one try.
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
    ];
    if (this.carriesCodeChallenge) {
      asked.push(
        ['code_challenge', SignInProvider.challengeOf(attempt.codeVerifier)],
        ['code_challenge_method', 'S256']
      );
    }
    asked.push(['response_mode', this.answerForm]);
    const ask = attempt.confirmsAnAct === true ? this.confirmingAsk : this.accountChooserAsk;
    if (ask !== undefined) {
      asked.push(['prompt', ask]);
    }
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
   * Whether `client` is of a kind this company takes. Every company takes a client that holds the
   * secret the company gave it, which is sent as it is: so a development provider that answers in
   * a company's place needs no key. A client that holds a signing key is taken only by a company
   * that names the audience of a signed secret.
   */
  takes(client: SignInProviderClient): boolean {
    return SignInProvider.signingKeyOf(client) === undefined || this.signedSecretAudience !== undefined;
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

  /**
   * The signing key `client` holds, as the product handed it, or undefined for a client that holds
   * none: the ONE reader of which of its two kinds a client is. Nothing of the key is judged here.
   */
  static signingKeyOf(client: SignInProviderClient): Partial<SignInProviderSigningKey> | undefined {
    const handed: unknown = client;
    const signingKey =
      typeof handed === 'object' && handed !== null && 'signingKey' in handed ? handed.signingKey : undefined;
    return typeof signingKey === 'object' && signingKey !== null ? signingKey : undefined;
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
