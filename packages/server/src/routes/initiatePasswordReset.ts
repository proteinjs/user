import { Route } from '@proteinjs/server-api';
import { routes } from '@proteinjs/user';
import { PasswordResetLinks } from '../authentication/PasswordResetLinks';
import { ClientAddress } from '../throttle/ClientAddress';

/**
 * The door's one answer: the same words for an address with an account or without, inside or
 * past a window, mailed or not — the page shows exactly this sentence.
 */
const ONE_ANSWER = { message: 'If that address has an account, a reset link is on its way.' };

/**
 * Route for initiating a password reset process.
 *
 * Answers, and then hands the address to the one sender of the reset's link
 * (`PasswordResetLinks.forAddress`), which mints a reset token through `PasswordResetToken` —
 * which stores only the token's digest and its expiry on the user row — and mails the token to
 * the account as a reset link. The token is withdrawn again when the mail fails to send.
 *
 * ONE ANSWER: every request with an address is answered `ONE_ANSWER` — BEFORE the address is
 * looked up — whether it has an account, is throttled (`PasswordResetThrottle`: per client and
 * per address), is held back until its address is confirmed (`EmailConfirmation`: no mail goes),
 * is inside the account's five-minute gap, or its mail fails; so neither the
 * words, the status nor the timing say whether an address has an account. The work runs after
 * the answer. Every request is one outcome line carrying the account digest and the coarse IP
 * hash (`RequestDigests`) — never the address.
 *
 * Requires an implementation of `DefaultPasswordResetEmailConfigFactory` to build the password reset email with.
 *
 * @bodyParam {string} email - The email address of the user requesting a password reset.
 * This will be combined with the generated token to create the reset link that is emailed to the user.
 *
 * @throws {Error} If there's an issue with sending the email or updating the database.
 */
export const initiatePasswordReset: Route = {
  path: routes.initiatePasswordReset.path,
  method: routes.initiatePasswordReset.method,
  onRequest: async (request, response): Promise<void> => {
    const { email: requestedEmail } = request.body ?? {};
    if (typeof requestedEmail !== 'string' || requestedEmail.length === 0) {
      response.status(400).send({ error: 'Email cannot be blank' });
      return;
    }

    response.send(ONE_ANSWER);
    // Counted, looked up, minted and mailed after the answer: the answer never waits on any of it.
    await new PasswordResetLinks().forAddress(requestedEmail, new ClientAddress().of(request));
  },
};
