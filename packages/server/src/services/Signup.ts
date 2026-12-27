import { getDbAsSystem, QueryBuilderFactory, Reference } from '@proteinjs/db';
import {
  SendInviteResponse,
  ResendEmailVerificationResponse,
  EmailConfirmationStateResponse,
  tables,
  UserAuth,
  uiRoutes,
  SignupService,
  InitializeSignupResponse,
  UserRepo,
  Invite,
  User,
  UserSignup,
  USER_PERMISSIONS,
  getMachineAccounts,
  SIGNUP_CLOSED_SENTENCE,
  ReturnPath,
} from '@proteinjs/user';
import moment from 'moment';
import { Logger } from '@proteinjs/logger';
import { RequestDigests } from '@proteinjs/util-node';
import {
  EmailSender,
  getDefaultInviteEmailConfigFactory,
  getDefaultSignupConfirmationEmailConfigFactory,
  InviteEmailConfig,
  SignupConfirmationEmailConfig,
  SignupConfirmationEmailContext,
} from '@proteinjs/email-server';
import { Loadable, SourceRepository } from '@proteinjs/reflection';
import { AccountAddresses } from '../authentication/AccountAddresses';
import { AccountSessions } from '../authentication/AccountSessions';
import { DefaultAdminCredentials } from '../authentication/DefaultAdminCredentials';
import { EmailVerificationToken } from '../authentication/EmailVerificationToken';
import { MailedTokenValue } from '../authentication/MailedTokenValue';
import { PasswordHasher } from '../authentication/PasswordHasher';
import { AuthChallenges } from '../authentication/passkeys/AuthChallenges';
import { UserPasskeys } from '../authentication/passkeys/UserPasskeys';
import { CompanyIdentity, LinkedIdentities } from '../authentication/providers/LinkedIdentities';
import { getDefaultEmailConfirmationLinkEmailConfigFactory } from '../emails/EmailConfirmationLinkEmailConfig';
import { EmailConfirmation } from './EmailConfirmation';

/**
 * How long an invite link stays usable: thirty days. The invite link is the account's activation
 * code (signing up through it marks the address verified), so its life is bounded like one; a
 * month leaves room for an invite read late, and revocation (surfaced in the admin UI) and the
 * re-send stay the controls for the rest. Single-use: signing up through a link deletes its row.
 */
export const INVITE_TOKEN_TTL_DAYS = 30;

/**
 * The gap between two verification mails to one account — the password reset's five minutes:
 * long enough that a double tap sends one mail, short enough that a mistyped-looking inbox wait
 * ends soon.
 */
export const EMAIL_VERIFICATION_RESEND_GAP_MINUTES = 5;

export interface InviteConfig {
  isInviteOnly: boolean;
  /**
   * The sentence a person reads when an invite is required of them. Without it, the library's own
   * (`SIGNUP_CLOSED_SENTENCE`).
   */
  inviteRequiredSentence?: string;
}

/**
 * Result of resolving an invite token. `expired` is kept distinct from `notFound` so signup can
 * tell the user which one happened instead of a conflated "not found or expired".
 */
export type InviteLookup = { status: 'valid'; invite: Invite } | { status: 'expired' } | { status: 'notFound' };

export interface DefaultInviteConfigFactory extends Loadable {
  getConfig(): InviteConfig;
  /**
   * The rule for one address, asked of a sign-up that carries no invite before anything else is asked
   * of it (`Signup.inviteRequiredOf`). Optional: a product that registers only `getConfig` is asked
   * `getConfig` there, as it is everywhere else.
   */
  getConfigFor?(email: string): InviteConfig | Promise<InviteConfig>;
}

export const getDefaultInviteConfigFactory = (): DefaultInviteConfigFactory => {
  const defaultFactory: DefaultInviteConfigFactory = {
    getConfig: (): InviteConfig => ({ isInviteOnly: false }),
  };

  const factory = SourceRepository.get().object<DefaultInviteConfigFactory>(
    '@proteinjs/user-server/DefaultInviteConfigFactory'
  );
  return factory || defaultFactory;
};

/**
 * A company's proof that an account starts with, where a person's sign-in with a company makes the
 * account: the person's id at the company, which is the account's first tie and is written with its
 * row, and whether the company proves the address, by the member the joining rules read
 * (`ProvenIdentity.emailProven`). An account that starts with one holds no password.
 */
export type ProviderStart = { identity: CompanyIdentity; emailProven: boolean };

/**
 * A sign-up that arrived through a company the person signed in with (`Signup.createUser`): the
 * address the company shared, the person's name where the company sent one beside its answer, and
 * what the account starts with. It carries no password and no invite.
 */
export type ProviderSignup = { email: User['email']; name?: User['name']; provider: ProviderStart };

/**
 * `createUser`'s outcome, for the signup route's eyes only (it never crosses the wire): the
 * route establishes a session on 'created' and must NOT on 'exists' — auto-login must never
 * hand out a session for an account the caller didn't just create. The response body stays
 * identical either way (existence is reported to the mailbox owner by email, not the caller).
 * 'startedOver' is a waiting account this sign-up took over (`createAccount`): the route
 * establishes the caller's session as for an account just made. With either of those two, `stored` is
 * the password as the account's row holds it once this sign-up wrote it: what the session the route
 * makes is held to (`PasswordSession`).
 */
