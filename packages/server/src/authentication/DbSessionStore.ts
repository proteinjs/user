import { Store } from 'express-session';
import moment from 'moment';
import { getDbAsSystem, QueryBuilderFactory } from '@proteinjs/db';
import { tables } from '@proteinjs/user';
import { Logger } from '@proteinjs/logger';
import { destroySession } from './destroySession';
import { AuthChallenges } from './passkeys/AuthChallenges';

export class DbSessionStore extends Store {
  private static readonly TWELVE_HOURS = 1000 * 60 * 60 * 12;
  /** Touch at most this often per session — every SPA request otherwise rewrites the same row
   *  and parallel requests wound each other's Spanner transactions. */
  private static readonly TOUCH_INTERVAL = 1000 * 60 * 5;
  private logger = new Logger({ name: this.constructor.name });
  private lastTouchMs = new Map<string, number>();
  /**
   * The sessions that have a row behind them: each one loaded from its row (`createSession`), and each one
   * whose row this store has written or found (`insertOrUpdate`). Held by the session object itself, which
   * lives as long as its request does.
   */
  private rowBehind = new WeakSet<object>();

  constructor() {
    super();
    // The store is the async→callback boundary: every promise here must land in the request's
    // callback (or a log), never float — a floating rejection (e.g. a transient Spanner timeout
    // after host sleep) is fatal under Node's default unhandled-rejection policy and took the
    // dev server down (2026-07-25).
    setInterval(
      () => void this.sweep().catch((error) => this.logger.error({ message: 'Failed to sweep sessions', error })),
      DbSessionStore.TWELVE_HOURS
    );
  }

  /**
   * The stored data of a live session, or undefined when the id has no row or its row has lapsed —
   * the ONE reader of a row's stored form (the blob `insertOrUpdate` writes), under the store's one
   * expiry rule. `get` hands express-session what this resolves to; a reader that is not the
   * session middleware (the second factor's per-request check, `SecondFactorGate.sessionMet`)
   * reads a session's data here and never parses a row itself.
   *
   * A row past its `expires` is no session: refused here, at the read, not left to the sweep.
   * Honoring the expiry at the read is what lets a deployment say a session ends when its idle
   * window does. express-session never checks the cookie's expiry when it loads a session (only its own
   * MemoryStore does), so a cookie a non-browser client replays after the idle window would keep
   * working for up to twelve hours — until the sweep's next pass deleted the row. The expiry is
   * honored the moment it passes; the sweep stays the row's undertaker.
   */
  static async liveSession(sessionId: string): Promise<Express.SessionData | undefined> {
    const result = await getDbAsSystem().get(tables.Session, { sessionId });
    if (!result || DbSessionStore.hasExpired(result.expires)) {
      return undefined;
    }

    return JSON.parse(result.session);
  }

  get = (sessionId: string, cb: (error: any, session?: Express.SessionData | null) => void) => {
    (async () => {
      const session = await DbSessionStore.liveSession(sessionId);
      if (!session) {
        cb(null);
        return;
      }

      return cb(null, session);
    })().catch((error) => cb(error));
  };

  set = (sessionId: string, session: Express.SessionData, cb?: (error?: any) => void) => {
    this.insertOrUpdate(sessionId, session, cb).catch(async (error) => {
      // A wounded transaction (concurrent request won the row) is retryable, not fatal — one
      // aborted session write must never 500 the request that carried it.
      if (DbSessionStore.isTransactionAbort(error)) {
        try {
          await this.insertOrUpdate(sessionId, session, cb);
          return;
        } catch (retryError) {
          error = retryError;
        }
      }
      this.logger.error({ message: 'Failed to persist session', error });
      if (cb) {
        cb(error);
      }
    });
  };

  touch = (sessionId: string, session: Express.SessionData, cb?: (error?: any) => void) => {
    // Rolling-expiry touch fires on EVERY request; rewriting the row each time makes parallel
    // requests wound each other ("aborted ... conflict on session_id" storms — the session-drop
    // plague's server face). Throttle per session; a lost touch only delays expiry refresh.
    const last = this.lastTouchMs.get(sessionId) ?? 0;
    const now = Date.now();
    if (now - last < DbSessionStore.TOUCH_INTERVAL) {
      if (cb) {
        cb();
      }
      return;
    }
    this.lastTouchMs.set(sessionId, now);
    if (this.lastTouchMs.size > 10000) {
      this.lastTouchMs.clear(); // bounded memory; worst case is one extra touch per session
    }
    this.insertOrUpdate(sessionId, session, cb).catch((error) => {
      if (DbSessionStore.isTransactionAbort(error)) {
        // Benign: a concurrent request's write already refreshed this session row.
        if (cb) {
          cb();
        }
        return;
      }
      this.lastTouchMs.delete(sessionId);
      this.logger.error({ message: 'Failed to persist session', error });
      if (cb) {
        cb(error);
      }
    });
  };

