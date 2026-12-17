// Accounts: vouchers (payment, receipt, contra, journal), staff advances and expense claims, cheques, budgets, LCs.
import { UserError, type Doctype } from './types';
import type { Row } from '@/db';
import { data, text, currency, percent, float, date, select, link, account, cashBank, employee, project, supplier, pdate, remarks, PAY_MODES } from './fields';
import { acct, postGl } from '@/lib/ledger';
import { D, Decimal, m2 } from '@/lib/util';

const VOUCHER_PREFIX: Record<string, string> = { Payment: 'PV', Receipt: 'RV', Contra: 'CV', Journal: 'JV' };

export const voucher: Doctype = {
  key: 'voucher', table: 'voucher', label: 'Voucher', plural: 'Vouchers', module: 'accounts', prefixFor: d => VOUCHER_PREFIX[d.voucher_type] ?? 'JV', titleField: 'narration',
  approval: true, amountField: 'total_debit', projectField: 'project',
  fields: [
    select('voucher_type', 'Type', ['Payment', 'Receipt', 'Contra', 'Journal'], { required: true, inList: true, filter: true, default: 'Journal', help: 'Contra moves money between cash and bank, or between banks (fund transfer).' }),
    pdate(),
    project({ help: 'Default project for the lines.' }),
    data('narration', 'Narration', { required: true, wide: true, inList: true }),
    data('reference', 'Cheque / reference no.'),
    currency('total_debit', 'Total debit', { sum: 'lines.debit', readOnly: true, inList: true }),
    currency('total_credit', 'Total credit', { sum: 'lines.credit', readOnly: true }),
  ],
  children: [{ name: 'lines', label: 'Lines', table: 'voucher_line', fields: [
    account('account', 'Account', { required: true }),
    link('party', 'Party', 'party'),
    link('employee', 'Employee', 'employee'),
    project(),
    currency('debit', 'Debit'),
    currency('credit', 'Credit'),
    data('remark', 'Line note'),
  ] }],
  async validate({ q }, d) {
    const lines = d.lines as Row[];
    if (lines.length < 2) throw new UserError('A voucher needs at least two lines.');
    if (!D(d.total_debit).eq(D(d.total_credit))) throw new UserError(`Debits (${m2(d.total_debit)}) and credits (${m2(d.total_credit)}) must be equal.`);
    if (D(d.total_debit).eq(0)) throw new UserError('The voucher has no amount.');
    for (const l of lines) if (D(l.debit).gt(0) && D(l.credit).gt(0)) throw new UserError('Each line is either a debit or a credit, not both.');
    if (d.voucher_type !== 'Journal') {
      const kinds = await q.query(`SELECT id, sub_type FROM account WHERE id = ANY($1)`, [lines.map(l => l.account)]);
      const cash = new Set(kinds.filter(k => ['Cash', 'Bank'].includes(k.sub_type)).map(k => k.id));
      if (!lines.some(l => cash.has(l.account))) throw new UserError(`A ${d.voucher_type.toLowerCase()} voucher must use a cash or bank account.`);
      if (d.voucher_type === 'Contra' && !lines.every(l => cash.has(l.account))) throw new UserError('A contra voucher only moves money between cash and bank accounts.');
    }
  },
  async onApproved({ q }, d) {
    const lines = await q.query(`SELECT * FROM voucher_line WHERE parent_id = $1 ORDER BY idx`, [d.id]);
    await postGl(q, { doctype: 'voucher', id: d.id, no: d.no, date: d.date }, lines.map(l => ({
      account: l.account, debit: l.debit, credit: l.credit, party: l.party, employee: l.employee, project: l.project ?? d.project, remarks: l.remark ?? d.narration,
    })));
  },
};

