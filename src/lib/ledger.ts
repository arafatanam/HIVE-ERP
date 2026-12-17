// Posting to the general ledger and the stock ledger. Every module posts through here.
import type { Q } from '@/db';
import { D, Decimal, m2, today } from './util';
import { UserError } from '@/doctypes/types';
import { getSetting } from './core';

/* ---------------- Default accounts ---------------- */
export const ACCOUNT_ROLES = {
  cash: 'Cash in hand',
  bank: 'Default bank account',
  receivable: 'Accounts receivable (clients)',
  payable: 'Accounts payable (suppliers)',
  inventory: 'Inventory (stock in hand)',
  srnb: 'Stock received but not billed',
  revenue: 'Project revenue',
  vat_output: 'VAT payable (output)',
  vat_input: 'VAT receivable (input)',
  ait_payable: 'AIT / tax deducted payable',
  ait_receivable: 'AIT deducted by clients (receivable)',
  project_material: 'Project material cost',
  salary_expense: 'Salaries and allowances',
  salary_payable: 'Salary payable',
  salary_tax: 'Tax on salary payable',
  staff_advance: 'Staff advances',
  staff_loan: 'Staff loans',
  stock_adjustment: 'Stock adjustment',
  lc_margin: 'LC margin',
  retained_earnings: 'Retained earnings',
  employee_payable: 'Payable to employees',
  conveyance: 'Travel and conveyance',
  accum_depreciation: 'Accumulated depreciation',
  depreciation: 'Depreciation expense',
} as const;
export type AccountRole = keyof typeof ACCOUNT_ROLES;

export async function acct(q: Q, role: AccountRole): Promise<number> {
  const map = await getSetting<Record<string, number>>(q, 'accounts', {});
  const id = map[role];
  if (!id) throw new UserError(`No account is set for "${ACCOUNT_ROLES[role]}". Set it in Settings → Default accounts.`);
  return id;
}

export interface GlLine {
  account: number;
  debit?: unknown;
  credit?: unknown;
  party?: number | null;
  project?: number | null;
  employee?: number | null;
  remarks?: string | null;
}
export interface Voucher { doctype: string; id: number; no: string | null; date?: string; external?: boolean }

/** Post a balanced set of lines. Zero lines are dropped; the whole voucher must balance to the paisa. */
export async function postGl(q: Q, v: Voucher, lines: GlLine[]) {
  const ls = lines
    .map(l => {
      // A negative debit is a credit and vice versa; net each line to one side.
      const net = D(l.debit).minus(D(l.credit));
      return { ...l, dr: net.gt(0) ? net : D(0), cr: net.lt(0) ? net.neg() : D(0) };
    })
    .filter(l => !l.dr.eq(0) || !l.cr.eq(0));
  const dr = ls.reduce((a, l) => a.plus(l.dr), D(0)), cr = ls.reduce((a, l) => a.plus(l.cr), D(0));
  if (!dr.toDecimalPlaces(2).eq(cr.toDecimalPlaces(2))) throw new UserError(`The entry does not balance: debit ${m2(dr)}, credit ${m2(cr)}.`);
  if (!ls.length) return;
  for (const l of ls) {
    await q.query(
      `INSERT INTO gl_entries (posting_date, account_id, party_id, project_id, employee_id, debit, credit, voucher_doctype, voucher_id, voucher_no, remarks, external)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [v.date ?? today(), l.account, l.party ?? null, l.project ?? null, l.employee ?? null, m2(l.dr), m2(l.cr), v.doctype, v.id, v.no, l.remarks ?? null, !!v.external]);
  }
  if (!v.external) {
    await q.query(`INSERT INTO sync_outbox (kind, ref_doctype, ref_id, payload) VALUES ('voucher', $1, $2, $3)`,
      [v.doctype, v.id, JSON.stringify({ no: v.no, date: v.date ?? today(), lines: ls.map(l => ({ account: l.account, party: l.party ?? null, project: l.project ?? null, debit: m2(l.dr), credit: m2(l.cr), remarks: l.remarks ?? null })) })]);
  }
}

/** Reverse everything a document posted (GL and stock), dated today. Used when an approved document is cancelled. */
export async function reversePostings(q: Q, doctype: string, id: number, no: string | null) {
  const gl = await q.query(`SELECT * FROM gl_entries WHERE voucher_doctype = $1 AND voucher_id = $2`, [doctype, id]);
  if (gl.length) {
    await postGl(q, { doctype, id, no: no ? `${no} (cancelled)` : null }, gl.map(g => ({
      account: g.account_id, party: g.party_id, project: g.project_id, employee: g.employee_id,
      debit: g.credit, credit: g.debit, remarks: `Reversal of ${no ?? ''}`,
    })));
  }
  const sl = await q.query(`SELECT * FROM stock_ledger WHERE voucher_doctype = $1 AND voucher_id = $2 ORDER BY id`, [doctype, id]);
  for (const s of sl) {
    await moveStock(q, { doctype, id, no }, { item: s.item_id, store: s.store_id, qty: D(s.qty).neg().toString(), rate: s.rate, value: D(s.value).neg().toString(), project: s.project_id });
  }
}

/* ---------------- Stock ---------------- */
export async function stockBalance(q: Q, item: number, store: number) {
  const r = await q.one(`SELECT balance_qty, balance_value FROM stock_ledger WHERE item_id = $1 AND store_id = $2 ORDER BY id DESC LIMIT 1`, [item, store]);
  return { qty: D(r?.balance_qty), value: D(r?.balance_value) };
}

/**
 * Move stock in (qty > 0) or out (qty < 0) at moving-average cost.
 * Goods in use the given rate; goods out use the store's current average unless a value is forced (reversals).
 * Returns the value moved (positive in, negative out).
 */
export async function moveStock(q: Q, v: Voucher, m: { item: number; store: number; qty: unknown; rate?: unknown; value?: unknown; project?: number | null; date?: string; allowNegative?: boolean }) {
  const qty = D(m.qty), bal = await stockBalance(q, m.item, m.store);
  let value: Decimal;
  if (m.value !== undefined) value = D(m.value);
  else if (qty.gt(0)) value = qty.times(D(m.rate));
  else {
    if (!m.allowNegative && bal.qty.plus(qty).lt(-0.0005)) {
      const it = await q.one(`SELECT name FROM item WHERE id = $1`, [m.item]);
      throw new UserError(`Not enough stock of ${it?.name ?? 'item'}: ${bal.qty.toString()} in store, ${qty.neg().toString()} needed.`);
    }
    const avg = bal.qty.gt(0) ? bal.value.div(bal.qty) : D(m.rate);
    value = qty.times(avg);
  }
  value = value.toDecimalPlaces(2);
  if (m.value === undefined && qty.lt(0) && bal.qty.plus(qty).eq(0)) value = bal.value.neg(); // last unit out takes the remainder
  const nq = bal.qty.plus(qty), nv = nq.eq(0) ? D(0) : bal.value.plus(value);
  const rate = qty.eq(0) ? D(0) : value.div(qty).abs();
  await q.query(
    `INSERT INTO stock_ledger (posting_date, item_id, store_id, qty, rate, value, balance_qty, balance_value, project_id, voucher_doctype, voucher_id, voucher_no)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [m.date ?? v.date ?? today(), m.item, m.store, qty.toFixed(3), rate.toFixed(4), value.toFixed(2), nq.toFixed(3), nv.toFixed(2), m.project ?? null, v.doctype, v.id, v.no]);
  return value;
}
