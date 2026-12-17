import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, as } from './helpers';
import type { DB } from '@/db';
import { ROLES, seedMissing } from '@/db/seed';
import { createDoc, runAction } from '@/lib/docs';
import { buildReport } from '@/lib/account-reports';
import { voucherPdf } from '@/lib/voucher-pdf';

let q: DB, ctx: Awaited<ReturnType<typeof as>>;
beforeAll(async () => { q = await freshDb(); ctx = await as(q, 'acc', ROLES.map(r => r.name)); }, 60_000);

describe('fixed assets and Troyee-style reports', () => {
  it('buys an asset, depreciates it by reducing balance, and shows it in the register and reports', async () => {
    const furniture = (await q.one(`SELECT id FROM account WHERE code = '1510'`))!.id;
    const cash = (await q.one(`SELECT id FROM account WHERE code = '1110'`))!.id;
    const fa = await createDoc(ctx, 'fixed_asset', { name: 'Office workstations', asset_account: furniture, purchase_date: '2026-01-01', cost: 100000, rate_pct: 10, paid_from: cash });
    await runAction(ctx, 'fixed_asset', fa, '_submit');
    await runAction(ctx, 'fixed_asset', fa, '_approve');
    await runAction(ctx, 'fixed_asset', fa, 'depreciate', '2027-01-01');                    // 365 days at 10% of 100,000
    expect(Number((await q.one(`SELECT depreciation FROM fixed_asset WHERE id = $1`, [fa]))!.depreciation)).toBe(10000);
    await expect(runAction(ctx, 'fixed_asset', fa, 'depreciate', '2026-06-30')).rejects.toThrow(/Already depreciated/);

    const reg = (await buildReport(q, 'fixed-assets', { asOf: '2027-01-31' }))!;
    expect(reg.rows.at(-1)).toMatchObject({ cost: 100000, depreciation: 10000, book: 90000 });
    const rp = (await buildReport(q, 'receipts-payments', { from: '2026-01-01', to: '2026-12-31' }))!;
    expect(rp.rows.find(r => r.name === 'Furniture and fixtures')).toMatchObject({ amount: 100000 });
    const gs = (await buildReport(q, 'group-summary', { asOf: '2027-01-31' }))!;
    expect(gs.rows.find(r => r.no === '1500')!.amount).toBe(90000);
    const mp = (await buildReport(q, 'monthly-pnl', { from: '2026-07-01', to: '2027-06-30' }))!;
    expect(mp.rows.find(r => r.name === 'Depreciation')!.total).toBe(10000);

    const pdf = await voucherPdf(q, 'fixed_asset', fa, 'Fixed asset');
    expect(pdf!.subarray(0, 4).toString()).toBe('%PDF');
  });

  it('adds new chart-of-accounts entries to an existing database without touching old ones', async () => {
    await q.query(`DELETE FROM account WHERE code = '5350'`);
    await seedMissing(q);
    expect(await q.one(`SELECT 1 FROM account WHERE code = '5350'`)).toBeTruthy();
    expect((await q.query(`SELECT code FROM account WHERE code = '1110'`)).length).toBe(1);
  });
});
