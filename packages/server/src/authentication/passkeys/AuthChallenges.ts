import { createHash } from 'crypto';
import moment, { Moment } from 'moment';
import { getDbAsSystem, QueryBuilderFactory } from '@proteinjs/db';
import { AuthChallenge, AuthChallengeKind, SignInProviderKey, tables } from '@proteinjs/user';
import { MailedTokenValue } from '../MailedTokenValue';

/**
 * What a sign-in step's challenge was made for:
 * - `signin` — the passkey step of a sign-in, for an account that has a passkey;
 * - `first` — the first passkey's registration inside a sign-in, for an account that has none.
 */
export type SignInChallengePurpose = 'signin' | 'first';

/**
 * What a challenge made inside a session was made for:
 * - `confirm-add`, `confirm-remove`, `confirm-reset` — a signed-in person's fresh assertion before
 *   an act on passkeys: adding one, removing one (the challenge names which), resetting another
 *   person's (the challenge names whose);
 * - `confirm-delete` — a signed-in person's fresh assertion before the deletion of their own
 *   account;
 * - `add` — a signed-in person's registration of a passkey.
 */
export type SessionChallengePurpose = 'confirm-add' | 'confirm-remove' | 'confirm-reset' | 'confirm-delete' | 'add';

/** What a challenge was made for. A challenge made for one purpose is refused for any other. */
export type AuthChallengePurpose = SignInChallengePurpose | SessionChallengePurpose;

/** What a sign-in step's challenge row remembers between the step's two requests (the row's `payload`). */
export type AuthChallengePayload = {
  /** The WebAuthn challenge the authenticator signs, base64url. */
  challenge: string;
  purpose: SignInChallengePurpose;
  /** When the password was proven (ISO 8601): the step's five minutes run from here, however many challenges it takes. */
  passwordProvenAt: string;
  /** Which try of the step this challenge is: 1, then one more for each refusal answered with a new challenge. */
  attempt: number;
};

/** What a challenge made inside a session remembers besides its WebAuthn challenge. */
export type SessionChallengeMemo = {
  /** A confirmation of a removal or a reset: the passkey or the person it was made for. */
  subject?: string;
  /** An add: whether a confirmation was proven when it began — the account had a passkey then. */
  confirmed?: boolean;
};

/** The row's `payload` for a challenge made inside a session. */
type SessionChallengePayload = SessionChallengeMemo & {
  challenge: string;
  purpose: SessionChallengePurpose;
  /** The SHA-256 of the id of the session the challenge was made in, hex: the id itself is a credential and is not kept. */
  session: string;
};

/**
 * What a challenge that names no account was made for:
 * - `passkey-login` — a log-in by a passkey alone, begun before anyone is known.
 */
export type AnonymousChallengePurpose = 'passkey-login';

/** The row's `payload` for a challenge that names no account. */
type AnonymousChallengePayload = { challenge: string; purpose: AnonymousChallengePurpose };

/**
 * The row's `payload` for a try at signing in with a company. The code verifier and the nonce
 * stand in it from the start until what the company's answer came to is kept, and not after.
 */
type ProviderTryPayload = {
  /** The company chosen. */
  provider: SignInProviderKey;
  codeVerifier?: string;
  nonce?: string;
  /** Where the browser is sent once the company has answered. */
  landing: string;
  /** The SHA-256 of the try's token, hex: the token is in the browser that began the try and is not kept. */
  token: string;
  /** What the company's answer came to, once it has been dealt with. */
  kept?: object;
  /**
   * Only for a try that is to confirm an act of a signed-in person, whose account the row's own
   * account column names: the act, and the SHA-256 of the id of the session the try was begun in,
   * hex. Both stand in the row from its start to its end.
   */
  act?: string;
  session?: string;
  /**
   * Present, and true, only for a try that returns to the product's own app once the company has
   * answered. It stands in the row from its start to its end.
   */
  returnsToApp?: true;
};

/** Who begins a try that is to confirm an act: the account, the session it is begun in, and the act. */
export type ConfirmingTry = { userId: string; sessionId: string; act: string };

/**
 * What the row of a try that is to confirm an act says of who began it: the account, the act, the
 * session by the name a row knows a session by (`madeInSession`), and the moment the try lapses.
 * A part the row does not hold is an empty text, which is no account, no act and no session.
 */
export type ConfirmingTryRow = { userId: string; act: string; session: string; expiresAt: Moment };

/** A try at signing in with a company, as it was begun: the values its start hands on, and when the try lapses. */
export type MintedProviderTry = {
  /** The try's token, for the browser that began the try. */
  token: string;
  /** The value the company carries back with its answer. */
  carried: string;
  codeVerifier: string;
  nonce: string;
  expiresAt: Moment;
};

/** A try whose answer was taken: the second value, and what the answer is checked with. */
export type AnsweredProviderTry = {
  /** The second one-time value, for the browser that carried the answer. */
  second: string;
  provider: SignInProviderKey;
  codeVerifier: string;
  nonce: string;
  landing: string;
  expiresAt: Moment;
  /** Present only for a try that is to confirm an act: what its row says of who began it. */
  confirming?: ConfirmingTryRow;
  /** Present, and true, only for a try whose row says it returns to the product's own app. */
  returnsToApp?: true;
};

/**
 * A try a claim took: spent by the claim, whatever happens next. `kept` is absent where nothing
 * was kept of an answer. `confirming` is present only for a try that is to confirm an act, and
 * for every such try: what its row says of who began it. `returnsToApp` is present, and true,
 * only for a try whose row says it returns to the product's own app.
 */
