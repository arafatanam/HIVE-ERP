// Start the company database over: clear every document, load the master price list, add one worked sample of
// each kind of document, and make the admin1…admin20 sign-ins. Settings, the chart of accounts, units, packages,
// leave types, holidays and approval chains stay. Run it from `npm run db:setup -- --fresh <price list.xlsx>`.
import { randomInt } from 'node:crypto';
import type { Q, Row } from '@/db';
import type { Ctx } from '@/doctypes/types';
import { DOCTYPES, getDoctype } from '@/doctypes';
import { ROLES } from '@/db/seed';
import { createDoc, runAction, loadDoc, saveDoc, type Viewer } from './docs';
import { analysisSnap, freezeBoq, storeBoqTotal } from './boq-server';
import { hashPassword } from './auth-hash';
import { getSetting, setSetting, COMPANY_DEFAULTS } from './core';
import { addDays, today } from './util';

/* ---------------- Price list ---------------- */
export interface PriceRow { category: string; sub?: string; name: string; spec?: string; unit: string; rate: unknown; supplier?: string; updated?: unknown; remarks?: string }

const UNIT_ALIAS: Record<string, string> = { pcs: 'pcs', pc: 'pcs', unit: 'nos', nos: 'nos', sft: 'sft', cft: 'cft', rft: 'rft', ltr: 'litre', litre: 'litre', galon: 'gallon', gallon: 'gallon', kg: 'kg', set: 'set', roll: 'roll', bags: 'bag', bag: 'bag' };
const PKG_NAMES: Record<string, string> = { drum: 'Drum', pkt: 'Packet', lot: 'Lot', than: 'Than (cloth length)' };

/** Item code prefix from the category name: initials, else the first letters; never one already taken. */
function prefixFor(name: string, taken: Set<string>) {
  const words = name.replace(/&/g, ' ').split(/\s+/).filter(w => /[a-z]/i.test(w)).map(w => w.replace(/[^a-z]/gi, '').toUpperCase());
  const tries = [words.map(w => w[0]).join('').slice(0, 4), words[0].slice(0, 3), words[0].slice(0, 2) + (words[1]?.[0] ?? words[0][2] ?? 'X'), words[0].slice(0, 4)];
  for (let i = 2; i < 10; i++) tries.push(words[0].slice(0, 2) + i);
  const p = tries.find(t => t.length >= 2 && !taken.has(t))!;
  taken.add(p);
  return p;
}

/** A rate cell: a number, or a range like "2000-2500" (the higher end is used, the range noted). */
export function parseRate(v: unknown): { rate: number | null; note?: string } {
  if (typeof v === 'number') return { rate: v };
  const s = String(v ?? '').replace(/,/g, '').trim();
  if (!s) return { rate: null };
  const m = s.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/);
  if (m) return { rate: Number(m[2]), note: `Rate range ${m[1]}–${m[2]}; the higher end is used.` };
  return Number.isFinite(Number(s)) ? { rate: Number(s) } : { rate: null, note: `Rate given as "${s}".` };
}
const isoDate = (v: unknown) => (v instanceof Date && !isNaN(+v) ? v.toISOString().slice(0, 10) : /^\d{4}-\d\d-\d\d/.test(String(v ?? '')) ? String(v).slice(0, 10) : null);

