/**
 * The password-updated mail is stubbed at the module boundary (the SignupRoute.test.ts pattern):
 * `updatePassword` mails the account before it writes, and the suite proves outcomes, not mail.
 */
const sendEmail = jest.fn();

jest.mock('@proteinjs/email-server', () => ({
  EmailSender: jest.fn().mockImplementation(() => ({ sendEmail })),
  getDefaultPasswordUpdatedEmailConfigFactory: () => ({
    getConfig: () => ({ text: 'changed', html: '<p>changed</p>' }),
  }),
}));

import moment from 'moment';
import { Db, getDbAsSystem } from '@proteinjs/db';
import { SourceRepository } from '@proteinjs/reflection';
import { PasswordPolicy, tables, User, UserRepo } from '@proteinjs/user';
import { UserServerTestEnvironment } from './UserServerTestEnvironment';
import { PasswordHasher } from '../src/authentication/PasswordHasher';
import { LinkedIdentities } from '../src/authentication/providers/LinkedIdentities';
import { UpdateUserInfo } from '../src/services/UpdateUserInfo';

const testEnv = new UserServerTestEnvironment();

/** The session row of `owner` under `sessionId`, live for a day. */
const sessionRow = (sessionId: string, owner: User) => ({
  sessionId,
  session: JSON.stringify({ cookie: {}, passport: { user: owner.email } }),
  expires: moment().add(1, 'day').toDate(),
  userEmail: owner.email,
});

/**
 * The rename-staleness wart, red-before-green: UpdateUserInfo.updateName wrote the DB but never
 * refreshed the server session cache (userCache serializes the user into session data), so every
 * read through UserRepo in the same request context — and any long-lived context that keeps its
 * session data, e.g. socket sessions — kept serving the OLD name until re-login. The fix routes
 * every user-info mutation through one helper that persists AND refreshes the session cache.
 */
