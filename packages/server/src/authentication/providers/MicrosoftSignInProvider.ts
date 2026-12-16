import { SignedAnswerClaims, SigningKeyEntry, SignInProvider, SignInProviderEndpoints } from './SignInProvider';

/**
 * Microsoft, described, for personal accounts and for work or school accounts together (its
 * `common` addresses). Every fact here is from Microsoft's own pages as they stood on 2026-12-13:
 * - its three addresses, the pattern of its issuer and that it signs with RS256, from its discovery
 *   document (https://login.microsoftonline.com/common/v2.0/.well-known/openid-configuration);
 * - that it posts its answer to a try as a form when asked to, and the word of a person who
 *   declined (https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow);
 * - that `prompt=select_account`, which its address carries as a description's does unless it says
 *   otherwise, has Microsoft show its account selection in place of signing the one signed-in
 *   account straight in
 *   (https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow);
 * - how an answer of any tenant is held to its issuer, and a key to the issuer its keys document
 *   names for it (https://learn.microsoft.com/en-us/entra/identity-platform/access-tokens);
 * - that `sub` is a lasting id for a person at one application, read within its tenant, that
 *   `tid` is the tenant's id, and which tenant is the one of every personal account
 *   (https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference);
 * - `xms_edov`, its own word on an email, and `acct`, which says whether the person is a member
 *   of the tenant (0) or a guest in it (1)
 *   (https://learn.microsoft.com/en-us/entra/identity-platform/optional-claims-reference).
 *
 * And, from its page as it stood on 2026-12-16:
 * - that `prompt=login` has Microsoft ask the person to enter their credentials on that request,
 *   whatever session they hold there
 *   (https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow).
 */
export class MicrosoftSignInProvider extends SignInProvider {
  private static readonly ENDPOINTS: SignInProviderEndpoints = {
    authorization: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    keys: 'https://login.microsoftonline.com/common/discovery/v2.0/keys',
  };
  /** Where a tenant's id stands in an issuer that is written for every tenant. */
  private static readonly TENANT_PLACE = '{tenantid}';
  /** Microsoft's issuer, one value for each tenant: the tenant's id stands in its place. */
  private static readonly ISSUER = `https://login.microsoftonline.com/${MicrosoftSignInProvider.TENANT_PLACE}/v2.0`;
  /** A tenant's id as Microsoft writes one. */
  private static readonly TENANT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  /** The tenant of every personal account. */
  private static readonly PERSONAL_ACCOUNTS_TENANT = '9188040d-6c67-4c5b-b112-36a304b66dad';
  /** A subject is at most 255 characters. */
  private static readonly SUB_MAX_LENGTH = 255;

  readonly key = 'microsoft';
  readonly answerForm = 'form_post';
  readonly cancelWord = 'access_denied';
  /** A try that is to confirm an act asks Microsoft for a fresh sign-in: the person signs in on Microsoft's own page. */
  readonly confirmingAsk = 'login';

  constructor(endpoints: SignInProviderEndpoints = MicrosoftSignInProvider.ENDPOINTS) {
    super(endpoints);
  }

  at(endpoints: SignInProviderEndpoints): SignInProvider {
    return new MicrosoftSignInProvider(endpoints);
  }

  /** The one issuer of the answer's own tenant; none when the answer's tenant is not a tenant's id. */
  issuers(claims: SignedAnswerClaims): string[] | undefined {
    const tenant = MicrosoftSignInProvider.tenantOf(claims);
    return tenant ? [MicrosoftSignInProvider.formed(MicrosoftSignInProvider.ISSUER, tenant)] : undefined;
  }

  isIssuer(named: string): boolean {
    const [before, after] = MicrosoftSignInProvider.ISSUER.split(MicrosoftSignInProvider.TENANT_PLACE);
    return (
      named.startsWith(before) &&
      named.endsWith(after) &&
      MicrosoftSignInProvider.TENANT_ID.test(named.slice(before.length, named.length - after.length))
    );
  }

  /**
   * Microsoft's keys document names, for each key, the issuer it signs for. A key named for one
   * issuer signs for that issuer alone; a key named for every tenant signs for the answer's own
   * tenant, its id put in the tenant's place. A key the document names no issuer for signs for none.
   */
  keySignsFor(entry: SigningKeyEntry | undefined, claims: SignedAnswerClaims): boolean {
    const named = entry?.issuer;
    const tenant = MicrosoftSignInProvider.tenantOf(claims);
    return (
      typeof named === 'string' && tenant !== undefined && MicrosoftSignInProvider.formed(named, tenant) === claims.iss
    );
  }

  /**
   * Microsoft's `sub` is read within its tenant: one `sub` under two tenants is two people. So a
   * person's key is the tenant's id with the `sub`.
   */
  protected personKey(claims: SignedAnswerClaims): string | undefined {
    const tenant = MicrosoftSignInProvider.tenantOf(claims);
    const sub = SignInProvider.text(claims.sub, MicrosoftSignInProvider.SUB_MAX_LENGTH);
    return tenant && sub ? `${tenant}:${sub}` : undefined;
  }

  /**
   * Microsoft proves an email only where three things hold together: its own value, `xms_edov`,
   * says yes; the answer says the person is a member of its tenant, by `acct`; and the answer's
   * tenant is not the one of personal accounts. An answer that carries no `acct` proves no email.
   * Microsoft's pages say the email of an answer is never to be trusted by itself.
   */
  protected provesEmail(claims: SignedAnswerClaims): boolean {
    const tenant = MicrosoftSignInProvider.tenantOf(claims);
    return (
      SignInProvider.saysTrue(claims.xms_edov) &&
      MicrosoftSignInProvider.saysMember(claims.acct) &&
      tenant !== undefined &&
      tenant !== MicrosoftSignInProvider.PERSONAL_ACCOUNTS_TENANT
    );
  }

  /** The answer's tenant, when it is a tenant's id. */
  private static tenantOf(claims: SignedAnswerClaims): string | undefined {
    const { tid } = claims;
    return typeof tid === 'string' && MicrosoftSignInProvider.TENANT_ID.test(tid) ? tid : undefined;
  }

  /** Whether Microsoft said the person is a member of the tenant: the value 0, or the exact text `0`. */
  private static saysMember(acct: unknown): boolean {
    return acct === 0 || acct === '0';
  }

  /** An issuer written for every tenant, with `tenant` in the tenant's place; one written for a single issuer, as it is. */
  private static formed(issuer: string, tenant: string): string {
    return issuer.split(MicrosoftSignInProvider.TENANT_PLACE).join(tenant);
  }
}
