import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, as } from './helpers';
import type { DB } from '@/db';
import { ROLES } from '@/db/seed';
import { createDoc, runAction } from '@/lib/docs';
import { postGl } from '@/lib/ledger';
import { setSetting, company } from '@/lib/core';
import { overheadFund } from '@/lib/overhead';
import { today, addDays } from '@/lib/util';

let q: DB, ctx: Awaited<ReturnType<typeof as>>;
const approve = async (dt: string, id: number) => {
  await runAction(ctx, dt, id, '_submit');
  for (let i = 0; i < 6 && (await q.one(`SELECT status FROM ${dt} WHERE id = $1`, [id]))!.status !== 'Approved'; i++) await runAction(ctx, dt, id, '_approve');
};

beforeAll(async () => {
  q = await freshDb();
  ctx = await as(q, 'boss', ROLES.map(r => r.name));
}, 60_000);

describe('overhead fund', () => {
  it('takes the set % of each approved collection, keeps it when the % changes, and nets head-office spend', async () => {
    const client = await createDoc(ctx, 'party', { name: 'Fund Client', party_type: 'Client' });
    const project = await createDoc(ctx, 'project', { name: 'Fund Project', client, project_value: 500000, overhead_pct: 10, status: 'Running', next_bill_date: addDays(today(), 35) });
    const bank = (await q.one(`SELECT id FROM account WHERE sub_type = 'Bank' AND NOT is_group ORDER BY id LIMIT 1`))!.id;
    const bill = await createDoc(ctx, 'client_invoice', { project, client, bill_type: 'Advance', description: 'Advance', amount: 200000, vat_pct: 0 });
    await approve('client_invoice', bill);
    const rc = await createDoc(ctx, 'collection', { client, project, invoice: bill, mode: 'Bank', account: bank, amount: 150000 });
    await approve('collection', rc);
    expect(Number((await q.one(`SELECT overhead_amount FROM collection WHERE id = $1`, [rc]))!.overhead_amount)).toBe(15000);

    await setSetting(q, 'company', { ...(await company(q)), overhead_pct: 20 });
    await q.query(`UPDATE project SET overhead_pct = 20 WHERE id = $1`, [project]);
    expect(Number((await q.one(`SELECT overhead_amount FROM collection WHERE id = $1`, [rc]))!.overhead_amount)).toBe(15000);

    const expense = (await q.one(`SELECT id FROM account WHERE account_type = 'Expense' AND NOT is_group ORDER BY id LIMIT 1`))!.id;
    await postGl(q, { doctype: 'voucher', id: 999, no: 'T-1', date: today() }, [{ account: expense, debit: 4000 }, { account: bank, credit: 4000 }]);
    await postGl(q, { doctype: 'voucher', id: 998, no: 'T-2', date: today() }, [{ account: expense, debit: 9000, project }, { account: bank, credit: 9000 }]);

    const f = await overheadFund(q);
    expect(f.totalIn).toBe(15000);
    expect(f.totalOut).toBe(4000);   // the project expense is not overhead
    expect(f.balance).toBe(11000);
    expect(f.monthly.at(-1)!.balance).toBe(11000);
    // Still to collect: 50,000 on the bill (due now) at the project's 20% now; 300,000 unbilled at the next bill date.
    expect(f.projection[0].bills).toBe(50000);
    expect(f.projection[0].provision).toBe(10000);
    expect(f.projection.reduce((s, p) => s + p.unbilled, 0) + f.later).toBe(300000);
    // A project created without a % takes Settings' %.
    const other = await createDoc(ctx, 'project', { name: 'Other', client });
    expect(Number((await q.one(`SELECT overhead_pct FROM project WHERE id = $1`, [other]))!.overhead_pct)).toBe(20);
    expect(f.expectedOut).toBe(0);   // nothing was spent in the last 3 full months
  });
});
