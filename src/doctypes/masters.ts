// Master data shared by every module: parties, items and units, stores, chart of accounts, departments.
import { UserError, type Doctype } from './types';
import { data, text, int, float, currency, date, check, select, link, phone, email, unit, user, project, PAY_MODES } from './fields';
import { today } from '@/lib/util';

export const party: Doctype = {
  key: 'party', table: 'party', label: 'Party', plural: 'Clients & suppliers', module: 'sales', titleField: 'name',
  defaultStatus: 'Active', editableStatuses: ['Active', 'Inactive'], order: 't.name',
  fields: [
    data('name', 'Name', { required: true, inList: true }),
    select('party_type', 'Type', ['Client', 'Supplier', 'Both'], { required: true, inList: true, filter: true, default: 'Client' }),
    data('contact_person', 'Contact person', { inList: true }),
    phone('phone', 'Phone', { inList: true }),
    email('email', 'Email'),
    text('address', 'Address', { wide: true }),
    data('bin', 'BIN / VAT registration', { section: 'Tax and terms' }),
    data('tin', 'TIN'),
    int('payment_terms_days', 'Payment terms (days)'),
    currency('credit_limit', 'Credit limit'),
    text('notes', 'Notes', { wide: true }),
  ],
};

export const unitDt: Doctype = {
  key: 'unit', table: 'unit', label: 'Unit', plural: 'Units', module: 'boq', titleField: 'sym',
  defaultStatus: 'Active', editableStatuses: ['Active'], order: 't.type, t.factor NULLS LAST, t.sym',
  fields: [
    data('sym', 'Symbol', { required: true, inList: true, unique: true }),
    data('name', 'Name', { required: true, inList: true }),
    data('type', 'Measures', { inList: true, filter: true, help: 'Length, Area, Volume, Liquid, Weight, Count, or Package for units that never convert (bag, roll, set).' }),
    link('ref', 'Defined against', 'unit', { help: 'Example: 1 cm = 10 mm. Leave empty for the base unit of a type.' }),
    float('ref_qty', 'How many of that unit'),
    float('factor', 'Size in base units', { readOnly: true, inList: true }),
  ],
  async validate({ q }, d) {
    if (d.ref) {
      const r = await q.one(`SELECT type, factor FROM unit WHERE id = $1`, [d.ref]);
      if (!r || !r.factor) throw new UserError('Pick a unit that converts (not a package unit).');
      if (!d.ref_qty || Number(d.ref_qty) <= 0) throw new UserError('Say how many of that unit one of this unit equals.');
      d.type = r.type;
      d.factor = String(Number(r.factor) * Number(d.ref_qty));
    } else {
      if (!d.type) throw new UserError('Say what this unit measures.');
      d.factor = d.type === 'Package' ? null : '1';
      d.ref_qty = null;
    }
  },
};

export const materialCategory: Doctype = {
  key: 'material_category', table: 'material_category', label: 'Material category', plural: 'Material categories', module: 'boq',
  titleField: 'name', defaultStatus: 'Active', editableStatuses: ['Active'], order: 't.prefix',
  fields: [
    data('name', 'Category', { required: true, inList: true }),
    data('prefix', 'Code prefix', { required: true, inList: true, unique: true, help: '2 to 4 letters. Item codes are PREFIX-001, PREFIX-002… and never change.' }),
    int('next', 'Next number', { readOnly: true, default: 1, inList: true }),
  ],
  async validate({ q }, d, old) {
    d.prefix = String(d.prefix).toUpperCase();
    if (!/^[A-Z]{2,4}$/.test(d.prefix)) throw new UserError('The prefix must be 2 to 4 letters.');
    if (old && old.prefix !== d.prefix && (await q.one(`SELECT 1 FROM item WHERE category = $1 LIMIT 1`, [old.id]))) {
      throw new UserError('The prefix is fixed because items already use it in their codes.');
    }
  },
};

