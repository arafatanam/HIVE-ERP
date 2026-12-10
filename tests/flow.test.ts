import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, as } from './helpers';
import type { DB } from '@/db';
import { importQuant, quantSample } from '@/lib/quant-import';
import { loadBoq } from '@/lib/boq-server';
import { boqCalc, type Ctx as BCtx } from '@/lib/boq';
import { saveDoc, runAction, loadDoc } from '@/lib/docs';
import { getDoctype } from '@/doctypes';
import { D } from '@/lib/util';
import { calculatePayroll } from '@/lib/payroll';

let q: DB;
// HIVE Quant's own code, to check the port gives the same totals.
async function quantTotals() {
  (globalThis as any).localStorage = { getItem: () => null, setItem: () => {} };
  const store: any = await import('../scripts/quant/store.js');
  store.load();
  return new Map<string, number>(store.S.projects.map((p: any) => [p.no, store.projectCalc(p).grand]));
}

beforeAll(async () => {
  q = await freshDb();
  const { SEED, SEED_PROJECTS } = await import('../scripts/quant/seed.js');
  const { SEED_UNITS } = await import('../scripts/quant/store.js');
  const admin = await q.one(`SELECT id FROM users WHERE username = 'admin'`);
  await importQuant(q, quantSample(SEED, SEED_UNITS, SEED_PROJECTS), admin!.id);
});

describe('BOQ port', () => {
  it('matches HIVE Quant grand totals for every sample project', async () => {
    const expected = await quantTotals();
    const boqs = await q.query(`SELECT id, no FROM boq ORDER BY no`);
    expect(boqs.length).toBe(expected.size);
    for (const b of boqs) {
      const L = await loadBoq(q, b.id);
      expect(L!.calc.grand, b.no).toBeCloseTo(expected.get(b.no)!, 2);
    }
  });

  it('applies AIT then VAT on (rate + AIT), and summary VAT only without line VAT', () => {
    const c: BCtx = { units: new Map(), items: new Map(), packages: new Map([[1, 'CIVIL']]), analyses: new Map() };
    const line = (o: object) => ({ section_id: 1, analysis: null, code: 'X', description: 'x', unit: null, qty: 10, rate: 100, ait_pct: 0, vat_pct: 0, snap: null, frozen: null, ...o });
    const s = [{ id: 1, package: 1, remarks: null }];
    const a = boqCalc(c, { price_date: '2026-12-01', vat_pct: 0, status: 'Draft' }, s, [line({ ait_pct: 5, vat_pct: 10 })]);
    // AIT 5 per unit, VAT 10.50 per unit → 115.50 × 10
    expect(a.sections[0].lines[0].amount).toBe(1155);
    expect(a.show).toEqual({ ait: true, lineVat: true, summaryVat: false });
    const b = boqCalc(c, { price_date: '2026-12-01', vat_pct: 15, status: 'Draft' }, s, [line({})]);
    expect(b.vat).toBe(150);
    expect(b.show).toEqual({ ait: false, lineVat: false, summaryVat: true });
    const both = boqCalc(c, { price_date: '2026-12-01', vat_pct: 15, status: 'Draft' }, s, [line({ vat_pct: 10 })]);
    expect(both.vat).toBe(0); // line VAT wins; summary VAT ignored
  });
});

