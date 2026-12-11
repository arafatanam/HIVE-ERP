// Overhead fund: a set % of every approved collection is put aside for head-office overhead.
// Money in = the share frozen on each collection when it is approved. Money out = expenses booked
// with no project (head-office costs), counted from the month the fund first received money.
import type { Q } from '@/db';
import { company } from './core';
import { D, today, monthsBack } from './util';

const ACTIVE = `('Starting soon','Running','Ready to hand over')`;
const ym = (iso: string) => iso.slice(0, 7);
const monthsAhead = (start: string, n: number) => Array.from({ length: n }, (_, i) => {
  const [y, m] = start.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7);
});

export async function overheadFund(q: Q, asOf = today(), history = 12, ahead = 6) {
  const pct = Number((await company(q)).overhead_pct) || 0;
  const inRows = await q.query(`SELECT to_char(date, 'YYYY-MM') m, SUM(overhead_amount) v FROM collection
    WHERE status = 'Approved' AND overhead_amount > 0 AND date <= $1 GROUP BY 1`, [asOf]);
  const start = inRows.map(r => r.m).sort()[0] as string | undefined;
  const outRows = start ? await q.query(`SELECT to_char(g.posting_date, 'YYYY-MM') m, SUM(g.debit - g.credit) v FROM gl_entries g JOIN account a ON a.id = g.account_id
    WHERE a.account_type = 'Expense' AND g.project_id IS NULL AND g.voucher_doctype <> 'year_end' AND g.posting_date >= $1 AND g.posting_date <= $2 GROUP BY 1`, [`${start}-01`, asOf]) : [];
  const inBy = new Map(inRows.map(r => [r.m, D(r.v)])), outBy = new Map(outRows.map(r => [r.m, D(r.v)]));

  const totalIn = [...inBy.values()].reduce((s, v) => s.plus(v), D(0)), totalOut = [...outBy.values()].reduce((s, v) => s.plus(v), D(0));
  const months = monthsBack(ym(asOf), history);
  // Running balance at the end of each shown month, starting from everything before the window.
  let bal = [...inBy].filter(([m]) => m < months[0]).reduce((s, [, v]) => s.plus(v), D(0)).minus([...outBy].filter(([m]) => m < months[0]).reduce((s, [, v]) => s.plus(v), D(0)));
  const monthly = months.map(m => {
    const i = inBy.get(m) ?? D(0), o = outBy.get(m) ?? D(0);
    bal = bal.plus(i).minus(o);
    return { month: m, in: i.toNumber(), out: o.toNumber(), balance: bal.toNumber() };
  });

  // Projection: approved client bills not yet collected (by due date),
  // plus the active projects' value not yet billed (at the next bill date).
  const bills = await q.query(`SELECT COALESCE(b.due_date, b.date) d, b.total - COALESCE((SELECT SUM(c.total) FROM collection c WHERE c.invoice = b.id AND c.status = 'Approved'), 0) v
    FROM client_invoice b WHERE b.status = 'Approved'`);
  const unbilled = await q.query(`SELECT p.next_bill_date d, p.project_value - COALESCE((SELECT SUM(b.total) FROM client_invoice b WHERE b.project = p.id AND b.status = 'Approved'), 0) v
    FROM project p WHERE p.status IN ${ACTIVE}`);
  const now = ym(asOf), future = monthsAhead(now, ahead);
  const proj = new Map(future.map(m => [m, { bills: D(0), unbilled: D(0) }]));
  let later = D(0);   // due after the window, or unbilled with no bill date
  const put = (d: string | null, v: unknown, k: 'bills' | 'unbilled') => {
    if (D(v).lte(0)) return;
    if (!d && k === 'unbilled') { later = later.plus(D(v)); return; }
    const slot = proj.get(!d || ym(d) < now ? now : ym(d));   // overdue counts as this month
    if (slot) slot[k] = slot[k].plus(D(v)); else later = later.plus(D(v));
  };
  for (const b of bills) put(b.d, b.v, 'bills');
  for (const p of unbilled) put(p.d, p.v, 'unbilled');
  const share = (v: ReturnType<typeof D>) => v.mul(pct).div(100).toDecimalPlaces(2).toNumber();
  const projection = future.map(m => {
    const s = proj.get(m)!, total = s.bills.plus(s.unbilled);
    return { month: m, bills: s.bills.toNumber(), unbilled: s.unbilled.toNumber(), total: total.toNumber(), provision: share(total) };
  });

  return {
    pct, start: start ?? null,
    balance: totalIn.minus(totalOut).toNumber(), totalIn: totalIn.toNumber(), totalOut: totalOut.toNumber(),
    monthly, projection,
    later: later.toNumber(), laterProvision: share(later),
    projected: projection.reduce((s, p) => s + p.provision, 0),
  };
}
