import { SignedAnswerClaims, SignInProvider, SignInProviderEndpoints } from './SignInProvider';

/**
 * Google, described. Every fact here is from Google's own pages as they stood on 2026-12-13:
 * - its three addresses, and that it signs with RS256 alone, from its discovery document
 *   (https://accounts.google.com/.well-known/openid-configuration);
 * - that it answers a server's sign-in in the address, the two spellings of its issuer, and that
 *   `sub` is its lasting id for a person, at most 255 characters and never used again
 *   (https://developers.google.com/identity/openid-connect/openid-connect);
 * - that `prompt=select_account`, which its address carries as a description's does unless it says
 *   otherwise, has Google ask the person to choose an account
 *   (https://developers.google.com/identity/openid-connect/openid-connect);
 * - the word of a person who declined (https://developers.google.com/identity/protocols/oauth2/web-server);
 * - when Google stands behind an email
 *   (https://developers.google.com/identity/gsi/web/guides/verify-google-id-token).
 *
 * And, from its page as it stood on 2026-12-16:
 * - that `prompt` takes the three values `none`, `consent` and `select_account`, and that
 *   `select_account` has Google prompt the person to select an account
 *   (https://developers.google.com/identity/openid-connect/openid-connect).
 */
export class GoogleSignInProvider extends SignInProvider {
  private static readonly ENDPOINTS: SignInProviderEndpoints = {
    authorization: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    keys: 'https://www.googleapis.com/oauth2/v3/certs',
  };
  /** Google's page names two spellings of its issuer, and an answer may carry either. */
  private static readonly ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
  /** Google's lasting id for a person is at most 255 characters. */
  private static readonly SUB_MAX_LENGTH = 255;
  /** A domain name is at most 253 characters. */
  private static readonly DOMAIN_MAX_LENGTH = 253;

  readonly key = 'google';
  readonly answerForm = 'query';
  readonly cancelWord = 'access_denied';
  /** A try that is to confirm an act asks Google for its account chooser: the person picks their account on Google's own page. */
  readonly confirmingAsk = 'select_account';

  constructor(endpoints: SignInProviderEndpoints = GoogleSignInProvider.ENDPOINTS) {
    super(endpoints);
  }

  at(endpoints: SignInProviderEndpoints): SignInProvider {
    return new GoogleSignInProvider(endpoints);
  }

  issuers(): string[] {
    return GoogleSignInProvider.ISSUERS;
  }

  isIssuer(named: string): boolean {
    return GoogleSignInProvider.ISSUERS.includes(named);
  }

  /** Google names a person by `sub`. */
  protected personKey(claims: SignedAnswerClaims): string | undefined {
    return SignInProvider.text(claims.sub, GoogleSignInProvider.SUB_MAX_LENGTH);
  }

  /**
   * Google stands behind an email in the two cases its own page names, and in no other: an
   * address at gmail.com, or an account of an organization Google hosts (`hd` is set). In both,
   * Google also says it verified the address. For any other address Google's word that it once
   * verified it says nothing of who holds the address now.
   */
  protected provesEmail(claims: SignedAnswerClaims, email: string): boolean {
    if (!SignInProvider.saysTrue(claims.email_verified)) {
      return false;
    }

    return (
      email.toLowerCase().endsWith('@gmail.com') ||
      SignInProvider.text(claims.hd, GoogleSignInProvider.DOMAIN_MAX_LENGTH) !== undefined
    );
  }
}