export type CreateUserResult = {
  /** The account email, lowercased — resolved from the invite when a token was provided. */
  email: string;
} & AccountWrite<{ stored: string }>;

/**
 * `createUser`'s outcome for a sign-up that arrived through a company, for the eyes of the door that
 * made it only. With an account made or started over, `account` is its row as the write left it: what
 * that door hands the one end of every sign-in. 'exists' is an address this sign-up made no account
 * for, as it is for every sign-up.
 */
export type ProviderCreateUserResult = {
  /** The account email, lowercased. */
  email: string;
} & AccountWrite<{ account: User }>;

/**
 * What an account starts with: a password as typed, hashed where the row is written; or a company's
 * proof of the person (`ProviderStart`).
 */
type AccountStart = { password: string } | { provider: ProviderStart };

/** What an account is made from (`Signup.createAccount`). */
type NewAccount = {
  name: string;
  email: string;
  emailVerified: boolean;
  invitedBy: User['invitedBy'];
} & AccountStart;

/**
 * What writing an account answers. With an account made or started over: for one that starts with a
 * password, `stored`, the password as the row holds it once this write made or replaced it; for one
 * that starts with a company, `account`, the row as this write left it.
 */
/** One mail of a making, unsent: sent by whoever holds it, when it says. */
type Mail = () => Promise<void>;

type AccountWrite<Written = { stored: string } | { account: User }> =
  | { outcome: 'exists' }
  | ({ outcome: 'created' | 'startedOver' } & Written);

export class Signup implements SignupService {
  public serviceMetadata = {
    auth: {
      canAccess: (methodName: string, args: any[]) => {
        // Invite management rides the 'users' permission (admin passes via break-glass). This
        // previously evaluated the check WITHOUT returning it, which made sendInvite/revokeInvite
        // effectively public — any caller (even logged out) could mint themselves a valid signup
        // token and bypass invite-only signup.
        if (methodName === 'sendInvite' || methodName === 'resendInvite' || methodName === 'revokeInvite') {
          return UserAuth.hasPermission(USER_PERMISSIONS.users);
        }

        // The re-send is the session's own account's: it reads the account of the session's address
        // and nobody else's. For a session that carries an address, never a visitor: where a product
        // holds an unconfirmed account back, its session answers as nobody (UserAuth.isLoggedIn is
        // false) and the re-send is what it can still ask for.
        if (methodName === 'resendEmailVerification') {
          return new EmailConfirmation().sessionAddress() !== undefined;
        }

        // The rest is anyone's to ask: the pre-submit initialization, the question on coming back
        // (emailConfirmationState) and the keep of where a sign-in returns to (keepReturnTo). That
        // question too reads the account of the session's address and nobody else's, and a request
        // with no session is answered nobody with no read: so a waiting screen whose session has
        // ended somewhere else since it was painted learns it by asking. The keep reads the same
        // account the same way, keeps only for a session whose account waits, and answers nothing
        // to anyone.
        return true;
      },
    },
  };

  /**
   * The most characters a place may have to be kept for a confirmation (`keepReturnTo`), as it is
   * handed and as the return rule resolves it: the bound the door of a sign-in with a company holds
   * a landing to (`ProviderSignIn.LANDING_MAX_LENGTH`).
   */
  private static readonly RETURN_TO_MAX_LENGTH = 2_048;

  /**
   * The signup flow's account creation + notification emails. Not RPC-reachable (deliberately
   * absent from the SignupService interface): its caller is the `routes.signup` ROUTE, which
   * establishes the session (auto-login) from this result — a request-level concern services
   * never see.
   *
   * A sign-up that arrived through a company the person signed in with (`ProviderSignup`) is made
   * here too, by the door of such a sign-in (`ProviderSignIn`): the account starts with the company's
   * proof and holds no password, its address is written as confirmed where the company proves it,
   * and its first tie is written with its row. Each mail goes by what this making starts with, never
   * by what a row it started over held before: the confirmation's link only to an account that is
   * asked to confirm as it is made now, and the welcome with no link to one that is made confirmed.
   */
  async createUser(user: UserSignup, token?: string): Promise<CreateUserResult>;
  async createUser(user: ProviderSignup): Promise<ProviderCreateUserResult>;
  async createUser(
    user: UserSignup | ProviderSignup,
    token?: string
  ): Promise<CreateUserResult | ProviderCreateUserResult> {
    const mails: Mail[] = [];
    const made = await this.make(user, token, mails);
    for (const mail of mails) {
      await mail();
    }
    return made;
  }

  /**
   * `createUser` for the sign-up door, which answers before the making's mail goes: the same making, and its one
   * mail handed back unsent (`mail`), for the door to send once it has answered. Every road of a sign-up sends
   * its mail that way, the mail of an address in use as much as the confirmation's or the welcome. A mail that
   * cannot be sent then fails nothing the person meets: `mail` rejects, and the door says so in its log alone.
   */
  async createUserMailingAfterTheAnswer(
    user: UserSignup,
    token?: string
  ): Promise<CreateUserResult & { mail: () => Promise<void> }> {
    const mails: Mail[] = [];
    const made = await this.make(user, token, mails);
    return {
      ...made,
      mail: async () => {
        for (const mail of mails) {
          await mail();
        }
      },
    };
  }

