import moment, { Moment } from 'moment';
import { getDbAsSystem } from '@proteinjs/db';
import { Logger } from '@proteinjs/logger';
import { Session } from '@proteinjs/server-api';
import {
  PROVIDER_APP_RETURN_MEMBER,
  PROVIDER_RETURN_LAPSED,
  PROVIDER_RETURN_MARK,
  ProviderConfirmedAct,
  ProviderSignInBegun,
  ProviderSignInEnding,
  ProviderSignInFinished,
  ReturnPath,
  SignInProviderKey,
  User,
  UserAuth,
  routes,
  tables,
  uiRoutes,
} from '@proteinjs/user';
import { EmailConfirmation } from '../../services/EmailConfirmation';
import { ProviderCreateUserResult, Signup } from '../../services/Signup';
import { SignupAdmission, SignupAdmissionAnswer } from '../../services/SignupAdmission';
import { ClientAddress } from '../../throttle/ClientAddress';
import { RequestDigests } from '../../throttle/RequestDigests';
import { SignInThrottle, signInThrottle } from '../../throttle/SignInThrottle';
import { SignInMethods, SignInProviderHere } from '../EnabledSignInMethods';
import { JsonBody } from '../JsonBody';
import { SignInCompletion, UNABLE_TO_LOG_IN } from '../SignInCompletion';
import { SignedInAccount } from '../SignedInAccount';
import {
  AnsweredProviderTry,
  AuthChallenges,
  ConfirmingTryRow,
  KeptForLogInPayload,
  MintedProviderTry,
} from '../passkeys/AuthChallenges';
import { PasskeyConfirmations } from '../passkeys/PasskeyConfirmations';
import { AccountLinking, AccountLinkingDecision, AccountLinkingEnding } from './AccountLinking';
import { IdTokenVerifier, SignedAnswerRefusal } from './IdTokenVerifier';
import { KeptForLogIn } from './KeptForLogIn';
import { LinkedIdentities } from './LinkedIdentities';
import { ProvenIdentity, SignInProvider } from './SignInProvider';
import { SignInProviderDescriptions } from './SignInProviderDescriptions';

/** The form a company's answer arrives in: in the address of a GET, or as the posted form of a POST. */
export type ProviderAnswerForm = SignInProvider['answerForm'];

/** Why a try at this door opened no session: one entry of the door's own closed list, or of the check's. */
type ProviderSignInRefusal =
  | (typeof ProviderSignIn.REFUSALS)[keyof typeof ProviderSignIn.REFUSALS]
  | SignedAnswerRefusal
  | typeof JsonBody.REFUSAL;

/** What a refusal's line names beside its reason: the company, once it is known; the account, once one was reached. */
type RefusedTry = { provider?: SignInProviderKey; account?: User; companyError?: string };

/**
 * What the callback keeps in a try's row of the company's answer: what the answer proved of the
 * person, or the name the try ends under where it proved nothing.
 */
type KeptOfAnAnswer = { proved: ProvenIdentity } | { ending: 'did-not-finish' | 'cancelled' };

/** The fields of a company's answer that this door reads, each a text under its own length, or nothing. */
type CompanyAnswer = { carried?: string; code?: string; error?: string; issuer?: string };

/**
 * How a proof came to the one place that follows it (`completed`): at the finish of a try, with the
 * page the try began on as the try's own row keeps it; or kept for one log-in and claimed by the
 * third body, on the person's word that an account is to be made.
 */
type ProofArrival = { at: 'finish'; landing: string } | { at: 'create' };

/** A proof that is being followed: the company, what it proved of the person, and how the proof came. */
type FollowedProof = { provider: SignInProviderKey; proved: ProvenIdentity; arrival: ProofArrival };

