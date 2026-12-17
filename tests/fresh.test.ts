import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb } from './helpers';
import type { DB } from '@/db';
import { DOCTYPES } from '@/doctypes';
import { importQuant } from '@/lib/quant-import';
import { importPriceList, clearData, seedOneOfEach, makeAdmins, parseRate } from '@/lib/fresh';

let q: DB;
beforeAll(async () => {
  q = await freshDb();
  const { SEED_UNITS } = await import('../scripts/quant/store.js');
  await importQuant(q, { units: SEED_UNITS }, 1);
}, 60_000);

// Made-up rows shaped like the master price list (never the client's own file).
const rows = [
  { category: 'Ceiling & Partition Goods', name: 'Drywall screw', unit: 'Pcs', rate: 0.8 },
  { category: 'Ceiling & Partition Goods', name: 'Steel stud', unit: 'Pcs', rate: 120, spec: 'Galvanised' },
  { category: 'Paint Goods', name: 'Plastic paint', unit: 'Galon', rate: '2000-2500', supplier: 'Paint House' },
  { category: 'Plumbing Goods', name: 'PVC pipe 1/2"', unit: 'Rft', rate: 45 },
  { category: 'Electrical Panel & Breakers', name: 'MCB 32A', unit: 'Unit', rate: 650 },
  { category: 'Wood', name: 'Teak wood', unit: 'Cft', rate: 4200, updated: new Date('2026-11-01') },
  { category: 'Paint Goods', name: 'Thinner', unit: 'Drum', rate: 9000 },
  { category: '', name: '', unit: '', rate: '' },
];

describe('starting over', () => {
  it('reads rates, including ranges', () => {
    expect(parseRate('2000-2500')).toMatchObject({ rate: 2500 });
    expect(parseRate('1,250')).toMatchObject({ rate: 1250 });
    expect(parseRate('')).toMatchObject({ rate: null });
  });

  it('loads the price list, clears everything else, and leaves one working sample of every document', async () => {
    await q.query(`INSERT INTO party (status, name, party_type) VALUES ('Active', 'Old client', 'Client')`);
    await q.tx(t => clearData(t));
    expect(await q.one(`SELECT 1 FROM party`)).toBeNull();
    const r = await importPriceList(q, rows, 1);
    expect(r).toEqual({ categories: 5, items: 7 });
    const cats = (await q.query(`SELECT prefix FROM material_category ORDER BY prefix`)).map(c => c.prefix);
    expect(new Set(cats).size).toBe(5);
    const paint = (await q.one(`SELECT i.current_price, u.sym, i.description FROM item i JOIN unit u ON u.id = i.unit WHERE i.name = 'Plastic paint'`))!;
    expect([Number(paint.current_price), paint.sym]).toEqual([2500, 'gallon']);
    expect(paint.description).toMatch(/Supplier: Paint House/);
    expect((await q.one(`SELECT u.sym FROM item i JOIN unit u ON u.id = i.unit WHERE i.name = 'Thinner'`))!.sym).toBe('drum');

    const admin = (await q.one(`SELECT id FROM users WHERE username = 'admin'`))!.id;
    await seedOneOfEach(q, admin);
    const empty = [];
    for (const d of DOCTYPES) if (!(await q.one(`SELECT 1 FROM "${d.table}" LIMIT 1`))) empty.push(d.key);
    expect(empty).toEqual([]);
    const tb = (await q.one(`SELECT SUM(debit) d, SUM(credit) c FROM gl_entries`))!;
    expect(Number(tb.d)).toBeCloseTo(Number(tb.c), 2);

    // Clearing a database full of linked documents (project ⇄ BOQ ⇄ bill) works too.
    await q.tx(t => clearData(t));
    expect(await q.one(`SELECT 1 FROM project`)).toBeNull();
    expect(await q.one(`SELECT 1 FROM item`)).toBeNull();

    const logins = await makeAdmins(q, 20);
    expect(new Set(logins.map(l => l[1])).size).toBe(20);
    expect((await q.one(`SELECT count(*)::int n FROM users WHERE username ~ '^admin[0-9]+$' AND active`))!.n).toBe(20);
  });
});
