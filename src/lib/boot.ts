// On first use in a process: bring the database schema up to date, and on an empty database create the base data.
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { db } from '@/db';
import { syncSchema } from '@/db/schema';
import { seedBase } from '@/db/seed';
import { DOCTYPES } from '@/doctypes';
import { hashPassword } from './auth-hash';

const G = globalThis as unknown as { __hiveReady?: Promise<void> };

export function ready() {
  if (!G.__hiveReady) {
    G.__hiveReady = (async () => {
      const q = await db();
      await syncSchema(q, DOCTYPES);
      if (!(await q.one(`SELECT 1 FROM users LIMIT 1`))) {
        const password = process.env.SEED_PASSWORD || randomBytes(9).toString('base64url');
        await q.tx(t => seedBase(t, { username: 'admin', full_name: 'Administrator', password_hash: hashPassword(password) }));
        if (!process.env.SEED_PASSWORD) {
          // Written once to a git-ignored file, never printed into shared logs.
          mkdirSync('.data', { recursive: true });
          writeFileSync('.data/seed-logins.txt', `admin\t${password}\n`, { flag: 'a' });
          console.log('HIVE ERP: created user "admin". Its password is in .data/seed-logins.txt');
        }
      }
    })();
    G.__hiveReady.catch(() => { G.__hiveReady = undefined; });
  }
  return G.__hiveReady;
}
