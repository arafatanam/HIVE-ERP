import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, as } from './helpers';
import type { DB } from '@/db';
import { seedDemo } from '@/lib/demo';
import { parseCsv, importCsv } from '@/lib/csv-import';
import { trialBalance, balanceSheet, profitAndLoss, ageing } from '@/lib/reports';
import { buildReport, REPORTS } from '@/lib/account-reports';
import { receive } from '@/lib/sync';
import { metres, recordLocation } from '@/lib/location';
import { createDoc, runAction } from '@/lib/docs';
import { weeklyReport } from '@/lib/weekly';
import { boqXlsx, boqPdf, summaryPdf } from '@/lib/boq-export';
import { today } from '@/lib/util';
import { evalCalc } from '@/lib/calc';

let q: DB;
beforeAll(async () => {
  q = await freshDb();
  const { SEED, SEED_PROJECTS } = await import('../scripts/quant/seed.js');
  const { SEED_UNITS } = await import('../scripts/quant/store.js');
  await q.tx(t => seedDemo(t, { SEED, SEED_UNITS, SEED_PROJECTS }));
}, 60_000);

describe('demo data', () => {
  it('creates users per role, leads, a project with a timeline', async () => {
    expect((await q.one(`SELECT count(*)::int n FROM users WHERE username LIKE 'demo.%'`))!.n).toBeGreaterThan(10);
    expect((await q.one(`SELECT status FROM lead WHERE client_name = 'Demo Branch Interior'`))!.status).toBe('Design');
    expect((await q.one(`SELECT count(*)::int n FROM timeline_row`))!.n).toBe(5);
    const w = await weeklyReport(q);
    expect(w.groups.find(g => g.key === 'Running')!.rows.length).toBe(1);
    expect(w.upcoming.length).toBe(3);
  });
});

describe('formulas', () => {
  it('follow precedence, treat blanks as 0 and reject anything else', () => {
    expect(evalCalc('(rate + ait) * vat_pct / 100', { rate: '100', ait: 5, vat_pct: '10' })).toBeCloseTo(10.5);
    expect(evalCalc('a - b - c', { a: 10, b: 3, c: 2 })).toBe(5);
    expect(evalCalc('-a * 2 + 1', { a: 3 })).toBe(-5);
    expect(evalCalc('qty * rate', { qty: '' })).toBe(0);
    expect(evalCalc('a / b', { a: 1, b: 0 })).toBe(0);
    expect(() => evalCalc('a; alert(1)', {})).toThrow(/Bad formula/);
    expect(() => evalCalc('(a + b', {})).toThrow(/Bad formula/);
  });
});

describe('attachments', () => {
  it('keep file bytes in the database', async () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 255]);
    const r = await q.one(`INSERT INTO attachments (doctype, doc_id, file_name, data, size) VALUES ('party', 1, 'x.bin', $1, 5) RETURNING id`, [bytes]);
    const back = (await q.one(`SELECT data FROM attachments WHERE id = $1`, [r!.id]))!.data;
    expect([...back]).toEqual([...bytes]);
  });
});

describe('CSV import', () => {
  it('parses quotes, commas and newlines', () => {
    expect(parseCsv('a,b\n"x, y","he said ""hi""\nthen"\r\n1,2\n')).toEqual([['a', 'b'], ['x, y', 'he said "hi"\nthen'], ['1', '2']]);
  });
  it('imports parties by label and reports bad rows without stopping', async () => {
    const ctx = await as(q, 'csv', ['Administrator']);
    const r = await q.tx(t => importCsv({ ...ctx, q: t }, 'party', 'Name,Type,Phone\nCSV Client,Client,0171\nBad Type,Nope,0172\nCSV Supplier,Supplier,0173\n'));
    expect(r.created).toBe(2);
    expect(r.errors.length).toBe(1);
  });
});

