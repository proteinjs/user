import { Logger } from '@proteinjs/logger';
import { RequestDigests } from '@proteinjs/util-node';
import {
  PasskeyAddOccasion,
  PasskeyAddStep,
  PasskeyConfirmation,
  PasskeyConfirmationPurpose,
  PasskeyConfirmationStep,
  PasskeyList,
  PasskeyView,
  PasskeysService,
  PasswordConfirmation,
  ProviderConfirmation,
  User,
  UserPasskey,
} from '@proteinjs/user';
import { SignInMethods } from '../authentication/EnabledSignInMethods';
import { PasswordHasher } from '../authentication/PasswordHasher';
import { PasswordResetLinks } from '../authentication/PasswordResetLinks';
import { SecondFactorGate } from '../authentication/SecondFactorGate';
import { SignedInAccount } from '../authentication/SignedInAccount';
import { PasskeyResetGuard } from '../authorization/PasskeyResetGuard';
import { AuthChallenges } from '../authentication/passkeys/AuthChallenges';
import { PasskeyConfirmations } from '../authentication/passkeys/PasskeyConfirmations';
import { UserPasskeys } from '../authentication/passkeys/UserPasskeys';
import { WebAuthnVerifier } from '../authentication/passkeys/WebAuthnVerifier';
import { LinkedIdentities } from '../authentication/providers/LinkedIdentities';
import { EmailConfirmation } from './EmailConfirmation';

/**
 * A person's own passkeys (`PasskeysService`). The account is ALWAYS the session's
 * (`SignedInAccount`: its row read fresh, its roles as they stand): no method takes an account
 * id, and every read and write goes through the passkey rows' one owner under that account's
 * scope (`UserPasskeys`), so nothing here reaches another account's passkeys.
 *
 * Adding is for an account that must use a passkey (`SecondFactorGate.mustUse` — the question's
 * one owner, which also answers `list().required`) and, where the product has turned passkeys on
 * for every account (`SignInMethods`: its registered answer, asked here on the server), for any
 * person's account; a declared machine account never adds one. `list()` says which the caller is
 * (`mayAdd`) and which passkeys may be removed, from the rules applied here, so a page keeps no
 * copy of either; whether a page may ask the caller to add one right after a log-in
 * (`promptAfterLogin`: the product's registered answer for that prompt, and the account as it
 * stands); whether the account holds a password (`passwordSet`, `PasswordHasher.isSet`'s
 * answer); whether the caller may ask for the mail that sets one (`maySetPassword`, the one rule
 * `mailPasswordLink` then applies); and which proofs the caller may give for each act a
 * confirmation is asked for (`proofs`: the answer of the confirmations' one owner,
 * `PasskeyConfirmations.proofs`, which is what every act then takes). The
 * first passkey of an account that must use one, added inside a session, takes the first
 * enrollment's own transaction (it adds nothing if the account has gained one since the step
 * began). Every other add, and every removal, asks again first (`PasskeyConfirmations`): an
 * account that must use a passkey confirms with one it holds; an account that need not use one
 * confirms every add, its first too, and every removal, with a passkey it holds, with its
 * password or, where it holds no password, with the confirmation a sign-in with a company it is
 * tied to earned, each handed with the act itself. Removing ends the account's other
 * sessions and refuses the last passkey of an account that keeps one (`keepsLast`): an account
 * that must use a passkey, and one that holds no password and is tied to no company. Each act is
 * one transaction with its audit row (`UserPasskeys`).
 *
 * A refusal is thrown in words for the caller; none of them says whether a passkey id exists on
 * another account. A step that will be refused is refused BEFORE its challenge is written: an
 * account with no passkey to confirm with, an account that may not add a passkey asking to add
 * one, and a confirmation of a reset the reset itself would refuse (`PasskeyResetGuard`: a caller
 * who may not reset, the caller's own account, a machine account) leave no row. An add leaves one
 * line when its step is begun and one when it ends: added, or refused for its step, for the
 * device's answer or for the credential. Its lines name the account by its digest, as every
 * passkey line does.
 *
 * THE MAIL THAT SETS A PASSWORD (`mailPasswordLink`) is for an account that holds none and need
 * not use a passkey (`maySetPassword`, which the list says and the ask applies). The address is
 * the session's own account row's, read here: the method takes nothing, and nothing a caller
 * hands is read. The link is the reset's own, sent by the reset's one sender
 * (`PasswordResetLinks.forOwnAccount`) under the reset's own limit and gap. The method answers
 * nothing and throws nothing, whatever happened: an account that may not ask, a caller with no
 * account row, a link held by the limit or the gap, and a sender that fails are each one line and
 * the same answer as a link that was mailed.
 */