export const staffAdvance: Doctype = {
  key: 'staff_advance', table: 'staff_advance', label: 'Staff advance', plural: 'Staff advances', module: 'accounts', prefix: 'ADV', titleField: 'purpose',
  approval: true, amountField: 'amount', projectField: 'project', statuses: ['Draft', 'In approval', 'Approved', 'Settled', 'Rejected', 'Cancelled'],
  fields: [
    employee({ required: true, inList: true }),
    project({ inList: true }),
    pdate(),
    data('purpose', 'Purpose', { required: true, wide: true }),
    currency('amount', 'Amount', { required: true, inList: true }),
    select('mode', 'Paid by', PAY_MODES.slice(0, 2), { default: 'Cash' }),
    cashBank({ required: true }),
    currency('settled', 'Settled by expense claims', { readOnly: true, inList: true }),
  ],
  async onApproved({ q }, d) {
    await postGl(q, { doctype: 'staff_advance', id: d.id, no: d.no, date: d.date }, [
      { account: await acct(q, 'staff_advance'), debit: d.amount, employee: d.employee, project: d.project, remarks: d.purpose },
      { account: d.account, credit: d.amount, project: d.project },
    ]);
  },
};

export const expenseClaim: Doctype = {
  key: 'expense_claim', table: 'expense_claim', label: 'Expense claim', plural: 'Expense claims', module: 'accounts', prefix: 'EXP', titleField: 'purpose',
  approval: true, amountField: 'total', projectField: 'project',
  fields: [
    employee({ required: true, inList: true }),
    project({ inList: true }),
    link('advance', 'Against advance', 'staff_advance', { linkFilter: `status = 'Approved'` }),
    pdate(),
    data('purpose', 'Purpose', { required: true, wide: true }),
    currency('total', 'Total', { sum: 'lines.amount', readOnly: true, inList: true }),
  ],
  children: [{ name: 'lines', label: 'Expenses', table: 'expense_claim_line', fields: [
    date('date', 'Date', { required: true, default: 'today' }),
    account('account', 'Expense head', { required: true, linkFilter: `NOT is_group AND account_type = 'Expense'` }),
    data('description', 'Description', { required: true }),
    currency('amount', 'Amount', { required: true }),
  ] }],
  async onApproved({ q }, d) {
    const lines = await q.query(`SELECT * FROM expense_claim_line WHERE parent_id = $1`, [d.id]);
    let fromAdvance = D(0);
    if (d.advance) {
      const a = await q.one(`SELECT amount, settled FROM staff_advance WHERE id = $1`, [d.advance]);
      fromAdvance = Decimal.min(D(d.total), D(a?.amount).minus(D(a?.settled)));
      await q.query(`UPDATE staff_advance SET settled = COALESCE(settled,0) + $1, status = CASE WHEN COALESCE(settled,0) + $1 >= amount THEN 'Settled' ELSE status END WHERE id = $2`, [m2(fromAdvance), d.advance]);
    }
    // Spent from the advance reduces it; anything above the advance is owed to the employee.
    await postGl(q, { doctype: 'expense_claim', id: d.id, no: d.no, date: d.date }, [
      ...lines.map(l => ({ account: l.account, debit: l.amount, project: d.project, remarks: l.description })),
      { account: await acct(q, 'staff_advance'), credit: fromAdvance, employee: d.employee, project: d.project },
      { account: await acct(q, 'employee_payable'), credit: D(d.total).minus(fromAdvance), employee: d.employee, project: d.project },
    ]);
  },
};

