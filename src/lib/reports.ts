// Accounting reports, all read straight from gl_entries so they always agree with each other.
import type { Q, Row } from '@/db';
import { getSetting, COMPANY_DEFAULTS } from './core';
import { round2, today, addDays, daysBetween } from './util';

const n = (v: unknown) => Number(v) || 0;
export type Acc = { id: number; no: string; name: string; account_type: string; sub_type: string; parent: number | null; is_group: boolean };
const accounts = (q: Q) => q.query<Acc>(`SELECT id, no, name, account_type, sub_type, parent, is_group FROM account ORDER BY no`);
/** Debit-normal types show debit − credit; the others credit − debit. */
const sign = (t: string) => (t === 'Asset' || t === 'Expense' ? 1 : -1);

/** The financial year (July–June by default) that a date falls in. */
export async function fiscalYear(q: Q, date = today()) {
  const m = (await getSetting(q, 'company', COMPANY_DEFAULTS)).fiscal_year_start_month;
  const y = +date.slice(0, 4), mo = +date.slice(5, 7), start = mo >= m ? y : y - 1;
  const from = `${start}-${String(m).padStart(2, '0')}-01`;
  return { from, to: addDays(`${start + 1}-${String(m).padStart(2, '0')}-01`, -1), label: m === 1 ? String(start) : `${start}-${String(start + 1).slice(2)}` };
}

export async function trialBalance(q: Q, from: string, to: string) {
  const rows = await q.query(
    `SELECT account_id,
       COALESCE(SUM(debit - credit) FILTER (WHERE posting_date < $1), 0) AS opening,
       COALESCE(SUM(debit) FILTER (WHERE posting_date BETWEEN $1 AND $2), 0) AS debit,
       COALESCE(SUM(credit) FILTER (WHERE posting_date BETWEEN $1 AND $2), 0) AS credit
     FROM gl_entries WHERE posting_date <= $2 GROUP BY account_id`, [from, to]);
  const by = new Map(rows.map(r => [r.account_id, r]));
  const list = (await accounts(q)).filter(a => !a.is_group).map(a => {
    const r = by.get(a.id), opening = n(r?.opening), debit = n(r?.debit), credit = n(r?.credit);
    return { ...a, opening: round2(opening), debit: round2(debit), credit: round2(credit), closing: round2(opening + debit - credit) };
  }).filter(a => a.opening || a.debit || a.credit);
  const tot = list.reduce((t, a) => ({ debit: t.debit + a.debit, credit: t.credit + a.credit, cd: t.cd + Math.max(a.closing, 0), cc: t.cc + Math.max(-a.closing, 0) }), { debit: 0, credit: 0, cd: 0, cc: 0 });
  return { rows: list, totals: { debit: round2(tot.debit), credit: round2(tot.credit), closingDebit: round2(tot.cd), closingCredit: round2(tot.cc) } };
}

async function balancesBetween(q: Q, from: string | null, to: string, extra = '', params: unknown[] = []) {
  const rows = await q.query(`SELECT account_id, SUM(debit - credit) AS bal FROM gl_entries WHERE posting_date <= $1 ${from ? 'AND posting_date >= $2' : ''} ${extra} GROUP BY account_id`, from ? [to, from, ...params] : [to, ...params]);
  return new Map(rows.map(r => [r.account_id as number, n(r.bal)]));
}

export async function profitAndLoss(q: Q, from: string, to: string, projectId?: number) {
  const bal = await balancesBetween(q, from, to, projectId ? `AND project_id = $3` : '', projectId ? [projectId] : []);
  const acc = await accounts(q);
  const pick = (t: string) => acc.filter(a => a.account_type === t && !a.is_group).map(a => ({ ...a, amount: round2((bal.get(a.id) ?? 0) * sign(t)) })).filter(a => a.amount);
  const income = pick('Income'), expense = pick('Expense');
  const ti = round2(income.reduce((s, a) => s + a.amount, 0)), te = round2(expense.reduce((s, a) => s + a.amount, 0));
  const cos = round2(expense.filter(a => a.sub_type === 'Cost of sales').reduce((s, a) => s + a.amount, 0));
  return { income, expense, totalIncome: ti, totalExpense: te, grossProfit: round2(ti - cos), costOfSales: cos, net: round2(ti - te) };
}