export type ClaimedProviderTry = {
  provider: SignInProviderKey;
  landing: string;
  kept?: object;
  confirming?: ConfirmingTryRow;
  returnsToApp?: true;
};

/**
 * The row's `payload` for a try at signing in with a company through a sheet of the device's own:
 * the company chosen, the nonce the sheet is asked with, and the page the try began on.
 */
type ProviderSheetPayload = {
  provider: SignInProviderKey;
  nonce: string;
  landing: string;
};

/** A try through a sheet of the device's own, as it was begun: the values its start hands on, and when the try lapses. */
export type MintedProviderSheet = {
  /** The try's token, for the browser that began the try. */
  token: string;
  /** The value the sheet is asked with, which its signed answer must repeat. */
  nonce: string;
  expiresAt: Moment;
};

/** A try through a sheet of the device's own that a claim took: spent by the claim, whatever happens next. */
export type ClaimedProviderSheet = {
  provider: SignInProviderKey;
  nonce: string;
  landing: string;
};

/**
 * The row's `payload` for the confirmation that a sign-in with a company earned a signed-in
 * person: the company, the act as a challenge's purpose, and the session, as a challenge made
 * inside a session names it. Nothing of the company's answer.
 */
type ProviderConfirmationPayload = {
  provider: SignInProviderKey;
  purpose: SessionChallengePurpose;
  session: string;
};

/**
 * The row's `payload` for what a company's answer proved of a person, kept for one log-in: what
 * the row is minted with, and what its claim resolves to.
 */
export type KeptForLogInPayload = {
  /** The company the answer came from. */
  provider: SignInProviderKey;
  /** The company's stable id for the person, as the library forms it for that company. */
  subject: string;
  /** The email address the company shared, as a label: handed, and kept, only where the company proves it. */
  email?: string;
  /**
   * An email address the company shared and does not prove, in a member of its own: handed, and
   * kept, only where an account may be made from this row. It is never under `email`, so nothing
   * that reads `email` reads an address the company does not prove.
   */
  emailNotProven?: string;
  /** The person's name, where the company sent one beside its answer: what an account made from this row is named. */
  name?: string;
};

/**
 * The row's `payload` for where a sign-in returns to, kept for an account until its email address
 * is confirmed: the place, as text, and nothing else.
 */
type KeptForConfirmationPayload = {
  /** The place: a path of this site with its query, as the one that kept it judged it. */
  returnTo: string;
};

/** Who a challenge made inside a session is for: the account, the session it was made in, and the purpose. */
export type SessionChallengeHolder = { userId: string; sessionId: string; purpose: SessionChallengePurpose };

/** A challenge to mint: its kind, the account it is for, what it remembers, and when it lapses. */
export type AuthChallengeMint = {
  kind: AuthChallengeKind;
  userId: string;
  payload: AuthChallengePayload;
  expiresAt: Moment;
};

/** A challenge a claim took: spent by the claim, whatever happens next. */
export type ClaimedAuthChallenge = { userId: string; payload: AuthChallengePayload; expiresAt: Moment };

/** A challenge made inside a session, as a claim by its holder took it: the WebAuthn challenge and what it remembered. */
export type ClaimedSessionChallenge = SessionChallengeMemo & { challenge: string };

