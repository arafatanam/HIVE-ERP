// Base data every installation needs: roles, chart of accounts, default accounts, approval chains, the first admin.
import type { Q } from './index';
import { setSetting, COMPANY_DEFAULTS } from '@/lib/core';
import type { Step } from '@/lib/approvals';

type Perm = Record<string, string[]>;
const ALL = ['view', 'create', 'edit', 'delete', 'print'], RW = ['view', 'create', 'edit', 'print'], R = ['view', 'print'];
const every = (a: string[]): Perm => Object.fromEntries(['sales', 'boq', 'bill', 'projects', 'purchase', 'inventory', 'accounts', 'hr', 'settings'].map(m => [m, a]));

export const ROLES: { name: string; description: string; perms: Perm }[] = [
  { name: 'Administrator', description: 'Everything, including settings and users', perms: every(ALL) },
  { name: 'Management', description: 'Sees and approves everything; sets approval chains', perms: every(ALL) },
  { name: 'Director', description: 'Second signer on PO top sheets', perms: { ...every(R), settings: [] } },
  { name: 'Project manager', description: 'Runs projects; signs requisitions and POs', perms: { sales: R, boq: R, bill: R, projects: ALL, purchase: RW, inventory: RW, accounts: [], hr: [] } },
  { name: 'Sales', description: 'Leads, pipeline, client bills', perms: { sales: RW, boq: R, projects: R } },
  { name: 'Designer', description: 'Works on design assignments', perms: { sales: ['view', 'edit'], projects: R } },
  { name: 'Coordinator', description: 'Assigns designers and due dates', perms: { sales: RW, projects: RW } },
  { name: 'Estimator', description: 'Analyses, price list and project BOQs', perms: { boq: ALL, sales: R, projects: R } },
  { name: 'Bill', description: 'Costs the BOQ to real costs', perms: { bill: RW, boq: R, projects: R } },
  { name: 'Engineering', description: 'Checks and confirms the bill', perms: { bill: ['view', 'edit', 'print'], boq: R, projects: RW } },
  { name: 'Procurement', description: 'Prices, quotations, POs', perms: { purchase: ALL, boq: RW, bill: ['view', 'print'], inventory: R, projects: R } },
  { name: 'Site engineer', description: 'Raises requisitions; first signer, may change quantities', perms: { purchase: RW, inventory: RW, projects: RW, boq: R } },
  { name: 'Store', description: 'Receives, issues and counts stock', perms: { inventory: ALL, purchase: RW, projects: R } },
  { name: 'Accounts', description: 'Ledgers, bills, payments, reports', perms: { accounts: ALL, sales: RW, purchase: RW, inventory: R, projects: R, bill: R, hr: R } },
  { name: 'HR / Payroll', description: 'Employees, attendance, leave and payroll', perms: { hr: ALL, projects: R } },
  { name: 'Employee', description: 'Self-service only: check-in, leave, payslips', perms: {} },
];

const S = (label: string, role: string, o: Partial<Step> = {}): Step => ({ label, role, ...o });
// Defaults follow the suggested answers on the flowchart; Management changes them in Settings → Approval chains.
export const CHAINS: Record<string, Step[]> = {
  purchase_requisition: [S('Site engineer', 'Site engineer', { can_edit: true }), S('Project manager', 'Project manager'), S('Procurement head', 'Procurement')],
  comparative_statement: [S('Procurement', 'Procurement'), S('Management', 'Management')],
  purchase_order: [S('Procurement', 'Procurement'), S('Project manager (may change the budget)', 'Project manager', { can_edit: true })],
  po_top_sheet: [S('General manager', 'Management'), S('Director', 'Director')],
  goods_receipt: [],
  purchase_invoice: [S('Accounts', 'Accounts')],
  supplier_payment: [S('Accounts', 'Accounts'), S('Management (above ৳1,00,000)', 'Management', { min_amount: 100000 })],
  purchase_return: [S('Procurement', 'Procurement')],
  client_invoice: [S('Accounts', 'Accounts')],
  collection: [],
  sales_return: [S('Management', 'Management')],
  store_requisition: [S('Project manager', 'Project manager')],
  store_issue: [],
  stock_transfer: [S('Project manager', 'Project manager')],
  stock_count: [S('Accounts', 'Accounts')],
  gate_pass: [S('Store', 'Store')],
  stock_revaluation: [S('Accounts', 'Accounts'), S('Management', 'Management')],
  voucher: [S('Management', 'Management')],
  staff_advance: [S('Management', 'Management')],
  expense_claim: [S('Accounts', 'Accounts')],
  fixed_asset: [S('Accounts', 'Accounts')],
  conveyance_claim: [S('Head of department / HR', 'HR / Payroll'), S('Accounts', 'Accounts')],
  budget: [S('Management', 'Management')],
  lc: [S('Management', 'Management')],
  leave_application: [S('HR', 'HR / Payroll')],
  movement: [S('HR', 'HR / Payroll')],
  employee_loan: [S('Management', 'Management')],
  salary_adjustment: [S('Management', 'Management')],
  payroll_run: [S('HR', 'HR / Payroll'), S('Accounts', 'Accounts'), S('Management', 'Management')],
  separation: [S('Management', 'Management')],
};