export async function balanceSheet(q: Q, asOf: string) {
  const bal = await balancesBetween(q, null, asOf);
  const acc = await accounts(q);
  const pick = (t: string) => acc.filter(a => a.account_type === t && !a.is_group).map(a => ({ ...a, amount: round2((bal.get(a.id) ?? 0) * sign(t)) })).filter(a => a.amount);
  const assets = pick('Asset'), liabilities = pick('Liability'), equity = pick('Equity');
  // Income less expenses not yet closed to retained earnings.
  const profit = round2(acc.filter(a => a.account_type === 'Income' || a.account_type === 'Expense').reduce((s, a) => s - (bal.get(a.id) ?? 0), 0));
  const sum = (l: { amount: number }[]) => round2(l.reduce((s, a) => s + a.amount, 0));
  const ta = sum(assets), tl = sum(liabilities), te = round2(sum(equity) + profit);
  return { assets, liabilities, equity, profit, totalAssets: ta, totalLiabilities: tl, totalEquity: te, balanced: Math.abs(ta - tl - te) < 0.01 };
}

/** Lines of one account (or of every cash/bank account) with a running balance. */
export async function ledger(q: Q, from: string, to: string, where: string, params: unknown[]) {
  const open = await q.one(`SELECT COALESCE(SUM(debit - credit), 0) AS b FROM gl_entries g WHERE posting_date < $1 AND ${where}`, [from, ...params]);
  const rows = await q.query(
    `SELECT g.*, a.no AS acc_no, a.name AS acc_name, p.name AS party_name, pr.name AS project_name
     FROM gl_entries g JOIN account a ON a.id = g.account_id LEFT JOIN party p ON p.id = g.party_id LEFT JOIN project pr ON pr.id = g.project_id
     WHERE posting_date BETWEEN $1 AND $2 AND ${where.replace(/\$(\d+)/g, (_, i) => `$${+i + 1}`)} ORDER BY posting_date, g.id`, [from, to, ...params]);
  let b = n(open?.b);
  const opening = round2(b);
  const lines = rows.map(r => { b += n(r.debit) - n(r.credit); return { ...r, balance: round2(b) } as Row; });
  return { opening, lines, closing: round2(b), debit: round2(rows.reduce((s, r) => s + n(r.debit), 0)), credit: round2(rows.reduce((s, r) => s + n(r.credit), 0)) };
}

/** What each party owes (receivable) or is owed (payable), split by age. Payments settle the oldest bills first. */
export async function ageing(q: Q, kind: 'Receivable' | 'Payable', asOf: string) {
  const rows = await q.query(
    `SELECT g.party_id, p.name, g.posting_date, g.debit, g.credit FROM gl_entries g JOIN account a ON a.id = g.account_id JOIN party p ON p.id = g.party_id
     WHERE a.sub_type = $1 AND g.posting_date <= $2 ORDER BY g.party_id, g.posting_date, g.id`, [kind, asOf]);
  const byParty = new Map<number, { name: string; open: { date: string; amt: number }[]; credit: number }>();
  for (const r of rows) {
    const e = byParty.get(r.party_id) ?? byParty.set(r.party_id, { name: r.name, open: [], credit: 0 }).get(r.party_id)!;
    // For receivables a debit is a bill; for payables a credit is.
    const bill = kind === 'Receivable' ? n(r.debit) - n(r.credit) : n(r.credit) - n(r.debit);
    if (bill > 0) e.open.push({ date: r.posting_date, amt: bill }); else e.credit += -bill;
  }
  const BUCKETS = ['0–30', '31–60', '61–90', '91–180', '180+'];
  const out = [...byParty].map(([id, e]) => {
    let pay = e.credit;
    const b = [0, 0, 0, 0, 0];
    for (const o of e.open) {
      const used = Math.min(pay, o.amt); pay -= used;
      const left = o.amt - used;
      if (left <= 0) continue;
      const d = daysBetween(o.date, asOf);
      b[d <= 30 ? 0 : d <= 60 ? 1 : d <= 90 ? 2 : d <= 180 ? 3 : 4] += left;
    }
    const total = round2(b.reduce((s, x) => s + x, 0) - pay);
    return { id, name: e.name, buckets: b.map(round2), advance: round2(pay), total };
  }).filter(r => Math.abs(r.total) >= 0.01).sort((a, b) => b.total - a.total);
  return { buckets: BUCKETS, rows: out, total: round2(out.reduce((s, r) => s + r.total, 0)) };
}