/**
 * The ONE owner of the `auth_challenge` rows: the table has no door on either api, so every read
 * and write of it is made here, as system, and nowhere else in the package.
 *
 * A challenge is handed out as a token — a bearer value of the mailed tokens' shape and form at
 * rest (`MailedTokenValue`: 32 bytes of the platform CSPRNG; the row holds its SHA-256, never the
 * token, so a read of the table yields nothing that can be presented). It is single-use: a claim
 * is ONE conditional update that stamps `consumedAt` where it is empty, the kind is the one named
 * and the row has not lapsed — so two presentations of one token cannot both claim it, and a row a
 * claim took is spent whether the step it opens then passes or fails. A claim answers the row
 * only when it was made for the purpose named; the account a row names is the only account a
 * claimed challenge speaks for.
 *
 * A challenge made INSIDE A SESSION (`mintInSession`) is bound to that session as well: the row
 * remembers the SHA-256 of the session's id, and `claimInSession` answers it only to the same
 * account in the same session, for the same purpose. It lives five minutes from its minting.
 * A SESSION HOLDS AT MOST ONE OF THEM PER PURPOSE: minting one removes, in the same transaction,
 * whatever the session held for that purpose — so a signed-in account cannot pile rows up by
 * beginning again and again, and a step a later one replaced claims nothing.
 *
 * A challenge that NAMES NO ACCOUNT (`mintAnonymous`) is made before anyone is known: its row has
 * no account, remembers what it was made for, and lives five minutes from its minting.
 * `claimAnonymous` answers it once, for that purpose, and only where the row names no account: it
 * never answers a challenge made for an account, and `claim` and `claimInSession` never answer
 * one of these.
 *
 * A TRY AT SIGNING IN WITH A COMPANY (`mintProviderTry`) is a row in two kinds of its own, which
 * names no account where the try is to log a person in. It lives ten minutes from its start, and
 * nothing later moves that time. Three
 * one-time values belong to it, each minted here and none of them kept: the row is written under
 * the digest of the value the company carries back, it remembers the digest of the try's token,
 * which stays in the browser that began the try, and a second value is minted when the answer is
 * taken. THE COMPANY'S ANSWER IS TAKEN ONCE (`answerProviderTry`): ONE conditional update moves the
 * row to the answered kind and its token column to the digest of the second value, so the carried
 * value finds no row again. It is the first thing done with an answer, before the company is asked
 * anything. What the answer came to is then written into the row (`keepProviderAnswer`), and the
 * code verifier and the nonce leave it. The claim (`claimProviderTry`) is THE claim, by the second
 * value, and it answers only where the try's token is presented with it: a claim without that
 * token, or with another try's, has spent the row and is answered nothing. None of the pairs above
 * answers a row of these two kinds, and these methods answer no row of theirs. A try that lapsed
 * with no answer taken can still be read by the value the company carries back
 * (`landingOfLapsedTry`): the read answers the landing its row holds and nothing else of the row.
 * It writes nothing, so the row stays as it stood until the sweep removes it.
 *
 * A TRY THAT IS TO CONFIRM AN ACT of a signed-in person is such a try, begun by that person
 * (`mintProviderTry`, with who begins it): its row names the account in the row's own account
 * column, and remembers the act and the SHA-256 of the id of the session it was begun in. It
 * lives five minutes from its start, and nothing later moves that time. It is told from a try
 * that logs a person in by its row alone: every answer of these methods for such a row says who
 * began it (`confirming`), and for any other row says nothing of it; the read of a lapsed try
 * answers a landing alone, for such a row as for any other.
 *
 * A TRY THAT RETURNS TO THE PRODUCT'S OWN APP is such a try too, of either sort, begun with that
 * said (`mintProviderTry`): its row holds that it returns to an app, from its start to its end,
 * and nothing else of the row differs. Every answer of these methods for such a row says so
 * (`returnsToApp`), and for any other row says nothing of it; the read of a lapsed try answers a
 * landing alone, and none for such a row.
 *
 * WHAT A COMPANY'S ANSWER PROVED OF A PERSON, KEPT FOR ONE LOG-IN (`mintKeptForLogIn`), is a row
 * that names no account, in a kind of its own. It holds the company, the company's id for the
 * person and, where the company proves it, the email address the company shared, as a label;
 * and the person's name, where the company sent one beside its answer. An address the company
 * does not prove is held only in a member of its own (`emailNotProven`), for the making of an
 * account to read, and never under the label's name. It holds no token of the
 * company's, and nothing else of its answer. It is written under the digest of a
 * value minted here, and it lives ten minutes from its minting; nothing later moves that time.
 * `claimKeptForLogIn` is THE claim, by that value, so what was kept is handed out once. None of the
 * methods above answers a row of this kind, and this pair answers no row of theirs.
 *
 * THE CONFIRMATION THAT A SIGN-IN WITH A COMPANY EARNED (`mintProviderConfirmation`) is a
 * challenge made inside a session, in a kind of its own: bound to the account, the session and
 * the act, as every challenge made inside a session is, and a session holds one of them for an
 * act. Its row names the company and holds nothing of the company's answer. It lapses when the
 * try that earned it would have, never later. `claimProviderConfirmation` is THE claim, by its
 * value and as its holder. None of the methods above answers a row of this kind, and this pair
 * answers no row of theirs.
 *
 * A TRY AT SIGNING IN WITH A COMPANY THROUGH A SHEET OF THE DEVICE'S OWN (`mintProviderSheet`) is
 * a row that names no account, in a kind of its own. It holds the company, a nonce minted here,
 * which the sheet is asked with and its signed answer must repeat, and the page the try began on.
 * No value of it travels to the company: the row is written under the digest of the try's token,
 * which stays in the browser that began the try. It lives five minutes from its start, and
 * nothing later moves that time. `claimProviderSheet` is THE claim, by that token, so a try takes
 * one answer: the nonce a claim hands on is the claimed row's own and no other row's. None of the
 * methods above answers a row of this kind, and this pair answers no row of theirs.
 *
 * WHERE A SIGN-IN RETURNS TO, KEPT FOR AN ACCOUNT UNTIL ITS EMAIL ADDRESS IS CONFIRMED
 * (`keepForConfirmation`), is a row that names its account, in a kind of its own. It is no
 * challenge, and nothing is presented for it. It holds the place as text and nothing else, an
 * account holds one of them, the last one kept, and it lives seven days from its keep. It is
 * written by the class's own insert, and the token that insert resolves to is dropped: no token of
 * the row exists anywhere, so no claim by a token answers it. `claimKeptForConfirmation` is THE
 * claim, by the account: it answers the place only of a row that has not lapsed, and it removes
 * the account's rows of the kind, so a place is answered once. `dropKeptForConfirmation` removes
 * them and answers nothing. None of the methods above answers a row of this kind, and these three
 * answer no row of theirs.
 */
export class AuthChallenges {
  /** The life of a challenge made inside a session, from its minting. */
  private static readonly SESSION_LIFE_MINUTES = 5;
  /** The life of a challenge that names no account, from its minting. */
  private static readonly ANONYMOUS_LIFE_MINUTES = 5;
  /** The life of a try at signing in with a company, from its start. */
  private static readonly PROVIDER_TRY_LIFE_MINUTES = 10;
  /** The life of a try that is to confirm an act of a signed-in person, from its start. */
  private static readonly CONFIRMING_TRY_LIFE_MINUTES = 5;
  /** The life of what a company's answer proved, kept for one log-in, from its minting. */
  private static readonly KEPT_FOR_LOG_IN_LIFE_MINUTES = 10;
  /** The life of a try at signing in with a company through a sheet of the device's own, from its start. */
  private static readonly PROVIDER_SHEET_LIFE_MINUTES = 5;
  /** The kind of a try at signing in with a company until its answer is taken, and the kind it is of after. */
  private static readonly PROVIDER_TRY_BEGUN: AuthChallengeKind = 'provider_sign_in';
  private static readonly PROVIDER_TRY_ANSWERED: AuthChallengeKind = 'provider_sign_in_answered';
  /** The kind of what a company's answer proved, kept for one log-in. */
  private static readonly KEPT_FOR_LOG_IN: AuthChallengeKind = 'kept_for_log_in';
  /** The kind of the confirmation that a sign-in with a company earned a signed-in person. */
  private static readonly PROVIDER_CONFIRMATION: AuthChallengeKind = 'provider_confirmation';
  /** The kind of a try at signing in with a company through a sheet of the device's own. */
  private static readonly PROVIDER_SHEET: AuthChallengeKind = 'provider_sheet';
  /**
   * The life of where a sign-in returns to, kept for an account until its address is confirmed,
   * from its keep: seven days, the life of the mailed link that confirms the address
   * (`EmailVerificationToken.LIFETIME_DAYS`).
   */
  private static readonly KEPT_FOR_CONFIRMATION_LIFE_DAYS = 7;
  /** The kind of where a sign-in returns to, kept for an account until its address is confirmed. */
  private static readonly KEPT_FOR_CONFIRMATION: AuthChallengeKind = 'kept_for_confirmation';