export const item: Doctype = {
  key: 'item', table: 'item', label: 'Item', plural: 'Items & price list', module: 'boq', titleField: 'name', showNo: true,
  defaultStatus: 'Active', editableStatuses: ['Active', 'Inactive'], order: 't.no',
  fields: [
    data('name', 'Name', { required: true, inList: true }),
    link('category', 'Category', 'material_category', { required: true, inList: true, filter: true }),
    unit({ required: true, inList: true }),
    select('item_type', 'Type', ['Material', 'Service', 'Asset'], { default: 'Material', filter: true }),
    currency('current_price', 'Current price', { readOnly: true, inList: true }),
    date('price_from', 'Price effective from', { readOnly: true, inList: true }),
    float('reorder_level', 'Low-stock level', { help: 'A low-stock alert shows when the stock across all stores falls below this.' }),
    text('description', 'Description', { wide: true }),
  ],
  children: [{
    name: 'prices', label: 'Price history', table: 'item_price',
    fields: [
      currency('price', 'Price (BDT)', { required: true }),
      date('effective_date', 'Effective from', { required: true, default: 'today' }),
      user('changed_by', 'Changed by', { default: 'me', readOnly: true }),
      data('note', 'Note'),
    ],
  }],
  async validate({ q }, d, old) {
    if (!old) {
      // The code comes from the category prefix and is never reused: GYP-001, GYP-002…
      const c = await q.one(`UPDATE material_category SET next = COALESCE(next,1) + 1 WHERE id = $1 RETURNING prefix, next - 1 AS n`, [d.category]);
      if (!c) throw new UserError('Pick a category.');
      d.no = `${c.prefix}-${String(c.n).padStart(3, '0')}`;
    } else if (old.category !== d.category) throw new UserError('The category is fixed once the item has a code.');
    const t = today(), oldIds = new Set(((old?.prices ?? []) as any[]).map(r => r.id));
    for (const p of d.prices) if (!p.id && p.effective_date < t && oldIds.size) throw new UserError('A new price can start today or later, never in the past.');
    const hist = [...d.prices].sort((a: any, b: any) => (a.effective_date < b.effective_date ? -1 : 1));
    const live = hist.filter((p: any) => p.effective_date <= t), cur = live[live.length - 1] ?? hist[0];
    d.current_price = cur?.price ?? null;
    d.price_from = cur?.effective_date ?? null;
  },
};

export const pkg: Doctype = {
  key: 'package', table: 'package', label: 'Package', plural: 'Packages', module: 'boq', titleField: 'name',
  defaultStatus: 'Active', editableStatuses: ['Active'], order: 't.sort NULLS LAST, t.name',
  fields: [data('name', 'Package', { required: true, inList: true }), int('sort', 'Order', { inList: true })],
};

export const accountDt: Doctype = {
  key: 'account', table: 'account', label: 'Account', plural: 'Chart of accounts', module: 'accounts', titleField: 'name', showNo: true,
  defaultStatus: 'Active', editableStatuses: ['Active', 'Inactive'], order: 't.no',
  fields: [
    data('code', 'Code', { required: true, inList: true, help: 'Numbers group the chart: 1 assets, 2 liabilities, 3 equity, 4 income, 5 expenses.' }),
    data('name', 'Account name', { required: true, inList: true }),
    link('parent', 'Under group', 'account', { linkFilter: 'is_group', inList: true }),
    select('account_type', 'Type', ['Asset', 'Liability', 'Equity', 'Income', 'Expense'], { required: true, inList: true, filter: true }),
    select('sub_type', 'Kind', ['Cash', 'Bank', 'Receivable', 'Payable', 'Stock', 'Tax', 'Cost of sales', 'Other'], { default: 'Other', filter: true, inList: true }),
    check('is_group', 'Group (holds other accounts, no postings)', { inList: true }),
    data('bank_name', 'Bank name', { section: 'Bank details (bank accounts only)' }),
    data('bank_account_no', 'Bank account number'),
    text('notes', 'Notes', { wide: true }),
  ],
  async validate({ q }, d, old) {
    d.no = String(d.code).trim();
    if (old && old.is_group !== d.is_group && (await q.one(`SELECT 1 FROM gl_entries WHERE account_id = $1 LIMIT 1`, [old.id]))) {
      throw new UserError('This account has postings, so it cannot become a group.');
    }
    if (d.parent && d.parent === old?.id) throw new UserError('An account cannot sit under itself.');
  },
};

