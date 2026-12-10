import type { FieldDef } from './types';

type O = Partial<FieldDef>;
const mk = (type: FieldDef['type']) => (name: string, label: string, o: O = {}): FieldDef => ({ name, label, type, ...o });

export const data = mk('data');
export const text = mk('text');
export const int = mk('int');
export const float = mk('float');
export const currency = mk('currency');
export const percent = mk('percent');
export const date = mk('date');
export const datetime = mk('datetime');
export const check = mk('check');
export const json = mk('json');
export const email = mk('email');
export const phone = mk('phone');
export const select = (name: string, label: string, options: string[], o: O = {}): FieldDef => ({ name, label, type: 'select', options, ...o });
export const link = (name: string, label: string, target: string, o: O = {}): FieldDef => ({ name, label, type: 'link', link: target, ...o });

// Common links
export const project = (o: O = {}) => link('project', 'Project', 'project', o);
export const supplier = (o: O = {}) => link('supplier', 'Supplier', 'party', { linkFilter: `party_type IN ('Supplier','Both')`, ...o });
export const client = (o: O = {}) => link('client', 'Client', 'party', { linkFilter: `party_type IN ('Client','Both')`, ...o });
export const store = (name = 'store', label = 'Store', o: O = {}) => link(name, label, 'store', o);
export const employee = (o: O = {}) => link('employee', 'Employee', 'employee', o);
export const item = (o: O = {}) => link('item', 'Item', 'item', { fetch: { unit: 'unit', rate: 'current_price' }, required: true, ...o });
export const unit = (o: O = {}) => link('unit', 'Unit', 'unit', o);
export const account = (name = 'account', label = 'Account', o: O = {}) => link(name, label, 'account', { linkFilter: 'NOT is_group', ...o });
export const cashBank = (o: O = {}) => account('account', 'Paid from / into', { linkFilter: `NOT is_group AND sub_type IN ('Cash','Bank')`, ...o });
export const user = (name: string, label: string, o: O = {}) => link(name, label, 'user', o);
export const pdate = (o: O = {}) => date('date', 'Date', { default: 'today', required: true, inList: true, ...o });
export const remarks = (o: O = {}) => text('remarks', 'Remarks', { wide: true, ...o });
export const PAY_MODES = ['Cash', 'Bank', 'Cheque'];
