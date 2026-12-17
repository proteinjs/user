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
 * executePasswordReset, UpdateUserInfo.updatePassword, AccountDeletion re-auth,
 * MachineCredentials minting, and the conversion of legacy rows (ConvertLegacyPasswords).
 *
 * Exactly three self-describing at-rest formats:
 * - argon2id encoded (`$argon2id$v=19$m=...,t=...,p=...$<salt>$<hash>`) — human passwords.
 *   The per-user random salt and the cost parameters live inside the encoded string.
 * - a legacy human value converted in place (`$sha256` followed by the argon2id encoding of the
 *   row's sha256 hex) — what a pre-KDF human row holds once it is brought to the current cost with
 *   no password at hand (`convertLegacy`). The presented password's sha256 hex is verified against
 *   the encoding. The row keeps this format until the person next sets a password.
 * - sha256 hex (64 chars, never starts with `$`) — the permanent machine format (see
 *   `PasswordHashMode`), compared for a machine's row alone (`modeOf`). On a person's row it is
 *   the pre-KDF value the conversion brings to the format above, and it matches no password.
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

  /** The shape of a legacy human value: a sha256 hex, as the pre-KDF rows were written. */
  private static readonly LEGACY_VALUE = /^[0-9a-f]{64}$/;

  /** The stand-in `verifyAgainstNothing` verifies against: a random secret's hash at the current cost, minted once per process. */
  private static standIn: Promise<string> | undefined;

  async hash(password: string, mode: PasswordHashMode = 'human'): Promise<string> {
    if (mode === 'machine') {
      return this.sha256Hex(password);
    }

    return await argon2.hash(password, PasswordHasher.ARGON2_OPTIONS);
  }

  /**
   * Format-discriminating verify, told whose row the value is from (`modeOf`). A presented password
   * that is no text at all (a JSON number, an object, nothing — whatever a request carried) matches
   * nothing: it is refused here, on every road that checks a credential, never handed to argon2 or
   * the digest, which throw on it.
   *
   * `storedHash` absent means the row holds no password (`isSet`), and no password matches it: a
   * machine row before its first mint is refused at once, and a person's account that has set none
   * is refused at what any human refusal spends (`verifyAgainstNothing`).
   *
   * The sha256 hex format is a machine's, and is compared for a machine's row alone. On a person's
   * row a value in neither KDF format matches no password, and that refusal spends what any human
   * refusal spends too. So on a person's row how long a refusal takes says nothing about the format
   * the row is in, or whether it holds a password at all.
   */
  async verify(
    storedHash: string | null | undefined,
    password: unknown,
    mode: PasswordHashMode = 'human'
  ): Promise<boolean> {
    if (typeof password !== 'string') {
      return false;
    }
    if (!this.isSet(storedHash)) {
      return mode === 'machine' ? false : await this.verifyAgainstNothing(password);
    }

    if (storedHash.startsWith(PasswordHasher.ARGON2ID_PREFIX)) {
      return await argon2.verify(storedHash, password);
    }
    if (this.isConverted(storedHash)) {
      return await argon2.verify(storedHash.slice(PasswordHasher.CONVERTED_MARK.length), this.sha256Hex(password));
    }
    if (mode === 'machine') {
      return this.constantTimeEqual(storedHash, this.sha256Hex(password));
    }

    return await this.verifyAgainstNothing(password);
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
   * Whose credential a row holds: a machine's when the row is a machine account (the explicit
   * `machine` marker) or the boot sync's own (`isLoadedFromSource`), a person's otherwise. Every
   * check of a row's password asks this, and so does the conversion of legacy rows, so the two
   * always agree about a row.
   */
  modeOf(account: { machine?: boolean | null; isLoadedFromSource?: boolean | null }): PasswordHashMode {
    return account.machine === true || account.isLoadedFromSource === true ? 'machine' : 'human';
  }

  /**
   * What a legacy human value (a pre-KDF row's sha256 hex) becomes when it is brought to the
   * current cost with no password at hand: the mark, then the argon2id encoding of the value
   * itself. Any other stored value has nothing to convert and resolves to undefined.
   */
  async convertLegacy(storedHash: string | null | undefined): Promise<string | undefined> {
    if (!storedHash || !PasswordHasher.LEGACY_VALUE.test(storedHash)) {
      return undefined;
    }

    return `${PasswordHasher.CONVERTED_MARK}${await argon2.hash(storedHash, PasswordHasher.ARGON2_OPTIONS)}`;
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