export async function importPriceList(q: Q, rows: PriceRow[], userId: number) {
  const unitId = async (raw: string) => {
    const k = raw.trim().toLowerCase(), sym = UNIT_ALIAS[k] ?? k;
    const have = await q.one(`SELECT id FROM unit WHERE lower(sym) = $1`, [sym]);
    if (have) return have.id as number;
    return (await q.one(`INSERT INTO unit (status, sym, name, type, created_by) VALUES ('Active', $1, $2, 'Package', $3) RETURNING id`, [sym, PKG_NAMES[sym] ?? raw.trim(), userId]))!.id as number;
  };
  const taken = new Set((await q.query(`SELECT prefix FROM material_category`)).map(r => r.prefix as string));
  const cats = new Map<string, { id: number; prefix: string; n: number }>();
  let items = 0;
  for (const r of rows) {
    if (!r.name?.trim() || !r.category?.trim() || !r.unit?.trim()) continue;
    const cname = r.category.trim();
    let c = cats.get(cname);
    if (!c) {
      const prefix = prefixFor(cname, taken);
      c = { id: (await q.one(`INSERT INTO material_category (status, name, prefix, next, created_by) VALUES ('Active', $1, $2, 1, $3) RETURNING id`, [cname, prefix, userId]))!.id, prefix, n: 0 };
      cats.set(cname, c);
    }
    const { rate, note } = parseRate(r.rate);
    const from = isoDate(r.updated) ?? today();
    const description = [r.sub && `Subcategory: ${r.sub}`, r.spec && `Specification / brand: ${r.spec}`, r.supplier && `Supplier: ${r.supplier}`, r.remarks, note].filter(Boolean).join('\n') || null;
    const no = `${c.prefix}-${String(++c.n).padStart(3, '0')}`;
    const id = (await q.one(`INSERT INTO item (status, no, name, category, unit, item_type, current_price, price_from, description, created_by) VALUES ('Active',$1,$2,$3,$4,'Material',$5,$6,$7,$8) RETURNING id`,
      [no, r.name.trim(), c.id, await unitId(r.unit), rate, rate == null ? null : from, description, userId]))!.id;
    if (rate != null) await q.query(`INSERT INTO item_price (parent_id, idx, price, effective_date, changed_by, note) VALUES ($1, 0, $2, $3, $4, 'Master price list')`, [id, rate, from, userId]);
    items++;
  }
  for (const c of cats.values()) await q.query(`UPDATE material_category SET next = $1 WHERE id = $2`, [c.n + 1, c.id]);
  return { categories: cats.size, items };
}

/* ---------------- Clearing ---------------- */
const KEEP = new Set(['account', 'unit', 'package', 'leave_type', 'holiday', 'store']);
const SYSTEM = ['gl_entries', 'stock_ledger', 'approval_actions', 'approval_requests', 'notifications', 'comments', 'attachments', 'doc_versions', 'location_pings', 'sync_outbox', 'sync_map', 'sync_inbound', 'counters'];

