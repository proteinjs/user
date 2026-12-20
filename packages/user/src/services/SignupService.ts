import { Service, serviceFactory } from '@proteinjs/service';
import { User } from '../tables/UserTable';
import { Invite } from '../tables/InviteTable';

export const getSignupService = serviceFactory<SignupService>('@proteinjs/user/SignupService');

export type SendInviteResponse = {
  sent: boolean;
  error?: string;
};

export type InitializeSignupResponse = {
  isReady: boolean;
  error?: string;
  isInviteOnly?: boolean;
  invite?: Omit<Invite, 'token'>;
};

/**
 * Whether a link that confirms the address went out, and when none did, why not: `tooSoon` (one was
 * mailed within the last few minutes, and it stands), `notSent` (the mail could not be sent) or
 * `alreadyConfirmed` (the address is confirmed: there is nothing to send).
 */
export type ResendEmailVerificationResponse =
  | { sent: true }
  | { sent: false; whyNot: 'tooSoon' | 'notSent' | 'alreadyConfirmed' };

/**
 * Where the session's own account stands with the email confirmation: `waiting` while it is held back
 * until its address is confirmed, `confirmed` once the session answers as its account, `nobody` when the
 * session has no account to answer as (the account is gone or deactivated) or the request carries no
 * session (it has ended since the screen was painted).
 */
export type EmailConfirmationStateResponse = {
  state: 'waiting' | 'confirmed' | 'nobody';
};

/**
 * The signup route's request body (`routes.signup`). Without an invite token: `email` and `password`;
 * the account is made with an empty name. With an invite token: `name` and `password` (the invite
 * carries the email). A sign-up by this form always carries a password, as typed.
 */
export type UserSignup = {
  password: string;
  email?: User['email'];
  name?: User['name'];
};

/**
 * Account CREATION is not on this interface: signing up establishes a session in the same
 * request (auto-login), and session establishment is a request-level concern services never
 * see — it lives on the `routes.signup` route (user-server `src/routes/signup.ts`), beside
 * login. This service owns the rest of the signup flow: pre-submit initialization and invite
 * management.
 */
export interface SignupService extends Service {
  /** Creates invite record and sends email to the invited user.
   * If invite already exists for the email, it will update the existing record with a new token and send a new email.
   */
  sendInvite(email: string): Promise<SendInviteResponse>;
  /**
   * Re-sends a standing invite: the earlier token stops working, a fresh token and expiry are
   * stamped on the same record, and the invite email is sent again. Refused (`sent: false`, with
   * the reason) when no invite exists for the email or the email already has an account.
   */
  resendInvite(email: string): Promise<SendInviteResponse>;
  /** Deletes invite record associated with the email. */
  revokeInvite(email: string): Promise<void>;
  /**
   * Mails the session's own account a fresh link that confirms its email address: the earlier link
   * stops working. The account is the signed-in one, or, where the product holds an unconfirmed
   * account back, the one that waits in this session. Not sent, with the reason, when the address is
   * already confirmed, when a link was made within the last few minutes, or when the mail could not be
   * sent. For a session that carries an address, never a visitor.
   */
  resendEmailVerification(): Promise<ResendEmailVerificationResponse>;
  /**
   * Whether the session's own account still waits for its address to be confirmed: asked by the
   * confirmation's screen when it comes back to the front (the link may have been opened elsewhere),
   * and before it says that a re-send did not go through. Anyone may ask: a visitor is answered
   * `nobody`.
   */
  emailConfirmationState(): Promise<EmailConfirmationStateResponse>;
  /**
   * Keeps where a sign-in returns to (`returnTo`, a path of this site with its query) for the
   * session's own account, while that account waits for its address to be confirmed. The
   * confirmation's screen hands it once as it stands: the mailed link opens in a tab, a browser or
   * a device that holds nothing of where the person was going, so the server keeps the place for
   * the account, for seven days at most, and the route that confirms the address answers it once,
   * in the account's own session (`routes.verifyEmail`, `VerifyEmailAnswer`). A later keep
   * replaces an earlier one.
   *
   * Anyone may ask, and nothing is answered, so the answer tells nothing. A place is kept only for
   * a session whose account waits, and only where the return rule reads it as a path of this site
   * (`ReturnPath`) of at most 2,048 characters. Every other ask keeps nothing: a visitor's, a
   * signed-in account's, a value that is no text, one the rule refuses, and one over the bound.
   */
  keepReturnTo(returnTo: string): Promise<void>;
  /**
   * Initializes signup process, validating invite configuration and token if provided.
   * Invite configuration defaults to invite optional.
   * @see `DefaultInviteConfigFactory` for configuring invite setting
   */
  initializeSignup(inviteToken?: string): Promise<InitializeSignupResponse>;
}