describe('accounts', () => {
  it('books an inbound voucher once and keeps the books balanced', async () => {
    const v = { id: 'ext-1', date: today(), narration: 'Office rent', lines: [{ account_code: '5390', debit: 5000 }, { account_code: '1110', credit: 5000 }] };
    const a = await q.tx(t => receive(t, v)), b = await q.tx(t => receive(t, v));
    expect(a.duplicate).toBe(false);
    expect(b.duplicate).toBe(true);
    const tb = await trialBalance(q, '2000-01-01', today());
    expect(tb.totals.debit).toBeCloseTo(tb.totals.credit, 2);
    const pl = await profitAndLoss(q, '2000-01-01', today());
    expect(pl.net).toBeCloseTo(-5000, 2);
    const bs = await balanceSheet(q, today());
    expect(bs.balanced).toBe(true);
  });

  it('ages a client bill and builds every report', async () => {
    const ctx = await as(q, 'acc', ['Accounts', 'Management']);
    const p = (await q.one(`SELECT id, client FROM project ORDER BY id LIMIT 1`))!;
    const id = await q.tx(t => createDoc({ ...ctx, q: t }, 'client_invoice', { project: p.id, client: p.client, date: today(), description: 'Stage 1', amount: 100000 }));
    expect(Number((await q.one(`SELECT total FROM client_invoice WHERE id = $1`, [id]))!.total)).toBe(110000); // company VAT 10%
    await q.tx(t => runAction({ ...ctx, q: t }, 'client_invoice', id, '_submit'));
    const st = (await q.one(`SELECT status FROM client_invoice WHERE id = $1`, [id]))!.status;
    if (st !== 'Approved') {
      // Sign every step as management/accounts until it is approved.
      for (let i = 0; i < 5 && (await q.one(`SELECT status FROM client_invoice WHERE id = $1`, [id]))!.status === 'In approval'; i++) {
        const signer = await as(q, `signer${i}`, ['Accounts', 'Management', 'Director', 'Project manager', 'Sales']);
        await q.tx(t => runAction({ ...signer, q: t }, 'client_invoice', id, '_approve'));
      }
    }
    const age = await ageing(q, 'Receivable', today());
    expect(age.total).toBeGreaterThan(0);
    for (const r of REPORTS) expect(await buildReport(q, r.key, {}), r.key).not.toBeNull();
  });
});

describe('location', () => {
  it('measures distance and checks in to the nearest site', async () => {
    expect(metres({ lat: 23.7806, lng: 90.4163 }, { lat: 23.7806, lng: 90.4173 })).toBeGreaterThan(90);
    const u = (await q.one(`SELECT id FROM users WHERE username = 'demo.site.engineer'`))!.id;
    const r = await q.tx(t => recordLocation(t, u, 'in', { lat: 23.7806, lng: 90.4164 }));
    expect(r.site?.inside).toBe(true);
    const a = await q.one(`SELECT a.* FROM attendance a JOIN users u ON u.employee_id = a.employee WHERE u.id = $1`, [u]);
    expect(a!.check_in).toBeTruthy();
    await expect(q.tx(t => recordLocation(t, u, 'ping', { lat: 23.78, lng: 90.41 }))).rejects.toThrow(/tracking is off/);
    // Once their project has a site location, the team checks in and out only within 300 m of it.
    await q.query(`UPDATE project SET lat = 23.8103, lng = 90.4125, geofence_m = 300 WHERE id IN (SELECT parent_id FROM project_team WHERE member = $1)`, [u]);
    await expect(q.tx(t => recordLocation(t, u, 'out', { lat: 23.7806, lng: 90.4164 }))).rejects.toThrow(/within 300 m/);
    const ok = await q.tx(t => recordLocation(t, u, 'out', { lat: 23.8110, lng: 90.4130 }));
    expect(ok.site?.kind).toBe('project');
  });
});

describe('BOQ exports', () => {
  it('writes the workbook and both PDFs', async () => {
    const b = (await q.one(`SELECT id FROM boq ORDER BY id LIMIT 1`))!.id;
    const x = await boqXlsx(q, b), p = await boqPdf(q, b), s = await summaryPdf(q, b);
    expect(x.subarray(0, 2).toString()).toBe('PK');
    expect(p.subarray(0, 4).toString()).toBe('%PDF');
    expect(s.subarray(0, 4).toString()).toBe('%PDF');
  });
});
