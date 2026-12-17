// On first use in a process: bring the database schema up to date, and on an empty database create the base data.
// The schema sync (hundreds of IF NOT EXISTS statements) only runs when the doctypes changed since the last sync:
// a hash of the schema is kept in settings.schema_hash. On Cloudflare that saves a long cold start per isolate.
import { randomBytes, createHash } from 'node:crypto';
import { db, onWorkers, type Q } from '@/db';
import { syncSchema, CORE } from '@/db/schema';
import { seedBase, seedMissing } from '@/db/seed';
import { DOCTYPES } from '@/doctypes';
import { hashPassword } from './auth-hash';

const G = globalThis as unknown as { __hiveReady?: Promise<void> };

export const schemaHash = () =>
  createHash('sha256').update(CORE + JSON.stringify(DOCTYPES, (_k, v) => typeof v === 'function' ? undefined : v)).digest('hex').slice(0, 16);

async function storedHash(q: Q) {
  try { return (await q.one(`SELECT value FROM settings WHERE key = 'schema_hash'`))?.value ?? null; } catch { return null; } // no settings table yet
}

export function ready() {
  if (!G.__hiveReady) {
    G.__hiveReady = (async () => {
      const q = await db(), hash = schemaHash();
      if ((await storedHash(q)) !== hash) {
        await q.tx(async t => {
          await syncSchema(t, DOCTYPES);
          if (await t.one(`SELECT 1 FROM users LIMIT 1`)) await seedMissing(t);
          await t.query(`INSERT INTO settings (key, value) VALUES ('schema_hash', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(hash)]);
        });
      }
      if (!(await q.one(`SELECT 1 FROM users LIMIT 1`))) {
        const fromEnv = process.env.SEED_PASSWORD;
        if (!fromEnv && onWorkers()) throw new Error('The database has no users. Run `npm run db:setup` against it from a computer first (see README).');
        const password = fromEnv || randomBytes(9).toString('base64url');
        if (!fromEnv) {
          // Written to a git-ignored file before the user exists, never printed into shared logs.
          const fs = await import('node:fs');
          fs.mkdirSync('.data', { recursive: true });
          fs.writeFileSync('.data/seed-logins.txt', `admin\t${password}\n`, { flag: 'a' });
        }
        await q.tx(t => seedBase(t, { username: 'admin', full_name: 'Administrator', password_hash: hashPassword(password) }));
        if (!fromEnv) console.log('HIVE ERP: created user "admin". Its password is in .data/seed-logins.txt');
      }
    })();
    G.__hiveReady.catch(() => { G.__hiveReady = undefined; });
  }
  return G.__hiveReady;
}
