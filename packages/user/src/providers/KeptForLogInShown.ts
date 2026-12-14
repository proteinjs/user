/**
 * The header of a log-in made where its page showed what a sign-in at a company kept for it. After
 * such a sign-in reached no account, the log-in page names that company above its fields, and a
 * log-in made while that line stands joins that sign-in to the account it opens. The page says so
 * by sending this header with that log-in, and with no other request; a log-in that does not carry
 * it joins nothing (user-server `SignInCompletion`). The header holds nothing: it is there or it is
 * not, whatever its value.
 *
 * The name is in the lower case a server reads a request's headers in. One home, read by both.
 */
export const KEPT_FOR_LOG_IN_SHOWN_HEADER = 'x-signin-kept-shown';