/**
 * A SIGN-IN WITH A COMPANY: a person taps a company's button, proves who they are on the company's
 * own page, and comes back. It signs in an account that exists, and makes one where none does and
 * one may be made. Three requests, at two paths, and a fourth where the page asks first.
 *
 * THE START, `POST /user/provider-sign-in` with `{ provider, landing }`: the company's key, and
 * the address of the page the person is on. It begins a try (a row of the challenge table,
 * `AuthChallenges.mintProviderTry`), sets the try's token as a cookie, and answers `{ address }`:
 * the company's address for this try, built whole by the company's description (`SignInProvider`).
 * The page goes there. A browser that is already signed in is handed no try and answered `{}`.
 * The landing is kept only where the return rule reads it as a path of this site (`ReturnPath`),
 * that path is a page that finishes a sign-in, and it is short enough; the try's row holds the
 * rule's resolved form of it, never the value handed. For any other the log-in page stands in its
 * place: a start is never refused for its landing. A landing on the email confirmation's page is
 * kept as that page's path alone, with nothing of its query or its fragment.
 *
 * THE CALLBACK, `/user/provider-callback`: where the company sends the browser back, by GET for a
 * company that answers in the address and by POST for one that answers with a posted form. It
 * finds the try by the value the company carried back and by nothing else, and takes one answer
 * for a try (`AuthChallenges.answerProviderTry`). The company is the one the try's row names,
 * never one the answer or the address names, and the answer is checked with that company's
 * description alone (`IdTokenVerifier`). What the answer proved is kept in the row; an answer that
 * proved nothing is kept as the name the try ends under. The browser that carried the answer is
 * handed a second one-time value as a cookie, and is sent back to the page the try began on with
 * one mark in that page's query (`PROVIDER_RETURN_MARK`). A try that lapsed with no answer taken
 * is read and never taken (`AuthChallenges.landingOfLapsedTry`). The browser is then sent to the
 * page that try began on, with the mark saying so (`PROVIDER_RETURN_LAPSED`), and is handed no
 * cookie. A try that returns to the product's own app, and an answer for which no such row is
 * read, go to the log-in page with the plain mark. The callback reads no session and opens
 * none, and it answers every request itself, a failure of its own included: always a 303 with no
 * body that is never stored, because a browser arrives here as a whole page and a person is never
 * left on a page with no words.
 *
 * THE FINISH, `POST /user/provider-sign-in` with an empty body, which the page posts when it
 * comes back with the mark. The try is claimed only where both cookies are presented and both
 * name it (`AuthChallenges.claimProviderTry`): nothing of the request's body is read for it. So a
 * session opens only in a browser that both began the try and carried the company's answer. (A
 * try that returns to the product's own app is finished another way, said further down.) What
 * the answer proved then goes to ONE place (`completed`): the joining rules say which account the
 * sign-in reaches (`AccountLinking`), and the one end of every sign-in opens the session
 * (`SignInCompletion.signIn`). The finish is answered `{}` once a session stands, `{ ending }` (a
 * name from `PROVIDER_SIGN_IN_ENDINGS`, which the page puts into words) or `{ error }` (the
 * log-in's own sentence).
 *
 * A FIRST TIE of the company's id for the person to an account that existed is written only once
 * the one end has opened the session (`LinkedIdentities.tie`), so an account that was refused is
 * never tied. Where that write fails the session stands, and the next sign-in is joined by the
 * email again.
 *
 * WHAT IS KEPT FOR ONE LOG-IN. Where the company's answer verified and shared an email address,
 * and the sign-in ended with no account signed in (`no-account`, `can-create-account`,
 * `email-not-proven`, `not-joined`), what the answer proved is kept as a row of its own
 * (`AuthChallenges.mintKeptForLogIn`) and its value set as a cookie on the two log-in routes and
 * on this door's own path (`KeptForLogIn`): a log-in that follows in this browser can join the
 * company's sign-in to the account it opens, and the third body can make an account from it. The
 * email address is answered to the page, under the name `sharedEmail`, only where the company
 * proves it. It is kept where the company proves it; an address the company does not prove is
 * kept only where an account may be made from it, in a member of its own, which the making
 * reads. A log-in that joins never reads the address. Nothing is kept where the
 * company shared no address, where the account must use a passkey, where the person declined, or
 * where the try did not finish.
 *
 * WHERE NO ACCOUNT IS REACHED AT AN ADDRESS THE COMPANY PROVES, THE SIGN-IN MAY MAKE ONE. An
 * address at an account that waits (`EmailConfirmation.waits`) is met exactly as an address no
 * account holds: the joining rules are handed no holder for it (`rulesGive`). A try that began on
 * the sign-up page goes to the making at once. A try that began on any other page is asked first:
 * where the product's invite rule leaves sign-up open to the address (`Signup.inviteRequiredOf`),
 * the finish answers the ending `can-create-account` and keeps what the answer proved; where it
 * does not, the finish answers `no-account`, as it does where no account may be made. Which page
 * a try began on is read from the try's own row, never from a request.
 *
 * AN ADDRESS THE COMPANY DOES NOT PROVE joins nothing, whether or not an account holds it. Where
 * the product asks for the email confirmation (`EmailConfirmation.isRequired`) and its invite rule
 * leaves sign-up open to the address, the sign-in goes on as a sign-up at that address
 * (`notProven`): made at once for a try that began on the sign-up page, asked first on every other
 * page, as for an address the company proves. The one place an account's row is made answers it
 * as it answers a sign-up by the form at the same address: a new account, or a waiting one
 * started over, is not confirmed, is asked to confirm, and is mailed the confirmation's link; an
 * address in use is mailed that it is in use, and nothing of its account changes. What the door
 * then answers is ONE ENDING, `confirm-email`, with the company's key and the address the mail
 * went to (`sentTo`), the same whichever of those the making came to (`toConfirm`). No other
 * ending carries an address the company does not prove. Where the product does not ask for the
 * confirmation, and where sign-up is not open to the address, such a try ends `email-not-proven`
 * and nothing is made.
 *
 * THE THIRD BODY, `POST /user/provider-sign-in` with `{ create: true }`, is the person's word that
 * the account is to be made. That one member is all that is read of the body. What was kept is
 * read from its cookie, and every copy of that cookie is cleared, whatever follows. A browser that
 * is already signed in is answered `{}`, with nothing claimed or made. What was kept is then
 * claimed, once (`AuthChallenges.claimKeptForLogIn`): one claim ends both of its uses. What it
 * holds goes to the same one place (`completed`), where the tie and the holder are read afresh
 * and the joining rules are asked again before anything is made. Nothing is kept by a third body.
 *
 * THE MAKING is one method for both roads (`made`). The checks before an account is made are
 * asked first, told that the sign-up arrived through a company (`SignupAdmission`): a refusal
 * answers the sentence the person reads; a drop is answered as a try that did not finish; a rule
 * or a guard that fails, like a making that throws, is one error line and the answer `no-account`,
 * never in the words that were thrown. Then the one place an account's row is made makes it
 * (`Signup.createUser`): a new row with its first tie, or a waiting account started over. Where it
 * answers that the address is in use (another sign-up won, or the account stopped waiting, between
 * the read and the write), the joining rules are asked again, once, and what they give is the
 * try's answer: no second making is tried. An account that was made is handed to the one end of
 * every sign-in by the same method a reached account is (`handed`), and is answered as one is.
 *
 * A NAME BESIDE THE ANSWER. A company whose description says that the person's name may come
 * beside its answer (`SignInProvider.nameBesideAnswer`) is read for one at the callback, once its
 * answer has been held to the form that company answers in and has verified. No other company
 * is. The name is read from the one field the description names (`nameSent`): a text of at most
 * `NAME_FIELD_MAX_LENGTH` characters, read as data, of which the two members the description
 * names are taken and nothing else, each only where it is a text of at most
 * `NAME_PART_MAX_LENGTH` characters. Control characters are taken out of each part and its ends
 * trimmed, and the parts that stand are joined by one space. A field of any other shape is no
 * name, and the try goes on without one. The name is kept with what the answer proved, in the
 * try's row and in the row of what is kept for one log-in, and nowhere else: no line, no address,
 * no cookie and no answer of this door carries it. It proves nothing and decides nothing. It is
 * handed to the one place an account's row is made, with everything else the making starts with,
 * so it names an account only as that account is made or started over: a sign-in that reaches an
 * account that exists writes nothing of it.
 *
 * A SHEET OF THE DEVICE'S OWN. Where the product's own app raises a sheet of the device's own for
 * a company, and the product handed the ids that sheet's signed answer may be for
 * (`EnabledSignInProvider.sheetAudiences`), a sign-in runs on two requests at the door's own path,
 * and the browser goes to no page of the company.
 * - ITS START is the start, told by one member of its body, `sheet`, read as a plain yes. It
 *   stands behind the start's own questions, in their order: a browser that is already signed in,
 *   the client's window, whether the company is on. A try is then begun in a row of a kind of its
 *   own (`AuthChallenges.mintProviderSheet`), which names no account and lives five minutes; its
 *   token is set as the try's cookie; and the start answers `{ sheet }`: the nonce the sheet is
 *   asked with and, where this site's own client at the company is one of the ids the sheet's
 *   answer may be for, that client's id. No address of the company is built, and no value is
 *   carried to it. A start that names an act never begins such a try: a sign-in that is to
 *   confirm an act goes to the company's own page.
 * - ITS ANSWER is THE FOURTH BODY, `{ sheetAnswer, name? }`, which the page posts once the sheet
 *   has answered: the sheet's signed answer, a text of at most `CODE_MAX_LENGTH` characters (a
 *   longer one is read as nothing). The try is claimed by its cookie alone, once, before anything
 *   of the answer is checked (`AuthChallenges.claimProviderSheet`): an answer that fails its
 *   check has spent its try. The company is the one the try's row names. The answer is checked by
 *   the one importer, as an answer this site fetched is (`IdTokenVerifier.checkHanded`): for one
 *   of the ids the product handed for that company's sheet and no other, from a party the
 *   product handed where it handed any, and against the nonce of the claimed row. No code of the
 *   company is redeemed, and no token is taken back from such a try. What the answer proved then
 *   goes to the same ONE place (`completed`), with the page the try began on as its own row keeps
 *   it. Only for a company whose description says a name may come beside its answer, the name's
 *   two parts are read from the body's member `name` (`nameHanded`), made into a name as the
 *   parts a company sent are, and kept, handed on and never answered as that name is.
 * Where the product hands no sheet for the company, the start's member and the fourth body are
 * each answered 404, as a path that does not exist, with one line (`NOT_THERE`). A try through a
 * sheet and a try that goes to the company's page are rows of two kinds, each claimed by its own
 * method alone: neither is ever finished in the other's way.
 *
 * A SIGN-IN THAT RETURNS TO THE PRODUCT'S OWN APP. A page that runs inside the product's own app
 * cannot take a person to the company's page itself: the app opens the company's address in a
 * window of the device's own, which keeps other cookies than the page does. So the browser that
 * began such a try never carries the company's answer, and the try is finished another way. It
 * runs only where the product says its pages also run inside an app of its own
 * (`EnabledSignInProviders.appReturn`).
 * - ITS START is the start, with one more member of its body, `app`, read as a plain yes, behind
 *   the start's own questions in their order. The try's row holds that it returns to an app
 *   (`AuthChallenges.mintProviderTry`). Nothing else of a body says where a try returns: a
 *   scheme, a form or an address in it is not read.
 * - THE CALLBACK is the same callback, to its last step. For such a row it sets NO cookie, and
 *   sends the window to ONE address, written whole (`toTheApp`): this site's declared origin, the
 *   door's own fixed path (`routes.providerAppReturn`), and the try's second one-time value as
 *   the one member of its query (`PROVIDER_APP_RETURN_MEMBER`). It carries no landing, no
 *   company, no code and nothing of the answer. The device hands that address to the app that
 *   opened the window. Where the product handed its app's scheme, the address is that scheme with
 *   the same path and member after it. Which of the two it is, is the product's own answer, never
 *   anything of a request.
 * - THE DOOR'S OWN FIXED ADDRESS is no page. A browser that loads it is answered ONE FIXED THING,
 *   whatever the request carries and whatever is on (`appReturn`): a 303 with no body to the
 *   log-in page with no mark, never stored, that names no referrer. Nothing of the request is
 *   read, no line is written and nothing is counted.
 * - ITS FINISH is the finish, with one member of its body, `handed`: the value the app took from
 *   the window's own result. The finish presents ONE value to the claim: the body's member where
 *   the body carries one, else the answer's cookie; never both, and never one after the other.
 *   The try's token is the cookie's, as for every try. The two roads are then told apart by the
 *   claimed row alone: a row that returns to an app opens only where the value came in the body,
 *   and any other row only where it came in the cookie. Any other pair opens nothing: the try is
 *   spent, its one line, and the ending of a try that did not finish. What follows is what
 *   follows every finish, the road of a try that is to confirm an act among it.
 * Where the product hands no return to an app, the start's member and the finish's member are each
 * answered 404, as a path that does not exist, with one line; and a try that was begun before
 * sends its window to the log-in page with no mark, sets no cookie, and lapses.
 *
 * A SIGN-IN THAT IS TO CONFIRM AN ACT of a signed-in person runs on the same three requests, and
 * logs nobody in. Its start carries a third member, `act`, and is answered only for a browser
 * that is signed in, for the session's own account and never one the body names, and only where
 * the confirmations' one owner says that account may give that company for that act
 * (`PasskeyConfirmations.proofs`). A start that is not begun writes no row, sets no cookie and is
 * answered the ending `did-not-finish`. The try's row names the account, the act and the session
 * (`AuthChallenges.mintProviderTry`), and lives five minutes. Its landing may also be the one page
 * the product names for such a try (`EnabledSignInProviders.actReturnPage`). The company's
 * address for it carries what the company's description asks of such a try
 * (`SignInProvider.confirmingAsk`). The callback is the same callback: it reads no session and
 * opens none. Each of the three requests is counted against the client as every request here is,
 * and no session opens to forgive one.
 *
 * ITS FINISH IS A ROAD OF ITS OWN (`confirmed`), told from a log-in's by the try's row alone,
 * never by anything of the request. It answers a confirmation only where the browser is signed
 * in, the session's account is the row's, the session is the one the try was begun in, and the
 * company's id for the person, as the answer proved it, is tied to that same account. The email
 * the company shared is not read there. The confirmation is one value, minted by the
 * confirmations' owner for the act (`PasskeyConfirmations.providerConfirmed`), answered in the
 * body of this answer and nowhere else. An answer that names another account of the company ends
 * by a name of its own, `other-account`; anything else that does not hold ends as a try that did
 * not finish. This road never reaches the joining rules, the one end of a sign-in or the tie's
 * writer, keeps nothing for a log-in, and leaves the session as it was.
 *
 * THE COMPANY IS TOLD THAT AN ACCOUNT IS GOING at the callback of a try that is to confirm the
 * deletion of the account, and of no other try: only where the checked answer names the company's
 * id that is tied to the try's own account, the company is asked to take back the tokens of that
 * same exchange (`IdTokenVerifier.takeTokensBack`), at the address its description names for it.
 * The callback does not wait for the company and reads nothing of what it answers: a company that
 * was not told is one error line, and changes nothing a person meets.
 *
 * WHERE NO COMPANY IS ON (`SignInMethods`: the product's registered answer) the start and the
 * finish answer 404, as a path that does not exist, and the callback sends the browser to the
 * log-in page with no mark, having read nothing.
 *
 * THE START AND THE FINISH READ THEIR BODY AS JSON AND AS NOTHING ELSE (`JsonBody`), as the log-in
 * route reads its own: a body that says it is anything else is answered 415 in the log-in's own
 * sentence before anything of it is read, a try is counted or a cookie is touched. The callback
 * reads a posted form only where it says it is urlencoded and declares a length of at most
 * `FORM_MAX_BYTES`.
 *
 * Every request is counted against the client by the log-in's own window (`SignInThrottle`), and
 * a session that opens forgives its try (`SignInCompletion`). Each try that opened no session is
 * one "Sign-in refused" line: the coarse IP hash, the company's key once the try's row or the
 * product's answer has named it, a reason from a closed list, and the account's digest once the
 * answer verified and reached an account (`RequestDigests`). No line carries an address, an id at
 * a company, a value of a try or anything the request or the company sent, but for a company's
 * error word where it is one this class lists. A failure of the door's own is an error line of
 * the same fields.
 *
 * THE COOKIES all go through one member (`cookie`), so each has the same attributes: HttpOnly;
 * Secure outside development (the session cookie's own rule); SameSite=Strict; a path of its own.
 * The try's two cookies ride this door's own path and are cleared by the finish, whatever follows.
 * The first lives as long as the try may, ten minutes at most, and the second what is left of
 * that. A try through a sheet of the device's own has the first alone, for its five minutes, and
 * the fourth body clears it. The cookie of what is kept for one log-in rides the two log-in
 * routes' paths and this door's own, lives as long as its row, and is cleared here by the third
 * body alone, on every one of its paths.
 */
