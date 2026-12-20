export * from './src/AuthenticatedPageContainer';
export * from './src/pageAuth';
export * from './src/presence/UserPresenceReporter';
export * from './src/presence/installUserPresenceReporter';

// The logged-out surface's building blocks, exported so a consumer app's own public pages
// (e.g. a /request-invite page) render with the same auth look instead of forking the styling.
export * from './src/auth/AuthLayout';
export * from './src/auth/AuthTextField';
export * from './src/auth/AuthButton';
export * from './src/auth/AuthFormError';
export * from './src/auth/AuthMessagePanel';
// The form reader the pages above use at submit (uncontrolled fields; the values read from the
// form itself) — exported so a consumer page fixes the same class the same way, not by hand.
export * from './src/auth/AuthFormFields';
// The product's part in the Log in and Sign up pages (its closed state's words), registered by the product.
export * from './src/auth/AuthPageProduct';
// The reader of what the server wrote into those pages at load, exported so a product asks the one
// reader which companies a person can sign in with here, where its own part depends on that.
export { SignInPageFacts } from './src/auth/SignInPageFacts';
export type { AuthFieldErrors } from './src/auth/AuthValidation';
// What a navigation to the login page may carry (`{ message }`, the page's message seat).
export type { LoginLocationState } from './src/pages/Login';
// Where a sign-in lands (`#returnTo=<same-origin path>` on the login URL) — the parameter's name
// and the rule, exported so the page that sends a person to sign in names the parameter, never spells it.
export * from './src/auth/ReturnTo';
// A company's row and the sign-in its tap begins, exported so a product's own page for a signed-in
// person draws the same row with an act to confirm, and reads what the browser came back with.
export { SignInProviderRow } from './src/auth/SignInProviderButtons';
export * from './src/auth/ProviderSignInAttempt';
// The one part that says the device's own unlock cannot be used where a person is, with why and
// where it can behind its question mark: exported so a product's own page that meets the same
// ending of a passkey's sheet says it by the same part, in the same words.
export { DeviceUnlockNotAvailable } from './src/auth/DeviceUnlockNotAvailable';
