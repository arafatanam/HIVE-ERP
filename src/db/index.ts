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

async function pgModule() {
  const pgmod = await import('pg');
  const m = (pgmod as any).Client ? pgmod as any : (pgmod as any).default; // Node module vs bundled shape
  m.types.setTypeParser(DATE, (v: string) => v);
  m.types.setTypeParser(TS, isoTs);
  m.types.setTypeParser(TSZ, isoTs);
  m.types.setTypeParser(INT8, (v: string) => Number(v));
  return m as typeof import('pg');
}

async function makePg(url: string): Promise<DB> {
  const { Pool } = await pgModule();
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

/** Cloudflare Workers can't share a socket between requests. Each request gets one connection for its plain
 *  queries (keyed by the request's ExecutionContext; the runtime closes it when the request ends), and each
 *  transaction gets its own, so queries running alongside can't land inside it. Hyperdrive pools them. */
async function makePgWorker(): Promise<DB> {
  // A native import the bundler leaves alone; see cf-sockets.ts.
  const G2 = globalThis as { __cfSockets?: unknown };
  G2.__cfSockets ??= await import(/* turbopackIgnore: true */ /* webpackIgnore: true */ 'cloudflare:sockets' as string);
  const { Client } = await pgModule();
  const { getCloudflareContext } = await import('@opennextjs/cloudflare');
  type C = InstanceType<typeof Client>;
  const open = async () => {
    const env = getCloudflareContext().env as { HYPERDRIVE?: { connectionString: string } };
    const url = env.HYPERDRIVE?.connectionString ?? process.env.DATABASE_URL;
    if (!url) throw new Error('No database: bind Hyperdrive as HYPERDRIVE or set the DATABASE_URL secret.');
    const c = new Client({ connectionString: url });
    await c.connect();
    return c;
  };
  const perRequest = new WeakMap<object, Promise<C>>();
  const shared = () => {
    const key = getCloudflareContext().ctx as object;
    let c = perRequest.get(key);
    if (!c) {
      c = open();
      perRequest.set(key, c);
      c.then(cl => cl.on('error', () => perRequest.delete(key)), () => perRequest.delete(key));
    }
    return c;
  };
  const on = (c: C) => wrap(async (s, p) => (await c.query(s, p as any[])).rows, async s => { await c.query(s); });
  return {
    ...wrap(async (s, p) => (await (await shared()).query(s, p as any[])).rows, async s => { await (await shared()).query(s); }),
    async tx(fn) {
      const c = await open();
      try {
        await c.query('BEGIN');
        try { const r = await fn(on(c)); await c.query('COMMIT'); return r; } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
      } finally { c.end().catch(() => {}); }
    },
  };
}

export const onWorkers = () => typeof navigator !== 'undefined' && navigator.userAgent === 'Cloudflare-Workers';

const G = globalThis as unknown as { __hiveDb?: Promise<DB> };

/** The shared database. One instance per process: PGlite must never be opened twice on the same folder. */
export function db(): Promise<DB> {
  if (!G.__hiveDb) {
    const url = process.env.DATABASE_URL;
    G.__hiveDb = onWorkers() ? makePgWorker() : url ? makePg(url) : makePglite(process.env.PGLITE_DIR || '.data/pg');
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