  /**
   * The making itself, for `createUser` and the sign-up door alike: the account written, and the one mail of
   * the road it went down put into `mails`, unsent, for the caller to send when it says.
   */
  private async make(user: UserSignup, token: string | undefined, mails: Mail[]): Promise<CreateUserResult>;
  private async make(user: ProviderSignup, token: string | undefined, mails: Mail[]): Promise<ProviderCreateUserResult>;
  private async make(
    user: UserSignup | ProviderSignup,
    token: string | undefined,
    mails: Mail[]
  ): Promise<CreateUserResult | ProviderCreateUserResult>;
  private async make(
    user: UserSignup | ProviderSignup,
    token: string | undefined,
    mails: Mail[]
  ): Promise<CreateUserResult | ProviderCreateUserResult> {
    const logger = new Logger({ name: 'Signup.createUser' });
    const db = getDbAsSystem();

    const initSignupResponse = await this.initializeSignup(token);
    if (!initSignupResponse.isReady) {
      throw new Error(initSignupResponse.error);
    }

    // `initializeSignup` is the single place invite tokens are validated; reuse its result rather
    // than re-resolving the token here (two lookups meant two chances to disagree).
    const invite = initSignupResponse.invite ?? null;
    if (token) {
      // Single-use: the row is found by the digest it holds (the mailed token itself is never stored).
      await db.delete(tables.Invite, { token: MailedTokenValue.digest(token) });
    }

    const email = (invite ? invite.email : user.email)?.toLowerCase();
    if (!email) {
      throw new Error('Email is required when there is no invite');
    }

    const config = this.signupConfirmationEmailConfig();
    const emailSender = new EmailSender();

    const start: AccountStart = 'provider' in user ? { provider: user.provider } : { password: user.password };
    const account: NewAccount = {
      name: user.name ?? '',
      email,
      // Confirmed where the address came from the invite's own record, and where a company proves it.
      emailVerified: invite ? true : 'provider' in start && start.provider.emailProven === true,
      invitedBy: invite ? invite.invitedBy : null,
      ...start,
    };
    const creation = await this.writeAccount(account);
    if (creation.outcome === 'exists') {
      logger.error({
        message: `User with this email already exists`,
        obj: { account: new RequestDigests().account(email) },
      });
      const content = config.getExistingUserEmailContent;
      if (content) {
        mails.push(async () => {
          const { text, html } = content();
          await emailSender.sendEmail({
            to: email,
            subject: config.existingUserSubject || config.options?.subject || 'Account already exists',
            text,
            html,
            ...config.options,
          });
        });
      }
      return { outcome: 'exists', email };
    }

    if (new EmailConfirmation().asksOfNew(account)) {
      // The mandatory confirmation: this sign-up gets ONE mail and it only confirms (the welcome goes
      // when the address is confirmed: routes/verifyEmail). Nothing is sent while a started-over
      // account's last link is inside the gap between mails: the one in the mailbox stands. A mail
      // that cannot be sent does not fail the sign-up: the account exists, and its screen re-sends.
      mails.push(async () => {
        await this.mailVerificationLink(await db.get(tables.User, { email }));
      });
    } else {
      // An address made confirmed was proved already, by the invite mail or by a company; a plain
      // sign-up's welcome carries the link that confirms it (the account works meanwhile — nothing
      // waits on the tap). A welcome that cannot be sent does not fail the sign-up: the account
      // exists, and its person is signed in.
      mails.push(async () => {
        const verification = account.emailVerified ? undefined : await this.mintEmailVerification(email);
        try {
          await this.emailWelcome(emailSender, email, config, verification && { verifyEmailLink: verification.link });
        } catch (error: any) {
          const digests = new RequestDigests();
          logger.error({
            message: `Failed to send the welcome mail`,
            obj: { account: digests.account(email) },
            error: digests.redactError(error),
          });
          // The link never reached the account: withdraw the token, so the account page's re-send
          // is not held by the gap between mails.
          if (verification) {
            await new EmailVerificationToken().revoke(verification.user, verification.token);
          }
        }
      });
    }

    logger.info({
      message: creation.outcome === 'startedOver' ? `Started a waiting account over` : `Created user`,
      obj: { account: new RequestDigests().account(email) },
    });
    return { ...creation, email };
  }

  /**
   * Whether an invite is required of this address, asked by the checks before an account is made
   * (`SignupAdmission`) of a sign-up that carries no invite, before the throwaway-mail list and the
   * product's guard; and by the door of a sign-in with a company, before it answers that an account
   * may be made (`ProviderSignIn`). The product's rule for one address
   * (`DefaultInviteConfigFactory.getConfigFor`) when it registers one, else its rule for everyone.
   * Answers the sentence the person reads when an invite is required, and undefined when it is not.
   * Not RPC-reachable (absent from the SignupService interface, as `createUser` is); a rule that
   * rejects rejects here, for its asker to answer.
   */
  async inviteRequiredOf(email: string): Promise<string | undefined> {
    const factory = getDefaultInviteConfigFactory();
    const config = factory.getConfigFor ? await factory.getConfigFor(email) : factory.getConfig();
    return config.isInviteOnly ? config.inviteRequiredSentence ?? SIGNUP_CLOSED_SENTENCE : undefined;
  }