export class ProviderSignIn {
  /** The cookie of the browser that began a try: the try's token. */
  static readonly TRY_COOKIE = 'signin_try';
  /** The cookie of the browser that carried the company's answer: the try's second one-time value. */
  static readonly ANSWER_COOKIE = 'signin_try_answer';
  /** The most a posted form at the callback may say it holds, in bytes. */
  static readonly FORM_MAX_BYTES = 16_384;
  /** The most characters a landing may have, as it is handed and as it is kept. */
  static readonly LANDING_MAX_LENGTH = 2_048;

  /** Why a try opened no session, in the door's own words: what a refusal's line carries. */
  static readonly REFUSALS = {
    notOn: 'the company is not on here',
    notASmallForm: 'the answer is not a small urlencoded form',
    noOpenTry: 'the answer finds no open try',
    lapsed: 'the answer finds a try that has lapsed',
    otherForm: 'the answer came in the other form than its company answers in',
    otherIssuer: 'the answer names an issuer that is not its company',
    declined: 'the person declined at the company',
    companyRefused: 'the company answered with an error',
    noCode: 'the answer carries no code',
    callbackFailed: 'the callback failed before it took a try',
    checkFailed: 'the callback failed while it checked the answer',
    notKept: 'what the answer came to could not be kept',
    nothingToClaim: 'the finish finds no try to claim',
    noEmail: 'the company shared no email address',
    emailNotProven: 'the company does not prove the email address it shared',
    noAccount: 'no account is reached',
    notJoined: 'the account that holds the email address has not confirmed it',
    passkeyOwed: 'the account must use a passkey',
    machineAccount: 'a machine account is not signed in by a company',
    refusedAtTheEnd: 'the account was not signed in',
    tieNotWritten: 'the tie could not be written',
    notSignedIn: 'no account is signed in to confirm an act',
    notAProof: 'the account may not give the company for the act',
    otherSession: 'the try is not finished by the account and in the session that began it',
    otherAccount: 'the answer names another account of the company',
    notTold: 'the company could not be told that the account is going',
    nothingKept: 'the making of an account finds nothing kept to claim',
    signupRefused: 'the checks before an account is made refused the sign-up',
    signupDropped: 'the checks before an account is made dropped the sign-up',
    makingFailed: 'the making of an account failed',
    tieGone: 'the tie that reached the account no longer reaches it',
    noSheet: 'no sheet of the device is handed here',
    noSheetTry: 'the answer of a sheet finds no open try',
    noSignedAnswer: 'the answer of a sheet carries no signed answer',
    noAppReturn: 'the product hands no return to an app',
    otherRoad: 'the finish came by the other road than its try returns by',
  } as const;

  /**
   * What a start or a finish resolves to where its body asks for a road the product did not hand:
   * it is sent as the answer of a path that does not exist (`sent`).
   */
  private static readonly NOT_THERE = Symbol('a path that does not exist');

  /**
   * The error words of a company's answer that a line may carry as they are: the ones the code
   * flow itself names (OAuth 2.0, RFC 6749 section 4.1.2.1; OpenID Connect Core 1.0, section
   * 3.1.2.6). Any other word is written as `other`.
   */
  private static readonly COMPANY_ERRORS: readonly string[] = [
    'invalid_request',
    'unauthorized_client',
    'access_denied',
    'unsupported_response_type',
    'invalid_scope',
    'server_error',
    'temporarily_unavailable',
    'interaction_required',
    'login_required',
    'account_selection_required',
    'consent_required',
    'invalid_request_uri',
    'invalid_request_object',
    'request_not_supported',
    'request_uri_not_supported',
    'registration_not_supported',
  ];
  /** The log-in page's own address: where a try returns to when nothing else may stand. */
  private static readonly LOG_IN_PAGE = `/${uiRoutes.auth.login}`;
  /** The sign-up page's own address: a try that began there makes an account at once where it may make one. */
  private static readonly SIGN_UP_PAGE = `/${uiRoutes.auth.signup}`;
  /**
   * The email confirmation's page's own address: a try may begin on the screen a mailed link opens
   * there. It is a return page by this path alone: nothing else of a landing on it is kept
   * (`landingOf`).
   */
  private static readonly CONFIRM_EMAIL_PAGE = `/${uiRoutes.account.verifyEmail}`;
  /**
   * The pages that finish a sign-in when a browser comes back to them: the only paths a landing
   * may name. For a try that is to confirm an act, the one page the product names for such a try
   * stands beside them (`landingOf`).
   */
  private static readonly RETURN_PAGES: readonly string[] = [
    ProviderSignIn.LOG_IN_PAGE,
    ProviderSignIn.SIGN_UP_PAGE,
    ProviderSignIn.CONFIRM_EMAIL_PAGE,
  ];
  /** The endings at which what the company's answer proved is kept for one log-in. */
  private static readonly KEPT_FOR_LOG_IN_AT: readonly ProviderSignInEnding[] = [
    'no-account',
    'can-create-account',
    'email-not-proven',
    'not-joined',
  ];
  /** The most characters each field of a company's answer may have; a longer one is read as nothing. */
  private static readonly CARRIED_MAX_LENGTH = 64;
  private static readonly CODE_MAX_LENGTH = 4_096;
  private static readonly ERROR_MAX_LENGTH = 64;
  private static readonly ISSUER_MAX_LENGTH = 255;
  /**
   * The most characters the field that carries a person's name may have, and the most each part of
   * the name may have as it stands in that field's data; a longer one is read as nothing.
   */
  private static readonly NAME_FIELD_MAX_LENGTH = 1_024;
  private static readonly NAME_PART_MAX_LENGTH = 100;
  /**
   * A control character (Unicode's own class of them), wherever it stands. Constructed, not a
   * literal: the compiler's target reads no class of characters by its name, and Node does.
   */
  private static readonly CONTROL_CHARACTERS = new RegExp('\\p{Cc}', 'gu');
  /** The most characters the name of an act may have, as a start hands it; a longer one is read as nothing. */
  private static readonly ACT_MAX_LENGTH = 32;
  /** The one act at whose confirmation the company is told that the account is going. */
  private static readonly DELETION: ProviderConfirmedAct = 'delete';

  private readonly logger = new Logger({ name: 'providerSignIn' });
  private readonly digests = new RequestDigests();
  private readonly methods = new SignInMethods();
  private readonly challenges = new AuthChallenges();
  private readonly ties = new LinkedIdentities();
  private readonly confirmations = new PasskeyConfirmations();
  private coarseIp?: string;

  constructor(
    private readonly request: any,
    private readonly response: any
  ) {}

  /**
   * `POST /user/provider-sign-in`: the start, the finish, the making of an account or the answer
   * of a sheet of the device's own, by its body.
   */
  async answer(): Promise<void> {
    if (!(await this.anyCompanyOn())) {
      this.notThere();
      return;
    }

    // The log-in route's first question, asked before anything of the body is read, a try is
    // counted, a row is made or claimed, or a cookie is touched.
    if (!JsonBody.sentBy(this.request)) {
      this.refused(JsonBody.REFUSAL);
      this.response.status(JsonBody.REFUSAL_STATUS).send({ error: UNABLE_TO_LOG_IN });
      return;
    }

    const body = this.request.body;
    if (typeof body === 'object' && body !== null && 'provider' in body) {
      this.sent(await this.start(body));
      return;
    }
    // The third body is told by its one member, and nothing else of it is read.
    if (typeof body === 'object' && body !== null && body.create === true) {
      this.sent(await this.create());
      return;
    }
    // The fourth body is told by the member that carries a sheet's signed answer.
    if (typeof body === 'object' && body !== null && 'sheetAnswer' in body) {
      this.sent(await this.sheetAnswered(body));
      return;
    }

    this.sent(await this.finish(body));
  }

  /**
   * `GET` and `POST /user/provider-callback`: the company's answer to a try, in the form it
   * arrived in. Whatever happens, the browser is sent on.
   */
  async callback(arrivedIn: ProviderAnswerForm): Promise<void> {
    let sendTo = ProviderSignIn.marked(ProviderSignIn.LOG_IN_PAGE);
    try {
      sendTo = await this.carriedBack(arrivedIn);
    } catch {
      this.failed(ProviderSignIn.REFUSALS.callbackFailed);
    } finally {
      // A 303, so the browser asks for the page with a GET whichever way it arrived here; no body; never stored.
      this.response.status(303).set('Cache-Control', 'no-store').set('Location', sendTo).end();
    }
  }

  /**
   * `GET /user/provider-app-return`: what the door's own fixed address answers a browser that
   * loads it as a page. ONE FIXED THING, whatever the request carries and whatever is on: a 303
   * with no body to the log-in page with no mark, never stored, that names no referrer. It is
   * handed the response alone, so nothing of a request can be read here; it writes no line and
   * counts nothing. The answer is ended with nothing written: an answer that has no body has no
   * type, so what a server writes over the headers of a document leaves this one's as they are.
   */
  static appReturn(response: any): void {
    response
      .status(303)
      .set('Cache-Control', 'no-store')
      .set('Referrer-Policy', 'no-referrer')
      .set('Location', ProviderSignIn.LOG_IN_PAGE)
      .end();
  }

  /**
   * The start: a try for the company the body names, its cookie, and the company's address for it;
   * or, for a start that asks for a sheet of the device's own, what that sheet is asked with.
   */
  private async start(body: Record<string, unknown>): Promise<ProviderSignInBegun | typeof ProviderSignIn.NOT_THERE> {
    // A start that names an act is to confirm that act of a signed-in person: it logs nobody in,
    // and it goes to the company's own page, whatever else its body asks for.
    if ('act' in body) {
      return await this.startToConfirm(body);
    }
    // A browser that is already signed in is handed no try, and its request is not counted: the
    // page loads its landing.
    if (UserAuth.isLoggedIn()) {
      return {};
    }
    if (await this.throttled()) {
      return { error: SignInThrottle.ANSWER };
    }

    const here = await this.methods.provider(body.provider);
    if (!here) {
      this.refused(ProviderSignIn.REFUSALS.notOn);
      return { error: UNABLE_TO_LOG_IN };
    }
    // A start that asks for a sheet of the device's own says so with a plain yes, and with nothing else.
    if (body.sheet === true) {
      return await this.sheetBegun(here, body.landing);
    }
    // A start that asks to return to the product's own app says so the same way. Where the product
    // hands no such return, the road does not exist: nothing is begun.
    const returnsToApp = body.app === true;
    if (returnsToApp && !(await this.appReturnHanded({ provider: here.key }))) {
      return ProviderSignIn.NOT_THERE;
    }

    return this.begun(
      here,
      await this.challenges.mintProviderTry(here.key, ProviderSignIn.landingOf(body.landing), undefined, returnsToApp)
    );
  }

