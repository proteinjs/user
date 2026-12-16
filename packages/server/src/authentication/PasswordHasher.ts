import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import * as argon2 from 'argon2';

/**
 * `human` credentials are human-chosen (low-entropy) and get the full KDF; `machine` credentials
 * are 256-bit generated secrets (MachineCredentials mint) where key stretching adds no security —
 * the secret's entropy already exceeds any brute-force budget — and a ~100ms KDF would tax the
 * bridge's log-in-fresh-per-poll pattern for nothing, so they stay sha256.
 */
export type PasswordHashMode = 'human' | 'machine';

/**
 * The one owner of credential hashing. Every path that writes or checks the user table's
 * `password` column goes through this class: authenticate (login), Signup.createAccount,
 * executePasswordReset, UpdateUserInfo.updatePassword, AccountDeletion re-auth, and
 * MachineCredentials minting.
 *
 * Exactly three self-describing at-rest formats:
 * - argon2id encoded (`$argon2id$v=19$m=...,t=...,p=...$<salt>$<hash>`) — human passwords.
 *   The per-user random salt and the cost parameters live inside the encoded string.
 * - sha256 hex (64 chars, never starts with `$`) — the legacy human format (pre-KDF rows,
 *   upgraded in place on next login via verify-then-rehash) AND the permanent machine format
 *   (see `PasswordHashMode`).
 * - a legacy human value converted in place (`$sha256` followed by the argon2id encoding of the
 *   row's sha256 hex) — what a legacy row becomes when it is brought to the current cost with no
 *   password at hand. It is read here: the presented password's sha256 hex is verified against
 *   the encoding. Like a legacy row it is upgraded to plain argon2id on the person's next login.
 */
export class PasswordHasher {
  /**
   * argon2id cost, pinned so a package upgrade can't silently change what we write: 64 MiB
   * memory, 3 passes, parallelism 4 — RFC 9106's second recommended parameter set (its
   * memory-constrained option). Measured ~23ms/hash on an M-series dev machine — the ~100ms
   * class on typical server vCPUs.
   */
  private static readonly ARGON2_OPTIONS: argon2.HashOptions = {
    type: argon2.argon2id,
    memoryCost: 65536,
    timeCost: 3,
    parallelism: 4,
  };

  private static readonly ARGON2ID_PREFIX = '$argon2id$';

  /** The mark of a legacy value converted in place: it stands before the argon2id encoding of the row's sha256 hex. */
  private static readonly CONVERTED_MARK = '$sha256';

  /** The stand-in `verifyAgainstNothing` verifies against: a random secret's hash at the current cost, minted once per process. */
  private static standIn: Promise<string> | undefined;

  async hash(password: string, mode: PasswordHashMode = 'human'): Promise<string> {
    if (mode === 'machine') {
      return this.sha256Hex(password);
    }

    return await argon2.hash(password, PasswordHasher.ARGON2_OPTIONS);
  }

  /**
   * Format-discriminating verify. `storedHash` absent means the row has no credential yet
   * (a machine row before its first mint) — no password matches it. A presented password that is
   * no text at all (a JSON number, an object, nothing — whatever a request carried) matches
   * nothing either: it is refused here, on every road that checks a credential, never handed to
   * argon2 or the digest, which throw on it.
   */
  async verify(storedHash: string | null | undefined, password: unknown): Promise<boolean> {
    if (!storedHash || typeof password !== 'string') {
      return false;
    }

    if (storedHash.startsWith(PasswordHasher.ARGON2ID_PREFIX)) {
      return await argon2.verify(storedHash, password);
    }
    if (this.isConverted(storedHash)) {
      return await argon2.verify(storedHash.slice(PasswordHasher.CONVERTED_MARK.length), this.sha256Hex(password));
    }

    return this.constantTimeEqual(storedHash, this.sha256Hex(password));
  }

  /**
   * Spends what verifying a human credential spends, and matches nothing: the refusal for an
   * address with no account pays the same argon2 verification a wrong password pays, so how
   * long a refusal takes says nothing about whether the address has an account. (The stand-in
   * hash is minted on the first call; that one call also pays a hash.) A password that is no text
   * at all is refused at once, as `verify` refuses it — the two answer it alike.
   */
  async verifyAgainstNothing(password: unknown): Promise<false> {
    if (typeof password !== 'string') {
      return false;
    }

    if (!PasswordHasher.standIn) {
      PasswordHasher.standIn = argon2.hash(randomBytes(32).toString('hex'), PasswordHasher.ARGON2_OPTIONS);
    }
    await argon2.verify(await PasswordHasher.standIn, password);
    return false;
  }

  /**
   * Whether a stored value is a password: THE ONE ANSWER to whether an account holds one. A row
   * holds no password where its password cell is absent, the same reading `verify` gives a row with
   * no credential: a declared machine account before its credential is minted, and a person's
   * account that has set none. Whatever asks whether an account holds a password asks here and
   * tests nothing itself: the log-in's judgment, the owner of a confirmation, the list a signed-in
   * page is handed, the rule that keeps an account's last passkey, and the machine accounts' list.
   */
  isSet(storedHash: string | null | undefined): storedHash is string {
    return Boolean(storedHash);
  }

  /**
   * True when a verified credential should be re-written in the current format: legacy sha256, or
   * a legacy value converted in place, under `human` mode. Machine rows never rehash — sha256 IS
   * their current format. An absent value holds nothing to re-write.
   */
  needsRehash(storedHash: string | null | undefined, mode: PasswordHashMode = 'human'): boolean {
    if (mode === 'machine' || !this.isSet(storedHash)) {
      return false;
    }

    return !storedHash.startsWith(PasswordHasher.ARGON2ID_PREFIX);
  }

  /**
   * True when verifying a human row spends no key stretching: the bare legacy sha256, verified in
   * microseconds, and an absent value, against which nothing is verified at all. The login pays the
   * stand-in beside such a row (`verifyAgainstNothing`), so its refusal takes as long as any other.
   * A converted legacy value is verified at the current cost already, and a machine row's time is
   * not evened out, with a credential or before its mint.
   */
  verifiesUnstretched(storedHash: string | null | undefined, mode: PasswordHashMode = 'human'): boolean {
    if (!this.isSet(storedHash)) {
      return mode === 'human';
    }

    return this.needsRehash(storedHash, mode) && !this.isConverted(storedHash);
  }

  /** Whether a stored value is a legacy value converted in place: the mark, then an argon2id encoding. */
  private isConverted(storedHash: string): boolean {
    return storedHash.startsWith(`${PasswordHasher.CONVERTED_MARK}${PasswordHasher.ARGON2ID_PREFIX}`);
  }

  /** Byte-identical to the legacy crypto-js `sha256(value).toString()` (UTF-8 in, lowercase hex out). */
  private sha256Hex(value: string): string {
    return createHash('sha256').update(value, 'utf8').digest('hex');
  }

  private constantTimeEqual(stored: string, candidate: string): boolean {
    const storedBytes = Buffer.from(stored, 'utf8');
    const candidateBytes = Buffer.from(candidate, 'utf8');
    return storedBytes.length === candidateBytes.length && timingSafeEqual(storedBytes, candidateBytes);
  }
}
