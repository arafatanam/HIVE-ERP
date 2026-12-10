// One small SQL interface over two drivers: PGlite (local, embedded) and node-postgres (production).
import type { PGlite as PGliteT } from '@electric-sql/pglite';
import type { Pool as PoolT } from 'pg';

export type Row = Record<string, any>;
export interface Q {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T = Row>(sql: string, params?: unknown[]): Promise<T | null>;
  exec(sql: string): Promise<void>;
}
export interface DB extends Q { tx<T>(fn: (q: Q) => Promise<T>): Promise<T>; }

// Dates stay 'YYYY-MM-DD' strings, timestamps become ISO strings, numerics stay exact strings.
const DATE = 1082, TS = 1114, TSZ = 1184, INT8 = 20;
const isoTs = (v: string) => new Date(v.includes('T') || /[+-]\d\d$/.test(v) ? v : v.replace(' ', 'T') + 'Z').toISOString();

function wrap(run: (sql: string, params?: unknown[]) => Promise<Row[]>, exec: (sql: string) => Promise<void>): Q {
  return {
    query: run as Q['query'],
    one: async (sql, params) => ((await run(sql, params))[0] as any) ?? null,
    exec,
  };
}

async function makePglite(dir?: string): Promise<DB> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) (await import('node:fs')).mkdirSync(dir, { recursive: true });
  const pg: PGliteT = new PGlite({
    dataDir: dir,
    parsers: { [DATE]: (v: string) => v, [TS]: isoTs, [TSZ]: isoTs, [INT8]: (v: string) => Number(v) },
  });
  await pg.waitReady;
  const q = (h: { query: PGliteT['query']; exec: PGliteT['exec'] }) =>
    wrap(async (sql, params) => (await h.query(sql, params as any[])).rows as Row[], async sql => { await h.exec(sql); });
  const base = q(pg);
  return { ...base, tx: fn => pg.transaction(t => fn(q(t as any))) };
}

async function makePg(url: string): Promise<DB> {
  const pgmod = await import('pg');
  const { Pool, types } = (pgmod as any).default ?? pgmod;
  types.setTypeParser(DATE, (v: string) => v);
  types.setTypeParser(TS, isoTs);
  types.setTypeParser(TSZ, isoTs);
  types.setTypeParser(INT8, (v: string) => Number(v));
  const pool: PoolT = new Pool({ connectionString: url, max: 10 });
  const base = wrap(async (sql, params) => (await pool.query(sql, params as any[])).rows, async sql => { await pool.query(sql); });
  return {
    ...base,
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const r = await fn(wrap(async (s, p) => (await c.query(s, p as any[])).rows, async s => { await c.query(s); }));
        await c.query('COMMIT');
        return r;
      } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    },
  };
}

const G = globalThis as unknown as { __hiveDb?: Promise<DB> };

/** The shared database. One instance per process: PGlite must never be opened twice on the same folder. */
export function db(): Promise<DB> {
  if (!G.__hiveDb) {
    const url = process.env.DATABASE_URL;
    G.__hiveDb = url ? makePg(url) : makePglite(process.env.PGLITE_DIR || '.data/pg');
    G.__hiveDb.catch(() => { G.__hiveDb = undefined; });
  }
  return G.__hiveDb;
}

/** A fresh in-memory database, for tests. */
export const memoryDb = () => makePglite();

/** Quote an identifier that comes from our own metadata (never from user input). */
export const ident = (s: string) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error(`Bad identifier: ${s}`);
  return `"${s}"`;
};