export const cheque: Doctype = {
  key: 'cheque', table: 'cheque', label: 'Cheque', plural: 'Cheque register', module: 'accounts', titleField: 'cheque_no',
  defaultStatus: 'Pending', statuses: ['Pending', 'Cleared', 'Bounced', 'Cancelled'], editableStatuses: ['Pending'], order: 't.cheque_date DESC, t.id DESC',
  fields: [
    select('direction', 'Direction', ['Issued', 'Received'], { required: true, inList: true, filter: true }),
    data('cheque_no', 'Cheque no.', { required: true, inList: true }),
    link('party', 'Party', 'party', { inList: true }),
    cashBank({ required: true, label: 'Bank account' }),
    date('cheque_date', 'Cheque date', { required: true, inList: true }),
    currency('amount', 'Amount', { required: true, inList: true }),
    data('ref', 'From voucher', { inList: true }),
    date('cleared_on', 'Cleared / bounced on', { readOnly: true }),
  ],
  actions: [
    { key: 'clear', label: 'Mark cleared', primary: true, input: { label: 'Cleared on', type: 'date', required: true }, show: d => d.status === 'Pending',
      async run({ q }, d, on) { await q.query(`UPDATE cheque SET status = 'Cleared', cleared_on = $1, locked = true WHERE id = $2`, [on, d.id]); } },
    { key: 'bounce', label: 'Mark bounced', danger: true, input: { label: 'Bounced on', type: 'date', required: true }, show: d => d.status === 'Pending',
      async run({ q }, d, on) { await q.query(`UPDATE cheque SET status = 'Bounced', cleared_on = $1, locked = true WHERE id = $2`, [on, d.id]); } },
  ],
};

export const budget: Doctype = {
  key: 'budget', table: 'budget', label: 'Budget', plural: 'Budgets', module: 'accounts', prefix: 'BG', titleField: 'fiscal_year',
  approval: true, projectField: 'project',
  fields: [
    data('fiscal_year', 'Financial year', { required: true, inList: true, help: 'For example 2026-27 (July to June).' }),
    project({ inList: true, help: 'Leave empty for the head-office budget.' }),
    currency('total', 'Total', { sum: 'lines.amount', readOnly: true, inList: true }),
  ],
  children: [{ name: 'lines', label: 'By account', table: 'budget_line', fields: [account('account', 'Account', { required: true }), currency('amount', 'Budget', { required: true })] }],
};

export const lc: Doctype = {
  key: 'lc', table: 'lc', label: 'Letter of credit', plural: 'Letters of credit', module: 'accounts', prefix: 'LC', titleField: 'lc_number',
  approval: true, amountField: 'amount_bdt', statuses: ['Draft', 'In approval', 'Approved', 'Settled', 'Rejected'],
  fields: [
    data('lc_number', 'LC number', { required: true, inList: true }),
    supplier({ required: true, inList: true, label: 'Beneficiary (supplier)' }),
    cashBank({ required: true, label: 'Opening bank' }),
    project(),
    pdate({ label: 'Opening date' }),
    date('expiry_date', 'Expiry date'),
    data('currency', 'Currency', { default: 'USD' }),
    currency('amount_fc', 'Amount (foreign currency)', { required: true }),
    float('exchange_rate', 'Exchange rate', { required: true }),
    currency('amount_bdt', 'Amount (BDT)', { calc: 'amount_fc * exchange_rate', readOnly: true, inList: true }),
    percent('margin_pct', 'Margin %'),
    currency('margin', 'Margin paid at opening', { calc: 'amount_bdt * margin_pct / 100', readOnly: true }),
    text('goods', 'Goods', { wide: true }),
  ],
  children: [{ name: 'costs', label: 'LC costs (bank charges, insurance, duty, C&F)', table: 'lc_cost', fields: [
    date('date', 'Date', { required: true, default: 'today' }), data('description', 'Description', { required: true }), currency('amount', 'Amount (BDT)', { required: true }),
  ] }],
  async onApproved({ q }, d) {
    await postGl(q, { doctype: 'lc', id: d.id, no: d.no, date: d.date }, [
      { account: await acct(q, 'lc_margin'), debit: d.margin, party: d.supplier, remarks: `LC ${d.lc_number} margin` },
      { account: d.account, credit: d.margin },
    ]);
  },
  actions: [{ key: 'settle', label: 'Settle: pay the supplier through the LC', primary: true, show: x => x.status === 'Approved',
    async run({ q }, d) {
      const costs = await q.one(`SELECT COALESCE(SUM(amount),0) AS v FROM lc_cost WHERE parent_id = $1`, [d.id]);
      const total = D(d.amount_bdt).plus(D(costs?.v));
      // The LC pays the supplier's bill (booked through PO → goods received → supplier bill);
      // LC costs go to project cost. The margin paid at opening is released and the bank pays the rest.
      await postGl(q, { doctype: 'lc', id: d.id, no: d.no }, [
        { account: await acct(q, 'payable'), debit: d.amount_bdt, party: d.supplier, project: d.project, remarks: `LC ${d.lc_number}` },
        { account: await acct(q, 'project_material'), debit: costs?.v, project: d.project, remarks: `LC ${d.lc_number} costs` },
        { account: await acct(q, 'lc_margin'), credit: d.margin, party: d.supplier },
        { account: d.account, credit: total.minus(D(d.margin)) },
      ]);
      await q.query(`UPDATE lc SET status = 'Settled', locked = true WHERE id = $1`, [d.id]);
    } }],
};