  /** Mint a challenge; resolves to its token — the only time the token exists on the server. */
  async mint(challenge: AuthChallengeMint): Promise<string> {
    return await this.insert(challenge.kind, challenge.userId, challenge.payload, challenge.expiresAt);
  }

  /**
   * Mint a challenge inside a session, for `holder` alone: `challenge` is the WebAuthn challenge
   * the authenticator signs, `memo` what else the row remembers. It REPLACES what the session
   * held for the same purpose, in one transaction: the earlier rows go and this one is written
   * together, or neither happens. Resolves to its token.
   */
  async mintInSession(
    kind: AuthChallengeKind,
    holder: SessionChallengeHolder,
    challenge: string,
    memo: SessionChallengeMemo = {}
  ): Promise<string> {
    const payload: SessionChallengePayload = {
      ...memo,
      challenge,
      purpose: holder.purpose,
      session: this.sessionDigest(holder.sessionId),
    };
    return await getDbAsSystem().runTransaction(async () => {
      await this.withdraw(kind, holder.userId, payload);
      return await this.insert(
        kind,
        holder.userId,
        payload,
        moment().add(AuthChallenges.SESSION_LIFE_MINUTES, 'minutes')
      );
    });
  }

  /**
   * Claim the challenge `presented` names: of `kind`, unclaimed and unlapsed, made for `purpose`.
   * Resolves to what it remembers, or undefined when there is nothing to claim — a value that is
   * not a token (refused before any lookup), an unknown one, one already claimed, a lapsed one,
   * one of another kind, or one made for another purpose (which the claim has then spent).
   */
  async claim(
    presented: unknown,
    kind: AuthChallengeKind,
    purpose: SignInChallengePurpose
  ): Promise<ClaimedAuthChallenge | undefined> {
    const row = await this.take(presented, kind);
    const payload = row?.payload as AuthChallengePayload | undefined;
    if (!row?.userId || payload?.purpose !== purpose) {
      return undefined;
    }

    return { userId: row.userId, payload, expiresAt: row.expiresAt };
  }

  /**
   * Claim a challenge made inside a session, as `holder`: resolves to what it remembers only when
   * the row was minted for this account, in this session, for this purpose — and to undefined for
   * everything `claim` refuses, for another account's challenge, for one made in another session
   * and for one made for another purpose (each of which the claim has then spent).
   */
  async claimInSession(
    presented: unknown,
    kind: AuthChallengeKind,
    holder: SessionChallengeHolder
  ): Promise<ClaimedSessionChallenge | undefined> {
    const session = this.sessionDigest(holder.sessionId);
    const row = await this.take(presented, kind);
    const payload = row?.payload as SessionChallengePayload | undefined;
    if (
      !row ||
      !payload ||
      row.userId !== holder.userId ||
      payload.purpose !== holder.purpose ||
      payload.session !== session
    ) {
      return undefined;
    }

    return { challenge: payload.challenge, subject: payload.subject, confirmed: payload.confirmed };
  }

  /**
   * Mint a challenge that names no account, for `purpose`: `challenge` is the WebAuthn challenge
   * the authenticator signs. It lives five minutes from its minting. Resolves to its token and
   * to the moment it lapses.
   */
  async mintAnonymous(
    kind: AuthChallengeKind,
    purpose: AnonymousChallengePurpose,
    challenge: string
  ): Promise<{ token: string; expiresAt: Moment }> {
    const payload: AnonymousChallengePayload = { challenge, purpose };
    const expiresAt = moment().add(AuthChallenges.ANONYMOUS_LIFE_MINUTES, 'minutes');
    const token = MailedTokenValue.mint();
    await getDbAsSystem().insert(tables.AuthChallenge, {
      kind,
      tokenHash: MailedTokenValue.digest(token),
      payload,
      expiresAt,
    });
    return { token, expiresAt };
  }

  /**
   * Claim a challenge that names no account: of `kind`, unclaimed and unlapsed, made for
   * `purpose`, and only where its row names no account. Resolves to the WebAuthn challenge it
   * remembers, or undefined when there is nothing to claim: everything `claim` refuses, a row
   * that names an account, and one made for another purpose (each of which the claim has then
   * spent).
   */
  async claimAnonymous(
    presented: unknown,
    kind: AuthChallengeKind,
    purpose: AnonymousChallengePurpose
  ): Promise<string | undefined> {
    const row = await this.take(presented, kind);
    const payload = row?.payload as Partial<AnonymousChallengePayload> | undefined;
    if (!row || row.userId || payload?.purpose !== purpose || typeof payload.challenge !== 'string') {
      return undefined;
    }

    return payload.challenge;
  }

