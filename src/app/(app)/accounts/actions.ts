'use server';
import { revalidatePath } from 'next/cache';
import { act, type Result } from '@/lib/server';
import { UserError } from '@/doctypes/types';
import { acct, postGl } from '@/lib/ledger';
import { audit, getSetting, setSetting, COMPANY_DEFAULTS } from '@/lib/core';
import { dispatch, SYNC_DEFAULTS, type SyncSettings } from '@/lib/sync';
import { D, addDays } from '@/lib/util';

export async function setCleared(ids: number[], on: string | null): Promise<Result<void>> {
  const r = await act(async ({ q, user }) => {
    if (on && !/^\d{4}-\d\d-\d\d$/.test(on)) throw new UserError('Pick the date it cleared.');
    await q.query(`UPDATE gl_entries SET cleared_on = $1 WHERE id = ANY($2) AND account_id IN (SELECT id FROM account WHERE sub_type = 'Bank')`, [on, ids]);
    await audit(q, user.id, 'gl_entries', null, 'reconcile', `${on ? 'Cleared' : 'Uncleared'} ${ids.length} bank entries`);
  }, ['accounts', 'edit']);
  revalidatePath('/accounts/reconcile');
  return r;
}

/** Close a financial year: move its income and expense balances to retained earnings. */
export async function closeYear(startYear: number): Promise<Result<string>> {
  const r = await act(async ({ q, user }) => {
    if (!user.roles.some(x => x === 'Accounts' || x === 'Administrator' || x === 'Management')) throw new UserError('Only Accounts or management can close a year.');
    const closed = await getSetting<{ years: number[] }>(q, 'closed_years', { years: [] });
    if (closed.years.includes(startYear)) throw new UserError('This year is already closed.');
    const m = (await getSetting(q, 'company', COMPANY_DEFAULTS)).fiscal_year_start_month, mm = String(m).padStart(2, '0');
    const from = `${startYear}-${mm}-01`, to = addDays(`${startYear + 1}-${mm}-01`, -1);
    const bal = await q.query(
      `SELECT g.account_id, g.project_id, SUM(g.debit - g.credit) AS b FROM gl_entries g JOIN account a ON a.id = g.account_id
       WHERE a.account_type IN ('Income','Expense') AND g.posting_date BETWEEN $1 AND $2 GROUP BY 1, 2 HAVING SUM(g.debit - g.credit) <> 0`, [from, to]);
    if (!bal.length) throw new UserError('Nothing was posted to income or expenses in that year.');
    const re = await acct(q, 'retained_earnings');
    const net = bal.reduce((s, x) => s.plus(D(x.b)), D(0));
    const no = `YE-${startYear}`;
    await postGl(q, { doctype: 'year_end', id: startYear, no, date: to }, [
      ...bal.map(x => ({ account: x.account_id, project: x.project_id, debit: D(x.b).lt(0) ? D(x.b).neg() : 0, credit: D(x.b).gt(0) ? x.b : 0, remarks: `Year-end closing ${startYear}` })),
      { account: re, debit: net.gt(0) ? net : 0, credit: net.lt(0) ? net.neg() : 0, remarks: `Profit for ${startYear}-${startYear + 1}` },
    ]);
    await setSetting(q, 'closed_years', { years: [...closed.years, startYear] });
    await audit(q, user.id, 'year_end', startYear, 'close', `Closed ${from} to ${to}`);
    return no;
  }, ['accounts', 'edit']);
  revalidatePath('/accounts/year-end');
  return r;
}

export async function saveSync(s: SyncSettings): Promise<Result<void>> {
  return act(async ({ q }) => {
    if (s.webhook_url && !/^https:\/\//.test(s.webhook_url) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(s.webhook_url)) throw new UserError('Use an https:// address.');
    const old = await getSetting(q, 'sync', SYNC_DEFAULTS);
    await setSetting(q, 'sync', { webhook_url: s.webhook_url.trim(), secret: s.secret || old.secret, enabled: !!s.enabled });
  }, ['settings', 'edit']);
}

export async function sendNow(): Promise<Result<{ sent: number; failed: number; skipped: boolean }>> {
  const r = await act(({ q }) => dispatch(q), ['accounts', 'edit']);
  revalidatePath('/accounts/sync');
  return r;
}

export async function retryFailed(): Promise<Result<void>> {
  const r = await act(async ({ q }) => { await q.query(`UPDATE sync_outbox SET status = 'Pending', attempts = 0 WHERE status = 'Failed'`); }, ['accounts', 'edit']);
  revalidatePath('/accounts/sync');
  return r;
}