  /**
   * The session's own account's re-send: one link mailed (`mailVerificationLink`: a fresh token
   * replaces the one outstanding, so the earlier link stops working). Not sent, with the reason, when
   * the address is already confirmed, when the last link was made inside the gap, or when the mail
   * fails to send. The account is the session's, read fresh from its row (a confirmation completed on
   * another device is seen here): the one that waits in this session where the product holds an
   * unconfirmed account back (`EmailConfirmation.waitingAccount`), else the signed-in one. A session
   * with neither is answered as a mail that could not be sent.
   */
  async resendEmailVerification(): Promise<ResendEmailVerificationResponse> {
    const user =
      (await new EmailConfirmation().waitingAccount()) ??
      (await getDbAsSystem().get(tables.User, { id: new UserRepo().getUser().id }));
    if (!user) {
      return { sent: false, whyNot: 'notSent' };
    }
    if (user.emailVerified === true) {
      return { sent: false, whyNot: 'alreadyConfirmed' };
    }

    const outcome = await this.mailVerificationLink(user);
    return outcome === 'sent' ? { sent: true } : { sent: false, whyNot: outcome };
  }

  /**
   * The question the confirmation's screen asks when it comes back to the front: does this session's
   * account still wait for its address to be confirmed? `waiting` while it is held back; `confirmed`
   * once the session answers as its account (the link was opened, here or elsewhere); `nobody` when
   * the session has no account to answer as, or the request carries no session at all (it has ended
   * since the screen was painted: by a log-out elsewhere, by its age, or by a sign-up that started
   * the account over).
   */
  async emailConfirmationState(): Promise<EmailConfirmationStateResponse> {
    if (await new EmailConfirmation().waitingAccount()) {
      return { state: 'waiting' };
    }

    return { state: UserAuth.isLoggedIn() ? 'confirmed' : 'nobody' };
  }

  /**
   * Keeps where a sign-in returns to for the session's own account while it waits for its address
   * to be confirmed: the confirmation's screen hands the place its address names, once as it stands.
   * The place is kept beside the account for seven days at most, where no door reads it
   * (`AuthChallenges.keepForConfirmation`); a later keep replaces it; and the route that confirms
   * the address answers it once, in the account's own session (routes/verifyEmail).
   *
   * It keeps only what all of these hold for, and for anything else it keeps nothing, reads no row
   * it need not, and answers the same nothing:
   * - `returnTo` is a text of at most `RETURN_TO_MAX_LENGTH` characters;
   * - the return rule reads it as a path of this site (`ReturnPath.of`), and that path, which is
   *   what is kept, is within the same bound;
   * - the session's own account waits (`EmailConfirmation.waitingAccount`): never a visitor, never
   *   an account that answers as itself.
   */
  async keepReturnTo(returnTo: string): Promise<void> {
    if (typeof returnTo !== 'string' || returnTo.length > Signup.RETURN_TO_MAX_LENGTH) {
      return;
    }

    const place = ReturnPath.of(returnTo);
    if (place === undefined || place.length > Signup.RETURN_TO_MAX_LENGTH) {
      return;
    }

    const account = await new EmailConfirmation().waitingAccount();
    if (!account) {
      return;
    }

    await new AuthChallenges().keepForConfirmation(account.id, place);
  }

  /**
   * The welcome mail to an account whose address its link just confirmed (routes/verifyEmail), where
   * the product asks for the email confirmation: such a sign-up's own mail only confirmed. A welcome
   * that cannot be sent is logged and fails nothing. Not RPC-reachable (absent from the SignupService
   * interface, as `createUser` is).
   */
  async welcomeConfirmed(email: string): Promise<void> {
    try {
      await this.emailWelcome(new EmailSender(), email, this.signupConfirmationEmailConfig());
    } catch (error: any) {
      const digests = new RequestDigests();
      new Logger({ name: 'Signup.welcomeConfirmed' }).error({
        message: `Failed to send the welcome mail`,
        obj: { account: digests.account(email) },
        error: digests.redactError(error),
      });
    }
  }

  async sendInvite(email: string): Promise<SendInviteResponse> {
    const logger = new Logger({ name: 'Signup.sendInvite' });
    const caseInsensitiveEmail = email.toLowerCase();
    try {
      const db = getDbAsSystem();
      // An address in use is not invited — an account's, or the built-in default admin's, which
      // holds its address with no row (`AccountAddresses`).
      if (await new AccountAddresses().held(caseInsensitiveEmail)) {
        return { sent: false, error: 'User already exists with that email.' };
      }

      const config = this.inviteEmailConfig();
      const { token, digest, tokenExpiresAt } = this.mintInviteToken();
      let invite = await db.get(tables.Invite, { email: caseInsensitiveEmail });
      if (invite) {
        invite = {
          ...invite,
          token: digest,
          tokenExpiresAt,
        };
        await db.update(tables.Invite, invite);
      } else {
        const userId = new UserRepo().getUser().id;
        invite = await db.insert(tables.Invite, {
          email: caseInsensitiveEmail,
          token: digest,
          tokenExpiresAt,
          invitedBy: new Reference(tables.User.name, userId),
        });
      }

      await this.emailInvite(caseInsensitiveEmail, token, config);
      return { sent: true };
    } catch (error: any) {
      // The try block covers the Invite row's write and the mail: a refusal's own words may name
      // the address, so the error reaches the log through the digest door too.
      const digests = new RequestDigests();
      logger.error({
        message: 'Error sending invite',
        obj: { invitee: digests.address(caseInsensitiveEmail) },
        error: digests.redactError(error),
      });
      return {
        sent: false,
        error: 'Error occurred.',
      };
    }
  }

