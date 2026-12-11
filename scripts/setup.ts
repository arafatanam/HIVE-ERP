// Set up the database: npm run db:setup [-- --demo]
//   --demo   add demo data (HIVE Quant samples, a user per role, leads, a project). Not for the real company database.
//   --sample like --demo, but the sample people cannot sign in and admin gets every role (for a shared test site).
//   --reset  delete the local PGlite database first (only when DATABASE_URL is not set).
// The local database (PGlite) can only be open in one process: stop `npm run dev` first.
import { existsSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const args = new Set(process.argv.slice(2));
const dir = resolve(process.env.PGLITE_DIR || '.data/pg');

if (args.has('--reset')) {
  if (process.env.DATABASE_URL) { console.error('--reset only clears the local PGlite database. Drop a PostgreSQL database by hand.'); process.exit(1); }
  if (!dir.includes(`${resolve('.data')}`)) { console.error(`Refusing to delete ${dir}: it is outside .data/.`); process.exit(1); }
  if (existsSync(dir)) { rmSync(dir, { recursive: true, force: true }); console.log('Local database deleted.'); }
}

const { ready } = await import('../src/lib/boot');
const { db } = await import('../src/db');
await ready();
console.log('Schema is up to date.');

if (args.has('--demo')) {
  const { seedDemo } = await import('../src/lib/demo');
  const { SEED, SEED_PROJECTS } = await import('./quant/seed.js');
  const { SEED_UNITS } = await import('./quant/store.js');
  const q = await db();
  const r = await q.tx(t => seedDemo(t, { SEED, SEED_UNITS, SEED_PROJECTS }));
  if (r.skipped) console.log('Demo data is already there.');
  else {
    mkdirSync('.data', { recursive: true });
    writeFileSync('.data/seed-logins.txt', r.logins.map(l => l.join('\t')).join('\n') + '\n', { flag: 'a' });
    console.log(`Demo data added: ${r.logins.length} demo users. Their usernames and passwords are in .data/seed-logins.txt`);
  }
}
if (args.has('--sample')) {
  // A shared test site: sample data, but only the existing admin can sign in. No passwords are written.
  const { seedSample, seedFundSample } = await import('../src/lib/demo');
  const { SEED, SEED_PROJECTS } = await import('./quant/seed.js');
  const { SEED_UNITS } = await import('./quant/store.js');
  const q = await db();
  const r = await q.tx(t => seedSample(t, { SEED, SEED_UNITS, SEED_PROJECTS }));
  console.log(r.skipped ? 'Sample data is already there.' : 'Sample data added. Only admin can sign in; it now holds every role.');
  const f = await q.tx(t => seedFundSample(t));
  console.log(f.skipped ? 'Sample bills and collections are already there.' : 'Sample bills, collections and head-office costs added (overhead fund history).');
}
process.exit(0);