export class Passkeys implements PasskeysService {
  /** Any signed-in account: every method acts on the caller's own passkeys alone. */
  public serviceMetadata = {
    auth: {
      allUsers: true,
    },
    /**
     * Each may be handed the account's password, or the confirmation a sign-in with a company
     * earned, as its confirmation: the service library keeps their arguments out of its log entries.
     */
    secretArgsMethod: {
      beginAdd: true,
      remove: true,
    },
  };

  /** The widest name a passkey takes: the `name` column's own width. */
  private static readonly NAME_MAX_LENGTH = 255;

  private static readonly CONFIRM_FIRST = 'Confirm it’s you first.';
  private static readonly STEP_OVER = 'That step is over. Start again.';
  private static readonly NO_SUCH_PASSKEY = 'That isn’t on this account.';
  private static readonly LAST_PASSKEY = 'You need this to log in. Add another before removing this one.';

  private readonly logger = new Logger({ name: 'Passkeys' });
  private readonly digests = new RequestDigests();
  private readonly gate = new SecondFactorGate();
  private readonly hasher = new PasswordHasher();
  private readonly passkeys = new UserPasskeys();
  private readonly ties = new LinkedIdentities();
  private readonly confirmations = new PasskeyConfirmations();
  private readonly challenges = new AuthChallenges();

  async list(): Promise<PasskeyList> {
    const { account } = await new SignedInAccount().read();
    const passkeys = await this.passkeys.forAccount(account.id);
    const removable = await this.removable(account, passkeys.length);
    const mayAdd = await this.mayAdd(account);
    return {
      required: this.gate.mustUse(account),
      mayAdd,
      promptAfterLogin: await this.promptAfterLogin(account, mayAdd, passkeys.length),
      passwordSet: this.hasher.isSet(account.password),
      maySetPassword: this.maySetPassword(account),
      proofs: await this.proofs(account, passkeys.length),
      passkeys: passkeys.map((passkey) => this.view(passkey, removable)),
    };
  }

  async mailPasswordLink(): Promise<void> {
    const account = await new SignedInAccount().account();
    if (!account || !this.maySetPassword(account)) {
      this.logger.info({
        message: 'Password link not mailed',
        obj: {
          ...(account ? { account: this.digests.account(account.email) } : {}),
          reason: account ? 'the account may not set a password by mail' : 'the caller has no account row',
        },
      });
      return;
    }

    try {
      await new PasswordResetLinks().forOwnAccount(account);
    } catch (error: unknown) {
      this.logger.error({
        message: 'Password link not mailed',
        obj: { account: this.digests.account(account.email), reason: 'the sender failed' },
        error: this.digests.redactError(error) as Error,
      });
    }
  }

  async beginConfirmation(purpose: PasskeyConfirmationPurpose): Promise<PasskeyConfirmationStep> {
    const { account, sessionId } = await new SignedInAccount().read();
    // A confirmation of an add opens an add: one that `beginAdd` would refuse is refused here.
    if (purpose?.act === 'add') {
      await this.refuseUnlessMayAdd(account);
    }
    // A confirmation of a reset opens a reset: one that the reset would refuse is refused here,
    // by the reset's own owner.
    if (purpose?.act === 'reset') {
      await new PasskeyResetGuard().target(account, purpose.userId);
    }

    const step = await this.confirmations.begin(account, sessionId, purpose);
    if (!step) {
      throw new Error('Face, fingerprint, or PIN isn’t set up for this account.');
    }

    return step;
  }

