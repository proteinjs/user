import { Migration, RecordIterator, SourceRecordLoader, getDbAsSystem, tables as dbTables } from '@proteinjs/db';
import { Logger } from '@proteinjs/logger';
import { User, tables } from '@proteinjs/user';
import { PasswordHasher } from '../authentication/PasswordHasher';

/**
 * Brings every person's password still held in the legacy format (a pre-KDF row's sha256 hex) to
 * the current cost, in place and with no password at hand: the stored value itself is put through
 * the current function and marked (`PasswordHasher.convertLegacy`), and the person keeps logging in
 * with the password they have. Once this has run a person's row holds one of the two KDF formats
 * only, which is what lets the check of a person's password leave the sha256 hex format to machine
 * rows alone (`PasswordHasher.verify`).
 *
 * A machine's row is never converted: sha256 hex is its lasting format (`PasswordHashMode`). Whose
 * row it is is the hasher's to say (`PasswordHasher.modeOf`), the same answer every check of a
 * password gets.
 *
 * Idempotent by shape: only a row whose value is a legacy one converts, and the write makes it
 * unmatchable. Each row is written only while it still holds the value that was read, so a password
 * the person set while this ran stands as they set it. Writes ride the ORM (system path) so the
 * table's watchers see them as any other write. The release before this one reads the converted
 * format, so the pods it still runs while the deploy Job does this keep logging these people in.
 */
export class ConvertLegacyPasswords implements SourceRecordLoader<Migration> {
  table = dbTables.Migration;
  record = {
    id: 'e4135635-1077-4f7c-85ee-df1fda4c87e7',
    description: `Bring every person's password still stored in the legacy format to the current cost, in place`,
    run: async () => {
      const logger = new Logger({ name: this.constructor.name });
      let converted = 0;
      for await (const user of new RecordIterator(tables.User, {}, 100, getDbAsSystem())) {
        if (await this.convert(user)) {
          converted++;
        }
      }

      logger.info({ message: `Converted legacy passwords`, obj: { converted } });
      return { converted };
    },
  };

  /**
   * Converts one row where it is a person's and holds a legacy value. Resolves to whether the row
   * was written: it is not where the row no longer holds the value `user` was read with.
   */
  private async convert(user: User): Promise<boolean> {
    const hasher = new PasswordHasher();
    if (hasher.modeOf(user) === 'machine') {
      return false;
    }

    const converted = await hasher.convertLegacy(user.password);
    if (!converted) {
      return false;
    }

    const written = await getDbAsSystem().update(
      tables.User,
      { password: converted },
      { id: user.id, password: user.password }
    );
    return written === 1;
  }
}