/** A fixed asset: bought (from cash/bank, or already in the books), then written down by the reducing-balance
 *  method at its yearly rate (Bangladesh tax practice), day by day up to each depreciation run. */
export const fixedAsset: Doctype = {
  key: 'fixed_asset', table: 'fixed_asset', label: 'Fixed asset', plural: 'Fixed assets', module: 'accounts', prefix: 'FA', titleField: 'name',
  approval: true, amountField: 'cost', statuses: ['Draft', 'In approval', 'Approved', 'Disposed', 'Rejected', 'Cancelled'],
  fields: [
    data('name', 'Asset', { required: true, inList: true, wide: true }),
    account('asset_account', 'Group', { required: true, inList: true, linkFilter: `NOT is_group AND code LIKE '15%' AND code <> '1590'` }),
    date('purchase_date', 'Bought on', { required: true, default: 'today', inList: true }),
    currency('cost', 'Cost', { required: true, inList: true }),
    percent('rate_pct', 'Depreciation a year (%)', { required: true, help: 'Reducing balance. Usual rates: furniture 10, computers 30, vehicles 20, machinery 20.' }),
    account('paid_from', 'Paid from', { linkFilter: `NOT is_group AND sub_type IN ('Cash','Bank')`, help: 'Leave empty if the purchase is already in the books (e.g. through a supplier bill).' }),
    data('location', 'Kept at'),
    currency('depreciation', 'Depreciation to date', { readOnly: true, inList: true }),
    date('depreciated_to', 'Depreciated up to', { readOnly: true }),
    remarks(),
  ],
  validate(_c, d) { if (Number(d.cost) <= 0) throw new UserError('The cost must be above 0.'); },
  async onApproved({ q }, d) {
    if (d.paid_from) await postGl(q, { doctype: 'fixed_asset', id: d.id, no: d.no, date: d.purchase_date }, [
      { account: d.asset_account, debit: d.cost, remarks: d.name }, { account: d.paid_from, credit: d.cost, remarks: d.name }]);
  },
  actions: [{ key: 'depreciate', label: 'Depreciate up to…', primary: true, input: { label: 'Up to (usually the year end)', type: 'date', required: true }, show: d => d.status === 'Approved',
    async run(ctx, d, upTo) { await depreciate(ctx.q, d, upTo!); } }],
};

export async function depreciate(q: import('@/db').Q, d: Row, upTo: string) {
  const from = String(d.depreciated_to ?? d.purchase_date).slice(0, 10);
  const days = Math.round((Date.parse(upTo) - Date.parse(from)) / 86_400_000);
  if (days <= 0) throw new UserError(`Already depreciated up to ${from}.`);
  const amount = m2(D(d.cost).minus(D(d.depreciation)).mul(D(d.rate_pct).div(100)).mul(days).div(365));
  await postGl(q, { doctype: 'fixed_asset', id: d.id, no: d.no, date: upTo }, [
    { account: await acct(q, 'depreciation'), debit: amount, remarks: `${d.name}: ${days} days at ${Number(d.rate_pct)}%` },
    { account: await acct(q, 'accum_depreciation'), credit: amount, remarks: d.name }]);
  await q.query(`UPDATE fixed_asset SET depreciation = COALESCE(depreciation,0) + $1, depreciated_to = $2 WHERE id = $3`, [amount, upTo, d.id]);
  return amount;
}
