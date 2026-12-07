import initSqlJs, { Database as SqlJsDatabase, SqlJsStatic } from 'sql.js';
import { DatabaseExecutor, SqlParam, SqlRunResult } from '../../src/database/client';
import { runMigrations } from '../../src/database/migrations';

let sqlModulePromise: Promise<SqlJsStatic> | null = null;

async function getSqlJs(): Promise<SqlJsStatic> {
  if (!sqlModulePromise) {
    sqlModulePromise = initSqlJs();
  }
  return sqlModulePromise;
}

/**
 * Real SQLite (WASM) implementation of DatabaseExecutor for Jest integration tests.
 * Executes the exact SQL migrations, Foreign Keys, CHECK constraints, and atomic transactions.
 */
export class SqlJsExecutor implements DatabaseExecutor {
  private readonly db: SqlJsDatabase;
  private txDepth = 0;

  constructor(db: SqlJsDatabase) {
    this.db = db;
  }

  exportBinary(): Uint8Array {
    return this.db.export();
  }

  close(): void {
    this.db.close();
  }

  async execAsync(source: string): Promise<void> {
    this.db.run(source);
  }

  async runAsync(source: string, params: SqlParam[] = []): Promise<SqlRunResult> {
    const stmt = this.db.prepare(source);
    try {
      stmt.bind(params as (string | number | null | Uint8Array)[]);
      stmt.step();
    } finally {
      stmt.free();
    }

    const changes = this.db.getRowsModified();
    const rowIdRes = this.db.exec('SELECT last_insert_rowid() AS id;');
    const lastInsertRowId =
      rowIdRes.length > 0 && rowIdRes[0].values.length > 0
        ? Number(rowIdRes[0].values[0][0])
        : 0;

    return { changes, lastInsertRowId };
  }

  async getFirstAsync<T>(source: string, params: SqlParam[] = []): Promise<T | null> {
    const rows = await this.getAllAsync<T>(source, params);
    return rows.length > 0 ? rows[0] : null;
  }

  async getAllAsync<T>(source: string, params: SqlParam[] = []): Promise<T[]> {
    const stmt = this.db.prepare(source);
    const results: T[] = [];
    try {
      stmt.bind(params as (string | number | null | Uint8Array)[]);
      while (stmt.step()) {
        results.push(stmt.getAsObject() as T);
      }
    } finally {
      stmt.free();
    }
    return results;
  }

  async withTransactionAsync<T>(task: () => Promise<T>): Promise<T> {
    if (this.txDepth > 0) {
      const sp = `sp_${this.txDepth}`;
      this.txDepth += 1;
      this.db.run(`SAVEPOINT ${sp};`);
      try {
        const result = await task();
        this.db.run(`RELEASE SAVEPOINT ${sp};`);
        return result;
      } catch (err) {
        this.db.run(`ROLLBACK TO SAVEPOINT ${sp};`);
        this.db.run(`RELEASE SAVEPOINT ${sp};`);
        throw err;
      } finally {
        this.txDepth -= 1;
      }
    }

    this.txDepth = 1;
    this.db.run('BEGIN IMMEDIATE;');
    try {
      const result = await task();
      this.db.run('COMMIT;');
      return result;
    } catch (err) {
      try {
        this.db.run('ROLLBACK;');
      } catch {
        // Ignore if already aborted
      }
      throw err;
    } finally {
      this.txDepth = 0;
    }
  }
}

export async function createTestDatabase(
  existingBytes?: Uint8Array
): Promise<SqlJsExecutor> {
  const SQL = await getSqlJs();
  const nativeDb = existingBytes ? new SQL.Database(existingBytes) : new SQL.Database();
  const executor = new SqlJsExecutor(nativeDb);
  await runMigrations(executor);
  return executor;
}
