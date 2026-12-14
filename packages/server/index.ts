export { createAuthentication } from './src/authentication/authenticate';
export * from './src/authentication/DbSessionStore';
// The Signup CLASS exports so consumer-app server code can drive the invite domain in-process
// (e.g. an invite-request resolution minting a real invite through sendInvite) — the same
// single owner the RPC door dispatches to, never a parallel invite-write path.
export { InviteConfig, DefaultInviteConfigFactory, Signup } from './src/services/Signup';
// The mandatory email confirmation: the registration a product asks for the rule through, and the class
// that holds the rule (whether it is asked, and whether an account is held back by it).
export {
  EmailConfirmation,
  EmailConfirmationConfig,
  DefaultEmailConfirmationConfigFactory,
} from './src/services/EmailConfirmation';
// The seam a consumer's sign-up abuse posture plugs into (the signup route consults it on the
// no-invite road), with the facts it is handed and the verdict it answers, so the registration
// compiles against them; and the throwaway-mail list the route applies before it.
export {
  DefaultSignupGuard,
  SignupGuardFacts,
  SignupGuardVerdict,
  getDefaultSignupGuard,
} from './src/services/SignupGuard';
export { DisposableEmailDomains } from './src/services/DisposableEmailDomains';
// The switch of the passkey second factor: a deployment registers its relying party (who a
// passkey is made for, and the one origin its ceremonies run on) by implementing this.
export { PasskeyRelyingParty, RelyingParty } from './src/authentication/passkeys/PasskeyRelyingParty';
// The ways of signing in a product has turned on for every account: a product registers its
// answer by implementing this, and with none registered nothing is on.
export { EnabledSignInMethods } from './src/authentication/EnabledSignInMethods';
export { AccessInvite } from './src/services/AccessInvite';
export { AccountDeletion } from './src/services/AccountDeletion';
export * from './src/emails/AccountDeletionEmailConfigs';
// The seam an app says the passkey mail through (a passkey added, removed, or all of them reset):
// its own words and frame in place of the library's default content.
export * from './src/emails/PasskeyChangedEmailConfig';
// The seam an app says the mail through that tells an account a log-in joined a sign-in at a
// company to it: its own words and frame in place of the library's default content.
export * from './src/emails/SignInAddedEmailConfig';
export * from './src/emails/EmailConfirmationLinkEmailConfig';
export { AccountDeletionEmails } from './src/emails/AccountDeletionEmails';
// The throttle primitives, for consumer doors throttling per client (the invite-request door):
// ONE sliding window, ONE client-address read, ONE pair of keyed digests — never a second copy.
export { SlidingWindow } from './src/throttle/SlidingWindow';
// The seam a deployment of several processes registers its shared window store through, so the
// per-account and per-reset-address windows are one count across replicas (the library's own
// store is per process).
export { ThrottleWindowStore, DefaultThrottleWindowStoreFactory } from './src/throttle/ThrottleWindowStore';
export { ClientAddress } from './src/throttle/ClientAddress';
export { RequestDigests } from './src/throttle/RequestDigests';
