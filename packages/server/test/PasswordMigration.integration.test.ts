import { sha256Hex } from './sha256Hex';
import * as argon2 from 'argon2';
import moment from 'moment';
import { getDbAsSystem } from '@proteinjs/db';
import { tables, User } from '@proteinjs/user';
import { authenticate } from '../src/authentication/authenticate';
import { PasswordHasher } from '../src/authentication/PasswordHasher';
import { ConvertLegacyPasswords } from '../src/migrations/ConvertLegacyPasswords';
import { Signup } from '../src/services/Signup';
import { UserServerTestEnvironment } from './UserServerTestEnvironment';

const testEnv = new UserServerTestEnvironment();

const ARGON2ID_PREFIX = '$argon2id$';
/** The mark of a legacy value converted in place, as the hasher documents the format. */
const CONVERTED_MARK = '$sha256';
const SHA256_HEX = /^[0-9a-f]{64}$/;

/** The migration's private member, reached by a typed cast. */
type ConvertLegacyPasswordsInternals = { convert(user: User): Promise<boolean> };

/**
 * The sha256→argon2id migration: authentication queries by EMAIL ONLY and compares in code
 * (query-by-hash is dead), a person's legacy sha256 row is converted in place by the
 * ConvertLegacyPasswords migration (the stored value itself put through argon2id and marked, with
 * no password at hand) and logs in with the same password after it, every password write produces
 * only the new self-describing format, and machine rows (generated 256-bit secrets) stay sha256
 * by design — cheap per-poll verifies.
 */
