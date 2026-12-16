/**
 * The companies a person can sign in with, each by the key the library knows it by: a closed list,
 * in the order their buttons stand on a page. The words on a company's button are a page's own, and
 * a server reads the keys and never those words.
 */
export const SIGN_IN_PROVIDER_KEYS = ['apple', 'google', 'microsoft'] as const;
export type SignInProviderKey = (typeof SIGN_IN_PROVIDER_KEYS)[number];

/**
 * A company's name as a sentence says it, by the company's key: what a page's line and a mail name
 * the company by. One home, read by both.
 */
export const SIGN_IN_PROVIDER_NAMES: Readonly<Record<SignInProviderKey, string>> = {
  apple: 'Apple',
  google: 'Google',
  microsoft: 'Microsoft',
};