  /**
   * Re-sends a standing invite: the token in the earlier email stops working, a fresh token with
   * a fresh expiry takes its place on the same row (never a second row), and the invite email goes
   * out again through the same config. Refused when no invite stands for the address — there is
   * nothing to re-send — and when the address is in use (`AccountAddresses`: it already has an
   * account, the invite having been used, or it is the built-in default admin's).
   * The inviter stays whoever sent it first.
   */
  async resendInvite(email: string): Promise<SendInviteResponse> {
    const logger = new Logger({ name: 'Signup.resendInvite' });
    const caseInsensitiveEmail = email.toLowerCase();
    try {
      const db = getDbAsSystem();
      if (await new AccountAddresses().held(caseInsensitiveEmail)) {
        return { sent: false, error: 'User already exists with that email.' };
      }
      const invite = await db.get(tables.Invite, { email: caseInsensitiveEmail });
      if (!invite) {
        return { sent: false, error: 'No invite exists for that email.' };
      }

      const config = this.inviteEmailConfig();
      const { token, digest, tokenExpiresAt } = this.mintInviteToken();
      await db.update(tables.Invite, { ...invite, token: digest, tokenExpiresAt });
      await this.emailInvite(caseInsensitiveEmail, token, config);
      return { sent: true };
    } catch (error: any) {
      const digests = new RequestDigests();
      logger.error({
        message: 'Error re-sending invite',
        obj: { invitee: digests.address(caseInsensitiveEmail) },
        error: digests.redactError(error),
      });
      return {
        sent: false,
        error: 'Error occurred.',
      };
    }
  }

  async revokeInvite(email: string): Promise<void> {
    if (!email) {
      throw new Error('No email was provided.');
    }

    // The service door ('users' permission) is the wall; the write is the domain's own, so it
    // runs as system like every other invite write here — the invite table's db door stays admin.
    const db = getDbAsSystem();
    await db.delete(tables.Invite, { email: email.toLowerCase() });
  }

  /**
   * Initializes signup process, validating invite configuration and token if provided.
   * `DefaultInviteConfigFactory` defaults to invite optional.
   */
  async initializeSignup(inviteToken: string | undefined): Promise<InitializeSignupResponse> {
    try {
      const config = getDefaultInviteConfigFactory().getConfig();
      const { isInviteOnly } = config;

      // A bad token is reported whether or not signup is invite-only. Silently ignoring it left the
      // form rendered with the email field hidden (the UI hides it whenever a token is present),
      // so the user could only ever reach a generic "Sign up failed." on submit.
      if (inviteToken) {
        const lookup = await this.lookupInvite(inviteToken);
        if (lookup.status === 'expired') {
          return {
            isReady: false,
            error: 'This invite has expired. Ask whoever invited you to send a new one.',
            isInviteOnly,
          };
        }
        if (lookup.status === 'notFound') {
          return {
            isReady: false,
            error: 'This invite link is no longer valid. Ask whoever invited you to send a new one.',
            isInviteOnly,
          };
        }

        return {
          isReady: true,
          isInviteOnly,
          invite: lookup.invite,
        };
      }

      if (isInviteOnly) {
        return {
          isReady: false,
          error: SIGNUP_CLOSED_SENTENCE,
          isInviteOnly,
        };
      }

      return {
        isReady: true,
        isInviteOnly,
      };
    } catch (error: any) {
      return {
        isReady: false,
        error: 'Initializing sign up failed.',
      };
    }
  }

  /**
   * Single owner of account-record creation: case-normalized existence check + argon2id-hashed
   * insert (PasswordHasher). Both doors into a user row go through here — the signup flow (`createUser`, which
   * layers invite validation and confirmation emails on top) and the dev-login bootstrap
   * (`devLogin`, which auto-creates missing same-domain test accounts). Not exposed as an RPC:
   * the service surface is the `SignupService` INTERFACE (ServiceRouter walks its declared
   * methods), so extra class methods stay server-internal.
   *
   * An address a `MachineAccount` declaration owns is never registered, whatever its row state:
   * a person's row under it would make the boot sync refuse the declaration (it never takes over
   * a row it does not own), so the address is refused here in plain words — the declared machine
   * accounts of this build are the list, nothing else.
   *
   * 'exists' means the address has an account this call did not create — found by the check
   * (`AccountAddresses`: a row's address, or the built-in default admin's, which holds its address
   * with no row and is never registered), or
   * written by a concurrent create between the check and this insert. Two creates for one address
   * both pass the check; the database's unique index on the address refuses the second insert, and
   * that refusal is the same fact the check reads, so the second is judged exactly as if it had
   * arrived a moment later (`existsOrStartsOver`): its caller gets the existing-address response, no
   * session, and the owner's mail — never the database's sentence, which names the address. An
   * insert that fails while the address still has no account is a real failure and throws.
   *
   * 'startedOver' is the mandatory email confirmation's answer for an address held by an account
   * that still waits (`existsOrStartsOver`): the account is now this caller's, as if just made.
   *
   * An account made unconfirmed where the product asks for the email confirmation is written as asked
   * to confirm (`EmailConfirmation.asksOfNew`, the row's `emailConfirmationAsked`): the one place that
   * mark is written, on a new row and on a row started over alike, so the confirmation is asked only
   * of accounts made while the product asks.
   *
   * AN ACCOUNT THAT STARTS WITH A COMPANY (`ProviderStart`) is written with no password, and its row
   * and its first tie are written in one transaction: both, or neither.
   */
  async createAccount(account: NewAccount): Promise<'created' | 'exists' | 'startedOver'> {
    return (await this.writeAccount(account)).outcome;
  }