  /**
   * The start of a try that is to confirm an act of the person signed in at this browser. It is
   * counted against the client as every start is. It is begun only for an account that is signed
   * in, the session's own and never one the body names, and only where the confirmations' one
   * owner says that account may give the company for the act. A start that is not begun writes no
   * row and sets no cookie: its one line, and the ending of a try that did not finish. Such a try
   * returns to the product's own app as every try does, by the same one member of the body and
   * behind these questions: where the product hands no such return, nothing is begun.
   */
  private async startToConfirm(
    body: Record<string, unknown>
  ): Promise<ProviderSignInBegun | typeof ProviderSignIn.NOT_THERE> {
    if (await this.throttled()) {
      return { error: SignInThrottle.ANSWER };
    }

    const signedIn = await this.signedInHere();
    if (!signedIn) {
      this.refused(ProviderSignIn.REFUSALS.notSignedIn);
      return { ending: 'did-not-finish' };
    }

    const { account, sessionId } = signedIn;
    const here = await this.methods.provider(body.provider);
    if (!here) {
      this.refused(ProviderSignIn.REFUSALS.notOn, { account });
      return { ending: 'did-not-finish' };
    }

    const act = ProviderSignIn.text(body.act, ProviderSignIn.ACT_MAX_LENGTH);
    if (!act || !(await this.confirmations.proofs(account, act)).providers.includes(here.key)) {
      this.refused(ProviderSignIn.REFUSALS.notAProof, { provider: here.key, account });
      return { ending: 'did-not-finish' };
    }

    const returnsToApp = body.app === true;
    if (returnsToApp && !(await this.appReturnHanded({ provider: here.key, account }))) {
      return ProviderSignIn.NOT_THERE;
    }

    const landing = ProviderSignIn.landingOf(body.landing, here.actReturnPage);
    const began = { userId: account.id, sessionId, act };
    return this.begun(here, await this.challenges.mintProviderTry(here.key, landing, began, returnsToApp), true);
  }

  /**
   * A try that was begun: its token set as a cookie, and the company's address for it answered.
   * `toConfirmAnAct` says the try is to confirm an act of a signed-in person, which the company's
   * description is told as it builds the address.
   */
  private begun(here: SignInProviderHere, attempt: MintedProviderTry, toConfirmAnAct = false): ProviderSignInBegun {
    this.cookie(ProviderSignIn.TRY_COOKIE, routes.providerSignIn.path, {
      value: attempt.token,
      expiresAt: attempt.expiresAt,
    });
    return {
      address: ProviderSignIn.descriptionOf(here).authorizationAddress({
        clientId: here.client.clientId,
        returnAddress: ProviderSignIn.returnAddressOf(here),
        carriedValue: attempt.carried,
        nonce: attempt.nonce,
        codeVerifier: attempt.codeVerifier,
        ...(toConfirmAnAct ? { confirmsAnAct: true as const } : {}),
      }),
    };
  }

  /**
   * The start of a try through a sheet of the device's own, behind the start's own questions.
   * Where the product handed no id that the sheet's signed answer may be for, the company has no
   * sheet here: nothing is begun, no row is made and no cookie is set; its one line, and the
   * answer of a path that does not exist. Otherwise a try is begun for the page at `landing`
   * (`AuthChallenges.mintProviderSheet`), its token is set as the try's cookie, and the start
   * answers what the sheet is asked with: the try's nonce and, where this site's own client at
   * the company is one of the ids the sheet's answer may be for, that client's id.
   */
  private async sheetBegun(
    here: SignInProviderHere,
    landing: unknown
  ): Promise<ProviderSignInBegun | typeof ProviderSignIn.NOT_THERE> {
    if (!here.sheet) {
      this.refused(ProviderSignIn.REFUSALS.noSheet, { provider: here.key });
      return ProviderSignIn.NOT_THERE;
    }

    const attempt = await this.challenges.mintProviderSheet(here.key, ProviderSignIn.landingOf(landing));
    this.cookie(ProviderSignIn.TRY_COOKIE, routes.providerSignIn.path, {
      value: attempt.token,
      expiresAt: attempt.expiresAt,
    });
    const { clientId } = here.client;
    return {
      sheet: { nonce: attempt.nonce, ...(here.sheet.audiences.includes(clientId) ? { clientId } : {}) },
    };
  }

  /**
   * The finish: the try is claimed, and what its answer proved is completed. The try's token is
   * its cookie's. ONE second value is presented to the claim: the member `handed` of the body
   * where the body carries one, which is how a try that returns to the product's own app is
   * finished; else the answer's cookie. Never both, and never one after the other. Which of the
   * two roads a try is finished by is then the claimed row's alone to say: a row that returns to an
   * app is finished only by a value that came in the body, and any other row only by one that came
   * in the cookie. Any other pair has spent the try and opens nothing: its one line, and the
   * ending of a try that did not finish.
   */
  private async finish(body: unknown): Promise<ProviderSignInFinished | typeof ProviderSignIn.NOT_THERE> {
    // One finish a try: both cookies go with the request that presents them, whatever follows.
    const token = this.request.cookies?.[ProviderSignIn.TRY_COOKIE];
    const inTheBody = typeof body === 'object' && body !== null && 'handed' in body;
    const second = inTheBody
      ? (body as Record<string, unknown>).handed
      : this.request.cookies?.[ProviderSignIn.ANSWER_COOKIE];
    this.cookie(ProviderSignIn.TRY_COOKIE, routes.providerSignIn.path);
    this.cookie(ProviderSignIn.ANSWER_COOKIE, routes.providerSignIn.path);
    if (await this.throttled()) {
      return { error: SignInThrottle.ANSWER };
    }
    // Where the product hands no return to an app, the finish's member is a road that does not
    // exist: nothing is claimed.
    if (inTheBody && !(await this.appReturnHanded())) {
      return ProviderSignIn.NOT_THERE;
    }

    const claimed = await this.challenges.claimProviderTry(second, token);
    if (!claimed) {
      this.refused(ProviderSignIn.REFUSALS.nothingToClaim);
      return { ending: 'did-not-finish' };
    }
    // The road is the row's alone: the claim has spent a try that was presented by the other one.
    if ((claimed.returnsToApp === true) !== inTheBody) {
      this.refused(ProviderSignIn.REFUSALS.otherRoad, { provider: claimed.provider });
      return { ending: 'did-not-finish' };
    }
    // A try that was to confirm an act goes a road of its own, told from any other by its row alone.
    if (claimed.confirming) {
      return await this.confirmed(claimed.provider, claimed.kept, claimed.confirming);
    }
    // A browser that is already signed in stays the person it was: nothing is decided for it.
    if (UserAuth.isLoggedIn()) {
      return {};
    }

    const kept = ProviderSignIn.keptIn(claimed.kept);
    if ('ending' in kept) {
      // The callback wrote this try's line when it kept the name.
      return { ending: kept.ending, provider: claimed.provider };
    }

    // The page the try began on is the one its own row keeps, never one a body names.
    return await this.completed({
      provider: claimed.provider,
      proved: kept.proved,
      arrival: { at: 'finish', landing: claimed.landing },
    });
  }

  /**
   * THE THIRD BODY: the making of the account a finish said may be made, on the person's word. In
   * this order:
   * - what was kept for one log-in is read from its cookie, and every copy of that cookie, on each
   *   path it is set on, is cleared with the request that presents it, whatever follows;
   * - a browser that is already signed in stays the person it was: nothing is claimed or made, and
   *   its request is not counted;
   * - the request is counted against the client, as every request here is;
   * - what was kept is claimed, once: a claim that takes nothing is a try that did not finish;
   * - what it holds goes to the one place that follows a proof (`completed`), which reads the tie
   *   and the holder afresh and asks the joining rules again before anything is made.
   * Nothing of the body is read here, and nothing is kept again.
   */
  private async create(): Promise<ProviderSignInFinished> {
    const presented = this.request.cookies?.[KeptForLogIn.COOKIE];
    for (const path of KeptForLogIn.PATHS) {
      this.cookie(KeptForLogIn.COOKIE, path);
    }
    if (UserAuth.isLoggedIn()) {
      return {};
    }
    if (await this.throttled()) {
      return { error: SignInThrottle.ANSWER };
    }

    const kept = await this.challenges.claimKeptForLogIn(presented);
    if (!kept) {
      this.refused(ProviderSignIn.REFUSALS.nothingKept);
      return { ending: 'did-not-finish' };
    }

    return await this.completed({
      provider: kept.provider,
      proved: ProviderSignIn.provedIn(kept),
      arrival: { at: 'create' },
    });
  }