  async beginAdd(
    confirmation?: PasskeyConfirmation | PasswordConfirmation | ProviderConfirmation,
    occasion?: PasskeyAddOccasion
  ): Promise<PasskeyAddStep> {
    const { account, sessionId } = await new SignedInAccount().read();
    await this.refuseUnlessMayAdd(account);

    // An add is confirmed before it begins: by a passkey the account holds or, for an account
    // that need not use one, by its password or by a sign-in with a company it may give. Only an
    // account that must use a passkey and has none adds with no proof, as the first enrollment
    // does. The step remembers which it was.
    const passkeys = await this.passkeys.forAccount(account.id);
    const confirmed = passkeys.length > 0 || !this.gate.mustUse(account);
    if (confirmed && !(await this.confirmations.confirms(account, sessionId, { act: 'add' }, confirmation))) {
      throw new Error(Passkeys.CONFIRM_FIRST);
    }

    // What begins the add (`PasskeyAddOccasion`) is read here alone, for the step's options: the
    // prompt right after a log-in asks this device itself to make the passkey. The confirmation
    // above was asked as for any add.
    const options = await WebAuthnVerifier.forDeclaredRelyingParty().registrationOptions(
      account,
      passkeys,
      occasion === 'promptAfterLogin'
    );
    const token = await this.challenges.mintInSession(
      'webauthn_register',
      { userId: account.id, sessionId, purpose: 'add' },
      options.challenge,
      { confirmed }
    );
    this.logger.info({
      message: 'Passkey add begun',
      obj: { account: this.digests.account(account.email) },
    });
    return { token, options };
  }

  async finishAdd(token: string, registration: unknown): Promise<PasskeyView> {
    const { account, sessionId } = await new SignedInAccount().read();
    await this.refuseUnlessMayAdd(account);
    const claimed = await this.challenges.claimInSession(token, 'webauthn_register', {
      userId: account.id,
      sessionId,
      purpose: 'add',
    });
    if (!claimed) {
      this.logger.info({
        message: 'Passkey add refused',
        obj: { account: this.digests.account(account.email), reason: 'no open add step in this session' },
      });
      throw new Error(Passkeys.STEP_OVER);
    }

    const verifier = WebAuthnVerifier.forDeclaredRelyingParty();
    const verdict = await verifier.verifyRegistration(registration, claimed.challenge);
    if (!verdict.verified) {
      this.logger.info({
        message: 'Passkey add refused',
        obj: { account: this.digests.account(account.email), reason: verdict.reason },
      });
      throw new Error('That didn’t work. Start again.');
    }

    // A step begun with no confirmation adds a FIRST passkey only: if the account has gained one
    // since, it adds nothing, and the person begins again — with a confirmation this time. A
    // credential that is already a passkey, here or on another account, adds nothing either.
    const enrollment = claimed.confirmed
      ? await this.passkeys.insert(account.id, verdict.credential)
      : await this.passkeys.insertFirst(account.id, verdict.credential);
    if ('refused' in enrollment) {
      this.logger.info({
        message: 'Passkey add refused',
        obj: { account: this.digests.account(account.email), reason: enrollment.refused },
      });
      throw new Error(enrollment.refused === 'taken' ? 'That’s already added.' : Passkeys.STEP_OVER);
    }

    const { passkey } = enrollment;
    this.logger.info({
      message: 'Passkey added',
      obj: { account: this.digests.account(account.email), passkey: passkey.id },
    });
    return this.view(passkey, await this.removable(account, await this.passkeys.count(account.id)));
  }

  async rename(id: string, name: string): Promise<void> {
    const { account } = await new SignedInAccount().read();
    const trimmed = typeof name === 'string' ? name.trim() : '';
    if (!trimmed) {
      throw new Error('Enter a name.');
    }
    if (trimmed.length > Passkeys.NAME_MAX_LENGTH) {
      throw new Error(`A name is at most ${Passkeys.NAME_MAX_LENGTH} characters.`);
    }
    if (!this.isId(id) || !(await this.passkeys.rename(account.id, id, trimmed))) {
      throw new Error(Passkeys.NO_SUCH_PASSKEY);
    }
  }

  async remove(
    id: string,
    confirmation: PasskeyConfirmation | PasswordConfirmation | ProviderConfirmation
  ): Promise<void> {
    const { account, sessionId } = await new SignedInAccount().read();
    if (!this.isId(id)) {
      throw new Error(Passkeys.NO_SUCH_PASSKEY);
    }

    if (!(await this.confirmations.confirms(account, sessionId, { act: 'remove', passkeyId: id }, confirmation))) {
      throw new Error(Passkeys.CONFIRM_FIRST);
    }

    // An account that keeps its last passkey (`keepsLast`) keeps one: the removal's own
    // transaction counts them.
    const keepLast = await this.keepsLast(account);
    const outcome = await this.passkeys.remove(account, id, { keepLast, keepSessionId: sessionId });
    if (outcome === 'last') {
      throw new Error(Passkeys.LAST_PASSKEY);
    }
    if (outcome === 'none') {
      throw new Error(Passkeys.NO_SUCH_PASSKEY);
    }

    this.logger.info({
      message: 'Passkey removed',
      obj: { account: this.digests.account(account.email), passkey: id },
    });
  }