// [code, name, type, sub_type, is_group, parent code, default-account role]
const COA: [string, string, string, string, boolean, string | null, string | null][] = [
  ['1000', 'Assets', 'Asset', 'Other', true, null, null],
  ['1100', 'Cash and bank', 'Asset', 'Other', true, '1000', null],
  ['1110', 'Cash in hand', 'Asset', 'Cash', false, '1100', 'cash'],
  ['1120', 'Bank — main account', 'Asset', 'Bank', false, '1100', 'bank'],
  ['1200', 'Accounts receivable (clients)', 'Asset', 'Receivable', false, '1000', 'receivable'],
  ['1210', 'AIT deducted by clients', 'Asset', 'Tax', false, '1000', 'ait_receivable'],
  ['1220', 'VAT receivable (input)', 'Asset', 'Tax', false, '1000', 'vat_input'],
  ['1300', 'Inventory (stock in hand)', 'Asset', 'Stock', false, '1000', 'inventory'],
  ['1400', 'Staff advances', 'Asset', 'Other', false, '1000', 'staff_advance'],
  ['1410', 'Staff loans and salary advances', 'Asset', 'Other', false, '1000', 'staff_loan'],
  ['1420', 'LC margin', 'Asset', 'Other', false, '1000', 'lc_margin'],
  ['1500', 'Fixed assets', 'Asset', 'Other', true, '1000', null],
  ['1510', 'Furniture and fixtures', 'Asset', 'Other', false, '1500', null],
  ['1520', 'Office equipment and computers', 'Asset', 'Other', false, '1500', null],
  ['1530', 'Vehicles', 'Asset', 'Other', false, '1500', null],
  ['1540', 'Tools and machinery', 'Asset', 'Other', false, '1500', null],
  ['1590', 'Accumulated depreciation', 'Asset', 'Other', false, '1500', 'accum_depreciation'],
  ['2000', 'Liabilities', 'Liability', 'Other', true, null, null],
  ['2100', 'Accounts payable (suppliers)', 'Liability', 'Payable', false, '2000', 'payable'],
  ['2110', 'Stock received but not billed', 'Liability', 'Payable', false, '2000', 'srnb'],
  ['2200', 'VAT payable (output)', 'Liability', 'Tax', false, '2000', 'vat_output'],
  ['2210', 'AIT / VDS deducted payable', 'Liability', 'Tax', false, '2000', 'ait_payable'],
  ['2300', 'Salary payable', 'Liability', 'Other', false, '2000', 'salary_payable'],
  ['2310', 'Tax on salary payable', 'Liability', 'Tax', false, '2000', 'salary_tax'],
  ['2320', 'Payable to employees (expense claims)', 'Liability', 'Other', false, '2000', 'employee_payable'],
  ['3000', 'Equity', 'Equity', 'Other', true, null, null],
  ['3100', 'Capital', 'Equity', 'Other', false, '3000', null],
  ['3200', 'Retained earnings', 'Equity', 'Other', false, '3000', 'retained_earnings'],
  ['4000', 'Income', 'Income', 'Other', true, null, null],
  ['4100', 'Project revenue', 'Income', 'Other', false, '4000', 'revenue'],
  ['4200', 'Other income', 'Income', 'Other', false, '4000', null],
  ['5000', 'Expenses', 'Expense', 'Other', true, null, null],
  ['5100', 'Project material cost', 'Expense', 'Cost of sales', false, '5000', 'project_material'],
  ['5110', 'Project labour and subcontract', 'Expense', 'Cost of sales', false, '5000', null],
  ['5200', 'Salaries and allowances', 'Expense', 'Other', false, '5000', 'salary_expense'],
  ['5300', 'Office rent', 'Expense', 'Other', false, '5000', null],
  ['5310', 'Utilities', 'Expense', 'Other', false, '5000', null],
  ['5320', 'Travel and conveyance', 'Expense', 'Other', false, '5000', 'conveyance'],
  ['5330', 'Bank charges', 'Expense', 'Other', false, '5000', null],
  ['5340', 'Stock adjustment', 'Expense', 'Other', false, '5000', 'stock_adjustment'],
  ['5350', 'Depreciation', 'Expense', 'Other', false, '5000', 'depreciation'],
  ['5390', 'Miscellaneous expenses', 'Expense', 'Other', false, '5000', null],
];

