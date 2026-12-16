import { getDbAsSystem, isDuplicateKeyError, QueryBuilderFactory } from '@proteinjs/db';
import { LinkedIdentity, tables } from '@proteinjs/user';

/** A person's id at a company: the company's key, and the company's stable id for the person. */
export type CompanyIdentity = Pick<LinkedIdentity, 'provider' | 'subject'>;

/**
 * The ONE owner of the `linked_identity` rows: the table has no door on either api, so every read
 * and write of it is made here, as system, and nowhere else in the package.
 *
 * A row ties one id at a company to one account. A read made as system gives up the scope column's
 * own-rows filter, so a row is reached by the company AND the id together, in ONE place
 * (`ofIdentity`), and never by the id alone: the same id at two companies is two people.
 *
 * ONE ID AT A COMPANY REACHES ONE ACCOUNT, by the table's own key: a tie for an id that already
 * reaches an account, this one or another, writes nothing, and the id reaches the account it did.
 * An account may hold several ties, two ids at one company among them.
 *
 * AN ACCOUNT'S TIES ARE READ AND REMOVED TOGETHER, by the account alone, in ONE place
 * (`ofAccount`): the companies it is tied to (`providersOf`), which says nothing of an id; and the
 * removal (`removeAllOf`), after which every id that reached the account reaches none, and may be
 * tied again.
 */
export class LinkedIdentities {
  /** The id of the account that `identity` reaches, or undefined when it reaches none. */
  async accountOf(identity: CompanyIdentity): Promise<string | undefined> {
    const ties = await getDbAsSystem().query(tables.LinkedIdentity, this.ofIdentity(identity));
    return ties[0]?.scope;
  }

  /**
   * The companies the account `userId` is tied to, each by its key and once, however many ids it
   * holds there; none where the account holds no tie. No id at a company is answered.
   */
  async providersOf(userId: string): Promise<string[]> {
    const ties = await getDbAsSystem().query(tables.LinkedIdentity, this.ofAccount(userId));
    return Array.from(new Set(ties.map((tie) => tie.provider)));
  }

  /**
   * Tie `identity` to the account `userId`. Resolves to whether the tie was written: an id that
   * already reaches an account is refused by the table's own key, and that refusal, and only that
   * one, is answered false, with nothing written. Any other failure is the caller's to see, as any
   * failure is.
   */
  async tie(userId: string, identity: CompanyIdentity): Promise<boolean> {
    if (typeof userId !== 'string' || userId.length === 0) {
      throw new Error('A tie names the account it is for: no account id was given');
    }

    const { provider, subject } = this.named(identity);
    try {
      await getDbAsSystem().insert(tables.LinkedIdentity, { scope: userId, provider, subject });
    } catch (error) {
      if (!isDuplicateKeyError(error)) {
        throw error;
      }
      return false;
    }

    return true;
  }

  /**
   * Remove every tie of the account `userId`, at every company. Resolves to the number removed:
   * none where the account holds no tie. No other account's tie is touched. Any failure is the
   * caller's to see, as any failure is.
   */
  async removeAllOf(userId: string): Promise<number> {
    return await getDbAsSystem().delete(tables.LinkedIdentity, this.ofAccount(userId));
  }

  /** The row of ONE id at one company: the condition every read of the table starts from. */
  private ofIdentity(identity: CompanyIdentity) {
    const { provider, subject } = this.named(identity);
    return new QueryBuilderFactory()
      .getQueryBuilder<LinkedIdentity>(tables.LinkedIdentity)
      .condition({ field: 'provider', operator: '=', value: provider })
      .condition({ field: 'subject', operator: '=', value: subject });
  }

  /**
   * The rows of ONE account: the condition a read of an account's ties and their removal start
   * from. An account id that is not a text, or is an empty one, is refused before it becomes a
   * filter, as `named` refuses an id.
   */
  private ofAccount(userId: string) {
    if (typeof userId !== 'string' || userId.length === 0) {
      throw new Error('A read or a removal of ties names the account it is for: no account id was given');
    }

    return new QueryBuilderFactory()
      .getQueryBuilder<LinkedIdentity>(tables.LinkedIdentity)
      .condition({ field: 'scope', operator: '=', value: userId });
  }

  /**
   * `identity` when it names a company and an id, each a text that is not empty. Anything else is
   * refused before it becomes a filter or a row: a filter built from a value that is not such a
   * text does not compare the way one does.
   */
  private named(identity: CompanyIdentity): CompanyIdentity {
    const { provider, subject } = identity;
    if (typeof provider !== 'string' || provider.length === 0 || typeof subject !== 'string' || subject.length === 0) {
      throw new Error('A sign-in at a company names the company and the id: one of the two was not given');
    }

    return { provider, subject };
  }
}
