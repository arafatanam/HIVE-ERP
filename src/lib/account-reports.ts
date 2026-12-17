// Every accounting report as one table shape, so the page and the Excel download share the same code.
import type { Q, Row } from '@/db';
import { trialBalance, profitAndLoss, balanceSheet, ledger, ageing, projectPnl, budgetVsActual, taxSummary, cashFlow, fiscalYear, receiptsPayments, monthlyPnl, groupSummary } from './reports';
import { fmtDate, today, monthName } from './util';

export interface RCol { key: string; label: string; money?: boolean; num?: boolean; link?: string }
export interface RRow extends Row { _head?: boolean; _total?: boolean; _href?: string }
export interface Report { title: string; sub?: string; cols: RCol[]; rows: RRow[]; filters: ('dates' | 'asOf' | 'account' | 'party' | 'kind' | 'budget' | 'project')[]; note?: string }

export const REPORTS: { key: string; label: string; group: string }[] = [
  { key: 'trial-balance', label: 'Trial balance', group: 'Financial statements' },
  { key: 'profit-loss', label: 'Profit and loss', group: 'Financial statements' },
  { key: 'balance-sheet', label: 'Balance sheet', group: 'Financial statements' },
  { key: 'cash-flow', label: 'Cash flow', group: 'Financial statements' },
  { key: 'receipts-payments', label: 'Receipts and payments', group: 'Financial statements' },
  { key: 'monthly-pnl', label: 'Profit and loss by month', group: 'Financial statements' },
  { key: 'group-summary', label: 'Group summary (schedules)', group: 'Financial statements' },
  { key: 'fixed-assets', label: 'Fixed asset register', group: 'Ledgers and books' },
  { key: 'general-ledger', label: 'General ledger', group: 'Ledgers and books' },
  { key: 'party-ledger', label: 'Client / supplier ledger', group: 'Ledgers and books' },
  { key: 'day-book', label: 'Day book', group: 'Ledgers and books' },
  { key: 'cash-book', label: 'Cash book', group: 'Ledgers and books' },
  { key: 'bank-book', label: 'Bank book', group: 'Ledgers and books' },
  { key: 'ageing', label: 'Receivable / payable ageing', group: 'Parties' },
  { key: 'project-pnl', label: 'Project profit and loss', group: 'Projects and budgets' },
  { key: 'budget', label: 'Budget vs actual', group: 'Projects and budgets' },
  { key: 'tax', label: 'VAT and tax summary', group: 'Tax' },
];

const M = (key: string, label: string): RCol => ({ key, label, money: true });
const vlink = (r: Row) => `/d/${r.voucher_doctype}/${r.voucher_id}`;