/** Roles, approval chains and accounts this version adds; safe to run on any database, any number of times. */
export async function seedMissing(q: Q) {
  for (const r of ROLES) {
    await q.query(`INSERT INTO roles (name, description, perms, builtin) VALUES ($1,$2,$3,true) ON CONFLICT (name) DO NOTHING`, [r.name, r.description, JSON.stringify(r.perms)]);
  }
  for (const [dt, steps] of Object.entries(CHAINS)) {
    await q.query(`INSERT INTO approval_chains (doctype, steps) VALUES ($1,$2) ON CONFLICT (doctype) DO NOTHING`, [dt, JSON.stringify(steps)]);
  }
  {
    // Additive: a fresh database gets the whole chart; an existing one gets only accounts and default roles it lacks.
    const ids = new Map<string, number>((await q.query(`SELECT code, id FROM account`)).map(r => [r.code, r.id]));
    const roles = (await q.one(`SELECT value FROM settings WHERE key = 'accounts'`))?.value ?? {};
    let changed = false;
    for (const [code, name, type, sub, group, parent, role] of COA) {
      if (!ids.has(code)) {
        const r = await q.one(`INSERT INTO account (no, status, code, name, account_type, sub_type, is_group, parent) VALUES ($1,'Active',$1,$2,$3,$4,$5,$6) RETURNING id`,
          [code, name, type, sub, group, parent ? ids.get(parent) : null]);
        ids.set(code, r!.id);
      }
      if (role && !roles[role]) { roles[role] = ids.get(code); changed = true; }
    }
    if (changed) await setSetting(q, 'accounts', roles);
  }
}

export async function seedBase(q: Q, admin: { username: string; full_name: string; password_hash: string }) {
  await seedMissing(q);
  if (!(await q.one(`SELECT 1 FROM settings WHERE key = 'company'`))) await setSetting(q, 'company', COMPANY_DEFAULTS);
  if (!(await q.one(`SELECT 1 FROM store LIMIT 1`))) await q.query(`INSERT INTO store (status, name, kind, lat, lng, geofence_m) VALUES ('Active', 'Head office store', 'Head office', $1, $2, 150)`, [COMPANY_DEFAULTS.office_lat, COMPANY_DEFAULTS.office_lng]);
  if (!(await q.one(`SELECT 1 FROM leave_type LIMIT 1`))) {
    // Bangladesh Labour Act defaults.
    for (const [n, d, paid] of [['Casual leave', 10, true], ['Sick leave', 14, true], ['Earned (annual) leave', 18, true], ['Maternity leave', 112, true], ['Unpaid leave', 0, false]] as const) {
      await q.query(`INSERT INTO leave_type (status, name, days_per_year, paid, needs_cover) VALUES ('Active',$1,$2,$3,$4)`, [n, d, paid, n.startsWith('Earned')]);
    }
  }
  if (!(await q.one(`SELECT 1 FROM users LIMIT 1`))) {
    await q.query(`INSERT INTO users (username, full_name, password_hash, roles) VALUES ($1,$2,$3,$4)`, [admin.username, admin.full_name, admin.password_hash, ['Administrator', 'Management']]);
  }
}
