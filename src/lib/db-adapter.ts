import path from "node:path";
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

function sanitizePgUrl(rawUrl: string): { connectionString: string; useSsl: boolean } {
  const isLocal = rawUrl.includes("localhost") || rawUrl.includes("127.0.0.1");
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete("sslmode");
    parsed.searchParams.delete("supa");
    return { connectionString: parsed.toString(), useSsl: !isLocal };
  } catch {
    return { connectionString: rawUrl, useSsl: !isLocal };
  }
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

interface SqliteLike {
  exec(sql: string): void;
  prepare(sql: string): {
    all(...params: unknown[]): unknown[];
    get(...params: unknown[]): unknown;
    run(...params: unknown[]): { changes: number | bigint };
  };
}

const globalForAdapter = globalThis as unknown as {
  __ffPgPool?: Pool;
  __ffSqliteDb?: SqliteLike;
};

export function getPgPool(): Pool | null {
  const url = getPostgresUrl();
  if (!url) return null;
  if (!globalForAdapter.__ffPgPool) {
    const { connectionString, useSsl } = sanitizePgUrl(url);
    globalForAdapter.__ffPgPool = new Pool({
      connectionString,
      ssl: useSsl ? { rejectUnauthorized: false } : undefined,
      max: process.env.VERCEL ? 3 : 10,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 10000,
    });
  }
  return globalForAdapter.__ffPgPool;
}

export function getSqliteDb(): SqliteLike {
  if (!globalForAdapter.__ffSqliteDb) {
    const mod =
      (
        process as unknown as {
          getBuiltinModule?: (id: string) => { DatabaseSync: new (path: string) => SqliteLike };
        }
      ).getBuiltinModule?.("node:sqlite") ??
      // eslint-disable-next-line no-eval
      (eval("require")("node:sqlite") as {
        DatabaseSync: new (path: string) => SqliteLike;
      });
    const { DatabaseSync } = mod;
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
      return db.prepare(sql).all(...params) as T[];
    },
    async queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | null> {
      const row = db.prepare(sql).get(...params) as T | undefined;
      return row ?? null;
    },
    async execute(sql: string, params: unknown[] = []): Promise<{ changes: number }> {
      const res = db.prepare(sql).run(...params);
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
