/**
 * The companies a person can sign in with, each by the key the library knows it by: a closed list,
 * in the order their buttons stand on a page. Keys alone: a company's name and the words on its
 * button are a page's own, and a server reads the keys and never the words.
 */
export const SIGN_IN_PROVIDER_KEYS = ['google', 'microsoft'] as const;
export type SignInProviderKey = (typeof SIGN_IN_PROVIDER_KEYS)[number];