export async function buildReport(q: Q, key: string, sp: Record<string, string | undefined>): Promise<Report | null> {
  const fy = await fiscalYear(q);
  const from = sp.from || fy.from, to = sp.to || today(), asOf = sp.asOf || today();
  const period = `${fmtDate(from)} to ${fmtDate(to)}`;
  switch (key) {
    case 'trial-balance': {
      const t = await trialBalance(q, from, to);
      return { title: 'Trial balance', sub: period, filters: ['dates'],
        cols: [{ key: 'no', label: 'Code' }, { key: 'name', label: 'Account' }, M('opening', 'Opening'), M('debit', 'Debit'), M('credit', 'Credit'), M('dr', 'Closing debit'), M('cr', 'Closing credit')],
        rows: [...t.rows.map(a => ({ ...a, dr: a.closing > 0 ? a.closing : 0, cr: a.closing < 0 ? -a.closing : 0, _href: `/accounts/reports/general-ledger?account=${a.id}&from=${from}&to=${to}` })),
          { name: 'Total', debit: t.totals.debit, credit: t.totals.credit, dr: t.totals.closingDebit, cr: t.totals.closingCredit, _total: true }],
        note: Math.abs(t.totals.closingDebit - t.totals.closingCredit) < 0.01 ? 'Debits equal credits.' : 'Debits and credits differ: check opening balances.' };
    }
    case 'profit-loss': {
      const p = await profitAndLoss(q, from, to, sp.project ? Number(sp.project) : undefined);
      return { title: 'Profit and loss', sub: period, filters: ['dates', 'project'], cols: [{ key: 'no', label: 'Code' }, { key: 'name', label: 'Account' }, M('amount', 'Amount')],
        rows: [{ name: 'Income', _head: true }, ...p.income, { name: 'Total income', amount: p.totalIncome, _total: true },
          { name: 'Expenses', _head: true }, ...p.expense, { name: 'Total expenses', amount: p.totalExpense, _total: true },
          { name: 'Gross profit (income less cost of sales)', amount: p.grossProfit, _total: true }, { name: p.net >= 0 ? 'Net profit' : 'Net loss', amount: p.net, _total: true }] };
    }
    case 'balance-sheet': {
      const b = await balanceSheet(q, asOf);
      return { title: 'Balance sheet', sub: `As of ${fmtDate(asOf)}`, filters: ['asOf'], cols: [{ key: 'no', label: 'Code' }, { key: 'name', label: 'Account' }, M('amount', 'Amount')],
        rows: [{ name: 'Assets', _head: true }, ...b.assets, { name: 'Total assets', amount: b.totalAssets, _total: true },
          { name: 'Liabilities', _head: true }, ...b.liabilities, { name: 'Total liabilities', amount: b.totalLiabilities, _total: true },
          { name: 'Equity', _head: true }, ...b.equity, { name: 'Profit not yet closed to retained earnings', amount: b.profit }, { name: 'Total equity', amount: b.totalEquity, _total: true },
          { name: 'Liabilities and equity', amount: b.totalLiabilities + b.totalEquity, _total: true }],
        note: b.balanced ? 'Assets equal liabilities plus equity.' : 'The balance sheet does not balance: check the opening balances.' };
    }
    case 'cash-flow': {
      const c = await cashFlow(q, from, to);
      const rows: RRow[] = [{ name: 'Cash and bank at the start', amount: c.opening, _total: true }];
      for (const g of ['Operating', 'Investing', 'Financing'] as const) {
        rows.push({ name: `${g} activities`, _head: true }, ...c.groups[g].map(x => ({ name: x.name, amount: x.amount })), { name: `Net cash from ${g.toLowerCase()} activities`, amount: c.totals[g], _total: true });
      }
      rows.push({ name: 'Cash and bank at the end', amount: c.closing, _total: true });
      return { title: 'Cash flow (direct method)', sub: period, filters: ['dates'], cols: [{ key: 'name', label: '' }, M('amount', 'Amount')], rows };
    }
    case 'receipts-payments': {
      const r = await receiptsPayments(q, from, to);
      return { title: 'Receipts and payments', sub: period, filters: ['dates'], cols: [{ key: 'name', label: '' }, M('amount', 'Amount')],
        rows: [{ name: 'Opening cash and bank', amount: r.opening, _total: true }, { name: 'Receipts', _head: true }, ...r.receipts, { name: 'Total receipts', amount: r.totalIn, _total: true },
          { name: 'Payments', _head: true }, ...r.payments, { name: 'Total payments', amount: r.totalOut, _total: true }, { name: 'Closing cash and bank', amount: r.closing, _total: true }] };
    }
    case 'monthly-pnl': {
      const p = await monthlyPnl(q, from, to);
      const tot = (l: Row[], name: string) => ({ name, ...Object.fromEntries([...p.months, 'total'].map(m => [m, l.reduce((s, x) => s + (Number(x[m]) || 0), 0)])), _total: true });
      const ti = tot(p.income, 'Total income'), te = tot(p.expense, 'Total expenses');
      return { title: 'Profit and loss by month', sub: period, filters: ['dates'],
        cols: [{ key: 'name', label: 'Account' }, ...p.months.map(m => M(m, monthName(m))), M('total', 'Total')],
        rows: [{ name: 'Income', _head: true }, ...p.income, ti, { name: 'Expenses', _head: true }, ...p.expense, te,
          { name: 'Net profit', ...Object.fromEntries([...p.months, 'total'].map(m => [m, (Number((ti as Row)[m]) || 0) - (Number((te as Row)[m]) || 0)])), _total: true }] };
    }
    case 'group-summary': {
      const g = await groupSummary(q, asOf);
      return { title: 'Group summary (schedules)', sub: `As of ${fmtDate(asOf)}`, filters: ['asOf'], cols: [{ key: 'no', label: 'Code' }, { key: 'name', label: 'Account / group' }, M('amount', 'Balance')],
        rows: g.map(a => ({ no: a.no, name: `${'\u2003'.repeat(a.depth)}${a.name}`, amount: a.amount, _total: a.is_group, _href: a.is_group ? undefined : `/accounts/reports/general-ledger?account=${a.id}&to=${asOf}` })) };
    }
    case 'fixed-assets': {
      const rows = await q.query(`SELECT f.*, a.name AS acc FROM fixed_asset f LEFT JOIN account a ON a.id = f.asset_account WHERE f.status <> 'Draft' AND f.purchase_date <= $1 ORDER BY f.purchase_date, f.id`, [asOf]);
      const s = (k: string) => rows.reduce((t, r) => t + Number(r[k] || 0), 0);
      return { title: 'Fixed asset register', sub: `As of ${fmtDate(asOf)}`, filters: ['asOf'],
        cols: [{ key: 'no', label: 'Asset no.', link: '_href' }, { key: 'name', label: 'Asset' }, { key: 'acc', label: 'Group' }, { key: 'date', label: 'Bought' }, { key: 'rate', label: 'Rate %', num: true }, M('cost', 'Cost'), M('depreciation', 'Depreciation to date'), M('book', 'Written-down value'), { key: 'status', label: 'Status' }],
        rows: [...rows.map(r => ({ ...r, date: fmtDate(r.purchase_date), rate: Number(r.rate_pct), book: Number(r.cost) - Number(r.depreciation || 0), _href: `/d/fixed_asset/${r.id}` })),
          { name: 'Total', cost: s('cost'), depreciation: s('depreciation'), book: s('cost') - s('depreciation'), _total: true }] };
    }
    case 'general-ledger': case 'cash-book': case 'bank-book': case 'party-ledger': {
      let where = '1=1', params: unknown[] = [], title = 'Day book';
      if (key === 'general-ledger') {
        if (!sp.account) return { title: 'General ledger', sub: 'Choose an account.', filters: ['dates', 'account'], cols: [], rows: [] };
        const a = await q.one(`SELECT no, name FROM account WHERE id = $1`, [Number(sp.account)]);
        where = 'account_id = $1'; params = [Number(sp.account)]; title = `General ledger: ${a?.no} ${a?.name}`;
      } else if (key === 'party-ledger') {
        if (!sp.party) return { title: 'Client / supplier ledger', sub: 'Choose a client or supplier.', filters: ['dates', 'party'], cols: [], rows: [] };
        const p = await q.one(`SELECT name FROM party WHERE id = $1`, [Number(sp.party)]);
        where = `party_id = $1 AND account_id IN (SELECT id FROM account WHERE sub_type IN ('Receivable','Payable'))`; params = [Number(sp.party)]; title = `Ledger: ${p?.name}`;
      } else {
        const kind = key === 'cash-book' ? 'Cash' : 'Bank';
        where = sp.account ? 'account_id = $1' : `account_id IN (SELECT id FROM account WHERE sub_type = '${kind}')`;
        params = sp.account ? [Number(sp.account)] : []; title = `${kind} book`;
      }
      const l = await ledger(q, from, to, where, params);
      return { title, sub: period, filters: key === 'party-ledger' ? ['dates', 'party'] : ['dates', 'account'],
        cols: [{ key: 'date', label: 'Date' }, { key: 'voucher_no', label: 'Document', link: '_href' }, ...(key !== 'general-ledger' ? [{ key: 'acc_name', label: 'Account' }] : []), { key: 'party_name', label: 'Party' }, { key: 'project_name', label: 'Project' }, { key: 'remarks', label: 'Narration' }, M('debit', 'Debit'), M('credit', 'Credit'), M('balance', 'Balance')],
        rows: [{ remarks: 'Opening balance', balance: l.opening, _total: true }, ...l.lines.map(r => ({ ...r, date: fmtDate(r.posting_date), _href: vlink(r) })), { remarks: 'Closing balance', debit: l.debit, credit: l.credit, balance: l.closing, _total: true }] };
    }
    case 'day-book': {
      const rows = await q.query(`SELECT g.*, a.no AS acc_no, a.name AS acc_name, p.name AS party_name FROM gl_entries g JOIN account a ON a.id = g.account_id LEFT JOIN party p ON p.id = g.party_id WHERE posting_date BETWEEN $1 AND $2 ORDER BY posting_date, voucher_doctype, voucher_id, g.id LIMIT 5000`, [from, to]);
      return { title: 'Day book', sub: period, filters: ['dates'],
        cols: [{ key: 'date', label: 'Date' }, { key: 'voucher_no', label: 'Document', link: '_href' }, { key: 'acc_name', label: 'Account' }, { key: 'party_name', label: 'Party' }, { key: 'remarks', label: 'Narration' }, M('debit', 'Debit'), M('credit', 'Credit')],
        rows: [...rows.map(r => ({ ...r, date: fmtDate(r.posting_date), _href: vlink(r) })), { remarks: 'Total', debit: rows.reduce((a, r) => a + Number(r.debit), 0), credit: rows.reduce((a, r) => a + Number(r.credit), 0), _total: true }] };
    }
    case 'ageing': {
      const kind = sp.kind === 'Payable' ? 'Payable' : 'Receivable';
      const a = await ageing(q, kind, asOf);
      return { title: kind === 'Receivable' ? 'What clients owe us' : 'What we owe suppliers', sub: `As of ${fmtDate(asOf)}, by age in days`, filters: ['asOf', 'kind'],
        cols: [{ key: 'name', label: kind === 'Receivable' ? 'Client' : 'Supplier', link: '_href' }, ...a.buckets.map((b, i) => M(`b${i}`, b)), M('advance', 'Advance / unapplied'), M('total', 'Total')],
        rows: [...a.rows.map(r => ({ ...r, ...Object.fromEntries(r.buckets.map((v, i) => [`b${i}`, v])), _href: `/accounts/reports/party-ledger?party=${r.id}` })),
          { name: 'Total', total: a.total, ...Object.fromEntries(a.buckets.map((_, i) => [`b${i}`, a.rows.reduce((s, r) => s + r.buckets[i], 0)])), _total: true }] };
    }
    case 'project-pnl': {
      const rows = await projectPnl(q, from, to);
      return { title: 'Project profit and loss', sub: period, filters: ['dates'],
        cols: [{ key: 'no', label: 'Code' }, { key: 'name', label: 'Project', link: '_href' }, M('project_value', 'Contract value'), M('project_cost', 'Cost budget'), M('income', 'Billed (income)'), M('cost', 'Cost booked'), M('profit', 'Profit'), M('budget_left', 'Budget left')],
        rows: rows.map(r => ({ ...r, _href: `/accounts/reports/profit-loss?project=${r.id}&from=${from}&to=${to}` })) };
    }
    case 'budget': {
      const budgets = await q.query(`SELECT b.id, b.no, b.fiscal_year, p.name AS project FROM budget b LEFT JOIN project p ON p.id = b.project WHERE b.status = 'Approved' ORDER BY b.id DESC`);
      const id = sp.budget ? Number(sp.budget) : budgets[0]?.id;
      const r = id ? await budgetVsActual(q, id) : null;
      if (!r) return { title: 'Budget vs actual', sub: 'No approved budget yet.', filters: ['budget'], cols: [], rows: [] };
      return { title: `Budget vs actual · ${r.budget.fiscal_year}`, sub: `${fmtDate(r.from)} to ${fmtDate(r.to)}`, filters: ['budget'],
        cols: [{ key: 'no', label: 'Code' }, { key: 'name', label: 'Account' }, M('amount', 'Budget'), M('actual', 'Actual'), M('left', 'Left'), { key: 'pct', label: 'Used %', num: true }],
        rows: [...r.lines, { name: 'Total', amount: r.lines.reduce((a, l) => a + Number(l.amount), 0), actual: r.lines.reduce((a, l) => a + l.actual, 0), left: r.lines.reduce((a, l) => a + l.left, 0), _total: true }] };
    }
    case 'tax': {
      const t = await taxSummary(q, from, to);
      return { title: 'VAT and tax summary', sub: period, filters: ['dates'],
        cols: [{ key: 'label', label: 'Item', link: '_href' }, M('debit', 'Debit'), M('credit', 'Credit'), M('net', 'Net')],
        rows: [...t.rows.map(r => ({ ...r, _href: `/accounts/reports/general-ledger?account=${r.account}&from=${from}&to=${to}` })), { label: 'VAT payable for the period (output less input)', net: t.vatPayable, _total: true }] };
    }
  }
  return null;
}

export async function reportFilters(q: Q) {
  return {
    accounts: await q.query(`SELECT id, no, name, sub_type FROM account WHERE NOT is_group ORDER BY no`),
    parties: await q.query(`SELECT id, name FROM party ORDER BY name`),
    projects: await q.query(`SELECT id, name FROM project ORDER BY name`),
    budgets: await q.query(`SELECT b.id, b.no, b.fiscal_year, p.name AS project FROM budget b LEFT JOIN project p ON p.id = b.project WHERE b.status = 'Approved' ORDER BY b.id DESC`),
  };
}
