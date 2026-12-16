import { getDbAsSystem } from '@proteinjs/db';
import { User, tables } from '@proteinjs/user';
import { Logger } from '@proteinjs/logger';
import { RequestDigests } from '@proteinjs/util-node';
import { AccountStanding } from './AccountStanding';
import { DefaultAdminCredentials } from './DefaultAdminCredentials';
import { PasswordHasher } from './PasswordHasher';

/**
 * What a sign-in is told when its address and password do not open an account: the door's ordinary
 * refusal, the same for an address with no account and for a wrong password. It is answered by the
 * judgment (`judgeCredentials`), and by the log-in route when the account no longer holds the
 * password once the session is made (`PasswordSession`).
 */
export const WRONG_CREDENTIALS = 'User name or password incorrect';

export function createAuthentication(defaultAdminCredentials?: { username: string; password: string }) {
  if (defaultAdminCredentials) {
    DefaultAdminCredentials.setCredentials(defaultAdminCredentials);
  }

  return authenticate;
}

/**
 * What a judgment of an email and a password answers. With a `refusal`, the sentence the person reads.
 * Without one the pair was accepted, and `stored` is the password as the account's row holds it once the
 * judgment is made (after its re-hash, when it made one): what a session made on this judgment is held
 * to (`PasswordSession`). The default admin has no row, and so no `stored`.
 */
export type CredentialsJudgment = { refusal: string; stored?: undefined } | { refusal?: undefined; stored?: string };

/** The server's credential check (`ServerConfig.authenticate`): true, or the sentence the person reads. */
export async function authenticate(email: string, password: string): Promise<true | string> {
  return (await judgeCredentials(email, password)).refusal ?? true;
}

/** The judgment `authenticate` answers the verdict of, with what a session made on it is held to. */
export async function judgeCredentials(email: string, password: string): Promise<CredentialsJudgment> {
  const logger = new Logger({ name: 'authenticate' });
  // The built-in default admin's credentials are `DefaultAdminCredentials`' to compare — the one
  // owner of whose address it is, under the one case rule the door and the session cache ask by.
  if (DefaultAdminCredentials.opens(email, password)) {
    logger.info({ message: 'Authenitcated default admin user' });
    return {};
  }

  // The default admin's address opens on the declared credentials ALONE. A session bound to that
  // address resolves as the built-in admin whoever opened it (`userCache`), so an account row that
  // holds it — written before the doors refused the address to a row (`AccountAddresses`), or by
  // hand — never signs in on a password of its own: it is refused as any wrong try is, after the
  // same password check every refusal pays (its verdict discarded), so neither the words nor the
  // timing tell.
  const { user, matches } = await checkPassword(email, password);
  const hasher = new PasswordHasher();
  // An account that holds no password (`PasswordHasher.isSet`) is refused as any wrong try is,
  // whatever the check came to: no re-hash is reached for it, and nothing a session could be made
  // on is kept.
  if (!user || !matches || !hasher.isSet(user.password) || DefaultAdminCredentials.is(email)) {
    return { refusal: WRONG_CREDENTIALS };
  }
  const db = getDbAsSystem();

  // Verify-then-rehash: the just-proven password re-hashes a legacy sha256 row, or one converted
  // in place, into the current format — the only moment the plaintext is available to migrate with.
  // Machine rows (isLoadedFromSource) never rehash: sha256 IS their format (see PasswordHasher).
  const mode = user.isLoadedFromSource === true ? 'machine' : 'human';
  let stored = user.password;
  if (hasher.needsRehash(user.password, mode)) {
    stored = await hasher.hash(password);
    await db.update(tables.User, { id: user.id, password: stored });
  }

  // Deactivated accounts are refused a new session even with correct credentials, unless their
  // deletion is pending (`AccountStanding`, which the passkey steps of a sign-in ask again); the
  // session side of the same gate lives in userCache (deactivated sessions resolve as guest).
  const refusal = new AccountStanding().refusal(user);
  if (refusal) {
    logger.warn({
      message: 'Refused login for deactivated account',
      obj: { account: new RequestDigests().account(email) },
    });
    return { refusal };
  }

  return { stored };
}

/**
 * Looks the account up and verifies the password — the cost every refusal pays, whether or not
 * the address has an account: with none, the password is verified against a stand-in of the
 * same cost (`PasswordHasher.verifyAgainstNothing`), so a refusal's timing says nothing about
 * the address; a human row still in the legacy sha256 format (verified in microseconds) pays the
 * stand-in too, so a refusal's timing says nothing about whether the account has signed in since
 * the format changed either; and so does a person's row that holds no password, where nothing is
 * verified at all. The login door also runs it on a throttled try and discards the verdict, so a
 * throttled answer takes as long as a refused password. No side effects (no rehash, no log).
 */
export async function checkPassword(email: string, password: string): Promise<{ user?: User; matches: boolean }> {
  // Fetch by EMAIL ONLY and compare in code — never query by password hash. Query-by-hash
  // forced every stored credential into one deterministic queryable value (unsalted sha256);
  // in-code comparison is what lets the stored format be salted and per-user.
  const user = await getDbAsSystem().get(tables.User, { email: email.toLowerCase() });
  const hasher = new PasswordHasher();
  if (!user) {
    return { matches: await hasher.verifyAgainstNothing(password) };
  }
  const matches = await hasher.verify(user.password, password);
  if (hasher.verifiesUnstretched(user.password, user.isLoadedFromSource === true ? 'machine' : 'human')) {
    await hasher.verifyAgainstNothing(password);
  }
  return { user, matches };
}
