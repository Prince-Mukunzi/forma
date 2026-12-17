import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import { getDataDir } from "./auth";

export interface DbClient {
  isPostgres: boolean;
  queryAll<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  execDDL(sql: string): Promise<void>;
  transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T>;
}

export function getPostgresUrl(): string | null {
  const direct =
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL ||
    process.env.STORAGE_POSTGRES_URL ||
    process.env.STORAGE_POSTGRES_URL_NON_POOLING ||
    process.env.STORAGE_POSTGRES_PRISMA_URL;
  if (direct) return direct;

  for (const [key, val] of Object.entries(process.env)) {
    if (
      val &&
      (key.endsWith("_POSTGRES_URL") ||
        key.endsWith("_POSTGRES_URL_NON_POOLING") ||
        key.endsWith("_DATABASE_URL"))
    ) {
      return val;
    }
  }
  return null;
}

function toPgParams(sql: string): string {
  let idx = 0;
  let inSingleQuote = false;
  let out = "";
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      if (inSingleQuote && sql[i + 1] === "'") {
        out += "''";
        i++;
      } else {
        inSingleQuote = !inSingleQuote;
        out += ch;
      }
    } else if (ch === "?" && !inSingleQuote) {
      idx++;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

const globalForAdapter = globalThis as unknown as {
  __ffPgPool?: Pool;
  __ffSqliteDb?: DatabaseSync;
};

export function getPgPool(): Pool | null {
  const url = getPostgresUrl();
  if (!url) return null;
  if (!globalForAdapter.__ffPgPool) {
    globalForAdapter.__ffPgPool = new Pool({
      connectionString: url,
      ssl: url.includes("localhost") || url.includes("127.0.0.1")
        ? undefined
        : { rejectUnauthorized: false },
      max: process.env.VERCEL ? 3 : 10,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 10000,
    });
  }
  return globalForAdapter.__ffPgPool;
}

export function getSqliteDb(): DatabaseSync {
  if (!globalForAdapter.__ffSqliteDb) {
    const dbPath = path.join(getDataDir(), "studio.sqlite");
    const db = new DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode = WAL;");
    db.exec("PRAGMA foreign_keys = ON;");
    globalForAdapter.__ffSqliteDb = db;
  }
  return globalForAdapter.__ffSqliteDb;
}

export function getDbClient(): DbClient {
  const pool = getPgPool();
  if (pool) {
    return {
      isPostgres: true,
      async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
        const res = await pool.query(toPgParams(sql), params);
        return res.rows as T[];
      },
      async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
        const res = await pool.query(toPgParams(sql), params);
        return (res.rows[0] as T | undefined) ?? null;
      },
      async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
        const res = await pool.query(toPgParams(sql), params);
        return { changes: res.rowCount ?? 0 };
      },
      async execDDL(sql: string): Promise<void> {
        await pool.query(sql);
      },
      async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        const tx: DbClient = {
          isPostgres: true,
          async queryAll<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<R[]> {
            const res = await client.query(toPgParams(sql), params);
            return res.rows as R[];
          },
          async queryOne<R = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<R | null> {
            const res = await client.query(toPgParams(sql), params);
            return (res.rows[0] as R | undefined) ?? null;
          },
          async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
            const res = await client.query(toPgParams(sql), params);
            return { changes: res.rowCount ?? 0 };
          },
          async execDDL(sql: string): Promise<void> {
            await client.query(sql);
          },
          async transaction<R>(inner: (t: DbClient) => Promise<R>): Promise<R> {
            return inner(tx);
          },
        };
        try {
          await client.query("BEGIN");
          const result = await fn(tx);
          await client.query("COMMIT");
          return result;
        } catch (err) {
          await client.query("ROLLBACK").catch(() => {});
          throw err;
        } finally {
          client.release();
        }
      },
    };
  }

  const db = getSqliteDb();
  const sqliteClient: DbClient = {
    isPostgres: false,
    async queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
      return (db.prepare(sql) as unknown as { all: (...a: unknown[]) => T[] }).all(...params);
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const row = (db.prepare(sql) as unknown as { get: (...a: unknown[]) => T | undefined }).get(...params);
      return row ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const res = (db.prepare(sql) as unknown as { run: (...a: unknown[]) => { changes: number | bigint } }).run(...params);
      return { changes: Number(res.changes) };
    },
    async execDDL(sql: string): Promise<void> {
      db.exec(sql);
    },
    async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      db.exec("BEGIN IMMEDIATE;");
      try {
        const result = await fn(sqliteClient);
        db.exec("COMMIT;");
        return result;
      } catch (err) {
        db.exec("ROLLBACK;");
        throw err;
      }
    },
  };
  return sqliteClient;
}
