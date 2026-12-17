import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, as } from './helpers';
import type { DB } from '@/db';
import { ROLES } from '@/db/seed';
import { createDoc, runAction } from '@/lib/docs';
import { billTotals, invoicePdf } from '@/lib/invoice';

let q: DB, ctx: Awaited<ReturnType<typeof as>>;

beforeAll(async () => {
  q = await freshDb();
  ctx = await as(q, 'boss', ROLES.map(r => r.name));
}, 60_000);

describe('invoices from a bill', () => {
  it('raises an advance by %, then a final invoice less the advance, and refuses to bill more', async () => {
    const client = await createDoc(ctx, 'party', { name: 'Inv Client', party_type: 'Client' });
    const project = await createDoc(ctx, 'project', { name: 'Inv Project', client });
    const lines = [
      { sl: '1.01', section: 'Ceiling', description: 'Gypsum ceiling', boq_qty: 100, boq_rate: 500, boq_amount: 50000, qty: 120, rate: 500 },
      { sl: '1.02', section: 'Ceiling', description: 'Cornice', boq_qty: 10, boq_rate: 1000, boq_amount: 10000, qty: 10, rate: 1000 },
    ];
    const bill = await createDoc(ctx, 'costing', { title: 'Inv Project', project }, { lines });
    // Only the quantity is editable: a rate sent by the Bill desk is ignored.
    const { saveDoc } = await import('@/lib/docs');
    const rows = await q.query(`SELECT id FROM costing_line WHERE parent_id = $1 ORDER BY idx`, [bill]);
    await saveDoc(ctx, 'costing', bill, { values: {}, children: { lines: [{ id: rows[0].id, qty: 120, rate: 9999 }, { id: rows[1].id, qty: 10 }] } });
    expect((await billTotals(q, bill)).base).toBe(70000);

    await q.query(`UPDATE costing SET status = 'Sent to accounts', locked = true WHERE id = $1`, [bill]);
    const adv = await runAction(ctx, 'costing', bill, 'adv_invoice', '30%');
    const advId = Number(String(adv).split('/').pop());
    const a = (await q.one(`SELECT * FROM client_invoice WHERE id = $1`, [advId]))!;
    expect(a.bill_type).toBe('Advance');
    expect(Number(a.amount)).toBe(21000);

    const fin = await runAction(ctx, 'costing', bill, 'invoice');
    const f = (await q.one(`SELECT * FROM client_invoice WHERE id = $1`, [Number(String(fin).split('/').pop())]))!;
    expect(Number(f.amount)).toBe(49000);   // 70,000 less the 21,000 advance
    await expect(runAction(ctx, 'costing', bill, 'invoice')).rejects.toThrow(/invoiced in full/);
    await expect(runAction(ctx, 'costing', bill, 'adv_invoice', '5000')).rejects.toThrow(/more than is left/);

    const pdf = await invoicePdf(q, f.id);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    if (process.env.PDF_OUT) (await import('node:fs')).writeFileSync(process.env.PDF_OUT, pdf);
  });
});