  /** `createAccount`, answering also what the write left (`AccountWrite`). */
  private async writeAccount(account: NewAccount): Promise<AccountWrite> {
    const email = account.email.toLowerCase();
    if (getMachineAccounts().some((machineAccount) => machineAccount.email === email)) {
      throw new Error(`This address can't be registered.`);
    }

    const addresses = new AccountAddresses();
    if (await addresses.held(email)) {
      const answer = await this.heldAddressAnswer(email, account);
      if (answer.outcome === 'exists' && 'password' in account) {
        // The password a person typed is hashed once here too, as it is where an account is made, and
        // the hash is set aside.
        await new PasswordHasher().hash(account.password);
      }
      return answer;
    }

    // Only a password is hashed: an account that starts with a company holds none.
    const password = 'password' in account ? await new PasswordHasher().hash(account.password) : undefined;
    const row = {
      name: account.name,
      email,
      ...(password !== undefined ? { password } : {}),
      emailVerified: account.emailVerified,
      emailConfirmationAsked: new EmailConfirmation().asksOfNew(account) ? true : null,
      roles: [],
      invitedBy: account.invitedBy,
    };
    const db = getDbAsSystem();
    const insert = async () => await db.insert(tables.User, row);
    let made: User;
    try {
      made = 'provider' in account ? await this.withFirstTie(account.provider.identity, insert) : await insert();
    } catch (error: unknown) {
      // Asked here, outside the write and whatever transaction it ran in: the answer for an address
      // that is in use may open a transaction of its own (`startOver`).
      if (await addresses.held(email)) {
        return await this.heldAddressAnswer(email, account);
      }
      throw error;
    }
    return password !== undefined ? { outcome: 'created', stored: password } : { outcome: 'created', account: made };
  }

  /**
   * The row `insert` writes for an account that starts with a company, and that account's first
   * tie, in one transaction: both are written or neither is. A tie its owner answers as not written
   * (the id at the company already reaches an account) fails the write.
   */
  private async withFirstTie(identity: CompanyIdentity, insert: () => Promise<User>): Promise<User> {
    return await getDbAsSystem().runTransaction(async () => {
      const made = await insert();
      await this.writeFirstTie(made.id, identity);
      return made;
    });
  }

  /**
   * The first tie of an account that starts with a company, through the ties' one owner, inside its
   * caller's transaction: a tie that is not written throws, and so fails that transaction.
   */
  private async writeFirstTie(userId: string, identity: CompanyIdentity): Promise<void> {
    if (!(await new LinkedIdentities().tie(userId, identity))) {
      throw new Error(`The account's first tie to a sign-in with a company was not written.`);
    }
  }

  /**
   * What a create answers for an address that is in use (`AccountAddresses.held`, the one answer to
   * whether it is): 'exists', unless the address is held by an account's row that still waits
   * (`existsOrStartsOver`). The built-in default admin holds its address with no row and is never
   * started over: its address is answered 'exists' before any row is read, also where a row carries
   * it all the same.
   */
  private async heldAddressAnswer(email: string, account: NewAccount): Promise<AccountWrite> {
    if (DefaultAdminCredentials.is(email)) {
      return { outcome: 'exists' };
    }

    const held = await this.accountAt(email);
    return held ? await this.existsOrStartsOver(held, account) : { outcome: 'exists' };
  }

  /** The row of the account that holds `email` (already lowercased), if any. */
  private async accountAt(email: string): Promise<User | undefined> {
    return await getDbAsSystem().get(tables.User, { email });
  }

  /**
   * What a create answers for an address that has an account: 'exists', as ever, unless the address is
   * held by an account that still waits (`EmailConfirmation.waits`, the one test of that) and this
   * create is one that may start an account over. Then it STARTS THAT ACCOUNT OVER (`startOver`): the
   * account is now this sign-up's, as if just made. So a mistyped or abandoned sign-up never blocks
   * the person who really has the address, and nothing needs sweeping.
   *
   * WHICH CREATES MAY START AN ACCOUNT OVER is read from what the account starts with: one that starts
   * with a password and is made unconfirmed (a sign-up by the form without an invite), and one that
   * starts with a company, whether or not the company proves the address. Every other create (an
   * invite's, the dev log-in's) is answered 'exists', and so is every create at an account that does
   * not wait: a confirmed one, a deactivated one, one that must use a passkey, one made before the
   * product asked.
   */
  private async existsOrStartsOver(held: User, account: NewAccount): Promise<AccountWrite> {
    const mayStartOver = 'provider' in account || !account.emailVerified;
    if (!mayStartOver || !new EmailConfirmation().waits(held)) {
      return { outcome: 'exists' };
    }

    return await this.startOver(held, account);
  }

