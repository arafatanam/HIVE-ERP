// Set up the database: npm run db:setup [-- --demo]
//   --demo   add demo data (HIVE Quant samples, a user per role, leads, a project). Not for the real company database.
//   --sample like --demo, but the sample people cannot sign in and admin gets every role (for a shared test site).
//   --reset  delete the local PGlite database first (only when DATABASE_URL is not set).
//   --fresh "<price list.xlsx>" --confirm-wipe
//            start over: delete every document, load the master price list, add one sample of each document,
//            set overhead to 15% and make admin1…admin20 (passwords go to .data/seed-logins.txt, never printed).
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
const freshAt = process.argv.indexOf('--fresh');
if (freshAt > 0) {
  const file = process.argv[freshAt + 1];
  if (!file || !existsSync(file)) { console.error('Give the price list file: --fresh "Master Price List HIVE.xlsx"'); process.exit(1); }
  if (!args.has('--confirm-wipe')) { console.error(`--fresh deletes every document in ${process.env.DATABASE_URL ? 'the database in DATABASE_URL' : dir}. Add --confirm-wipe to go ahead.`); process.exit(1); }
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const ws = wb.worksheets[0];
  // Columns by their heading, wherever the heading row is.
  let headRow = 0; const col: Record<string, number> = {};
  ws.eachRow((row, n) => { if (!headRow && row.values && (row.values as any[]).some(v => String(v ?? '').trim() === 'Main Category')) { headRow = n; (row.values as any[]).forEach((v, i) => { col[String(v ?? '').trim()] = i; }); } });
  if (!headRow) { console.error('No "Main Category" heading found in the first sheet.'); process.exit(1); }
  const cell = (row: any, name: string) => { const v = row.getCell(col[name] ?? 999).value; return v && typeof v === 'object' && 'result' in v ? v.result : v && typeof v === 'object' && 'text' in v ? v.text : v; };
  const str = (v: unknown) => (v == null ? '' : String(v).trim());
  const rows: import('../src/lib/fresh').PriceRow[] = [];
  ws.eachRow((row, n) => {
    if (n <= headRow) return;
    rows.push({ category: str(cell(row, 'Main Category')), sub: str(cell(row, 'Subcategory')), name: str(cell(row, 'Item Description')), spec: str(cell(row, 'Specification / Brand')),
      unit: str(cell(row, 'Unit')), rate: cell(row, 'Current Rate (BDT)'), supplier: str(cell(row, 'Supplier')), updated: cell(row, 'Last Updated'), remarks: str(cell(row, 'Remarks')) });
  });
  const { clearData, importPriceList, seedOneOfEach, makeAdmins } = await import('../src/lib/fresh');
  const q = await db();
  const admin = (await q.one(`SELECT id FROM users WHERE username = 'admin'`))!.id;
  const logins = await q.tx(async t => {
    await clearData(t);
    const { importQuant } = await import('../src/lib/quant-import');
    const { SEED_UNITS } = await import('./quant/store.js');
    await importQuant(t, { units: SEED_UNITS }, admin);   // the standard units, where missing
    const r = await importPriceList(t, rows, admin);
    console.log(`Price list loaded: ${r.items} items in ${r.categories} categories.`);
    await seedOneOfEach(t, admin);
    return makeAdmins(t, 20);
  });
  mkdirSync('.data', { recursive: true });
  writeFileSync('.data/seed-logins.txt', logins.map(l => l.join('\t')).join('\n') + '\n', { flag: 'a' });
  console.log('Done: one sample of each document, overhead 15%, admin1…admin20 (passwords in .data/seed-logins.txt).');
}
process.exit(0);