export async function projectPnl(q: Q, from: string, to: string) {
  const rows = await q.query(
    `SELECT pr.id, pr.no, pr.name, pr.project_value, pr.project_cost,
       COALESCE(SUM(g.credit - g.debit) FILTER (WHERE a.account_type = 'Income'), 0) AS income,
       COALESCE(SUM(g.debit - g.credit) FILTER (WHERE a.account_type = 'Expense'), 0) AS cost
     FROM project pr LEFT JOIN gl_entries g ON g.project_id = pr.id AND g.posting_date BETWEEN $1 AND $2 LEFT JOIN account a ON a.id = g.account_id
     GROUP BY pr.id ORDER BY pr.no DESC`, [from, to]);
  return rows.map(r => ({ ...r, income: round2(r.income), cost: round2(r.cost), profit: round2(n(r.income) - n(r.cost)), budget_left: round2(n(r.project_cost) - n(r.cost)) } as Row));
}

export async function budgetVsActual(q: Q, budgetId: number) {
  const b = await q.one(`SELECT * FROM budget WHERE id = $1`, [budgetId]);
  if (!b) return null;
  const fy = b.fiscal_year as string, start = +fy.slice(0, 4);
  const m = (await getSetting(q, 'company', COMPANY_DEFAULTS)).fiscal_year_start_month;
  const from = `${start}-${String(m).padStart(2, '0')}-01`, to = addDays(`${start + 1}-${String(m).padStart(2, '0')}-01`, -1);
  const lines = await q.query(
    `SELECT l.account, a.no, a.name, a.account_type, l.amount,
       (SELECT COALESCE(SUM(g.debit - g.credit), 0) FROM gl_entries g WHERE g.account_id = l.account AND g.posting_date BETWEEN $2 AND $3 ${b.project ? 'AND g.project_id = $4' : ''}) AS actual
     FROM budget_line l JOIN account a ON a.id = l.account WHERE l.parent_id = $1 ORDER BY a.no`, b.project ? [budgetId, from, to, b.project] : [budgetId, from, to]);
  return { budget: b, from, to, lines: lines.map(l => { const actual = round2(n(l.actual) * sign(l.account_type)); return { ...l, actual, left: round2(n(l.amount) - actual), pct: n(l.amount) ? round2(actual / n(l.amount) * 100) : 0 } as Row; }) };
}