  /**
   * START A WAITING ACCOUNT OVER, IN ONE TRANSACTION, for every start. Nothing of the earlier try
   * stays on the account:
   * - THE ROW IS WRITTEN ONLY WHILE IT STILL WAITS: the write carries that as its own condition
   *   (`whileItStillWaits`), the way a mailed link is used up by one conditional write
   *   (`MailedToken`). An address confirmed since this sign-up read the account has an account like
   *   any other: nothing is removed, it is answered 'exists', and its password, its name, its ties,
   *   its passkeys and its sessions stand as they were;
   * - what the row holds after is said by what this sign-up starts with (`startedOverCells`);
   * - every tie of the account to a sign-in with a company and every passkey of the account are
   *   removed, each through its one owner, and for a start with a company the new tie is written;
   * - where the earlier try's sign-in returns to, kept for its confirmation, is removed, through its
   *   one owner (`AuthChallenges.dropKeptForConfirmation`): the account that is now this sign-up's
   *   is answered no place another person's try kept;
   * - every session of the account ends, through the one class that ends an account's sessions, as
   *   the transaction's last write.
   * All of it commits together or not at all: a removal that fails, a tie that is not written and a
   * sessions' end that fails each fail the start-over, and the account is as it was.
   *
   * A password is hashed before the transaction opens. For a start with a company the row is read
   * by its id once the transaction has committed: it is what the door that made the sign-up hands on.
   */
  private async startOver(held: User, account: NewAccount): Promise<AccountWrite> {
    const password = 'password' in account ? await new PasswordHasher().hash(account.password) : undefined;
    const cells = this.startedOverCells(account, password);
    const db = getDbAsSystem();
    const startedOver = await db.runTransaction(async () => {
      if ((await db.update(tables.User, cells, this.whileItStillWaits(held))) === 0) {
        return false;
      }

      await new LinkedIdentities().removeAllOf(held.id);
      // The account is its own actor, and no mail of a reset is started: the reset is this sign-up's.
      await new UserPasskeys().removeAllIn(held, held.id);
      if ('provider' in account) {
        await this.writeFirstTie(held.id, account.provider.identity);
      }
      // What the earlier try kept of where its sign-in returns to goes with the rest of that try.
      await new AuthChallenges().dropKeptForConfirmation(held.id);
      await new AccountSessions().endAll(held.email);
      return true;
    });
    if (!startedOver) {
      return { outcome: 'exists' };
    }
    if (password !== undefined) {
      return { outcome: 'startedOver', stored: password };
    }

    const left = await db.get(tables.User, { id: held.id });
    if (!left) {
      throw new Error('The account that was started over is no longer there.');
    }
    return { outcome: 'startedOver', account: left };
  }

  /**
   * What the row of an account that is started over holds after, by what this sign-up starts with.
   * The mark that the account is asked to confirm is said as it is said on a new row
   * (`EmailConfirmation.asksOfNew`), so a start-over is a making in every cell a making decides.
   * - From a password: the name and the password.
   * - From a company: the name, and no password. Where the company proves the address, the address is
   *   also marked confirmed, and the mailed link's pair and the reset's pair are cleared.
   */
  private startedOverCells(account: NewAccount, password: string | undefined): Partial<User> {
    const cells: Partial<User> = {
      name: account.name,
      emailConfirmationAsked: new EmailConfirmation().asksOfNew(account) ? true : null,
    };
    if (password !== undefined) {
      return { ...cells, password };
    }
    if (!account.emailVerified) {
      return { ...cells, password: null };
    }

    return {
      ...cells,
      password: null,
      emailVerified: true,
      emailVerificationToken: null,
      emailVerificationTokenExpiration: null,
      passwordResetToken: null,
      passwordResetTokenExpiration: null,
    };
  }

  /**
   * The account's own row, and only while its address is not confirmed: anything but `true` is not
   * confirmed (`EmailConfirmation.holdsBack`), so a mark that is false and one that was never written
   * both match.
   */
  private whileItStillWaits(account: User) {
    return new QueryBuilderFactory()
      .getQueryBuilder(tables.User)
      .condition({ field: 'id', operator: '=', value: account.id })
      .or([
        { field: 'emailVerified', operator: '=', value: false },
        { field: 'emailVerified', operator: 'IS NULL' },
      ]);
  }

  /**
   * Resolves an invite token, distinguishing "expired" from "never existed / already revoked".
   * Anything without a token's shape is "not found" before any lookup, and a well-formed token is
   * looked up by its digest — the row never holds the token itself (`MailedTokenValue`).
   */
  private async lookupInvite(presented: string): Promise<InviteLookup> {
    const token = MailedTokenValue.parse(presented);
    if (token === undefined) {
      return { status: 'notFound' };
    }

    const db = getDbAsSystem();
    const invite = await db.get(tables.Invite, { token: MailedTokenValue.digest(token) });

    if (!invite) {
      return { status: 'notFound' };
    }

    if (invite.tokenExpiresAt && moment(invite.tokenExpiresAt).isBefore(moment())) {
      return { status: 'expired' };
    }

    return { status: 'valid', invite };
  }

