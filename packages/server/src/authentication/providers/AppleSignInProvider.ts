import {
  NameBesideAnswer,
  SignedAnswerClaims,
  SignInProvider,
  SignInProviderEndpoints,
  SignInTry,
} from './SignInProvider';

/**
 * Apple, described. Every fact here is from Apple's own pages as they stood on 2026-12-15:
 * - its three addresses, its one issuer, that it signs with RS256 alone and that it can answer a
 *   try with a posted form, from its discovery document
 *   (https://appleid.apple.com/.well-known/openid-configuration); and that each of its published
 *   keys is named for RS256, from its keys document (https://appleid.apple.com/auth/keys);
 * - the seven things its address for a try is asked, and no others: the code flow, this site's
 *   client, the return address, the scope, the form of the answer, the carried value and the
 *   nonce. The scope's values are `name` and `email`, written with the space between them
 *   percent-encoded; an answer to a try that asked for either comes back as a posted form; and a
 *   person who cancels is answered `user_cancelled_authorize`
 *   (https://developer.apple.com/documentation/signinwithapple/incorporating-sign-in-with-apple-into-other-platforms);
 * - that its token address is posted this site's client, its secret, the code, the grant's type and
 *   the return address, and no code verifier
 *   (https://developer.apple.com/documentation/signinwithapplerestapi/generate-and-validate-tokens);
 * - that this site's client proves itself there with a secret it signs, and that such a secret
 *   names `https://appleid.apple.com` as its audience
 *   (https://developer.apple.com/documentation/accountorganizationaldatasharing/creating-a-client-secret);
 * - that `sub` is its lasting id for a person, one stable text that stays the same when the person
 *   stops signing in with Apple here and later starts again, and that `email_verified` says whether
 *   Apple verified the email, as the value true or as the text `true`
 *   (https://developer.apple.com/documentation/signinwithapplejs/authorizationi/id_token);
 * - that Apple verifies the address a person shares, the person's own and a relay address alike
 *   (https://developer.apple.com/documentation/signinwithapple/receiving-a-users-identity-token);
 * - the address where it takes its tokens back, from its discovery document; that this address is
 *   posted this site's client, its secret, the token and a hint of which kind of token it is, and
 *   answers 200 with no body for a token it took back and for one that was no longer good
 *   (https://developer.apple.com/documentation/signinwithapplerestapi/revoke-tokens); and that
 *   what its token address answers holds an access token, which that address takes
 *   (https://developer.apple.com/documentation/signinwithapplerestapi/tokenresponse).
 *
 * And, from its pages as they stood on 2026-12-16:
 * - that the name it was asked for comes back beside its code, in the posted field `user`, as data
 *   whose `name` holds `firstName` and `lastName`, with the email beside `name`
 *   (https://developer.apple.com/documentation/signinwithapple/incorporating-sign-in-with-apple-into-other-platforms);
 * - that the name is no part of its signed answer, and that the name and the email are shared the
 *   first time a person signs in, and again only after the person stops signing in with Apple here
 *   and later comes back
 *   (https://developer.apple.com/documentation/signinwithapple/authenticating-users-with-sign-in-with-apple).
 */
export class AppleSignInProvider extends SignInProvider {
  private static readonly ENDPOINTS: SignInProviderEndpoints = {
    authorization: 'https://appleid.apple.com/auth/authorize',
    token: 'https://appleid.apple.com/auth/token',
    keys: 'https://appleid.apple.com/auth/keys',
    revocation: 'https://appleid.apple.com/auth/revoke',
  };
  /** Apple's one issuer, which is also the audience a secret signed for Apple names. */
  private static readonly ISSUER = 'https://appleid.apple.com';
  /** A subject is at most 255 characters. */
  private static readonly SUB_MAX_LENGTH = 255;

  readonly key = 'apple';
  readonly answerForm = 'form_post';
  readonly cancelWord = 'user_cancelled_authorize';
  /** Apple is asked for the person's name and their email, the two values its page names. */
  readonly scopes = ['name', 'email'];
  /** Apple's pages name no code challenge, so its address carries none and it is handed no verifier. */
  readonly carriesCodeChallenge = false;
  /** Apple's page names no ask for an account chooser, so its address carries none. */
  readonly accountChooserAsk = undefined;
  /** Nor does Apple's page name anything to ask of a try that is to confirm an act, so its address for one carries none. */
  readonly confirmingAsk = undefined;
  /**
   * Apple takes a secret this site's client signs, for this audience. A client that holds a fixed
   * secret sends it as it is, here as at every company: a development provider that answers in
   * Apple's place needs no key.
   */
  readonly signedSecretAudience = AppleSignInProvider.ISSUER;
  /**
   * Apple sends the name it was asked for beside its code and not inside its signed answer: in the
   * posted field `user`, whose data holds the name's two parts under `name`.
   */
  readonly nameBesideAnswer: NameBesideAnswer = {
    field: 'user',
    parts: [
      ['name', 'firstName'],
      ['name', 'lastName'],
    ],
  };

  constructor(endpoints: SignInProviderEndpoints = AppleSignInProvider.ENDPOINTS) {
    super(endpoints);
  }

  at(endpoints: SignInProviderEndpoints): SignInProvider {
    return new AppleSignInProvider(endpoints);
  }

  issuers(): string[] {
    return [AppleSignInProvider.ISSUER];
  }

  isIssuer(named: string): boolean {
    return named === AppleSignInProvider.ISSUER;
  }

  /**
   * The address as the base builds it, with every space written `%20` where the base writes `+`:
   * Apple's page writes the space between its two scopes percent-encoded. Nothing else of the
   * address changes.
   */
  authorizationAddress(attempt: SignInTry): string {
    const address = new URL(super.authorizationAddress(attempt));
    address.search = address.search.replace(/\+/g, '%20');
    return address.href;
  }

  /** Apple names a person by `sub`. */
  protected personKey(claims: SignedAnswerClaims): string | undefined {
    return SignInProvider.text(claims.sub, AppleSignInProvider.SUB_MAX_LENGTH);
  }

  /**
   * Apple proves an email where its signed answer says it verified the address, and nowhere else:
   * an answer that does not say so proves none. A relay address is judged by the same word, and
   * what the answer says of whether the address is one is not read.
   */
  protected provesEmail(claims: SignedAnswerClaims): boolean {
    return SignInProvider.saysTrue(claims.email_verified);
  }
}