/** VAT and AIT for the period, by account role. */
export async function taxSummary(q: Q, from: string, to: string) {
  const map = await getSetting<Record<string, number>>(q, 'accounts', {});
  const out: Row[] = [];
  for (const [role, label, credit] of [['vat_output', 'VAT collected on client bills (output)', true], ['vat_input', 'VAT paid on supplier bills (input)', false], ['ait_payable', 'Tax deducted at source from suppliers (to deposit)', true], ['ait_receivable', 'Tax deducted by clients (AIT credit)', false], ['salary_tax', 'Tax deducted from salaries', true]] as const) {
    const id = map[role];
    if (!id) continue;
    const r = await q.one(`SELECT COALESCE(SUM(debit),0) d, COALESCE(SUM(credit),0) c FROM gl_entries WHERE account_id = $1 AND posting_date BETWEEN $2 AND $3`, [id, from, to]);
    out.push({ role, label, account: id, debit: round2(r?.d), credit: round2(r?.c), net: round2(credit ? n(r?.c) - n(r?.d) : n(r?.d) - n(r?.c)) });
  }
  const vatOut = out.find(r => r.role === 'vat_output')?.net ?? 0, vatIn = out.find(r => r.role === 'vat_input')?.net ?? 0;
  return { rows: out, vatPayable: round2(vatOut - vatIn) };
}

/** Every cash or bank movement in a period, by the account on the other side: + received, − paid. */
const cashCounter = (q: Q, from: string, to: string) => q.query(
    `WITH cash AS (SELECT id FROM account WHERE sub_type IN ('Cash','Bank')),
     moves AS (SELECT voucher_doctype, voucher_id, SUM(debit - credit) AS amt FROM gl_entries WHERE account_id IN (SELECT id FROM cash) AND posting_date BETWEEN $1 AND $2 GROUP BY 1, 2 HAVING SUM(debit - credit) <> 0),
     other AS (SELECT g.voucher_doctype, g.voucher_id, a.account_type, a.sub_type, a.name, SUM(g.credit - g.debit) AS amt
       FROM gl_entries g JOIN account a ON a.id = g.account_id WHERE a.id NOT IN (SELECT id FROM cash) AND g.posting_date BETWEEN $1 AND $2 GROUP BY 1, 2, 3, 4, 5)
     -- A balanced voucher's non-cash side sums to its cash movement, so each counter account's (credit − debit) is its share of cash.
     SELECT o.account_type, o.sub_type, o.name, SUM(o.amt) AS amt
     FROM other o JOIN moves m USING (voucher_doctype, voucher_id) GROUP BY 1, 2, 3 HAVING SUM(o.amt) <> 0 ORDER BY 1, 3`, [from, to]);
const cashAt = async (q: Q, cmp: '<' | '<=', d: string) => round2((await q.one(`SELECT COALESCE(SUM(debit - credit),0) b FROM gl_entries WHERE account_id IN (SELECT id FROM account WHERE sub_type IN ('Cash','Bank')) AND posting_date ${cmp} $1`, [d]))?.b);

/** Receipts and payments account: cash and bank at the start, what came in and went out by head, and at the end. */
export async function receiptsPayments(q: Q, from: string, to: string) {
  const rows = await cashCounter(q, from, to);
  const receipts = rows.filter(r => n(r.amt) > 0).map(r => ({ name: r.name, amount: round2(r.amt) }));
  const payments = rows.filter(r => n(r.amt) < 0).map(r => ({ name: r.name, amount: round2(-r.amt) }));
  return { receipts, payments, opening: await cashAt(q, '<', from), closing: await cashAt(q, '<=', to),
    totalIn: round2(receipts.reduce((s, r) => s + r.amount, 0)), totalOut: round2(payments.reduce((s, r) => s + r.amount, 0)) };
}

/** Income and expense accounts month by month (up to 12 months). */
export async function monthlyPnl(q: Q, from: string, to: string) {
  const rows = await q.query(`SELECT g.account_id, to_char(g.posting_date, 'YYYY-MM') m, SUM(g.debit - g.credit) v FROM gl_entries g JOIN account a ON a.id = g.account_id
    WHERE a.account_type IN ('Income','Expense') AND g.voucher_doctype <> 'year_end' AND g.posting_date BETWEEN $1 AND $2 GROUP BY 1, 2`, [from, to]);
  const months = [...new Set(rows.map(r => r.m as string))].sort().slice(-12);
  const acc = (await accounts(q)).filter(a => !a.is_group && (a.account_type === 'Income' || a.account_type === 'Expense'));
  const by = new Map(rows.map(r => [`${r.account_id}:${r.m}`, n(r.v)]));
  const line = (a: Acc) => ({ ...a, ...Object.fromEntries(months.map(m => [m, round2((by.get(`${a.id}:${m}`) ?? 0) * sign(a.account_type))])), total: round2(months.reduce((s, m) => s + (by.get(`${a.id}:${m}`) ?? 0) * sign(a.account_type), 0)) });
  const pick = (t: string) => acc.filter(a => a.account_type === t).map(line).filter(l => l.total || months.some(m => (l as any)[m]));
  return { months, income: pick('Income'), expense: pick('Expense') };
}