  /**
   * THE FOURTH BODY: the signed answer of a sheet of the device's own, which the page hands on once
   * the sheet has answered. It is the finish of a try that began through a sheet. In this order:
   * - the try's token is read from its cookie, and that cookie is cleared with the request that
   *   presents it, whatever follows;
   * - the request is counted against the client, as every request here is;
   * - where the product hands a sheet for no company, the body is answered as a path that does not
   *   exist, with nothing claimed;
   * - the try is claimed by its token alone, once, before anything of the answer is read: an
   *   answer that then fails has spent its try. A claim that takes nothing is a try that did not
   *   finish;
   * - a browser that is already signed in stays the person it was: nothing is decided for it;
   * - the company is the one the try's row names, never one the body names. Where it has no sheet
   *   here any more, the body is answered as a path that does not exist;
   * - the signed answer is a text of at most `CODE_MAX_LENGTH` characters. A longer one, like one
   *   that is no text, is read as nothing, and the try did not finish;
   * - the answer is checked by the one importer, with that company's description, for the ids and
   *   the parties the product handed for its sheet, and against the nonce of the claimed row;
   * - the person's name is read from the body only where the company's description says a name
   *   may come beside its answer (`nameHanded`);
   * - what the answer proved goes to the one place that follows a proof (`completed`), with the
   *   page the try began on as its own row keeps it, never one the body names.
   */
  private async sheetAnswered(
    body: Record<string, unknown>
  ): Promise<ProviderSignInFinished | typeof ProviderSignIn.NOT_THERE> {
    const token = this.request.cookies?.[ProviderSignIn.TRY_COOKIE];
    this.cookie(ProviderSignIn.TRY_COOKIE, routes.providerSignIn.path);
    if (await this.throttled()) {
      return { error: SignInThrottle.ANSWER };
    }
    if ((await this.methods.providersWithSheet()).length === 0) {
      this.refused(ProviderSignIn.REFUSALS.noSheet);
      return ProviderSignIn.NOT_THERE;
    }

    const claimed = await this.challenges.claimProviderSheet(token);
    if (!claimed) {
      this.refused(ProviderSignIn.REFUSALS.noSheetTry);
      return { ending: 'did-not-finish' };
    }
    if (UserAuth.isLoggedIn()) {
      return {};
    }

    const provider = claimed.provider;
    const here = await this.methods.provider(provider);
    if (!here?.sheet) {
      this.refused(ProviderSignIn.REFUSALS.noSheet, { provider });
      return ProviderSignIn.NOT_THERE;
    }

    const signedAnswer = ProviderSignIn.text(body.sheetAnswer, ProviderSignIn.CODE_MAX_LENGTH);
    if (signedAnswer === undefined) {
      this.refused(ProviderSignIn.REFUSALS.noSignedAnswer, { provider });
      return { ending: 'did-not-finish', provider };
    }

    const description = ProviderSignIn.descriptionOf(here);
    const verdict = await new IdTokenVerifier().checkHanded(description, here.sheet, signedAnswer, claimed.nonce);
    if (!verdict.verified) {
      this.refused(verdict.reason, { provider });
      return { ending: 'did-not-finish', provider };
    }

    const name = ProviderSignIn.nameHanded(description, body.name);
    return await this.completed({
      provider,
      proved: name === undefined ? verdict.proven : { ...verdict.proven, name },
      arrival: { at: 'finish', landing: claimed.landing },
    });
  }

  /**
   * WHAT FOLLOWS A PROOF THAT WAS TO CONFIRM AN ACT, IN ONE PLACE: `keptOfTheAnswer` is what the
   * callback kept of the company's answer to a try that `began` says a signed-in person began. A
   * confirmation is answered only where all of these hold, asked in this order:
   * - the answer proved who the person is at the company;
   * - an account is signed in at this browser, it is the account the try's row names, and its
   *   session is the one the try was begun in;
   * - the company's id for the person, as the answer proved it, is tied to that same account;
   * - the confirmations' one owner hands the confirmation, which it does only where the account
   *   may still give this company for the act.
   * The email the company shared is not read. An answer that names another account of the company
   * ends by its own name. Nothing here reaches the joining rules, the one end of a sign-in or the
   * tie's writer, nothing is kept for a log-in, and the session is left as it was.
   */
  private async confirmed(
    provider: SignInProviderKey,
    keptOfTheAnswer: object | undefined,
    began: ConfirmingTryRow
  ): Promise<ProviderSignInFinished> {
    const kept = ProviderSignIn.keptIn(keptOfTheAnswer);
    if ('ending' in kept) {
      // The callback wrote this try's line when it kept the name.
      return { ending: kept.ending, provider };
    }

    const signedIn = await this.signedInHere();
    if (
      !signedIn ||
      signedIn.account.id !== began.userId ||
      !this.challenges.madeInSession(signedIn.sessionId, began.session)
    ) {
      this.refused(ProviderSignIn.REFUSALS.otherSession, { provider });
      return { ending: 'did-not-finish', provider };
    }

    const { account, sessionId } = signedIn;
    if ((await this.ties.accountOf({ provider, subject: kept.proved.personKey })) !== account.id) {
      this.refused(ProviderSignIn.REFUSALS.otherAccount, { provider, account });
      return { ending: 'other-account', provider };
    }

    const confirmation = await this.confirmations.providerConfirmed(
      account,
      sessionId,
      began.act,
      provider,
      began.expiresAt
    );
    if (confirmation === undefined) {
      this.refused(ProviderSignIn.REFUSALS.notAProof, { provider, account });
      return { ending: 'did-not-finish', provider };
    }

    return { confirmation, provider };
  }

  /**
   * WHAT FOLLOWS A PROOF, IN ONE PLACE: `proof` is what a company proved of a person, and how it
   * came here. The joining rules say which account the sign-in reaches (`rulesGive`), and that
   * account is handed to the one end of every sign-in, which opens the session or says why not
   * (`handed`). Where the rules answer that no account is reached at an address the company
   * proves, the sign-in may make one: at once for a try that began on the sign-up page and for the
   * third body, which is the person's own word (`made`); asked first for a try that began on any
   * other page (`askedFirst`). Where the rules answer that the company does not prove the address
   * it shared, and the product asks for the email confirmation, the sign-in goes on as a sign-up
   * at that address (`notProven`). Every other ending is answered by its name. Every way a proof
   * arrives ends here, so a proof becomes a session, and an account is made from one, in one place.
   */
  private async completed(proof: FollowedProof): Promise<ProviderSignInFinished> {
    const decision = await this.rulesGive(proof);
    if ('reached' in decision) {
      return await this.handed(decision.reached, proof, decision.tie ? 'email' : 'tie');
    }
    if (decision.ending === 'no-account') {
      return ProviderSignIn.makesAtOnce(proof.arrival) ? await this.made(proof) : await this.askedFirst(proof);
    }
    if (decision.ending === 'email-not-proven' && new EmailConfirmation().isRequired()) {
      return await this.notProven(proof);
    }

    return await this.ended(decision.ending, ProviderSignIn.reasonOf(decision.ending), proof);
  }

  /**
   * AN ADDRESS THE COMPANY DOES NOT PROVE, WHERE THE PRODUCT ASKS FOR THE EMAIL CONFIRMATION: the
   * sign-in goes on as a sign-up at that address, whether or not an account holds it. Where the
   * product does not ask, this is never reached, and such an address ends by its name.
   *
   * The third body is the person's word on a finish that found sign-up open to the address: it
   * goes to the making (`made`), whose own checks ask again. At a finish the product's invite rule
   * is asked about the address first. Where sign-up is not open to it, the try ends as an address
   * the company does not prove ends wherever this road is not taken; a rule that rejects is one
   * error line and that same ending, with nothing kept. Where sign-up is open, a try that began on
   * the sign-up page goes to the making at once, and a try that began on any other page is asked
   * first: the finish answers that an account may be made and keeps what the answer proved, with
   * the address in the member of its own that says the company does not prove it (`ended`).
   */
  private async notProven(proof: FollowedProof): Promise<ProviderSignInFinished> {
    const { provider, proved, arrival } = proof;
    if (arrival.at === 'create') {
      return await this.made(proof);
    }

    let closed: string | undefined;
    try {
      closed = await new Signup().inviteRequiredOf((proved.email ?? '').toLowerCase());
    } catch {
      this.failed(ProviderSignIn.REFUSALS.makingFailed, { provider });
      return { ending: 'email-not-proven', provider };
    }
    if (closed !== undefined) {
      return await this.ended('email-not-proven', ProviderSignIn.REFUSALS.emailNotProven, proof);
    }

    return ProviderSignIn.makesAtOnce(arrival)
      ? await this.made(proof)
      : await this.ended('can-create-account', ProviderSignIn.REFUSALS.emailNotProven, proof);
  }

  /**
   * WHAT THE JOINING RULES GIVE FOR A PROOF NOW, read in one place: the account the company's id
   * for the person already reaches, and the account that holds the email the company shared, each
   * read afresh, the second as every door reads an account by its address: lowercased. An account
   * that waits (`EmailConfirmation.waits`, the one test of that) is not handed to the rules as a
   * holder, so its address is answered as an address no account holds. The finish, the third body
   * and a making that answered that its address is in use each ask here.
   */
  private async rulesGive(proof: FollowedProof): Promise<AccountLinkingDecision> {
    const { provider, proved } = proof;
    const db = getDbAsSystem();
    const tiedTo = await this.ties.accountOf({ provider, subject: proved.personKey });
    const tied = tiedTo ? await db.get(tables.User, { id: tiedTo }) : undefined;
    const holder = !tied && proved.email ? await db.get(tables.User, { email: proved.email.toLowerCase() }) : undefined;
    const met = holder && !new EmailConfirmation().waits(holder) ? holder : undefined;
    return new AccountLinking().decide(proved, { tied: tied ?? undefined, holder: met });
  }

  /**
   * A try that began on a page that asks first, where no account is reached at an address the
   * company proves: the product's invite rule is asked about that address, and nothing else is
   * asked. Where sign-up is open to it, the finish answers that an account may be made and keeps
   * what the answer proved, for the third body to claim. Where it is not, the finish answers
   * `no-account`, as it does where no account may be made. A rule that rejects is one error line
   * and the answer `no-account`, with nothing kept and none of the rule's own words.
   */
  private async askedFirst(proof: FollowedProof): Promise<ProviderSignInFinished> {
    const { provider, proved } = proof;
    let closed: string | undefined;
    try {
      closed = await new Signup().inviteRequiredOf((proved.email ?? '').toLowerCase());
    } catch {
      this.failed(ProviderSignIn.REFUSALS.makingFailed, { provider });
      return { ending: 'no-account', provider };
    }

    const ending: ProviderSignInEnding = closed === undefined ? 'can-create-account' : 'no-account';
    return await this.ended(ending, ProviderSignIn.REFUSALS.noAccount, proof);
  }