  /** Whether a row's `expires` has passed. A row with no expiry (a session cookie with no max age) never expires here. */
  private static hasExpired(expires: unknown): boolean {
    if (!expires) {
      return false;
    }

    const expiresAt = moment(expires as Date);
    return expiresAt.isValid() && !expiresAt.isAfter(moment());
  }

  /** Spanner ABORTED / wounded-transaction shape (transient by definition). */
  private static isTransactionAbort(error: any): boolean {
    const text = `${error?.message ?? ''} ${error?.details ?? ''} ${error?.errorDetails ?? ''}`;
    return error?.code === 10 || /aborted|wounded/i.test(text);
  }

  /**
   * Called by express-session with what `get` answered, to make the request's session of it: a session
   * that has a row behind it.
   */
  createSession = (request: any, session: Express.SessionData) => {
    const loaded: object = (Store.prototype.createSession as (...args: unknown[]) => object).call(
      this,
      request,
      session
    );
    this.rowBehind.add(loaded);
    return loaded;
  };

  /**
   * Called by express-session whenever a session id is retired — most notably from
   * `session.regenerate` inside passport's login (fixation rotation) and logout (see logout.ts):
   * the old id's row is deleted, which also disconnects its sockets (SocketIOSessionWatcher).
   */
  destroy = (sessionId: string, cb?: (error?: any) => void) => {
    (async () => {
      await destroySession(sessionId);
      if (cb) {
        cb();
      }
    })().catch((error) => {
      if (cb) {
        cb(error);
      }
    });
  };

  /**
   * A SESSION'S ROW IS WRITTEN ONCE: by the first save of a session that has no row behind it, which is
   * the save passport makes of the session a log-in has just made (`establishSession`). A session that
   * was loaded from its row, or whose row this store has written, is only ever updated. So a session
   * that is ended while one of its requests is at work (its row deleted: a log-out in another tab,
   * whatever ends an account's sessions) stays ended: that request's own save or touch at its end
   * updates nothing and writes no row. A first write that fails is its save's failure: `set` makes a
   * wounded one again, once, and otherwise tells the save's caller, and `establishSession` ends the
   * session it could not save.
   *
   * The ONE writer of the row's `userEmail`, on the insert and on every later set or touch alike —
   * so the column's form is decided here: the account row's, lowercased, whatever case the blob's
   * `passport.user` carries. The blob is passport's and stays as bound; the column is the key every
   * by-account session end (`AccountSessions`) matches, and a touch re-derives it from the blob, so
   * a row an earlier release's login door bound as typed (brought over once by
   * NormalizeSessionAddresses) would otherwise revert on the person's next request, and a door that
   * bypasses `establishSession` would mint a row no kill finds. `establishSession` lowercasing the
   * address it binds is the belt; this is the form.
   */
  private async insertOrUpdate(
    sessionId: string,
    session: Express.SessionData,
    cb?: (error?: any) => void
  ): Promise<void> {
    // Only persist authenticated sessions
    if (!session.passport?.user) {
      if (cb) {
        cb();
      }

      return;
    }

    const userEmail = DbSessionStore.addressOf(session);
    const sessionRecord = await getDbAsSystem().get(tables.Session, { sessionId });
    if (sessionRecord) {
      this.rowBehind.add(session);
      try {
        sessionRecord.session = JSON.stringify(session);
        sessionRecord.expires = <Date>session.cookie.expires;
        sessionRecord.userEmail = userEmail;
        await getDbAsSystem().update(tables.Session, sessionRecord, { sessionId });
      } catch (error: any) {
        this.logger.error({ message: 'Failed to update session', error });
      }
    } else if (!this.rowBehind.has(session)) {
      await getDbAsSystem().insert(tables.Session, {
        sessionId,
        session: JSON.stringify(session),
        expires: <Date>session.cookie.expires,
        userEmail,
      });
      this.rowBehind.add(session);
    }

    if (cb) {
      cb();
    }
  }

  /** The address a session row is keyed by: the blob's bound user in the account row's form (lowercased). */
  private static addressOf(session: Express.SessionData): string {
    return String(session.passport?.user).toLowerCase();
  }

  private async sweep(): Promise<void> {
    if (!(await getDbAsSystem().tableExists(tables.Session))) {
      return;
    }

    this.logger.info({ message: `Sweeping expired sessions` });
    const qb = new QueryBuilderFactory()
      .getQueryBuilder(tables.Session)
      .condition({ field: 'expires', operator: '<=', value: new Date() });
    const deleteCount = await getDbAsSystem().delete(tables.Session, qb);
    // The sign-in step's lapsed challenges leave with the sessions (five-minute rows; a claim
    // refuses a lapsed one whether or not it has been swept).
    const challengeCount = await new AuthChallenges().sweep();
    this.logger.info({ message: `Finished sweeping expired sessions`, obj: { deleteCount, challengeCount } });
  }
}