  /**
   * Begin a try at signing in with the company `provider`: one row that names no account, written
   * under the digest of the value the company will carry back, in the kind of a try that has no
   * answer yet. It remembers the company, the code verifier, the nonce, `landing` and the digest
   * of the try's token. It lives ten minutes from here, and nothing later moves that time.
   * Resolves to the values the start hands on — each minted here, the only time it exists on the
   * server — and to the moment the try lapses.
   *
   * With `confirming`, the try is to confirm an act of a signed-in person: its row names that
   * account in its own account column and remembers the act and the digest of the session's id,
   * and it lives five minutes from here.
   *
   * With `returnsToApp`, the try returns to the product's own app once the company has answered,
   * and its row holds that it does.
   */
  async mintProviderTry(
    provider: SignInProviderKey,
    landing: string,
    confirming?: ConfirmingTry,
    returnsToApp = false
  ): Promise<MintedProviderTry> {
    const token = MailedTokenValue.mint();
    const carried = MailedTokenValue.mint();
    const codeVerifier = MailedTokenValue.mint();
    const nonce = MailedTokenValue.mint();
    const payload: ProviderTryPayload = {
      provider,
      codeVerifier,
      nonce,
      landing,
      token: MailedTokenValue.digest(token),
      ...(confirming ? { act: confirming.act, session: this.sessionDigest(confirming.sessionId) } : {}),
      ...(returnsToApp ? { returnsToApp: true } : {}),
    };
    const life = confirming ? AuthChallenges.CONFIRMING_TRY_LIFE_MINUTES : AuthChallenges.PROVIDER_TRY_LIFE_MINUTES;
    const expiresAt = moment().add(life, 'minutes');
    await getDbAsSystem().insert(tables.AuthChallenge, {
      kind: AuthChallenges.PROVIDER_TRY_BEGUN,
      tokenHash: MailedTokenValue.digest(carried),
      ...(confirming ? { userId: AuthChallenges.accountNamed(confirming.userId) } : {}),
      payload,
      expiresAt,
    });
    return { token, carried, codeVerifier, nonce, expiresAt };
  }

  /**
   * Take the company's answer for the try `carried` names: ONE conditional update that finds the
   * row by the carried value's digest, in the kind of a try that has no answer yet, unclaimed and
   * unlapsed, and in the same update moves it to the answered kind and its token column to the
   * digest of a second one-time value minted here. So a try takes one answer and no second: the
   * carried value finds no row after it. Resolves to the second value and to what the answer is
   * checked with, or undefined when the update took no row — a value that is not a token (refused
   * before any lookup), an unknown one, a lapsed try, or one that has had its answer.
   */
  async answerProviderTry(carried: unknown): Promise<AnsweredProviderTry | undefined> {
    const presented = MailedTokenValue.parse(carried);
    if (presented === undefined) {
      return undefined;
    }

    const db = getDbAsSystem();
    const second = MailedTokenValue.mint();
    const answered = { kind: AuthChallenges.PROVIDER_TRY_ANSWERED, tokenHash: MailedTokenValue.digest(second) };
    const begun = this.open()
      .condition({ field: 'tokenHash', operator: '=', value: MailedTokenValue.digest(presented) })
      .condition({ field: 'kind', operator: '=', value: AuthChallenges.PROVIDER_TRY_BEGUN })
      .condition({ field: 'expiresAt', operator: '>', value: moment() });
    if ((await db.update(tables.AuthChallenge, answered, begun)) !== 1) {
      return undefined;
    }

    const row = await db.get(tables.AuthChallenge, { tokenHash: answered.tokenHash });
    const payload = row.payload as ProviderTryPayload & { codeVerifier: string; nonce: string };
    const confirming = this.confirmingOf(row);
    return {
      second,
      provider: payload.provider,
      codeVerifier: payload.codeVerifier,
      nonce: payload.nonce,
      landing: payload.landing,
      expiresAt: row.expiresAt,
      ...(confirming ? { confirming } : {}),
      ...(payload.returnsToApp === true ? { returnsToApp: true } : {}),
    };
  }

  /**
   * Read where a try that lapsed with no answer taken began: ONE query, which writes nothing, for
   * the row `carried` names by its digest, in the kind of a try that has no answer yet, unclaimed,
   * whose time has passed. Resolves to the landing that row holds and to nothing else of it; or
   * undefined where no such row is found (a value that is not a token, refused before any lookup,
   * an unknown one, a try still inside its time, or one that has had its answer), where the row
   * says the try returns to the product's own app, and where its landing is no text. The row is
   * left as it stood: its kind, its token column, its payload and its time.
   */
  async landingOfLapsedTry(carried: unknown): Promise<string | undefined> {
    const presented = MailedTokenValue.parse(carried);
    if (presented === undefined) {
      return undefined;
    }

    const lapsed = this.open()
      .condition({ field: 'tokenHash', operator: '=', value: MailedTokenValue.digest(presented) })
      .condition({ field: 'kind', operator: '=', value: AuthChallenges.PROVIDER_TRY_BEGUN })
      .condition({ field: 'expiresAt', operator: '<=', value: moment() });
    const [row] = await getDbAsSystem().query(tables.AuthChallenge, lapsed);
    const { landing, returnsToApp } = (row?.payload ?? {}) as Partial<ProviderTryPayload>;
    if (returnsToApp === true || typeof landing !== 'string' || landing.length === 0) {
      return undefined;
    }

    return landing;
  }