  /**
   * THE MAKING OF AN ACCOUNT FROM A COMPANY'S PROOF, in one place, for both roads: a try that began
   * on the sign-up page, and the third body. In this order:
   * - the checks before an account is made are asked, once, told that the sign-up arrived through
   *   a company (`admission`): a refusal answers the sentence the person reads; a drop is answered
   *   as a try that did not finish; a rule or a guard that fails is one error line and the answer
   *   `no-account`;
   * - the one place an account's row is made makes the account (`Signup.createUser`): it starts
   *   with the company's id for the person, which is its first tie, with whether the company
   *   proves the address, and with the name the company sent beside its answer, where it sent
   *   one. A making that throws is one error line and the answer `no-account`;
   * - at an address the company does not prove, what follows the making is one answer, whatever
   *   the making came to (`toConfirm`);
   * - at an address the company proves, an account that was made, or a waiting one that was
   *   started over, is handed to the one end of every sign-in (`handed`);
   * - and where that making answered that the address is in use, the joining rules are asked
   *   again, once, and what they give is the try's answer. No second making is tried.
   * Nothing here answers in words that were thrown, and nothing is kept.
   */
  private async made(proof: FollowedProof): Promise<ProviderSignInFinished> {
    const { provider, proved } = proof;
    const email = proved.email ?? '';
    const admission = await this.admission(email);
    if (admission.admission === 'refused') {
      this.refused(ProviderSignIn.REFUSALS.signupRefused, { provider });
      return { error: admission.sentence };
    }
    if (admission.admission === 'dropped') {
      this.refused(ProviderSignIn.REFUSALS.signupDropped, { provider });
      return { ending: 'did-not-finish', provider };
    }
    if (admission.admission === 'failed') {
      this.failed(ProviderSignIn.REFUSALS.makingFailed, { provider });
      return { ending: 'no-account', provider };
    }

    let making: ProviderCreateUserResult;
    try {
      making = await new Signup().createUser({
        email,
        ...(proved.name !== undefined ? { name: proved.name } : {}),
        provider: { identity: { provider, subject: proved.personKey }, emailProven: proved.emailProven === true },
      });
    } catch {
      this.failed(ProviderSignIn.REFUSALS.makingFailed, { provider });
      return { ending: 'no-account', provider };
    }
    if (proved.emailProven !== true) {
      return await this.toConfirm(making, proof);
    }
    if (making.outcome !== 'exists') {
      return await this.handed(making.account, proof, 'making');
    }

    const decision = await this.rulesGive(proof);
    return 'reached' in decision
      ? await this.handed(decision.reached, proof, decision.tie ? 'email' : 'tie')
      : await this.ended(decision.ending, ProviderSignIn.reasonOf(decision.ending), proof);
  }

  /**
   * WHAT FOLLOWS THE MAKING AT AN ADDRESS THE COMPANY DOES NOT PROVE: ONE ANSWER. An account that
   * was made, or a waiting one that was started over, is handed to the one end of every sign-in
   * (`handed`), which opens its session; that session waits until the address is confirmed. Where
   * the making answered that the address is in use, nothing is handed on and no session opens:
   * its one line. Then the door answers the ending `confirm-email`, with the company's key and the
   * address the mail went to, in lower case as an account's address is stored, and nothing else:
   * the same answer, with the same members, whatever the making and the one end came to.
   *
   * One thing is answered otherwise. Where the tie the making wrote no longer reaches the account
   * once its session is saved, `handed` has ended that session, and the try is answered as one
   * that did not finish, as `handed` answers it.
   */
  private async toConfirm(making: ProviderCreateUserResult, proof: FollowedProof): Promise<ProviderSignInFinished> {
    const { provider } = proof;
    if (making.outcome === 'exists') {
      this.refused(ProviderSignIn.REFUSALS.emailNotProven, { provider });
    } else {
      const came = await this.handed(making.account, proof, 'making');
      if ('ending' in came && came.ending === 'did-not-finish') {
        return came;
      }
    }
    return { ending: 'confirm-email', provider, sentTo: making.email };
  }

  /**
   * What the checks before an account is made answer for a sign-up that arrived through a company
   * (`SignupAdmission`). That it arrived so is said here, and nothing of the request says how it
   * arrived. A guard that throws is answered as a rule that failed.
   */
  private async admission(email: string): Promise<SignupAdmissionAnswer> {
    try {
      return await new SignupAdmission().check(this.request, { email, arrivedBy: 'provider' });
    } catch (error: unknown) {
      return { admission: 'failed', error };
    }
  }

  /**
   * AN ACCOUNT HANDED TO THE ONE END OF EVERY SIGN-IN, and what that came to, answered in one
   * place: for an account the joining rules reached, and for one a making just made or started
   * over. `by` says how the sign-in came to the account: by a tie that stood (`tie`), by the email
   * the company proves (`email`), or by a making (`making`), which wrote the account's tie with
   * its row. Once the session is open, an account that was reached by its email is tied to the
   * company's id, and only then. An account the one end refuses is answered the same whichever
   * way the sign-in came to it: the log-in's own sentence, or an ending by its name.
   *
   * A TIE THAT STOOD, AND ONE A MAKING WROTE, IS READ ONCE MORE once the session is saved. Where
   * the company's id for the person no longer reaches that account (the account's ties were removed
   * meanwhile, as a sign-up that starts a waiting account over removes them), the session this
   * request just made is ended and the try is answered as one that did not finish.
   */
  private async handed(
    account: User,
    proof: FollowedProof,
    by: 'tie' | 'email' | 'making'
  ): Promise<ProviderSignInFinished> {
    const { provider, proved } = proof;
    const refusal = await new SignInCompletion().signIn(this.request, account);
    if (!refusal) {
      // The session is open, and it is this account's: only now is the company's id tied to it.
      if (by === 'email') {
        await this.tie(account, provider, proved.personKey);
      }
      // A tie that stood, and one a making wrote, is read once more, now that the session is saved.
      if (by !== 'email' && (await this.ties.accountOf({ provider, subject: proved.personKey })) !== account.id) {
        await this.endSessionJustMade();
        this.refused(ProviderSignIn.REFUSALS.tieGone, { provider, account });
        return { ending: 'did-not-finish', provider };
      }
      return {};
    }
    if ('error' in refusal) {
      this.refused(ProviderSignIn.REFUSALS.refusedAtTheEnd, { provider, account });
      return { error: refusal.error };
    }
    if (refusal.ending === 'password-first') {
      this.refused(ProviderSignIn.REFUSALS.passkeyOwed, { provider, account });
      return { ending: 'password-first', provider };
    }

    // A declared machine account, which no person signs in: answered as an account that is not there.
    return await this.ended('no-account', ProviderSignIn.REFUSALS.machineAccount, proof, account);
  }

  /**
   * A sign-in whose answer verified and that ended by name with nobody signed in: its line, and
   * its answer. Where the proof came at a finish, the ending is one a log-in can follow
   * (`KEPT_FOR_LOG_IN_AT`) and the company shared an email address, what the answer proved is kept
   * for one log-in and its value set as a cookie on each of its paths (`KeptForLogIn`). The address
   * is answered only where the company proves it. It is kept where the company proves it, and
   * where it does not and the ending says that an account may be made: the row then holds it in a
   * member of its own, which says that the company does not prove it, for the making to read
   * (`provedIn`). The value and the company's id for the person are never answered. A name that
   * came beside the answer is kept with them, and is never answered. A third body keeps nothing:
   * what it claimed was kept once.
   */
  private async ended(
    ending: ProviderSignInEnding,
    reason: ProviderSignInRefusal,
    proof: FollowedProof,
    account?: User
  ): Promise<ProviderSignInFinished> {
    const { provider, proved, arrival } = proof;
    this.refused(reason, { provider, account });
    if (arrival.at === 'create' || !ProviderSignIn.KEPT_FOR_LOG_IN_AT.includes(ending) || !proved.email) {
      return { ending, provider };
    }

    const proven = proved.emailProven === true;
    // An address the company does not prove is kept only for the making of an account, in a member of its own.
    const forAMaking = !proven && ending === 'can-create-account';
    const kept = await this.challenges.mintKeptForLogIn({
      provider,
      subject: proved.personKey,
      ...(proven ? { email: proved.email } : {}),
      ...(forAMaking ? { emailNotProven: proved.email } : {}),
      ...(proved.name !== undefined ? { name: proved.name } : {}),
    });
    for (const path of KeptForLogIn.PATHS) {
      this.cookie(KeptForLogIn.COOKIE, path, { value: kept.token, expiresAt: kept.expiresAt });
    }
    return { ending, provider, ...(proven ? { sharedEmail: proved.email } : {}) };
  }

  /**
   * End the session this request just made: passport's own `request.logout` clears the account
   * from the session and regenerates its id, the way the log-out route ends one (routes/logout).
   */
  private async endSessionJustMade(): Promise<void> {
    await new Promise<void>((resolve, reject) =>
      this.request.logout((error: unknown) => (error ? reject(error) : resolve()))
    );
  }

  /**
   * Tie the company's id for the person to the account whose session this sign-in just opened. A
   * tie that cannot be written leaves the session standing: its failure is one error line, and
   * the next sign-in is joined by the email again.
   */
  private async tie(account: User, provider: SignInProviderKey, subject: string): Promise<void> {
    try {
      await this.ties.tie(account.id, { provider, subject });
    } catch {
      this.failed(ProviderSignIn.REFUSALS.tieNotWritten, { provider, account });
    }
  }

  /**
   * The callback's work: resolves to the address the browser is sent on to. Until a try is taken
   * nothing is written and no cookie is set. Once one is, this browser is handed the second value
   * and sent back to the page the try began on, whatever the answer came to. For a try that
   * returns to the product's own app, the browser is the window that app opened: it is handed no
   * cookie, and is sent to the app's one address (`toTheApp`).
   */
  private async carriedBack(arrivedIn: ProviderAnswerForm): Promise<string> {
    const logInPage = ProviderSignIn.marked(ProviderSignIn.LOG_IN_PAGE);
    if (!(await this.anyCompanyOn())) {
      return ProviderSignIn.LOG_IN_PAGE;
    }
    if (await this.throttled()) {
      return logInPage;
    }

    const answer = this.answerSent(arrivedIn);
    if (!answer) {
      this.refused(ProviderSignIn.REFUSALS.notASmallForm);
      return logInPage;
    }
    // The first thing done with an answer, before the company is asked anything: a try takes one.
    const answered = await this.challenges.answerProviderTry(answer.carried);
    if (!answered) {
      // A try that lapsed with no answer taken is read and never taken. The read comes before the line.
      const beganOn = await this.challenges.landingOfLapsedTry(answer.carried);
      if (beganOn === undefined) {
        this.refused(ProviderSignIn.REFUSALS.noOpenTry);
        return logInPage;
      }

      this.refused(ProviderSignIn.REFUSALS.lapsed);
      return ProviderSignIn.marked(beganOn, PROVIDER_RETURN_LAPSED);
    }

    let kept: KeptOfAnAnswer = { ending: 'did-not-finish' };
    try {
      kept = await this.judged(answered, arrivedIn, answer);
    } catch {
      this.failed(ProviderSignIn.REFUSALS.checkFailed, { provider: answered.provider });
    }
    if (!(await this.challenges.keepProviderAnswer(answered.second, kept).catch(() => false))) {
      this.failed(ProviderSignIn.REFUSALS.notKept, { provider: answered.provider });
    }
    // Which road a try returns by is its own row's to say, never anything of this request.
    if (answered.returnsToApp) {
      return await this.toTheApp(answered);
    }

    this.cookie(ProviderSignIn.ANSWER_COOKIE, routes.providerSignIn.path, {
      value: answered.second,
      expiresAt: answered.expiresAt,
    });
    return ProviderSignIn.marked(answered.landing);
  }