describe('UpdateUserInfo.updateName — persists AND refreshes the server session cache', () => {
  beforeAll(async () => {
    await testEnv.beforeAll();
  });

  afterAll(async () => {
    await testEnv.afterAll();
  });

  it('updates the user row and the session-cached user in the same stroke', async () => {
    const user = await testEnv.createUser({ name: 'Old Name', email: 'rename@test.local' });
    testEnv.actAs(user);

    await new UpdateUserInfo().updateName('New Name');

    // Outcome 1: the row is renamed (held even pre-fix).
    const row = await getDbAsSystem().get(tables.User, { id: user.id });
    expect(row.name).toBe('New Name');

    // Outcome 2 (the wart): the session cache must serve the new name too. RED pre-fix.
    expect(new UserRepo().getUser().name).toBe('New Name');
  });

  it('the record a refresh returns, and the one it leaves in the session, carry what a registered source answers; so do the ones a rename returns and leaves', async () => {
    const objectCache = (SourceRepository.get() as unknown as { objectCache: Record<string, unknown[]> }).objectCache;
    const heldByRule = (record: unknown) => (record as { derivedRoles?: string[] }).derivedRoles;
    objectCache['@proteinjs/user/RoleCatalogEntry'] = [{ role: 'reports', description: 'Read the reports' }];
    objectCache['@proteinjs/user/DerivedRolesSource'] = [{ getDerivedRoles: async () => ['reports'] }];
    try {
      const user = await testEnv.createUser({ name: 'Holder', email: 'refresh-holds-by-rule@test.local' });

      // The session holds the bare row, as one seeded by hand does.
      testEnv.actAs(user);
      const refreshed = await new UpdateUserInfo().refresh();
      expect(heldByRule(refreshed)).toEqual(['reports']);
      expect(heldByRule(new UserRepo().getUser())).toEqual(['reports']);

      testEnv.actAs(user);
      const renamed = await new UpdateUserInfo().updateName('Holder, renamed');
      expect(heldByRule(renamed)).toEqual(['reports']);
      expect(heldByRule(new UserRepo().getUser())).toEqual(['reports']);
    } finally {
      delete objectCache['@proteinjs/user/DerivedRolesSource'];
      delete objectCache['@proteinjs/user/RoleCatalogEntry'];
    }
  });

  /**
   * The signed-in change: the new password is held to the server's rules before anything else
   * (blank or no text at all, the shared minimum length, then the common-passwords list — the
   * refusal in the policy's own words, which the form shows), and a change that lands ends every OTHER session of the
   * account — the device holding a session opened under the old password signs out; the device
   * that made the change (this request's session, `test-session` in the environment) keeps its.
   * It also takes off every sign-in at a company that was joined to the account, and none of
   * another account's; a removal that cannot be written is thrown.
   */
  describe('updatePassword', () => {
    const withCurrentPassword = async (email: string, currentPassword: string): Promise<User> => {
      const user = await testEnv.createUser({ name: 'Changer', email });
      await getDbAsSystem().update(tables.User, {
        id: user.id,
        password: await new PasswordHasher().hash(currentPassword),
      });
      testEnv.actAs(user);
      return user;
    };

    beforeEach(() => {
      sendEmail.mockClear();
    });

    it(`refuses a blank password, one under the minimum, or one on the common-passwords list, each in a sentence the policy knows (a form shows it as it is) — nothing written, no mail`, async () => {
      const user = await withCurrentPassword('rules@test.local', 'current-password-1');
      const before = (await getDbAsSystem().get(tables.User, { id: user.id })).password;

      const short = await new UpdateUserInfo().updatePassword(
        'current-password-1',
        'a'.repeat(PasswordPolicy.MIN_LENGTH - 1)
      );
      expect(short).toEqual({ updated: false, error: PasswordPolicy.TOO_SHORT });

      const common = await new UpdateUserInfo().updatePassword('current-password-1', 'Password1');
      expect(common).toEqual({ updated: false, error: PasswordPolicy.TOO_COMMON });

      // The road answers exactly the sentences on the policy's one list, in its order, and the policy
      // recognizes every sentence on that list — the blank one included, which a consumer's form
      // would otherwise file as a failure of its own — and nothing else.
      const blank = await new UpdateUserInfo().updatePassword('current-password-1', '');
      expect(blank.updated).toBe(false);
      expect([blank.error, short.error, common.error]).toEqual([...PasswordPolicy.REFUSALS]);
      for (const sentence of PasswordPolicy.REFUSALS) {
        expect(PasswordPolicy.isRefusal(sentence)).toBe(true);
      }
      expect(PasswordPolicy.isRefusal('Invalid password')).toBe(false);

      expect((await getDbAsSystem().get(tables.User, { id: user.id })).password).toBe(before);
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it(`a new password that is no text at all (a JSON number) is refused as blank — nothing written, no session ended`, async () => {
      const user = await withCurrentPassword('not-text@test.local', 'current-password-3');
      const db = getDbAsSystem();
      await db.insert(tables.Session, sessionRow('not-text-phone', user));
      const before = (await db.get(tables.User, { id: user.id })).password;

      // The service's signature says text; the wire carries whatever the caller sent.
      const outcome = await new UpdateUserInfo().updatePassword('current-password-3', 12345678 as unknown as string);

      expect(outcome).toEqual({ updated: false, error: 'New password cannot be blank' });
      expect((await db.get(tables.User, { id: user.id })).password).toBe(before);
      expect((await db.query(tables.Session, { userEmail: user.email })).map((row) => row.sessionId)).toEqual([
        'not-text-phone',
      ]);
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it(`a current password that is no text at all matches nothing — answered as a wrong one, nothing written, no session ended, no mail`, async () => {
      const user = await withCurrentPassword('current-not-text@test.local', 'current-password-4');
      const db = getDbAsSystem();
      await db.insert(tables.Session, sessionRow('current-not-text-phone', user));
      const before = (await db.get(tables.User, { id: user.id })).password;

      const wrong = await new UpdateUserInfo().updatePassword('not-the-password', 'a new long password');
      expect(wrong.updated).toBe(false);
      // The service's signature says text; the wire carries whatever the caller sent.
      for (const notText of [12345678, { password: 'current-password-4' }, null]) {
        const outcome = await new UpdateUserInfo().updatePassword(notText as unknown as string, 'a new long password');
        expect(outcome).toEqual(wrong);
      }

      expect((await db.get(tables.User, { id: user.id })).password).toBe(before);
      expect((await db.query(tables.Session, { userEmail: user.email })).map((row) => row.sessionId)).toEqual([
        'current-not-text-phone',
      ]);
      expect(sendEmail).not.toHaveBeenCalled();
    });

    it(`a change ends the account's other sessions and keeps the one that made it, and takes off the sign-ins at a company joined to the account — another account's stay; a removal that cannot be written is thrown`, async () => {
      const user = await withCurrentPassword('sessions@test.local', 'current-password-2');
      const bystander = await testEnv.createUser({ name: 'Bystander', email: 'sessions-bystander@test.local' });
      const db = getDbAsSystem();
      await db.insert(tables.Session, sessionRow('test-session', user)); // this request's own session
      await db.insert(tables.Session, sessionRow('other-phone', user));
      await db.insert(tables.Session, sessionRow('other-laptop', user));
      await db.insert(tables.Session, sessionRow('bystander-phone', bystander));
      const ties = new LinkedIdentities();
      const joined = { provider: 'google', subject: 'sessions-person' };
      const bystanders = { provider: 'google', subject: 'sessions-bystander-person' };
      await ties.tie(user.id, joined);
      await ties.tie(bystander.id, bystanders);

      const outcome = await new UpdateUserInfo().updatePassword('current-password-2', 'a new long password');

      expect(outcome).toEqual({ updated: true });
      await expect(
        new PasswordHasher().verify((await db.get(tables.User, { id: user.id })).password, 'a new long password')
      ).resolves.toBe(true);
      expect((await db.query(tables.Session, { userEmail: user.email })).map((row) => row.sessionId)).toEqual([
        'test-session',
      ]);
      expect((await db.query(tables.Session, { userEmail: bystander.email })).map((row) => row.sessionId)).toEqual([
        'bystander-phone',
      ]);
      expect(await ties.accountOf(joined)).toBeUndefined();
      expect(await ties.accountOf(bystanders)).toBe(bystander.id);

      // A removal that cannot be written is thrown, never answered as done: the tie stands.
      await ties.tie(user.id, joined);
      const remove = Db.prototype.delete;
      const removalFails = jest.spyOn(Db.prototype, 'delete').mockImplementation(function (this: any, table, ...rest) {
        return table.name === tables.LinkedIdentity.name
          ? Promise.reject(new Error('the ties could not be removed'))
          : remove.call(this, table, ...rest);
      });
      try {
        await expect(
          new UpdateUserInfo().updatePassword('a new long password', 'another long password')
        ).rejects.toThrow('the ties could not be removed');
      } finally {
        removalFails.mockRestore();
      }
      expect(await ties.accountOf(joined)).toBe(user.id);
    });
  });
});

describe('UpdateUserInfo.updatePassword', () => {
  it('names its arguments as kept out of the log', () => {
    expect(new UpdateUserInfo().serviceMetadata).toMatchObject({ secretArgsMethod: { updatePassword: true } });
  });
});
