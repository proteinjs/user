export const routes: { [name: string]: { path: string; method: 'get' | 'post' | 'put' | 'patch' | 'delete' } } = {
  login: { path: '/user/login', method: 'post' },
  /**
   * Logs a person in with a passkey alone, with nothing typed (user-server src/routes/passkeyLogin.ts).
   * One path, two bodies: an empty body begins and answers `{ options }` for the device's sheet; a
   * body `{ passkey }` carries the sheet's answer and answers `{}` once the session is open,
   * `{ ending }` (a name from a closed list, which the page puts into words) or `{ error }` (the
   * log-in's own sentence). It answers 404 where the product has not turned passkeys on for everyone.
   */
  passkeyLogin: { path: '/user/passkey-login', method: 'post' },
  /**
   * Signs a person in with a company (user-server src/routes/providerSignIn.ts). One path, two
   * bodies: `{ provider, landing }` begins — the company's key and the address of the page the
   * person is on — and answers `{ address }`, the company's own page for the browser to go to, or
   * `{}` for a browser that is already signed in; an empty body finishes, once the company has
   * sent the browser back, and answers `{}` once the session is open or `{ ending }` (a name from
   * a closed list, which the page puts into words). Either body may be answered `{ error }` (the
   * log-in's own sentence). It answers 404 where the product has turned no company on.
   *
   * A signed-in person's page may begin with a third member, `act`: the sign-in is then to confirm
   * that act of the person (`ProviderConfirmedAct`) and logs nobody in. Its finish answers
   * `{ confirmation, provider }`, a value the page hands on with the act itself, or `{ ending }`.
   *
   * A third body, `{ create: true }`, makes the account a finish said may be made (the ending
   * `can-create-account`), on the person's word. Nothing else of it is read: what the sign-in
   * proved is taken from a cookie the finish set. It is answered as a finish is.
   *
   * Where the company does not prove the email address it shared and the product asks for the
   * email confirmation, a finish or a third body that went on as a sign-up at that address answers
   * the ending `confirm-email` with the address a mail went to (`sentTo`), and the page shows the
   * confirmation's screen for it (`uiRoutes.account.verifyEmail`).
   *
   * Where the product's own app raises a sheet of the device's own for a company, a start may carry
   * one more member, `sheet: true`. It is answered `{ sheet: { nonce, clientId? } }`, what that sheet
   * is asked with (`ProviderSheetAsk`), in place of an address, and the browser goes nowhere. A
   * fourth body, `{ sheetAnswer, name? }`, hands on the sheet's signed answer and, where the device
   * gave one, the two parts of the person's name (`{ first, last }`). It is answered as a finish is.
   * A start that names an act begins no such sign-in. Where the product hands no sheet for the
   * company, both are answered 404.
   *
   * A page that runs inside the product's own app, which opens the company's address in a window of
   * the device's own, may begin with one more member, `app: true`, with an act or without. Once the
   * company has answered, that window is sent to `routes.providerAppReturn` in place of the page,
   * and the page finishes with `{ handed }` in place of the empty body: the value the app took from
   * that window's own result. Where the product hands no return to an app, both are answered 404.
   */
  providerSignIn: { path: '/user/provider-sign-in', method: 'post' },
  /**
   * Where a company sends a browser back with its answer to a sign-in (user-server
   * src/routes/providerCallback.ts): by POST for a company that answers with a posted form, and by
   * GET at the same path (`providerCallbackByQuery`) for one that answers in the address. It opens
   * no session and answers with no page of its own: the browser is sent on, to the page the
   * sign-in began on with `PROVIDER_RETURN_MARK` in its query, or to the log-in page; or, for a
   * sign-in that began inside the product's own app, to `providerAppReturn`. Where the sign-in had
   * lapsed with no answer taken, the mark carries the one value `PROVIDER_RETURN_LAPSED`: there is
   * then nothing to finish, and the page takes the mark off its address, asks nothing and says one
   * sentence.
   */
  providerCallback: { path: '/user/provider-callback', method: 'post' },
  /** `providerCallback`, for a company that answers in the address: the same path, by GET. */
  providerCallbackByQuery: { path: '/user/provider-callback', method: 'get' },
  /**
   * The one address a sign-in that began inside the product's own app returns to (user-server
   * src/routes/providerCallback.ts). `providerCallback` sends the window the app opened here, at
   * this site's declared origin, with the sign-in's second one-time value as the one member of the
   * query (`PROVIDER_APP_RETURN_MEMBER`), and the device hands that load to the app. A browser
   * that loads the address as a page is answered one fixed thing, whatever the address carries and
   * whatever is on: it is sent on to the log-in page, and nothing of the request is read.
   */
  providerAppReturn: { path: '/user/provider-app-return', method: 'get' },
  signup: { path: '/user/signup', method: 'post' },
  initiatePasswordReset: { path: '/user/initiate-password-reset', method: 'post' },
  executePasswordReset: { path: '/user/execute-password-reset', method: 'post' },
  validateResetToken: { path: '/user/validate-reset-token', method: 'get' },
  /**
   * Confirms an account's email address from the token in its mailed link (`?token=`), answering
   * `VerifyEmailAnswer` as JSON for the page that calls it (user-server
   * src/routes/verifyEmail.ts). The answer never names an address. A request that carries no token
   * and the member `VERIFY_EMAIL_KEPT` is answered for the link the route keeps for that browser.
   * Where a place was kept for the account (`SignupService.keepReturnTo`), the answer that
   * confirms the address carries where the sign-in returns to, once, and says it is not to be
   * stored.
   */
  verifyEmail: { path: '/user/verify-email', method: 'get' },
  /**
   * Ends the session: a POST, never a GET. A GET that signs a person out is reachable from any
   * page by a link or an image tag (a cross-site request forgery that logs the person out); the
   * app's own fetch posts with the same-origin cookie (user-ui AuthenticatedPageContainer reads
   * this method). A GET at the path is refused with 405 and ends nothing (user-server
   * src/routes/logout.ts).
   */
  logout: { path: '/user/logout', method: 'post' },
};