  /**
   * WHERE THE WINDOW OF A TRY THAT RETURNS TO THE PRODUCT'S OWN APP IS SENT, once the try's answer
   * was taken and kept: ONE address, written whole, with the try's second one-time value as the
   * one member of its query (`PROVIDER_APP_RETURN_MEMBER`) and nothing else. It carries no
   * landing, no company, no code and nothing of the answer, and no cookie is set for such a try.
   * The address is this site's declared origin with the door's own fixed path
   * (`routes.providerAppReturn`), which the device hands to the app that opened the window; or,
   * where the product handed its app's scheme, that scheme with the same path after it. Which of
   * the two is the product's own answer (`SignInMethods.appReturn`).
   *
   * Where the product no longer hands a return to an app, no value leaves here: the window is sent
   * to the log-in page with no mark, the try's one line is written, and the try lapses.
   */
  private async toTheApp(answered: AnsweredProviderTry): Promise<string> {
    const appReturn = await this.methods.appReturn();
    if (!appReturn) {
      this.refused(ProviderSignIn.REFUSALS.noAppReturn, { provider: answered.provider });
      return ProviderSignIn.LOG_IN_PAGE;
    }

    const from = appReturn.scheme ? `${appReturn.scheme}:/` : appReturn.siteOrigin;
    return `${from}${routes.providerAppReturn.path}?${PROVIDER_APP_RETURN_MEMBER}=${answered.second}`;
  }

  /**
   * What the answer to a taken try came to. The company is the one the try's row names, and the
   * answer is judged by that company's description alone: the form it must arrive in, the issuer
   * it may name beside its code, the word of a person who declined, and the check of the signed
   * answer its code is exchanged for. Where the answer verified, the name the company sent beside
   * it is kept with what it proved (`nameSent`): the last thing read, and never of an answer that
   * came in another form than its company answers in.
   */
  private async judged(
    answered: AnsweredProviderTry,
    arrivedIn: ProviderAnswerForm,
    answer: CompanyAnswer
  ): Promise<KeptOfAnAnswer> {
    const provider = answered.provider;
    const here = await this.methods.provider(provider);
    if (!here) {
      return this.unfinished(ProviderSignIn.REFUSALS.notOn, { provider });
    }

    const description = ProviderSignIn.descriptionOf(here);
    if (description.answerForm !== arrivedIn) {
      return this.unfinished(ProviderSignIn.REFUSALS.otherForm, { provider });
    }
    if (answer.issuer !== undefined && !description.isIssuer(answer.issuer)) {
      return this.unfinished(ProviderSignIn.REFUSALS.otherIssuer, { provider });
    }
    if (answer.error !== undefined) {
      if (answer.error === description.cancelWord) {
        this.refused(ProviderSignIn.REFUSALS.declined, { provider });
        return { ending: 'cancelled' };
      }

      const companyError = ProviderSignIn.COMPANY_ERRORS.includes(answer.error) ? answer.error : 'other';
      return this.unfinished(ProviderSignIn.REFUSALS.companyRefused, { provider, companyError });
    }
    if (answer.code === undefined) {
      return this.unfinished(ProviderSignIn.REFUSALS.noCode, { provider });
    }

    const confirmsADeletion = answered.confirming?.act === ProviderSignIn.DELETION;
    const importer = new IdTokenVerifier();
    const verdict = await importer.exchange(description, here.client, {
      code: answer.code,
      codeVerifier: answered.codeVerifier,
      nonce: answered.nonce,
      returnAddress: ProviderSignIn.returnAddressOf(here),
      ...(confirmsADeletion ? { mayTakeTokensBack: true } : {}),
    });
    if (!verdict.verified) {
      return this.unfinished(verdict.reason, { provider });
    }
    if (answered.confirming && confirmsADeletion) {
      await this.tellOfTheDeletion(importer, description, here, answered.confirming, verdict.proven);
    }

    const name = this.nameSent(description, arrivedIn);
    return { proved: name === undefined ? verdict.proven : { ...verdict.proven, name } };
  }

  /**
   * THE ONE STEP OF A TRY THAT IS TO CONFIRM A DELETION: the company is told that the account is
   * going. Only where the company's id for the person, as the checked answer proved it, is tied to
   * the account the try's row names: `importer`, which made this try's exchange, then asks the
   * company to take back the tokens of that exchange. The row's account is all that is read of a
   * person: no session. The asking is begun here and not waited for, and nothing the company
   * answers is read. A company that was not told is one error line, with its key and a reason
   * from a closed list. Nothing that happens here changes what the answer came to.
   */
  private async tellOfTheDeletion(
    importer: IdTokenVerifier,
    description: SignInProvider,
    here: SignInProviderHere,
    began: ConfirmingTryRow,
    proved: ProvenIdentity
  ): Promise<void> {
    const provider = here.key;
    const notTold = () => this.failed(ProviderSignIn.REFUSALS.notTold, { provider });
    try {
      if ((await this.ties.accountOf({ provider, subject: proved.personKey })) !== began.userId) {
        return;
      }
    } catch {
      notTold();
      return;
    }

    void importer.takeTokensBack(description, here.client).then((why) => {
      if (why) {
        this.failed(why, { provider });
      }
    }, notTold);
  }

  /** A taken try whose answer proved nothing: its line, and the name it is kept under. */
  private unfinished(reason: ProviderSignInRefusal, about: RefusedTry = {}): KeptOfAnAnswer {
    this.refused(reason, about);
    return { ending: 'did-not-finish' };
  }

  /**
   * The fields of the company's answer, read from where the form it arrived in puts them: the
   * address of a GET, or the posted form of a POST. Each is a text of at most its own length, or
   * nothing: a list or an object is nothing. Undefined for a posted form that does not say it is
   * urlencoded, or that declares no length or one over `FORM_MAX_BYTES`: nothing of it is read.
   */
  private answerSent(arrivedIn: ProviderAnswerForm): CompanyAnswer | undefined {
    if (arrivedIn === 'form_post' && !this.sentAsSmallForm()) {
      return undefined;
    }

    const fields = this.fieldsSent(arrivedIn);
    return {
      carried: ProviderSignIn.text(fields.state, ProviderSignIn.CARRIED_MAX_LENGTH),
      code: ProviderSignIn.text(fields.code, ProviderSignIn.CODE_MAX_LENGTH),
      error: ProviderSignIn.text(fields.error, ProviderSignIn.ERROR_MAX_LENGTH),
      issuer: ProviderSignIn.text(fields.iss, ProviderSignIn.ISSUER_MAX_LENGTH),
    };
  }

  /**
   * The person's name as the company sent it beside its answer, or undefined where it sent none
   * that is read. Asked only of an answer that arrived in the form its company answers in
   * (`judged`). It is read only for a company whose description says a name may come beside its
   * answer, from the one field the description names, where that field is a text of at most
   * `NAME_FIELD_MAX_LENGTH` characters that reads as data. Of that data the two members the
   * description names are taken, and the name is made of them as it is of any two parts that
   * were sent (`nameOf`). Nothing else of the field is read, and a field of any other shape is no
   * name.
   */
  private nameSent(description: SignInProvider, arrivedIn: ProviderAnswerForm): string | undefined {
    const named = description.nameBesideAnswer;
    if (named === undefined) {
      return undefined;
    }

    const field = ProviderSignIn.text(this.fieldsSent(arrivedIn)[named.field], ProviderSignIn.NAME_FIELD_MAX_LENGTH);
    if (field === undefined) {
      return undefined;
    }

    let data: unknown;
    try {
      data = JSON.parse(field);
    } catch {
      return undefined;
    }

    return ProviderSignIn.nameOf(named.parts.map((members) => ProviderSignIn.memberAt(data, members)));
  }

  /**
   * The fields of the company's answer, from where the form it arrived in puts them: the address
   * of a GET, or the posted form of a POST. Nothing where the request holds none.
   */
  private fieldsSent(arrivedIn: ProviderAnswerForm): Record<string, unknown> {
    const sent = arrivedIn === 'form_post' ? this.request.body : this.request.query;
    return typeof sent === 'object' && sent !== null ? sent : {};
  }

  /** Whether the request says its body is a urlencoded form and declares a length of at most `FORM_MAX_BYTES`. */
  private sentAsSmallForm(): boolean {
    const kind = this.request.headers?.['content-type'];
    const length = this.request.headers?.['content-length'];
    return (
      typeof kind === 'string' &&
      kind.split(';')[0].trim().toLowerCase() === 'application/x-www-form-urlencoded' &&
      typeof length === 'string' &&
      /^\d{1,6}$/.test(length) &&
      Number(length) <= ProviderSignIn.FORM_MAX_BYTES
    );
  }

  /** Whether the product has any company on here. It reads nothing of the request. */
  private async anyCompanyOn(): Promise<boolean> {
    return (await this.methods.providerKeys()).length > 0;
  }

  /**
   * Whether the product hands a return to an app of its own. Where it hands none, a body that asked
   * for that road asked for one that does not exist: its one line is written here, and `about` is
   * what the line names. It reads nothing of the request.
   */
  private async appReturnHanded(about: RefusedTry = {}): Promise<boolean> {
    if (await this.methods.appReturn()) {
      return true;
    }

    this.refused(ProviderSignIn.REFUSALS.noAppReturn, about);
    return false;
  }

  /**
   * Send what a start or a finish resolved to. `NOT_THERE` is sent as the answer of a path that
   * does not exist: what a body is answered that asks for a road the product did not hand.
   */
  private sent(answered: ProviderSignInBegun | ProviderSignInFinished | typeof ProviderSignIn.NOT_THERE): void {
    if (answered === ProviderSignIn.NOT_THERE) {
      this.notThere();
      return;
    }

    this.response.send(answered);
  }

  /** The answer of a path that does not exist: 404, with no body. */
  private notThere(): void {
    this.response.status(404).send();
  }

  /** Count this request against the client; resolves to whether it is over the window, with its line written. */
  private async throttled(): Promise<boolean> {
    if (!(await signInThrottle.admit(this.ip()))) {
      return false;
    }

    this.logger.warn({ message: 'Sign-in throttled', obj: { ip: this.ip(), window: 'client' } });
    return true;
  }