/** Balances rolled up the chart of accounts (group schedules), as of a date. */
export async function groupSummary(q: Q, asOf: string) {
  const bal = await balancesBetween(q, null, asOf);
  const acc = await accounts(q), kids = new Map<number | null, Acc[]>();
  for (const a of acc) kids.set(a.parent, [...(kids.get(a.parent) ?? []), a]);
  const total = (a: Acc): number => a.is_group ? (kids.get(a.id) ?? []).reduce((s, k) => s + total(k), 0) : (bal.get(a.id) ?? 0) * sign(a.account_type);
  const out: (Acc & { depth: number; amount: number })[] = [];
  const walk = (parent: number | null, depth: number) => { for (const a of kids.get(parent) ?? []) { const t = round2(total(a)); if (t || a.is_group && depth === 0) out.push({ ...a, depth, amount: t }); if (a.is_group && t) walk(a.id, depth + 1); } };
  walk(null, 0);
  return out;
}

/** Direct-method cash flow: every cash or bank movement, grouped by what was on the other side. */
export async function cashFlow(q: Q, from: string, to: string) {
  const rows = await cashCounter(q, from, to);
  // Equity and borrowings are financing; fixed assets are investing; everything else is operating.
  const section = (t: string, s: string, name: string) => (t === 'Equity' || (t === 'Liability' && /loan|borrow/i.test(name)) ? 'Financing' : t === 'Asset' && s === 'Other' && /fixed|equipment|vehicle|furniture|computer|machinery/i.test(name) ? 'Investing' : 'Operating');
  const groups: Record<string, { name: string; amount: number }[]> = { Operating: [], Investing: [], Financing: [] };
  for (const r of rows) groups[section(r.account_type, r.sub_type ?? '', r.name)].push({ name: r.name, amount: round2(r.amt) });
  const opening = await q.one(`SELECT COALESCE(SUM(debit - credit),0) b FROM gl_entries WHERE account_id IN (SELECT id FROM account WHERE sub_type IN ('Cash','Bank')) AND posting_date < $1`, [from]);
  const closing = await q.one(`SELECT COALESCE(SUM(debit - credit),0) b FROM gl_entries WHERE account_id IN (SELECT id FROM account WHERE sub_type IN ('Cash','Bank')) AND posting_date <= $1`, [to]);
  const totals = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, round2(v.reduce((s, x) => s + x.amount, 0))]));
  return { groups, totals, opening: round2(opening?.b), closing: round2(closing?.b) };
}

/** Cash, bank, receivable and payable balances for the dashboard. */
export async function positions(q: Q) {
  const r = await q.query(`SELECT a.sub_type, SUM(g.debit - g.credit) AS bal FROM gl_entries g JOIN account a ON a.id = g.account_id WHERE a.sub_type IN ('Cash','Bank','Receivable','Payable','Stock') GROUP BY a.sub_type`);
  const m = Object.fromEntries(r.map(x => [x.sub_type, n(x.bal)]));
  return { cash: round2(m.Cash ?? 0), bank: round2(m.Bank ?? 0), receivable: round2(m.Receivable ?? 0), payable: round2(-(m.Payable ?? 0)), stock: round2(m.Stock ?? 0) };
}