describe('Password KDF migration', () => {
  beforeAll(async () => {
    await testEnv.beforeAll();
  }, 120000);

  afterAll(async () => {
    await testEnv.afterAll();
  });

  beforeEach(async () => {
    await getDbAsSystem().delete(tables.User, {});
  });

  const insertUser = async (fields: Partial<User> & { email: string; password: string }) =>
    await getDbAsSystem().insert(tables.User, {
      name: 'Test user',
      emailVerified: true,
      roles: [],
      ...fields,
    });

  /** The row at `email`, read as one that holds a password: every row of this suite is written with one. */
  const userRow = async (email: string) =>
    (await getDbAsSystem().get(tables.User, { email })) as User & { password: string };

  const runConversion = async () => await new ConvertLegacyPasswords().record.run();

  /** What the conversion leaves in a legacy row made for `password`. */
  const convertedFor = async (password: string) =>
    (await new PasswordHasher().convertLegacy(sha256Hex(password))) as string;

  /** The cost parameters an argon2id encoding carries (`m=...,t=...,p=...`). */
  const costOf = (encoding: string) => encoding.split('$')[3];

  it(`a person's legacy sha256 row matches no password until it is converted, and no login writes it`, async () => {
    const legacyHash = sha256Hex('hunter2 was fine in 2004');
    await insertUser({ email: 'legacy@test.local', password: legacyHash });

    expect(await authenticate('legacy@test.local', 'hunter2 was fine in 2004')).toBe('User name or password incorrect');
    expect(await authenticate('legacy@test.local', legacyHash)).toBe('User name or password incorrect');
    expect((await userRow('legacy@test.local')).password).toBe(legacyHash);
  });

  it(`the conversion brings a person's legacy row to the current cost in place: the same password then logs in, a wrong password and the legacy digest itself do not, no login rewrites the row, a row in the current format is left as it is, and a second run converts nothing`, async () => {
    const legacyHash = sha256Hex('hunter2 was fine in 2004');
    await insertUser({ email: 'legacy@test.local', password: legacyHash });
    const modern = await new PasswordHasher().hash('correct horse battery staple');
    await insertUser({ email: 'modern@test.local', password: modern });

    expect(await runConversion()).toEqual({ converted: 1 });

    // Outcome: the stored value is the mark, then the argon2id encoding of the legacy value itself
    // (the encoded string carries its own per-user salt), at the cost a new password is hashed with.
    const converted = (await userRow('legacy@test.local')).password;
    expect(converted.startsWith(`${CONVERTED_MARK}${ARGON2ID_PREFIX}`)).toBe(true);
    const encoding = converted.slice(CONVERTED_MARK.length);
    await expect(argon2.verify(encoding, legacyHash)).resolves.toBe(true);
    expect(costOf(encoding)).toBe(costOf(modern));
    expect((await userRow('modern@test.local')).password).toBe(modern);

    expect(await authenticate('legacy@test.local', 'wrong password')).toBe('User name or password incorrect');
    expect(await authenticate('legacy@test.local', legacyHash)).toBe('User name or password incorrect');
    expect(await authenticate('legacy@test.local', 'hunter2 was fine in 2004')).toBe(true);
    expect((await userRow('legacy@test.local')).password).toBe(converted);

    // Idempotent by shape: a converted row is not a legacy one.
    expect(await runConversion()).toEqual({ converted: 0 });
    expect((await userRow('legacy@test.local')).password).toBe(converted);
  });

  it('a password the person set while the conversion ran stands as they set it', async () => {
    // The row as the conversion read it, and then the person's own change of it before the write.
    const asRead = await insertUser({ email: 'changed@test.local', password: sha256Hex('the earlier password') });
    const set = await new PasswordHasher().hash('the password they set');
    await getDbAsSystem().update(tables.User, { id: asRead.id, password: set });

    const conversion = new ConvertLegacyPasswords() as unknown as ConvertLegacyPasswordsInternals;
    expect(await conversion.convert(asRead)).toBe(false);

    expect((await userRow('changed@test.local')).password).toBe(set);
    expect(await authenticate('changed@test.local', 'the password they set')).toBe(true);
    expect(await authenticate('changed@test.local', 'the earlier password')).toBe('User name or password incorrect');
  });

  it('new-format row: login verifies against the stored encoded hash', async () => {
    const encoded = await new PasswordHasher().hash('correct horse battery staple');
    await insertUser({ email: 'modern@test.local', password: encoded });

    expect(await authenticate('modern@test.local', 'correct horse battery staple')).toBe(true);
    expect((await userRow('modern@test.local')).password).toBe(encoded);
  });

  it('wrong password fails for both stored formats, and never mutates the row', async () => {
    const converted = await convertedFor('right password');
    await insertUser({ email: 'legacy@test.local', password: converted });
    await insertUser({ email: 'modern@test.local', password: await new PasswordHasher().hash('right password') });

    expect(await authenticate('legacy@test.local', 'wrong password')).toBe('User name or password incorrect');
    expect(await authenticate('modern@test.local', 'wrong password')).toBe('User name or password incorrect');

    // A failed attempt writes nothing: the converted row still holds its value.
    expect((await userRow('legacy@test.local')).password).toBe(converted);
  });

  it('unknown email fails the same way (no query-by-hash oracle)', async () => {
    expect(await authenticate('nobody@test.local', 'anything')).toBe('User name or password incorrect');
  });

  it('new registrations write only the new format', async () => {
    await new Signup().createAccount({
      name: 'New user',
      email: 'new@test.local',
      password: 'first password',
      emailVerified: false,
      invitedBy: null,
    });

    const row = await userRow('new@test.local');
    expect(row.password.startsWith(ARGON2ID_PREFIX)).toBe(true);
    expect(row.password).not.toBe(sha256Hex('first password'));
    expect(await authenticate('new@test.local', 'first password')).toBe(true);
  });

  it('deactivated and pending-deletion gates are unchanged across both formats', async () => {
    // Staff-deactivated account: correct credentials are still refused a session.
    await insertUser({ email: 'off@test.local', password: await convertedFor('pw'), status: 'deactivated' });
    expect(await authenticate('off@test.local', 'pw')).toBe('This account has been deactivated');

    // Pending-deletion account (deactivated + deleteRequestedAt): login IS the cancel signal —
    // authenticate admits it, for migrated rows too.
    await insertUser({
      email: 'pending@test.local',
      password: await new PasswordHasher().hash('pw'),
      status: 'deactivated',
      deleteRequestedAt: moment(),
    });
    expect(await authenticate('pending@test.local', 'pw')).toBe(true);
  });

  it('machine rows authenticate through the same owner but never leave sha256: a row the boot sync owns and a row marked a machine alike, at a login and at the conversion', async () => {
    // The minted-credential shape: a generated 256-bit hex secret, sha256 at rest (stretching a
    // random 256-bit secret buys nothing, and the bridge logs in fresh per poll — see
    // PasswordHasher's machine mode).
    const secret = '9f'.repeat(32);
    const machineHash = sha256Hex(secret);
    await insertUser({ email: 'machine@test.local', password: machineHash, isLoadedFromSource: true });
    // A hand-made machine row: the explicit marker alone says what the row is.
    const markedSecret = '3c'.repeat(32);
    const markedHash = sha256Hex(markedSecret);
    await insertUser({ email: 'marked-machine@test.local', password: markedHash, machine: true });

    expect(await runConversion()).toEqual({ converted: 0 });
    expect(await authenticate('machine@test.local', secret)).toBe(true);
    expect(await authenticate('marked-machine@test.local', markedSecret)).toBe(true);

    const row = await userRow('machine@test.local');
    expect(row.password).toBe(machineHash);
    expect(row.password).toMatch(SHA256_HEX);
    expect((await userRow('marked-machine@test.local')).password).toBe(markedHash);
  });
});