/**
 * What `routes.verifyEmail` answers:
 * - 'confirmed': the address is confirmed and the link used up;
 * - 'logInFirst': where the product asks for the email confirmation, the link was opened outside its
 *   account's own session (nobody signed in, or another account): nothing is used up, and the same
 *   link confirms once the person has logged in to that account;
 * - 'expired': the link lapsed; a re-send makes a new one;
 * - 'invalid': unknown, malformed, already used, or replaced by a newer link.
 */
export type VerifyEmailState = 'confirmed' | 'logInFirst' | 'expired' | 'invalid';

/**
 * The whole answer of `routes.verifyEmail`, in the one shape the route writes and the page reads:
 * the state, and, with 'confirmed' alone, where the sign-in returns to (`returnTo`) where a place
 * was kept for the account while it waited (`SignupService.keepReturnTo`) and the confirmation is
 * asked of it. The place is a path of this site with its query, as it was kept, and it is answered
 * once: the answer that carries it removes what was kept. The page judges it by the return rule
 * before it goes there (user-ui `ReturnTo.answered`), as it judges a place its own address names.
 * No other state carries a place.
 */
export type VerifyEmailAnswer =
  | { state: 'confirmed'; returnTo?: string }
  | { state: Exclude<VerifyEmailState, 'confirmed'> };

/**
 * The answer of `routes.signup` to a sign-up it carried out, in the one shape the route writes and the page reads.
 * Without an invite, where the product asks for the email confirmation, `sentTo` is the address the mail goes to,
 * in lower case, and the page shows the waiting screen for it; with an invite, or where the product does not ask,
 * the answer is empty and the page loads where the person was going. A sign-up that is refused is answered
 * `{ error }` instead.
 */
export type SignupAnswer = { sentTo?: string };

/**
 * The one member, beside the token, a request to `routes.verifyEmail` may carry in its query. A
 * request that carries it and no token asks the route to answer for the link it keeps for that
 * browser: a link that was opened where a log-in came first, kept for the one log-in that follows.
 * The member holds nothing of the link. The page whose address is to ask so carries the same word
 * as the value of `link` in its own query (`link=kept`), and nothing of the link either.
 */
export const VERIFY_EMAIL_KEPT = 'kept';

/**
 * The mark of a return from a company: one key of the query that `routes.providerCallback` adds to
 * the address of the page it sends a browser back to. The key stands with no value, or with the
 * one value below (`PROVIDER_RETURN_LAPSED`). With no value it tells that page there is a sign-in
 * to finish (`routes.providerSignIn`, the empty body), and holds nothing. The page takes it off its
 * address before it finishes.
 */
export const PROVIDER_RETURN_MARK = 'provider-return';

/**
 * The one value the mark of a return may carry. `routes.providerCallback` writes the mark with this
 * value where the sign-in the browser came back from had lapsed with no answer taken. There is then
 * nothing to finish: the page takes the mark off its address, asks nothing and says one sentence.
 * The value is a constant and proves nothing.
 */
export const PROVIDER_RETURN_LAPSED = 'lapsed';

/**
 * The one member of the address a sign-in returns to the product's own app by
 * (`routes.providerAppReturn`): the key of the query that carries the sign-in's second one-time
 * value. The app takes the value from the result of the window it opened and hands it to the
 * page, which posts it as the finish's one member, `handed`. No page reads it from an address.
 */
export const PROVIDER_APP_RETURN_MEMBER = 'return_token';

/**
 * Avatar-photo URL contract (server route: user-server src/routes/avatar.ts): the path is stable
 * per user, so responses are cached hard (max-age=86400, immutable) and the `v` query param busts
 * the cache — pass the user's current `avatarFileId`, which changes on every photo update. Users
 * with an emoji avatar or no avatar answer 404 (clients render emoji/initials from the user
 * record; the route serves photos only).
 */
export const avatarRoute = {
  path: (userId: string, avatarFileId: string) =>
    `/avatar/${encodeURIComponent(userId)}?v=${encodeURIComponent(avatarFileId)}`,
  method: 'get' as const,
};

export const uiRoutes = {
  auth: {
    login: 'login',
    forgotPassword: 'login/forgot-password',
    passwordReset: 'login/password-reset',
    signup: 'signup',
  },
  account: {
    /**
     * The page a mailed verify-email link lands on, carrying `?token=`; it calls
     * `routes.verifyEmail` with the token and follows the state the route answers. Without a token it
     * is the one screen of a session whose account waits for that link (user-ui pages/ConfirmEmail).
     */
    verifyEmail: 'account/verify-email',
  },
};