  /**
   * Keep in an answered try's row what the company's answer came to: a write that finds the row by
   * the second value's digest, in the answered kind and unclaimed, and that takes the code verifier
   * and the nonce out of the row as it writes `kept`. What the row says of a try that is to
   * confirm an act, and that a try returns to the product's own app, stay in it. Resolves to
   * whether a row was written.
   */
  async keepProviderAnswer(second: unknown, kept: object): Promise<boolean> {
    const presented = MailedTokenValue.parse(second);
    if (presented === undefined) {
      return false;
    }

    const db = getDbAsSystem();
    const [row] = await db.query(tables.AuthChallenge, this.answeredTry(presented));
    if (!row) {
      return false;
    }

    const { provider, landing, token, act, session, returnsToApp } = row.payload as ProviderTryPayload;
    const payload: ProviderTryPayload = {
      provider,
      landing,
      token,
      ...(act !== undefined ? { act } : {}),
      ...(session !== undefined ? { session } : {}),
      ...(returnsToApp === true ? { returnsToApp: true } : {}),
      kept,
    };
    return (await db.update(tables.AuthChallenge, { payload }, this.answeredTry(presented))) === 1;
  }

  /**
   * Claim an answered try: by the second value through THE claim (`take`), in the answered kind,
   * and then by the try's token, whose digest must be the one the row holds. Resolves to the
   * company, the landing and what was kept of the answer, or undefined when there is nothing to
   * claim: everything `take` refuses, and a try whose token is missing or is another try's, which
   * the claim has then spent. A claim that carries no second value reaches no row. For a try that
   * is to confirm an act, and for no other, it also resolves to what the row says of who began it;
   * and for a try that returns to the product's own app, and for no other, to that.
   */
  async claimProviderTry(second: unknown, token: unknown): Promise<ClaimedProviderTry | undefined> {
    const row = await this.take(second, AuthChallenges.PROVIDER_TRY_ANSWERED);
    const first = MailedTokenValue.parse(token);
    const payload = row?.payload as ProviderTryPayload | undefined;
    if (!row || !payload || first === undefined || payload.token !== MailedTokenValue.digest(first)) {
      return undefined;
    }

    const confirming = this.confirmingOf(row);
    return {
      provider: payload.provider,
      landing: payload.landing,
      kept: payload.kept,
      ...(confirming ? { confirming } : {}),
      ...(payload.returnsToApp === true ? { returnsToApp: true } : {}),
    };
  }

  /**
   * Whether `sessionId` is the session a row knows by `session` (what a row of a try that is to
   * confirm an act says of the session it was begun in). An id that is no text, and a row that
   * names no session, are no session.
   */
  madeInSession(sessionId: unknown, session: string): boolean {
    return typeof sessionId === 'string' && sessionId.length > 0 && this.sessionDigest(sessionId) === session;
  }

  /**
   * Mint the confirmation that a sign-in with the company `provider` earned, inside a session,
   * for `holder` alone: one row in a kind of its own, which names the company and holds nothing
   * of the company's answer. It REPLACES what the session held for the same act, in one
   * transaction, as every challenge made inside a session does. It lapses at `expiresAt`, the
   * moment the try that earned it would have lapsed. Resolves to its value: the only time the
   * value exists on the server.
   */
  async mintProviderConfirmation(
    holder: SessionChallengeHolder,
    provider: SignInProviderKey,
    expiresAt: Moment
  ): Promise<string> {
    const payload: ProviderConfirmationPayload = {
      provider,
      purpose: holder.purpose,
      session: this.sessionDigest(holder.sessionId),
    };
    return await getDbAsSystem().runTransaction(async () => {
      await this.withdraw(AuthChallenges.PROVIDER_CONFIRMATION, holder.userId, payload);
      return await this.insert(AuthChallenges.PROVIDER_CONFIRMATION, holder.userId, payload, expiresAt);
    });
  }

  /**
   * Claim the confirmation that a sign-in with a company earned, as `holder`: by its value through
   * THE claim (`take`), in its own kind. Resolves to the company the row names only when the row
   * was minted for this account, in this session, for this act, and to undefined for everything
   * `take` refuses, a second claim among them, and for another account's, another session's and
   * another act's (each of which the claim has then spent).
   */
  async claimProviderConfirmation(
    presented: unknown,
    holder: SessionChallengeHolder
  ): Promise<SignInProviderKey | undefined> {
    const session = this.sessionDigest(holder.sessionId);
    const row = await this.take(presented, AuthChallenges.PROVIDER_CONFIRMATION);
    const payload = row?.payload as Partial<ProviderConfirmationPayload> | undefined;
    if (
      !row ||
      !payload ||
      row.userId !== holder.userId ||
      payload.purpose !== holder.purpose ||
      payload.session !== session
    ) {
      return undefined;
    }

    return payload.provider;
  }

  /**
   * Keep, for one log-in, what a company's answer proved of a person: one row that names no
   * account, in a kind of its own, written under the digest of a value minted here. The row holds
   * the company, the company's id for the person and, each where `kept` carries one, the email
   * address the company shared and the person's name, and nothing else that `kept` carries. An
   * address the company does not prove is written in its own member, as `kept` carries it there.
   * It lives ten minutes from here, and nothing later moves that time. Resolves to the value (its
   * token, the only time it exists on the server) and to the moment the row lapses.
   */
  async mintKeptForLogIn(kept: KeptForLogInPayload): Promise<{ token: string; expiresAt: Moment }> {
    const payload: KeptForLogInPayload = { provider: kept.provider, subject: kept.subject };
    if (kept.email) {
      payload.email = kept.email;
    }
    if (kept.emailNotProven) {
      payload.emailNotProven = kept.emailNotProven;
    }
    if (kept.name) {
      payload.name = kept.name;
    }
    const expiresAt = moment().add(AuthChallenges.KEPT_FOR_LOG_IN_LIFE_MINUTES, 'minutes');
    const token = MailedTokenValue.mint();
    await getDbAsSystem().insert(tables.AuthChallenge, {
      kind: AuthChallenges.KEPT_FOR_LOG_IN,
      tokenHash: MailedTokenValue.digest(token),
      payload,
      expiresAt,
    });
    return { token, expiresAt };
  }