  /** One line for a try that opened no session. */
  private refused(reason: ProviderSignInRefusal, about: RefusedTry = {}): void {
    this.logger.info({ message: 'Sign-in refused', obj: this.lineOf(reason, about) });
  }

  /** One error line for a failure of the door's own: what a refusal's line carries, and nothing of what was raised. */
  private failed(reason: ProviderSignInRefusal, about: RefusedTry = {}): void {
    this.logger.error({ message: 'Sign-in failed', obj: this.lineOf(reason, about) });
  }

  /** What a line of this door carries: the account by its digest, the client, the company's key, the reason. */
  private lineOf(reason: ProviderSignInRefusal, about: RefusedTry) {
    return {
      ...(about.account ? { account: this.digests.account(about.account.email) } : {}),
      ip: this.ip(),
      ...(about.provider ? { provider: about.provider } : {}),
      ...(about.companyError ? { companyError: about.companyError } : {}),
      reason,
    };
  }

  /** The client, as the door's window and its lines know it: the coarse IP hash. */
  private ip(): string {
    if (this.coarseIp === undefined) {
      this.coarseIp = this.digests.coarseIp(new ClientAddress().of(this.request));
    }
    return this.coarseIp;
  }

  /**
   * THE ONE MEMBER every cookie of this door is set and cleared through: `carried` sets the cookie
   * `name` on `path` with that value, for as long as is left until `expiresAt`; without it the
   * cookie on that path is cleared. The attributes are the same on a set and on a clear, or the
   * clear does not match.
   */
  private cookie(name: string, path: string, carried?: { value: string; expiresAt: Moment }): void {
    const standing = { httpOnly: true, secure: !process.env.DEVELOPMENT, sameSite: 'strict' as const, path };
    if (!carried) {
      this.response.clearCookie(name, standing);
      return;
    }

    this.response.cookie(name, carried.value, {
      ...standing,
      maxAge: Math.max(0, carried.expiresAt.diff(moment())),
    });
  }

  /**
   * The account signed in at this request, read fresh from its row, and the id of the session the
   * request rides. Undefined where nobody is signed in, for a caller that has no account row, and
   * for a request that rides no session.
   */
  private async signedInHere(): Promise<{ account: User; sessionId: string } | undefined> {
    if (!UserAuth.isLoggedIn()) {
      return undefined;
    }

    const account = await new SignedInAccount().account();
    const sessionId = Session.getData()?.sessionId;
    return account && typeof sessionId === 'string' && sessionId.length > 0 ? { account, sessionId } : undefined;
  }

  /**
   * The page a try returns to, as its row keeps it: the handed landing in the return rule's
   * resolved form, where it is a text of at most `LANDING_MAX_LENGTH` characters, the rule reads
   * it as a path of this site, and that path is a page that finishes a sign-in. For a try that is
   * to confirm an act, `actReturnPage` is such a page too: the one page the product names for it,
   * where it names one. The log-in page for anything else. What the landing's fragment names is
   * not judged here: the page judges it when it reads it.
   *
   * A landing on the email confirmation's page is kept as that page's path alone: whatever its
   * query or its fragment held is in no try's row, and so in no address the callback writes.
   */
  private static landingOf(handed: unknown, actReturnPage?: string): string {
    if (typeof handed !== 'string' || handed.length > ProviderSignIn.LANDING_MAX_LENGTH) {
      return ProviderSignIn.LOG_IN_PAGE;
    }

    const resolved = ReturnPath.of(handed);
    if (resolved === undefined || resolved.length > ProviderSignIn.LANDING_MAX_LENGTH) {
      return ProviderSignIn.LOG_IN_PAGE;
    }

    const path = resolved.split(/[?#]/, 1)[0];
    const finishesIt =
      ProviderSignIn.RETURN_PAGES.includes(path) || (actReturnPage !== undefined && path === actReturnPage);
    if (!finishesIt) {
      return ProviderSignIn.LOG_IN_PAGE;
    }

    // The email confirmation's page is a return page by its path alone.
    return path === ProviderSignIn.CONFIRM_EMAIL_PAGE ? path : resolved;
  }

  /**
   * Whether a proof that reaches no account goes to the making at once: the third body does, which
   * is the person's own word, and so does a try that began on the sign-up page. A try that began
   * on any other page is asked first.
   */
  private static makesAtOnce(arrival: ProofArrival): boolean {
    return arrival.at === 'create' || arrival.landing.split(/[?#]/, 1)[0] === ProviderSignIn.SIGN_UP_PAGE;
  }

  /**
   * What a claimed row of what was kept for one log-in says the company proved of the person: the
   * company's id for them, and the email address the row holds; with the person's name, where the
   * row holds one. The row holds an address the company proves under its label
   * (`KeptForLogInPayload.email`), and one the company does not prove in a member of its own
   * (`emailNotProven`). A row that carries that member is read as an address the company does not
   * prove, whatever else it holds.
   */
  private static provedIn(kept: KeptForLogInPayload): ProvenIdentity {
    const text = (held: unknown) => (typeof held === 'string' && held.length > 0 ? held : undefined);
    const email = text(kept.emailNotProven) ?? text(kept.email);
    const name = text(kept.name);
    return {
      personKey: kept.subject,
      ...(email ? { email } : {}),
      emailProven: email !== undefined && kept.emailNotProven === undefined,
      ...(name ? { name } : {}),
    };
  }

  /**
   * `landing` with the mark of a return added to its query, and nothing else of it changed. The
   * mark is the key alone, or, with `says`, the key, `=` and that value.
   */
  private static marked(landing: string, says?: typeof PROVIDER_RETURN_LAPSED): string {
    const fragmentAt = landing.indexOf('#');
    const address = fragmentAt === -1 ? landing : landing.slice(0, fragmentAt);
    const fragment = fragmentAt === -1 ? '' : landing.slice(fragmentAt);
    const mark = says === undefined ? PROVIDER_RETURN_MARK : `${PROVIDER_RETURN_MARK}=${says}`;
    return `${address}${address.includes('?') ? '&' : '?'}${mark}${fragment}`;
  }

  /**
   * The description of the company a sign-in here is made with: the company's own, at the
   * addresses the product handed for it where it handed any.
   */
  private static descriptionOf(here: SignInProviderHere): SignInProvider {
    const description = SignInProviderDescriptions.of(here.key);
    return here.addresses ? description.at(here.addresses) : description;
  }

  /** The one address a company returns a person to: this site's own address, with the callback's path. */
  private static returnAddressOf(here: SignInProviderHere): string {
    return `${here.siteOrigin}${routes.providerCallback.path}`;
  }

  /** What a claimed try's row kept of its answer, read back; a row that kept nothing ended without finishing. */
  private static keptIn(kept: object | undefined): KeptOfAnAnswer {
    const { proved, ending } = (kept ?? {}) as { proved?: Partial<ProvenIdentity> | null; ending?: unknown };
    if (
      typeof proved === 'object' &&
      proved !== null &&
      typeof proved.personKey === 'string' &&
      proved.personKey.length > 0
    ) {
      return {
        proved: {
          personKey: proved.personKey,
          ...(typeof proved.email === 'string' && proved.email ? { email: proved.email } : {}),
          emailProven: proved.emailProven === true,
          ...(typeof proved.name === 'string' && proved.name ? { name: proved.name } : {}),
        },
      };
    }

    return { ending: ending === 'cancelled' ? 'cancelled' : 'did-not-finish' };
  }

  /**
   * A person's name, from its parts as they were sent, in the order they are said: each part that
   * stands (`namePart`), joined to the next by one space. Undefined where no part stands.
   */
  private static nameOf(sent: readonly unknown[]): string | undefined {
    const parts = sent
      .map((part) => ProviderSignIn.namePart(part))
      .filter((part): part is string => part !== undefined);
    return parts.length > 0 ? parts.join(' ') : undefined;
  }

  /**
   * The person's name as a page handed it beside a sheet's signed answer, or undefined where none
   * is read. It is read only for a company whose description says a name may come beside its
   * answer, from the body's one member for it, where that member holds the name's two parts
   * (`first`, `last`): the name is made of them as it is of any two parts that were sent
   * (`nameOf`). Nothing else of the member is read, and a member of any other shape is no name.
   */
  private static nameHanded(description: SignInProvider, handed: unknown): string | undefined {
    if (description.nameBesideAnswer === undefined || typeof handed !== 'object' || handed === null) {
      return undefined;
    }

    const { first, last } = handed as { first?: unknown; last?: unknown };
    return ProviderSignIn.nameOf([first, last]);
  }

  /**
   * One part of a person's name, from what was sent as that part: a text of at most
   * `NAME_PART_MAX_LENGTH` characters as it was sent, with its control characters taken out and
   * its ends trimmed. Undefined for anything else, and for a part with nothing left in it.
   */
  private static namePart(sent: unknown): string | undefined {
    const part = ProviderSignIn.text(sent, ProviderSignIn.NAME_PART_MAX_LENGTH)
      ?.replace(ProviderSignIn.CONTROL_CHARACTERS, '')
      .trim();
    return part ? part : undefined;
  }

  /**
   * What stands in `data` where `members` lead, each the name of a member of what the one before
   * it led to. Undefined where the way ends early: at something that holds no members (a text, a
   * number, nothing), or at a member that is not there.
   */
  private static memberAt(data: unknown, members: readonly string[]): unknown {
    let at: unknown = data;
    for (const member of members) {
      if (typeof at !== 'object' || at === null) {
        return undefined;
      }
      at = (at as Record<string, unknown>)[member];
    }
    return at;
  }

  /** The reason a line carries for an ending the joining rules gave. */
  private static reasonOf(ending: AccountLinkingEnding): ProviderSignInRefusal {
    switch (ending) {
      case 'no-email':
        return ProviderSignIn.REFUSALS.noEmail;
      case 'email-not-proven':
        return ProviderSignIn.REFUSALS.emailNotProven;
      case 'no-account':
        return ProviderSignIn.REFUSALS.noAccount;
      default:
        return ProviderSignIn.REFUSALS.notJoined;
    }
  }

  /** A field's value when it is a text of at most `maxLength` characters and not empty; undefined for anything else. */
  private static text(value: unknown, maxLength: number): string | undefined {
    return typeof value === 'string' && value.length > 0 && value.length <= maxLength ? value : undefined;
  }
}