  /** Adding a passkey is for an account that may add one (`mayAdd`); any other is refused in words. */
  private async refuseUnlessMayAdd(account: Parameters<SecondFactorGate['mustUse']>[0]): Promise<void> {
    if (!(await this.mayAdd(account))) {
      throw new Error('That isn’t available for this account.');
    }
  }

  /**
   * Whether the account may add a passkey: one that must use a passkey may; any other person's
   * account may where the product has turned passkeys on for every account (its registered
   * answer, asked on the server); a declared machine account never may.
   */
  private async mayAdd(account: Parameters<SecondFactorGate['mustUse']>[0]): Promise<boolean> {
    if (this.gate.mustUse(account)) {
      return true;
    }

    return account.isLoadedFromSource !== true && (await new SignInMethods().passkeysForEveryone());
  }

  /**
   * Whether the account may ask for the mail that sets a password: THE ONE ANSWER, said by the
   * list and applied by the ask. It holds no password (`PasswordHasher.isSet`) and need not use a
   * passkey (`SecondFactorGate.mustUse`).
   */
  private maySetPassword(account: User): boolean {
    return !this.hasher.isSet(account.password) && !this.gate.mustUse(account);
  }

  /**
   * Whether a page may ask the account to add a passkey right after a log-in: the product has that
   * prompt on (its registered answer, asked on the server), and the account may add a passkey
   * (`mayAdd`), holds none (`held`), need not use one, and is not held back until its email address
   * is confirmed.
   */
  private async promptAfterLogin(account: User, mayAdd: boolean, held: number): Promise<boolean> {
    return (
      mayAdd &&
      held === 0 &&
      !this.gate.mustUse(account) &&
      !new EmailConfirmation().holdsBack(account) &&
      (await new SignInMethods().passkeyPromptAfterLogin())
    );
  }

  /**
   * Which proofs the account may give for each act a confirmation is asked for: the answer of the
   * confirmations' one owner (`PasskeyConfirmations.proofs`), act by act, for an account that has
   * `held` passkeys. No rule of it is kept here.
   */
  private async proofs(account: User, held: number): Promise<PasskeyList['proofs']> {
    const of = (act: PasskeyConfirmationPurpose['act']) => this.confirmations.proofs(account, act, held);
    return { add: await of('add'), remove: await of('remove'), reset: await of('reset'), delete: await of('delete') };
  }

  /**
   * Whether the account may remove one of the `held` passkeys it has: an account that keeps its
   * last passkey (`keepsLast`) may not remove its only one. It is the rule `remove` applies inside
   * its own transaction, so what the list says of a passkey is what a removal then takes.
   */
  private async removable(account: User, held: number): Promise<boolean> {
    return !(held === 1 && (await this.keepsLast(account)));
  }

  /**
   * Whether the account keeps its last passkey: THE ONE ANSWER, asked by the list and by the
   * removal. An account that must use a passkey keeps one (`SecondFactorGate.mustUse`). So does an
   * account that holds no password (`PasswordHasher.isSet`) and is tied to no company
   * (`LinkedIdentities.providersOf`): its last passkey is the one way it has left to log in. The
   * ties are read only for an account that holds no password.
   */
  private async keepsLast(account: User): Promise<boolean> {
    if (this.gate.mustUse(account)) {
      return true;
    }

    return !this.hasher.isSet(account.password) && (await this.ties.providersOf(account.id)).length === 0;
  }

  /** A passkey as its owner's list shows it: no key, no credential id. */
  private view(passkey: UserPasskey, removable: boolean): PasskeyView {
    return {
      id: passkey.id,
      name: passkey.name,
      created: passkey.created,
      lastUsedAt: passkey.lastUsedAt ?? null,
      backedUp: passkey.backedUp,
      removable,
    };
  }

  /** Whether a client's value is a row id's shape: text, and not blank — never anything else as a filter. */
  private isId(value: unknown): value is string {
    return typeof value === 'string' && value.length > 0;
  }
}