  /**
   * Claim what was kept for one log-in: by its value through THE claim (`take`), in its own kind.
   * Resolves to what the row holds, or undefined when there is nothing to claim: everything `take`
   * refuses, a second claim among them.
   */
  async claimKeptForLogIn(presented: unknown): Promise<KeptForLogInPayload | undefined> {
    const row = await this.take(presented, AuthChallenges.KEPT_FOR_LOG_IN);
    return row?.payload as KeptForLogInPayload | undefined;
  }

  /**
   * Begin a try at signing in with the company `provider` through a sheet of the device's own: one
   * row that names no account, in a kind of its own, written under the digest of the try's token.
   * It holds the company, a nonce minted here, and `landing`, the page the try began on. It lives
   * five minutes from here, and nothing later moves that time. Resolves to the token and the nonce
   * (each minted here, the only time it exists on the server) and to the moment the try lapses.
   */
  async mintProviderSheet(provider: SignInProviderKey, landing: string): Promise<MintedProviderSheet> {
    const token = MailedTokenValue.mint();
    const nonce = MailedTokenValue.mint();
    const payload: ProviderSheetPayload = { provider, nonce, landing };
    const expiresAt = moment().add(AuthChallenges.PROVIDER_SHEET_LIFE_MINUTES, 'minutes');
    await getDbAsSystem().insert(tables.AuthChallenge, {
      kind: AuthChallenges.PROVIDER_SHEET,
      tokenHash: MailedTokenValue.digest(token),
      payload,
      expiresAt,
    });
    return { token, nonce, expiresAt };
  }

  /**
   * Claim a try through a sheet of the device's own: by its token through THE claim (`take`), in
   * its own kind. Resolves to the company, the nonce and the landing the row holds, or undefined
   * when there is nothing to claim: everything `take` refuses, a second claim among them.
   */
  async claimProviderSheet(presented: unknown): Promise<ClaimedProviderSheet | undefined> {
    const row = await this.take(presented, AuthChallenges.PROVIDER_SHEET);
    if (!row) {
      return undefined;
    }

    const { provider, nonce, landing } = row.payload as ProviderSheetPayload;
    return { provider, nonce, landing };
  }

  /**
   * Keep where a sign-in returns to (`returnTo`) for the account `userId`, until its email address
   * is confirmed. In one transaction the account's rows of this kind are removed and one is
   * written, so an account holds one place, the last one kept: both happen, or neither. The row is
   * written by the class's own insert, and the token it resolves to is dropped here: nothing holds
   * it. It lives seven days from here. The caller has judged the place; nothing of it is read here.
   */
  async keepForConfirmation(userId: string, returnTo: string): Promise<void> {
    const payload: KeptForConfirmationPayload = { returnTo };
    await getDbAsSystem().runTransaction(async () => {
      await this.dropKeptForConfirmation(userId);
      await this.insert(
        AuthChallenges.KEPT_FOR_CONFIRMATION,
        userId,
        payload,
        moment().add(AuthChallenges.KEPT_FOR_CONFIRMATION_LIFE_DAYS, 'days')
      );
    });
  }

  /**
   * Claim what was kept for the account's confirmation: resolves to the place of a row that has
   * not lapsed, and removes the account's rows of this kind, in one transaction, so a place is
   * answered once. Resolves to undefined where nothing is kept for the account, and where what
   * was kept has lapsed and the sweep has not reached it yet: a lapsed row is removed here all the
   * same, and never answered.
   */
  async claimKeptForConfirmation(userId: string): Promise<string | undefined> {
    const db = getDbAsSystem();
    const kept = await db.runTransaction(async () => {
      const rows = await db.query(tables.AuthChallenge, this.keptForConfirmationOf(userId));
      if (rows.length > 0) {
        await db.delete(tables.AuthChallenge, this.keptForConfirmationOf(userId));
      }
      return rows;
    });
    const now = moment();
    const standing = kept.find((row) => moment(row.expiresAt).isAfter(now));
    const returnTo = (standing?.payload as Partial<KeptForConfirmationPayload> | undefined)?.returnTo;
    return typeof returnTo === 'string' ? returnTo : undefined;
  }

  /**
   * Remove what is kept for the account's confirmation, answered or not, lapsed or not. It opens
   * no transaction of its own: a caller that removes it together with other writes does so inside
   * the one it holds.
   */
  async dropKeptForConfirmation(userId: string): Promise<void> {
    await getDbAsSystem().delete(tables.AuthChallenge, this.keptForConfirmationOf(userId));
  }

  /**
   * Void every challenge of `kind` still open for the account — the ones a claim has not taken:
   * what an account's first enrollment does to its other register challenges, so one handed out
   * before the account enrolled opens nothing after. Resolves to the number voided.
   */
  async voidOthers(userId: string, kind: AuthChallengeKind): Promise<number> {
    const others = this.open()
      .condition({ field: 'userId', operator: '=', value: userId })
      .condition({ field: 'kind', operator: '=', value: kind });
    return await getDbAsSystem().update(tables.AuthChallenge, { consumedAt: moment() }, others);
  }