/** Delete every document (call inside a transaction). Other users are switched off, not deleted: the audit log still names them. */
export async function clearData(q: Q) {
  await q.query(`UPDATE users SET employee_id = NULL`);
  // Unlink first: kept records stop pointing at records about to go (e.g. the head-office store's project), and
  // records about to go stop pointing at each other, which breaks cycles such as project ⇄ BOQ ⇄ costing.
  const gone = new Set(DOCTYPES.filter(d => !KEEP.has(d.key)).map(d => d.key));
  for (const d of DOCTYPES) {
    const drop = gone.has(d.key);
    for (const t of [{ table: d.table, fields: d.fields }, ...(drop ? d.children ?? [] : [])])
      for (const f of t.fields) if (f.type === 'link' && f.link && (drop || gone.has(f.link))) await q.query(`UPDATE "${t.table}" SET "${f.name}" = NULL`);
  }
  // Every link has a foreign key, so delete in rounds: a table goes once nothing left still points at it.
  let left = [...DOCTYPES.filter(d => !KEEP.has(d.key)).flatMap(d => [...(d.children ?? []).map(c => `DELETE FROM "${c.table}"`), `DELETE FROM "${d.table}"`]),
    ...SYSTEM.map(t => `DELETE FROM "${t}"`), `DELETE FROM store WHERE kind <> 'Head office'`];
  while (left.length) {
    const failed: string[] = [];
    for (const sql of left) {
      await q.query('SAVEPOINT clear_one');
      try { await q.query(sql); await q.query('RELEASE SAVEPOINT clear_one'); } catch { await q.query('ROLLBACK TO SAVEPOINT clear_one'); failed.push(sql); }
    }
    if (failed.length === left.length) throw new Error(`Could not clear: ${failed.join('; ')}`);
    left = failed;
  }
  await q.query(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE username <> 'admin')`);
  await q.query(`UPDATE users SET active = false WHERE username <> 'admin' AND username !~ '^admin[0-9]+$'`);
}

/* ---------------- Sign-ins ---------------- */
const WORDS = ['mango', 'river', 'lotus', 'tiger', 'cedar', 'pearl', 'amber', 'delta', 'maple', 'coral', 'lemon', 'olive', 'cloud', 'stone', 'jasmine', 'falcon', 'ruby', 'teak', 'palm', 'indigo'];
/** admin1…adminN with every role. Simple, different passwords (a word and three digits); returns [username, password]. */
export async function makeAdmins(q: Q, n = 20) {
  const roles = ROLES.map(r => r.name), out: string[][] = [];
  for (let i = 1; i <= n; i++) {
    const username = `admin${i}`, password = `${WORDS[(i - 1) % WORDS.length]}${randomInt(100, 1000)}`;
    await q.query(`INSERT INTO users (username, full_name, password_hash, roles, active) VALUES ($1, $2, $3, $4, true)
      ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, roles = EXCLUDED.roles, active = true`, [username, `Admin ${i}`, hashPassword(password), roles]);
    out.push([username, password]);
  }
  return out;
}

/* ---------------- One sample of each ---------------- */
export async function seedOneOfEach(q: Q, adminId: number) {
  const admin = (await q.one(`SELECT id, full_name, roles FROM users WHERE id = $1`, [adminId]))!;
  const user = { id: admin.id, full_name: admin.full_name, roles: ROLES.map(r => r.name), admin: true };
  const ctx: Ctx & { viewer: Viewer } = { q, user, viewer: { ...user, own_projects_only: false } };
  const t = today(), month = t.slice(0, 7);
  const idOf = (link: unknown) => Number(String(link).split('/').pop());
  const status = async (dt: string, id: number) => (await q.one(`SELECT status FROM "${getDoctype(dt).table}" WHERE id = $1`, [id]))!.status as string;
  const approve = async (dt: string, id: number) => {
    if ((await status(dt, id)) === 'Draft') await runAction(ctx, dt, id, '_submit');
    for (let i = 0; i < 8 && (await status(dt, id)) === 'In approval'; i++) await runAction(ctx, dt, id, '_approve');
    return id;
  };
  const make = (dt: string, v: Row, ch?: Record<string, Row[]>) => createDoc(ctx, dt, v, ch);
  const acc = async (code: string) => (await q.one(`SELECT id FROM account WHERE code = $1`, [code]))!.id as number;
  const [cash, bank] = [await acc('1110'), await acc('1120')];
  // Opening balances, so cash and bank start positive.
  await approve('voucher', await make('voucher', { voucher_type: 'Journal', date: `${t.slice(0, 4)}-01-01`, narration: 'Opening balances (sample)' },
    { lines: [{ account: bank, debit: 5000000 }, { account: cash, debit: 200000 }, { account: await acc('3100'), credit: 5200000 }] }));
  const items = await q.query(`SELECT id, unit, current_price FROM item WHERE current_price > 0 ORDER BY no LIMIT 3`);
  if (items.length < 3) throw new Error('Load the price list first: the samples use its items.');
  const [i1, i2, i3] = items;
  const settings = await getSetting(q, 'company', COMPANY_DEFAULTS);
  await setSetting(q, 'company', { ...settings, overhead_pct: 15 });

  // People
  const dept = await make('department', { name: 'Projects' });
  const desig = await make('designation', { name: 'Site engineer' });
  const emp = await make('employee', { code: 'E001', full_name: 'Sample Employee', department: dept, designation: desig, joining_date: '2026-01-01',
    basic: 30000, house_rent: 15000, medical: 3000, conveyance: 2000, payment_mode: 'Bank', track_location: true });

  // Sales
  const client = await make('party', { name: 'Sample Client Ltd.', party_type: 'Client', phone: '01700000001' });
  const supplier = await make('party', { name: 'Sample Supplier', party_type: 'Supplier', phone: '01700000011' });
  await make('lead', { client_name: 'Sample Lead', source: 'Internal', project_type: 'Office', phone: '01700000101', next_action: 'First call', next_action_date: t, expected_budget: 2500000, concern_person: adminId });

  // BOQ: an analysis from the price list, a BOQ that uses it, locked and sent to Bill
  const unit = (await q.one(`SELECT id FROM unit WHERE sym = 'sft'`))?.id ?? i1.unit;
  const analysis = await make('analysis', { code: 'SAMPLE-01', title: 'Sample work item (per 100 sft)', basis: 100, unit, description: 'A sample rate analysis built from the master price list.' },
    { materials: [{ item: i1.id, qty: 10, unit: i1.unit }, { item: i2.id, qty: 4, unit: i2.unit }], labor: [{ name: 'Labour', qty: 1, unit, price: 1500 }] });
  const pkg = (await q.one(`SELECT id FROM package ORDER BY sort NULLS LAST, id LIMIT 1`))?.id ?? (await make('package', { name: 'General works', sort: 1 }));
  const project = await make('project', { name: 'Sample Project', client, project_value: 2500000, estimated_cost: 1800000, start_date: addDays(t, -20), completion_date: addDays(t, 70),
    scope_of_work: 'Sample interior fit-out.', site_lat: settings.office_lat, site_lng: settings.office_lng }, { team: [{ member: adminId, role: 'In-charge' }] });
  await q.query(`UPDATE project SET status = 'Running' WHERE id = $1`, [project]);
  const boq = await make('boq', { name: 'Sample Project', client_name: 'Sample Client Ltd.', project, date: t, vat_pct: 0 });
  const sec = (await q.one(`INSERT INTO boq_section (parent_id, idx, package) VALUES ($1, 0, $2) RETURNING id`, [boq, pkg]))!.id;
  await q.query(`INSERT INTO boq_line (parent_id, idx, section_id, analysis, description, unit, qty, snap) VALUES ($1, 0, $2, $3, 'Sample work item', $4, 1200, $5)`,
    [boq, sec, analysis, unit, JSON.stringify(await analysisSnap(q, analysis))]);
  await storeBoqTotal(q, boq);
  await freezeBoq(q, boq);
  await q.query(`UPDATE boq SET status = 'Locked', locked = true, locked_at = now() WHERE id = $1`, [boq]);
  await q.query(`UPDATE project SET boq = $1 WHERE id = $2`, [boq, project]);

  // Bill: through every desk to Accounts, then an advance invoice and a collection against it
  const costing = idOf(await runAction(ctx, 'boq', boq, 'to_bill'));
  for (const a of ['bill_confirm', 'eng_confirm', 'proc_done', 'final']) await runAction(ctx, 'costing', costing, a);
  const inv = idOf(await runAction(ctx, 'costing', costing, 'adv_invoice', '30%'));
  await approve('client_invoice', inv);
  const invTotal = (await q.one(`SELECT total FROM client_invoice WHERE id = $1`, [inv]))!.total;
  await approve('collection', await make('collection', { client, project, invoice: inv, mode: 'Bank', account: bank, amount: invTotal }));
  await make('sales_return', { client, project, reason: 'Sample credit note', amount: 1000 });

  // Projects
  const s = addDays(t, -20);
  await make('timeline', { project, start_date: s, revision: 0 }, { rows: [
    { description: 'Site survey and layout', qty: 1, planned_start: s, planned_end: addDays(s, 3), work: [[s, addDays(s, 2)]] },
    { description: 'Main works', qty: 1200, planned_start: addDays(s, 4), planned_end: addDays(s, 40), work: [[addDays(s, 5), addDays(s, 12)]] },
    // Runs alongside the main works: items may overlap.
    { description: 'Electrical and data', qty: 1, planned_start: addDays(s, 10), planned_end: addDays(s, 35), work: [[addDays(s, 12), addDays(s, 14)]] },
    { description: 'Handover', qty: 1, planned_start: addDays(s, 41), planned_end: addDays(s, 43) },
  ] });
  await make('task', { title: 'Confirm finishes with the client', project, assignee: adminId, due_date: addDays(t, 3) });

  // Purchase: requisition → PO → top sheet → goods received → supplier bill → payment, then a return
  const hq = (await q.one(`SELECT id FROM store WHERE kind = 'Head office' ORDER BY id LIMIT 1`))!.id;
  const site = await make('store', { name: 'Sample Project site store', kind: 'Site', project });
  const pr = await approve('purchase_requisition', await make('purchase_requisition', { project, store: hq, required_date: addDays(t, 7) }, { items: [{ item: i1.id, unit: i1.unit, qty: 100 }, { item: i2.id, unit: i2.unit, qty: 40 }] }));
  await make('comparative_statement', { project, requisition: pr }, { quotes: [{ item: i1.id, qty: 100, supplier, rate: i1.current_price }] });
  await q.query(`UPDATE settings SET value = value || '{"cs_threshold": 0}' WHERE key = 'company'`);
  const po = idOf(await runAction(ctx, 'purchase_requisition', pr, 'make_po'));
  const poDoc = (await loadDoc(q, getDoctype('purchase_order'), po))!;
  await saveDoc(ctx, 'purchase_order', po, { values: { ...poDoc, supplier, vat_pct: 0 }, children: { items: poDoc.items.map((r: Row) => ({ ...r, rate: r.rate || 100 })) } });
  await approve('purchase_order', po);
  const ts = await q.one(`SELECT id FROM po_top_sheet WHERE project = $1`, [project]);
  if (ts) await approve('po_top_sheet', ts.id);
  await q.query(`UPDATE settings SET value = value || jsonb_build_object('cs_threshold', $1::numeric) WHERE key = 'company'`, [settings.cs_threshold ?? 0]);
  const grn = await approve('goods_receipt', idOf(await runAction(ctx, 'purchase_order', po, 'receive')));
  const pi = await approve('purchase_invoice', await make('purchase_invoice', { supplier, grn, project, bill_no: 'SUP-001', vat_pct: 0 }));
  const pay = idOf(await runAction(ctx, 'purchase_invoice', pi, 'pay'));
  await saveDoc(ctx, 'supplier_payment', pay, { values: { ...(await loadDoc(q, getDoctype('supplier_payment'), pay))!, account: bank } });
  await approve('supplier_payment', pay);
  await make('purchase_return', { grn, supplier, store: hq, project, reason: 'Damaged' }, { items: [{ item: i2.id, unit: i2.unit, qty: 1 }] });

  // Inventory
  const sr = await approve('store_requisition', await make('store_requisition', { project, store: hq, purpose: 'For the site' }, { items: [{ item: i1.id, unit: i1.unit, qty: 20 }] }));
  await approve('store_issue', idOf(await runAction(ctx, 'store_requisition', sr, 'issue')));
  await make('stock_transfer', { from_store: hq, to_store: site }, { items: [{ item: i1.id, unit: i1.unit, qty: 10 }] });
  await make('stock_count', { store: hq }, { items: [{ item: i2.id, unit: i2.unit, counted_qty: 39 }] });
  await make('gate_pass', { direction: 'Out', store: hq, project, purpose: 'Materials to site' }, { items: [{ description: 'Sample materials', qty: 1 }] });
  await make('stock_revaluation', { store: hq, item: i1.id, new_rate: Number(i1.current_price) || 100, reason: 'Sample price check' });

  // Accounts
  const exp = await acc('5390');
  await approve('voucher', await make('voucher', { voucher_type: 'Payment', date: t, narration: 'Sample office expense' }, { lines: [{ account: exp, debit: 2500 }, { account: cash, credit: 2500 }] }));
  await approve('staff_advance', await make('staff_advance', { employee: emp, purpose: 'Site expenses', amount: 5000, account: cash }));
  await make('expense_claim', { employee: emp, project, purpose: 'Site expenses' }, { lines: [{ account: exp, description: 'Small tools', amount: 1200 }] });
  await make('cheque', { direction: 'Received', cheque_no: '000123', account: bank, cheque_date: addDays(t, 5), amount: 10000, party: client });
  await make('budget', { fiscal_year: `${t.slice(0, 4)}`, project }, { lines: [{ account: exp, amount: 100000 }] });
  await make('lc', { lc_number: 'LC-SAMPLE-1', supplier, account: bank, amount_fc: 1000, exchange_rate: 120 }, { costs: [{ description: 'Bank charges', amount: 1500 }] });
  await approve('fixed_asset', await make('fixed_asset', { name: 'Office laptop', asset_account: await acc('1520'), purchase_date: t, cost: 85000, rate_pct: 30, paid_from: bank }));

  // HR
  if (!(await q.one(`SELECT 1 FROM holiday LIMIT 1`))) await make('holiday', { date: `${t.slice(0, 4)}-12-16`, name: 'Victory Day' });
  await make('attendance', { employee: emp, date: t, status: 'Present', check_in: new Date().toISOString() });
  const lt = (await q.one(`SELECT id FROM leave_type WHERE NOT COALESCE(needs_cover, false) ORDER BY id LIMIT 1`))!.id;
  await make('leave_application', { employee: emp, leave_type: lt, from_date: addDays(t, 10), to_date: addDays(t, 10), reason: 'Family event' });
  await make('movement', { employee: emp, date: t, from_time: '11:00', to_time: '13:00', purpose: 'Client meeting' });
  const route = await make('conveyance_route', { from_place: 'Head office', to_place: 'Sample Project site', mode: 'CNG', amount: 250, both_ways: true });
  await make('conveyance_claim', { employee: emp, project, purpose: 'Site visit' }, { lines: [{ route, trips: 2 }] });
  await make('employee_loan', { employee: emp, kind: 'Salary advance', amount: 10000, monthly_deduction: 2000, account: cash });
  await make('salary_adjustment', { employee: emp, kind: 'Bonus', month, amount: 5000, reason: 'Sample bonus' });
  await make('payroll_run', { month: addDays(`${month}-01`, -1).slice(0, 7) });
  await make('separation', { employee: emp, kind: 'Resignation', last_day: addDays(t, 60), reason: 'Sample (draft only)' });
}