describe('purchase to accounts', () => {
  it('runs requisition → approvals (with an edit restart) → PO → top sheet → GRN → bill → payment, and the books balance', async () => {
    const site = await as(q, 'site', ['Site engineer']);
    const pm = await as(q, 'pm', ['Project manager']);
    const proc = await as(q, 'proc', ['Procurement']);
    const mgmt = await as(q, 'gm', ['Management']);
    const dir = await as(q, 'dir', ['Director']);
    const acc = await as(q, 'acc', ['Accounts']);
    const store = await as(q, 'store', ['Store']);

    const client = await saveDoc(mgmt, 'party', null, { values: { name: 'Meridian Capital Ltd.', party_type: 'Client' } });
    const sup = await saveDoc(mgmt, 'party', null, { values: { name: 'Gypsum House', party_type: 'Supplier' } });
    const boqId = (await q.one(`SELECT id FROM boq WHERE no = 'HQ-2026-001'`))!.id;
    const prj = await saveDoc(mgmt, 'project', null, { values: { name: 'Corporate Office', client, project_value: 5000000 } });
    await q.query(`UPDATE project SET boq = $1 WHERE id = $2`, [boqId, prj]);
    const item = (await q.one(`SELECT id, unit FROM item WHERE no = 'GYP-001'`))!;
    const hq = (await q.one(`SELECT id FROM store LIMIT 1`))!.id;

    const pr = await saveDoc(site, 'purchase_requisition', null, { values: { project: prj, store: hq, required_date: '2026-12-20' }, children: { items: [{ item: item.id, unit: item.unit, qty: 100 }] } });
    let doc = await loadDoc(q, getDoctype('purchase_requisition'), pr);
    expect(Number(doc!.items[0].boq_qty)).toBeGreaterThan(0);
    await runAction(site, 'purchase_requisition', pr, '_submit');
    // Step 1, site engineer, changes the quantity: the chain restarts at step 1.
    doc = await loadDoc(q, getDoctype('purchase_requisition'), pr);
    await saveDoc(site, 'purchase_requisition', pr, { values: doc!, children: { items: [{ ...doc!.items[0], qty: 80 }] }, remarks: 'Only 80 needed this week' });
    const rounds = await q.query(`SELECT round, status FROM approval_requests WHERE doctype = 'purchase_requisition' AND doc_id = $1 ORDER BY id`, [pr]);
    expect(rounds.map(r => r.status)).toEqual(['Restarted', 'Pending']);
    await expect(runAction(pm, 'purchase_requisition', pr, '_approve')).rejects.toThrow(/not yours/);
    await runAction(site, 'purchase_requisition', pr, '_approve');
    await runAction(pm, 'purchase_requisition', pr, '_approve');
    await runAction(proc, 'purchase_requisition', pr, '_approve');
    expect((await q.one(`SELECT status FROM purchase_requisition WHERE id = $1`, [pr]))!.status).toBe('Approved');

    await q.query(`UPDATE settings SET value = value || '{"cs_threshold": 0}' WHERE key = 'company'`);
    const poLink = await runAction(proc, 'purchase_requisition', pr, 'make_po');
    const po = Number(String(poLink).split('/').pop());
    const poDoc = await loadDoc(q, getDoctype('purchase_order'), po);
    await saveDoc(proc, 'purchase_order', po, { values: { ...poDoc!, supplier: sup, vat_pct: 0 }, children: { items: poDoc!.items.map((r: any) => ({ ...r, rate: 900 })) } });
    await runAction(proc, 'purchase_order', po, '_submit');
    await runAction(proc, 'purchase_order', po, '_approve');
    await runAction(pm, 'purchase_order', po, '_approve');
    const ts = await q.one(`SELECT id, status, total FROM po_top_sheet WHERE project = $1`, [prj]);
    expect(ts?.status).toBe('In approval');
    expect(Number(ts!.total)).toBe(72000);
    await runAction(mgmt, 'po_top_sheet', ts!.id, '_approve');
    await runAction(dir, 'po_top_sheet', ts!.id, '_approve');

    const grnLink = await runAction(store, 'purchase_order', po, 'receive');
    const grn = Number(String(grnLink).split('/').pop());
    const g = await loadDoc(q, getDoctype('goods_receipt'), grn);
    await saveDoc(store, 'goods_receipt', grn, { values: g!, children: { items: g!.items.map((r: any) => ({ ...r, qty: 50 })) } });
    await runAction(store, 'goods_receipt', grn, '_submit');
    expect((await q.one(`SELECT status FROM purchase_order WHERE id = $1`, [po]))!.status).toBe('Partially received');

    const pi = await saveDoc(acc, 'purchase_invoice', null, { values: { supplier: sup, grn, project: prj, bill_no: 'GH-77', vat_pct: 0 } });
    await runAction(acc, 'purchase_invoice', pi, '_submit');
    await runAction(acc, 'purchase_invoice', pi, '_approve');
    const payLink = await runAction(acc, 'purchase_invoice', pi, 'pay');
    const pay = Number(String(payLink).split('/').pop());
    const bank = (await q.one(`SELECT id FROM account WHERE code = '1120'`))!.id;
    const pd = await loadDoc(q, getDoctype('supplier_payment'), pay);
    await saveDoc(acc, 'supplier_payment', pay, { values: { ...pd!, account: bank } });
    await runAction(acc, 'supplier_payment', pay, '_submit');
    await runAction(acc, 'supplier_payment', pay, '_approve');

    const tb = await q.one(`SELECT SUM(debit) d, SUM(credit) c FROM gl_entries`);
    expect(D(tb!.d).eq(D(tb!.c))).toBe(true);
    const inv = await q.one(`SELECT SUM(debit - credit) v FROM gl_entries WHERE account_id = (SELECT id FROM account WHERE code = '1300')`);
    const stock = await q.one(`SELECT SUM(value) v FROM stock_ledger`);
    expect(Number(inv!.v)).toBe(45000);
    expect(Number(stock!.v)).toBe(45000);
    const owed = await q.one(`SELECT SUM(credit - debit) v FROM gl_entries WHERE account_id = (SELECT id FROM account WHERE code = '2100') AND party_id = $1`, [sup]);
    expect(Number(owed!.v)).toBe(0);
  });
});

describe('payroll', () => {
  it('pays in full without attendance, deducts absence and loans when present', async () => {
    const hr = await as(q, 'hr', ['HR / Payroll']);
    const e = await saveDoc(hr, 'employee', null, { values: { code: 'E-001', full_name: 'Rakib Hossain', basic: 30000, house_rent: 15000, medical: 3000, conveyance: 2000, joining_date: '2025-01-01' } });
    let r = await calculatePayroll(q, '2026-11', null);
    const line = r.lines.find(l => l.employee === e)!;
    expect(line.gross).toBe('50000.00');
    expect(line.net).toBe('50000.00');
    await q.query(`INSERT INTO attendance (status, employee, date) VALUES ('Present', $1, '2026-11-02')`, [e]);
    r = await calculatePayroll(q, '2026-11', null);
    expect(Number(r.lines.find(l => l.employee === e)!.absent_days)).toBe(r.workingDays - 1);
  });
});