  /** The invite email content factory the consumer registers; its absence is a misconfiguration, said aloud. */
  private inviteEmailConfig(): InviteEmailConfig {
    const defaultConfigFactory = getDefaultInviteEmailConfigFactory();
    if (!defaultConfigFactory) {
      throw new Error(
        `Unable to find a @proteinjs/email-server/DefaultInviteEmailConfigFactory implementation when sending invite.`
      );
    }
    return defaultConfigFactory.getConfig();
  }

  /**
   * A fresh redeemable token with its digest (what the row stores) and its expiry from the TTL
   * knob — the one minting path for send and re-send. The token itself goes into the mailed link
   * and nowhere else.
   */
  private mintInviteToken(): { token: string; digest: string; tokenExpiresAt: moment.Moment } {
    const token = MailedTokenValue.mint();
    return {
      token,
      digest: MailedTokenValue.digest(token),
      tokenExpiresAt: moment().add(INVITE_TOKEN_TTL_DAYS, 'days'),
    };
  }

  /** The invite email itself — the signup link carrying `token`, rendered by the consumer's config. */
  private async emailInvite(email: string, token: string, config: InviteEmailConfig): Promise<void> {
    const { text, html } = config.getEmailContent(`${uiRoutes.auth.signup}?token=${token}`);
    await new EmailSender().sendEmail({
      to: email,
      subject: config.options?.subject || `You're Invited`,
      text,
      html,
      ...config.options,
    });
  }

  /** The sign-up mails' content factory: the consumer's registration, or the library's default. */
  private signupConfirmationEmailConfig(): SignupConfirmationEmailConfig {
    return getDefaultSignupConfirmationEmailConfigFactory().getConfig();
  }

  /**
   * The welcome mail — the new-user content from the config, handed the confirm link when the
   * address is unverified (an invited account's welcome carries no context).
   */
  private async emailWelcome(
    emailSender: EmailSender,
    email: string,
    config: SignupConfirmationEmailConfig,
    context?: SignupConfirmationEmailContext
  ): Promise<void> {
    const { text, html } = config.getNewUserEmailContent(context);
    await emailSender.sendEmail({
      to: email,
      subject: config.newUserSubject || config.options?.subject || 'Welcome!',
      text,
      html,
      ...config.options,
    });
  }

  /**
   * One link that confirms `user`'s address, mailed: a fresh token replaces the one outstanding (the
   * earlier link stops working) and the mail goes out with the new link. `tooSoon` when the last link
   * was made inside the gap: nothing is sent and that link stands, so no way of asking (a re-send, a
   * sign-up that starts a waiting account over) sends a second mail to one address inside it.
   * `notSent` when the mail fails to send: the token is withdrawn, so the next ask is not held by
   * the gap.
   */
  private async mailVerificationLink(user: User): Promise<'sent' | 'tooSoon' | 'notSent'> {
    const logger = new Logger({ name: 'Signup.mailVerificationLink' });
    const digests = new RequestDigests();
    const fields = { account: digests.account(user.email) };
    const verification = new EmailVerificationToken();
    const mintedAt = verification.mintedAt(user);
    if (mintedAt && moment().diff(mintedAt, 'minutes') < EMAIL_VERIFICATION_RESEND_GAP_MINUTES) {
      logger.info({ message: `Email verification link asked for too soon`, obj: fields });
      return 'tooSoon';
    }

    const token = await verification.mint(user);
    try {
      await this.emailVerificationLink(user, this.verifyEmailLink(token));
    } catch (error: any) {
      logger.error({
        message: `Failed to send the email verification mail`,
        obj: fields,
        error: digests.redactError(error),
      });
      await verification.revoke(user, token);
      return 'notSent';
    }

    logger.info({ message: `Email verification link mailed`, obj: fields });
    return 'sent';
  }

  /**
   * The mail that carries `user`'s confirm link: where the email confirmation is asked of the account
   * (`EmailConfirmation.isAskedOf`), the confirmation's own mail (emails/EmailConfirmationLinkEmailConfig);
   * else the welcome-shaped mail with the link, through the sign-up's config, as before.
   */
  private async emailVerificationLink(user: User, link: string): Promise<void> {
    if (!new EmailConfirmation().isAskedOf(user)) {
      await this.emailWelcome(new EmailSender(), user.email, this.signupConfirmationEmailConfig(), {
        verifyEmailLink: link,
      });
      return;
    }

    const config = getDefaultEmailConfirmationLinkEmailConfigFactory().getConfig();
    const { text, html } = config.getEmailContent(link);
    await new EmailSender().sendEmail({ to: user.email, subject: config.subject, text, html });
  }

  /** A fresh verification token on the account's row, with the confirm link that carries it. */
  private async mintEmailVerification(email: string): Promise<{ user: User; token: string; link: string }> {
    const user = await getDbAsSystem().get(tables.User, { email });
    const token = await new EmailVerificationToken().mint(user);
    return { user, token, link: this.verifyEmailLink(token) };
  }

  /** The partial path a confirm link carries — the app's verify page with the token (not a full URL). */
  private verifyEmailLink(token: string): string {
    return `${uiRoutes.account.verifyEmail}?token=${token}`;
  }
}