  /** Remove the rows that have lapsed, claimed or not; resolves to the number removed. */
  async sweep(): Promise<number> {
    const db = getDbAsSystem();
    if (!(await db.tableExists(tables.AuthChallenge))) {
      return 0;
    }

    const lapsed = new QueryBuilderFactory()
      .getQueryBuilder(tables.AuthChallenge)
      .condition({ field: 'expiresAt', operator: '<=', value: moment() });
    return await db.delete(tables.AuthChallenge, lapsed);
  }

  /**
   * Remove what a session holds for one purpose: every row of `kind` the account has that was made
   * in the session `made` names, for the purpose it names — claimed or not, so the session holds
   * one row for that purpose once the mint that asked has written its own. The session and the
   * purpose live in the payload, so the account's rows of the kind are read (by their index) and
   * matched here.
   */
  private async withdraw(
    kind: AuthChallengeKind,
    userId: string,
    made: Pick<SessionChallengePayload, 'session' | 'purpose'>
  ): Promise<void> {
    const db = getDbAsSystem();
    const ofTheKind = new QueryBuilderFactory()
      .getQueryBuilder<AuthChallenge>(tables.AuthChallenge)
      .condition({ field: 'userId', operator: '=', value: userId })
      .condition({ field: 'kind', operator: '=', value: kind });
    const held = (await db.query(tables.AuthChallenge, ofTheKind)).filter((row) => {
      const payload = row.payload as Partial<SessionChallengePayload>;
      return payload.session === made.session && payload.purpose === made.purpose;
    });
    if (held.length === 0) {
      return;
    }

    const theHeld = new QueryBuilderFactory()
      .getQueryBuilder<AuthChallenge>(tables.AuthChallenge)
      .condition({ field: 'id', operator: 'IN', value: held.map((row) => row.id) });
    await db.delete(tables.AuthChallenge, theHeld);
  }

  /** Write one challenge row; resolves to its token. */
  private async insert(kind: AuthChallengeKind, userId: string, payload: object, expiresAt: Moment): Promise<string> {
    const token = MailedTokenValue.mint();
    await getDbAsSystem().insert(tables.AuthChallenge, {
      kind,
      tokenHash: MailedTokenValue.digest(token),
      userId,
      payload,
      expiresAt,
    });
    return token;
  }

  /**
   * THE claim: one conditional update that spends the row `presented` names when it is of `kind`,
   * unclaimed and unlapsed. Resolves to the spent row, or undefined when the update took none.
   */
  private async take(presented: unknown, kind: AuthChallengeKind): Promise<AuthChallenge | undefined> {
    const token = MailedTokenValue.parse(presented);
    if (token === undefined) {
      return undefined;
    }

    const db = getDbAsSystem();
    const tokenHash = MailedTokenValue.digest(token);
    const now = moment();
    const open = this.open()
      .condition({ field: 'tokenHash', operator: '=', value: tokenHash })
      .condition({ field: 'kind', operator: '=', value: kind })
      .condition({ field: 'expiresAt', operator: '>', value: now });
    if ((await db.update(tables.AuthChallenge, { consumedAt: now }, open)) !== 1) {
      return undefined;
    }

    return await db.get(tables.AuthChallenge, { tokenHash });
  }

  /** The rows no claim has taken — the start of every conditional write. */
  private open() {
    return new QueryBuilderFactory()
      .getQueryBuilder<AuthChallenge>(tables.AuthChallenge)
      .condition({ field: 'consumedAt', operator: 'IS NULL' });
  }

  /** The account's rows of where a sign-in returns to, kept for its confirmation: every one, lapsed or not. */
  private keptForConfirmationOf(userId: string) {
    return new QueryBuilderFactory()
      .getQueryBuilder<AuthChallenge>(tables.AuthChallenge)
      .condition({ field: 'userId', operator: '=', value: userId })
      .condition({ field: 'kind', operator: '=', value: AuthChallenges.KEPT_FOR_CONFIRMATION });
  }

  /** The unclaimed row of an answered try, by its second value: what is kept of an answer is written to it. */
  private answeredTry(second: string) {
    return this.open()
      .condition({ field: 'tokenHash', operator: '=', value: MailedTokenValue.digest(second) })
      .condition({ field: 'kind', operator: '=', value: AuthChallenges.PROVIDER_TRY_ANSWERED });
  }

  /**
   * What the row of a try says of who began it, where the try is to confirm an act: a row that
   * names an account, an act or a session is such a try, and a part it does not hold is an empty
   * text. Undefined for a try that is to log a person in, whose row names none of the three.
   */
  private confirmingOf(row: AuthChallenge): ConfirmingTryRow | undefined {
    const { act, session } = row.payload as Partial<ProviderTryPayload>;
    if (!row.userId && act === undefined && session === undefined) {
      return undefined;
    }

    return {
      userId: row.userId ?? '',
      act: typeof act === 'string' ? act : '',
      session: typeof session === 'string' ? session : '',
      expiresAt: row.expiresAt,
    };
  }

  /** `userId` when it is an account's id, a text that is not empty: a row is never written for anything else. */
  private static accountNamed(userId: string): string {
    if (typeof userId !== 'string' || userId.length === 0) {
      throw new Error('A try that is to confirm an act names the account it is for: no account id was given');
    }

    return userId;
  }

  /** The name a row knows its session by: the SHA-256 of the session's id (plain, not the keyed log digest). */
  private sessionDigest(sessionId: string): string {
    if (typeof sessionId !== 'string' || sessionId.length === 0) {
      throw new Error('A challenge made inside a session names the session it is for: no session id was given');
    }

    return createHash('sha256').update(sessionId).digest('hex');
  }
}
