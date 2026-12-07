import * as SQLite from 'expo-sqlite';
import { runMigrations } from './migrations';

export type SqlParam = string | number | null | Uint8Array;

export interface SqlRunResult {
  changes: number;
  lastInsertRowId: number;
}

/**
 * Decoupled database execution interface.
 * Production uses Expo SQLite; unit/integration tests use real SQLite via sql.js;
 * future sync/backend layers can observe or wrap this cleanly.
 */
export interface DatabaseExecutor {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params?: SqlParam[]): Promise<SqlRunResult>;
  getFirstAsync<T>(source: string, params?: SqlParam[]): Promise<T | null>;
  getAllAsync<T>(source: string, params?: SqlParam[]): Promise<T[]>;
  withTransactionAsync<T>(task: () => Promise<T>): Promise<T>;
}

export class ExpoSqliteExecutor implements DatabaseExecutor {
  private readonly db: SQLite.SQLiteDatabase;
  private txDepth = 0;
  private txQueue: Promise<void> = Promise.resolve();

  constructor(db: SQLite.SQLiteDatabase) {
    this.db = db;
  }

  async execAsync(source: string): Promise<void> {
    await this.db.execAsync(source);
  }

  async runAsync(source: string, params: SqlParam[] = []): Promise<SqlRunResult> {
    const result = await this.db.runAsync(source, params);
    return {
      changes: result.changes,
      lastInsertRowId: result.lastInsertRowId,
    };
  }

  async getFirstAsync<T>(source: string, params: SqlParam[] = []): Promise<T | null> {
    return this.db.getFirstAsync<T>(source, params);
  }

  async getAllAsync<T>(source: string, params: SqlParam[] = []): Promise<T[]> {
    return this.db.getAllAsync<T>(source, params);
  }

  async withTransactionAsync<T>(task: () => Promise<T>): Promise<T> {
    // Nested transaction inside an already active transaction uses a SAVEPOINT.
    if (this.txDepth > 0) {
      const savepoint = `sp_${this.txDepth}`;
      this.txDepth += 1;
      await this.db.execAsync(`SAVEPOINT ${savepoint};`);
      try {
        const result = await task();
        await this.db.execAsync(`RELEASE SAVEPOINT ${savepoint};`);
        return result;
      } catch (err) {
        await this.db.execAsync(`ROLLBACK TO SAVEPOINT ${savepoint};`);
        await this.db.execAsync(`RELEASE SAVEPOINT ${savepoint};`);
        throw err;
      } finally {
        this.txDepth -= 1;
      }
    }

    // Serialize top-level transactions to guarantee atomicity under concurrent UI actions.
    let releaseLock!: () => void;
    const prev = this.txQueue;
    this.txQueue = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    await prev;

    this.txDepth = 1;
    try {
      await this.db.execAsync('BEGIN IMMEDIATE;');
      try {
        const result = await task();
        await this.db.execAsync('COMMIT;');
        return result;
      } catch (err) {
        try {
          await this.db.execAsync('ROLLBACK;');
        } catch {
          // Ignore rollback failure if transaction was already aborted by SQLite
        }
        throw err;
      }
    } finally {
      this.txDepth = 0;
      releaseLock();
    }
  }
}

export const DATABASE_NAME = 'minimanaging.db';

let singletonPromise: Promise<DatabaseExecutor> | null = null;

export async function getDatabase(): Promise<DatabaseExecutor> {
  if (!singletonPromise) {
    singletonPromise = (async () => {
      const nativeDb = await SQLite.openDatabaseAsync(DATABASE_NAME);
      const executor = new ExpoSqliteExecutor(nativeDb);
      await runMigrations(executor);
      return executor;
    })();
  }
  return singletonPromise;
}

export function resetDatabaseSingleton(): void {
  singletonPromise = null;
}