export const storeDt: Doctype = {
  key: 'store', table: 'store', label: 'Store', plural: 'Stores & sites', module: 'inventory', titleField: 'name',
  defaultStatus: 'Active', editableStatuses: ['Active', 'Inactive'], order: 't.name', projectField: 'project',
  fields: [
    data('name', 'Store', { required: true, inList: true }),
    select('kind', 'Kind', ['Head office', 'Site'], { required: true, inList: true, default: 'Site' }),
    project({ inList: true }),
    user('incharge', 'Store in-charge', { inList: true }),
    text('address', 'Address', { wide: true }),
    float('lat', 'Latitude', { section: 'Location (for check-in geofence)' }),
    float('lng', 'Longitude'),
    int('geofence_m', 'Geofence radius (m)', { default: 150 }),
  ],
};

export const department: Doctype = {
  key: 'department', table: 'department', label: 'Department', plural: 'Departments', module: 'hr', titleField: 'name',
  defaultStatus: 'Active', editableStatuses: ['Active'], order: 't.name',
  fields: [data('name', 'Department', { required: true, inList: true }), user('head', 'Head', { inList: true })],
};
export const designation: Doctype = {
  key: 'designation', table: 'designation', label: 'Designation', plural: 'Designations', module: 'hr', titleField: 'name',
  defaultStatus: 'Active', editableStatuses: ['Active'], order: 't.name',
  fields: [data('name', 'Designation', { required: true, inList: true })],
};

export const employee: Doctype = {
  key: 'employee', table: 'employee', label: 'Employee', plural: 'Employees', module: 'hr', titleField: 'full_name', showNo: true,
  defaultStatus: 'Active', statuses: ['Active', 'Left'], editableStatuses: ['Active', 'Left'], order: 't.no',
  fields: [
    data('code', 'Employee ID', { required: true, inList: true }),
    data('full_name', 'Full name', { required: true, inList: true }),
    link('department', 'Department', 'department', { inList: true, filter: true }),
    link('designation', 'Designation', 'designation', { inList: true }),
    data('grade', 'Grade'),
    date('joining_date', 'Joining date', { inList: true }),
    date('date_of_birth', 'Date of birth'),
    phone('phone', 'Phone', { inList: true }),
    email('email', 'Email'),
    data('nid', 'National ID'),
    text('address', 'Address', { wide: true }),
    link('manager', 'Reports to', 'employee'),
    user('user', 'Sign-in account'),
    currency('basic', 'Basic', { section: 'Salary (monthly)' }),
    currency('house_rent', 'House rent'),
    currency('medical', 'Medical'),
    currency('conveyance', 'Conveyance'),
    currency('other_allowance', 'Other allowance'),
    currency('gross', 'Gross', { calc: 'basic + house_rent + medical + conveyance + other_allowance', readOnly: true, inList: true }),
    currency('tax_monthly', 'Tax deducted at source (monthly)'),
    select('payment_mode', 'Paid by', PAY_MODES.slice(0, 2), { default: 'Bank', section: 'Payment' }),
    data('bank_name', 'Bank'),
    data('bank_account', 'Bank account number'),
    check('track_location', 'Field staff: track location on duty', { section: 'Location tracking' }),
    date('consent_on', 'Consent to tracking given on', { readOnly: true }),
    date('left_on', 'Left on', { readOnly: true }),
  ],
  validate(_c, d) { d.no = String(d.code).trim().toUpperCase(); },
};
