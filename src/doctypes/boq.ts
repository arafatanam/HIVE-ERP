// BOQ (HIVE Quant inside the ERP) and Bill: the costing chain BOQ → Bill → Engineering → Procurement → Bill → Accounts.
import { invoiceValues } from '@/lib/invoice';
import { UserError, type Ctx, type Doctype, type DocAction } from './types';
import type { Row } from '@/db';
import { data, text, int, float, currency, percent, date, datetime, check, link, json, unit, project, client } from './fields';
import { createDoc, updateFields } from '@/lib/docs';
import { loadBoq } from '@/lib/boq-server';
import { notify, usersWithRole } from '@/lib/core';
import { D, round2 } from '@/lib/util';

export const analysis: Doctype = {
  key: 'analysis', table: 'analysis', label: 'Analysis', plural: 'Rate analyses', module: 'boq', titleField: 'title', showNo: true,
  defaultStatus: 'Active', editableStatuses: ['Active'], order: 't.no',
  fields: [
    data('code', 'Code', { required: true, inList: true, help: 'Unique, like P1, C2, F1.' }),
    data('title', 'Title', { required: true, inList: true }),
    float('basis', 'Taking quantity', { required: true, default: 1, inList: true, help: 'Rate = (materials + labour and other) ÷ this quantity.' }),
    unit({ required: true, inList: true }),
    text('description', 'Description for the BOQ', { required: true, wide: true, help: 'This text is final: BOQ lines always show it and cannot change it.' }),
    percent('ait_pct', 'AIT % (default for BOQ lines)'),
    percent('vat_pct', 'VAT % on lines (leave 0 to put VAT on the package summary instead)'),
  ],
  children: [
    { name: 'materials', label: 'Materials (priced from the price list)', table: 'analysis_material', fields: [
      link('item', 'Material', 'item', { required: true, fetch: { unit: 'unit' } }),
      float('qty', 'Quantity', { required: true }),
      unit({ required: true }),
    ] },
    { name: 'labor', label: 'Labour and other charges', table: 'analysis_labor', fields: [
      data('name', 'Description', { required: true }),
      float('qty', 'Quantity', { required: true }),
      unit({ required: true }),
      currency('price', 'Price', { required: true }),
      currency('total', 'Total', { calc: 'qty * price', readOnly: true }),
    ] },
  ],
  async validate({ q }, d) {
    d.code = String(d.code).trim().toUpperCase();
    d.no = d.code;
    if (Number(d.basis) <= 0) throw new UserError('The taking quantity must be above 0.');
    for (const m of d.materials as Row[]) {
      const it = await q.one(`SELECT i.unit, u.type, u.factor FROM item i JOIN unit u ON u.id = i.unit WHERE i.id = $1`, [m.item]);
      const mu = await q.one(`SELECT type, factor FROM unit WHERE id = $1`, [m.unit]);
      if (it && mu && m.unit !== it.unit && (it.type !== mu.type || !it.factor || !mu.factor)) {
        throw new UserError('A material can only be measured in a unit of the same kind as its price unit.');
      }
    }
  },
};

export const boq: Doctype = {
  key: 'boq', table: 'boq', label: 'BOQ', plural: 'Project BOQs', module: 'boq', prefix: 'HQ', titleField: 'name', editor: '/boq/',
  statuses: ['Draft', 'Locked'], editableStatuses: ['Draft'], projectField: 'project',
  fields: [
    data('name', 'Project name', { required: true, inList: true }),
    data('client_name', 'Client', { inList: true }),
    client(),
    link('lead', 'Lead', 'lead', { readOnly: true }),
    project({ help: 'A project can have several BOQs, for example extra works or later phases.' }),
    data('site', 'Site'),
    date('date', 'Project date', { required: true, default: 'today', inList: true }),
    date('price_date', 'Rates as of', { default: 'today' }),
    percent('vat_pct', 'VAT % on the package summary'),
    check('show_empty', 'List packages with no items on the summary'),
    datetime('locked_at', 'Locked at', { readOnly: true }),
    currency('grand_total', 'Grand total', { readOnly: true, inList: true }),
  ],
  children: [
    { name: 'sections', label: 'Packages', table: 'boq_section', fields: [link('package', 'Package', 'package', { required: true }), data('remarks', 'Remarks')] },
    { name: 'lines', label: 'Lines', table: 'boq_line', fields: [
      int('section_id', 'Section', { required: true }),
      link('analysis', 'Analysis', 'analysis'),
      data('code', 'Code'),
      text('description', 'Description'),
      unit(),
      float('qty', 'Qty'),
      currency('rate', 'Rate'),
      percent('ait_pct', 'AIT %'),
      percent('vat_pct', 'VAT %'),
      json('snap', 'Analysis snapshot'),
      json('frozen', 'Frozen at lock'),
    ] },
  ],
  actions: [
    {
      key: 'to_bill', label: 'Send to Bill for costing', primary: true,
      show: d => d.status === 'Locked' && !d.costing,
      async run(ctx, d) { return `/bill/${await makeCosting(ctx, d)}`; },
    },
  ],
};
boq.fields.push(link('costing', 'Costing (Bill)', 'costing', { readOnly: true }));

/* ---------------- Bill (costing) ---------------- */
async function makeCosting(ctx: Ctx, b: Row) {
  const L = await loadBoq(ctx.q, b.id);
  if (!L) throw new UserError('BOQ not found.');
  const lines = L.calc.sections.flatMap(s => s.lines.map(l => ({
    sl: l.sl, section: s.name, code: l.code ?? l.snap?.code ?? '', description: l.desc, unit: l.unit ?? l.snap?.unit ?? null,
    boq_qty: l.qty, boq_rate: l.rate, boq_amount: l.base, qty: l.qty, rate: l.rate,
  })));
  const id = await createDoc(ctx, 'costing', { boq: b.id, project: b.project, title: b.name }, { lines });
  await updateFields(ctx.q, 'boq', b.id, { costing: id });
  await notify(ctx.q, await usersWithRole(ctx.q, 'Bill'), `BOQ ${b.no} is ready for costing`, `/bill/${id}`);
  return id;
}

export const COSTING_STAGES = ['Bill draft', 'Engineering', 'Procurement', 'Bill final', 'Sent to accounts'];
const EDIT_ROLE: Record<string, string> = { 'Bill draft': 'Bill', Engineering: 'Engineering', 'Bill final': 'Bill' };
const boss = (u: Ctx['user']) => u.roles.includes('Management') || u.roles.includes('Administrator');
const hasRole = (u: Ctx['user'], r: string) => u.roles.includes(r) || boss(u);

async function snapshot(ctx: Ctx, d: Row, label: string) {
  await ctx.q.query(
    `INSERT INTO doc_versions (doctype, doc_id, version, label, data, user_id)
     VALUES ('costing', $1, (SELECT COALESCE(MAX(version),0)+1 FROM doc_versions WHERE doctype='costing' AND doc_id=$1), $2, $3, $4)`,
    [d.id, label, JSON.stringify({ total_cost: d.total_cost, lines: d.lines }), ctx.user.id]);
}
async function costingWithLines(ctx: Ctx, id: number) {
  const d = (await ctx.q.one(`SELECT * FROM costing WHERE id = $1`, [id]))!;
  d.lines = await ctx.q.query(`SELECT * FROM costing_line WHERE parent_id = $1 ORDER BY idx`, [id]);
  return d;
}
const move = (key: string, label: string, from: string, to: string, role: string, versionLabel: string, opts: Partial<DocAction> = {}): DocAction => ({
  key, label, primary: !opts.danger, ...opts,
  show: (d, u) => d.status === from && hasRole(u, role),
  async run(ctx, d, input) {
    const full = await costingWithLines(ctx, d.id);
    await snapshot(ctx, full, `${versionLabel}${input ? ` — ${input}` : ''} (${ctx.user.full_name})`);
    await ctx.q.query(`UPDATE costing SET status = $1, locked = $2, updated_at = now() WHERE id = $3`, [to, to === 'Sent to accounts', d.id]);
    const nextRole = { 'Bill draft': 'Bill', Engineering: 'Engineering', Procurement: 'Procurement', 'Bill final': 'Bill', 'Sent to accounts': 'Accounts' }[to]!;
    await notify(ctx.q, await usersWithRole(ctx.q, nextRole), `Costing ${d.no} (${d.title}) is with ${to === 'Sent to accounts' ? 'Accounts' : to}`, `/bill/${d.id}`, input);
    if (to === 'Sent to accounts' && d.project) {
      // The confirmed bills (one per BOQ) together are the project's cost budget.
      await ctx.q.query(`UPDATE project SET project_cost = (SELECT COALESCE(SUM(total_cost), 0) FROM costing WHERE project = $1 AND status = 'Sent to accounts') WHERE id = $1`, [d.project]);
    }
  },
});

/** Accounts (or Bill) raises a client invoice on a Bill that reached Accounts; it opens as a draft client bill. */
const invoiceAction = (key: string, label: string, kind: 'Advance' | 'Final bill', input?: DocAction['input']): DocAction => ({
  key, label, input, primary: kind === 'Final bill',
  show: (d, u) => d.status === 'Sent to accounts' && (hasRole(u, 'Accounts') || hasRole(u, 'Bill')),
  async run(ctx, d, ask) {
    if (!d.project) throw new UserError('Link the BOQ to a project first: invoices are billed to the project\'s client.');
    const r = await invoiceValues(ctx.q, d.id, kind, ask);
    if ('error' in r) throw new UserError(r.error!);
    if (!r.values.client) throw new UserError('The project has no client.');
    return `/d/client_invoice/${await createDoc(ctx, 'client_invoice', r.values)}`;
  },
});

export const costing: Doctype = {
  key: 'costing', table: 'costing', label: 'Costing (Bill)', plural: 'Bills (costing)', module: 'bill', prefix: 'BL', titleField: 'title', editor: '/bill/',
  defaultStatus: 'Bill draft', statuses: COSTING_STAGES, editableStatuses: ['Bill draft', 'Engineering', 'Bill final'], projectField: 'project', noCreate: true,
  fields: [
    data('title', 'Project', { required: true, inList: true }),
    link('boq', 'BOQ', 'boq', { readOnly: true, inList: true }),
    project({ readOnly: true }),
    currency('total_boq', 'BOQ value', { sum: 'lines.boq_amount', readOnly: true, inList: true }),
    currency('total_cost', 'Costed value', { sum: 'lines.amount', readOnly: true, inList: true }),
    currency('margin', 'Margin', { calc: 'total_boq - total_cost', readOnly: true, inList: true }),
  ],
  children: [{ name: 'lines', label: 'Lines', table: 'costing_line', fields: [
    data('sl', 'SL', { readOnly: true }),
    data('section', 'Package', { readOnly: true }),
    data('code', 'Code', { readOnly: true }),
    text('description', 'Description', { readOnly: true }),
    unit({ readOnly: true }),
    float('boq_qty', 'BOQ qty', { readOnly: true }),
    currency('boq_rate', 'BOQ rate', { readOnly: true }),
    currency('boq_amount', 'BOQ amount', { readOnly: true }),
    float('qty', 'Cost qty'),
    currency('rate', 'Cost rate', { readOnly: true }), // Bill changes quantities only; the rate stays the BOQ's
    currency('amount', 'Cost amount', { calc: 'qty * rate', readOnly: true }),
    data('remark', 'Remark on change (optional)'),
  ] }],
  validate({ user: u }, d, old) {
    if (!old) return;
    const role = EDIT_ROLE[old.status];
    if (role && !hasRole(u, role)) throw new UserError(`At the ${old.status} stage only ${role} can edit the costing.`);
  },
  actions: [
    move('bill_confirm', 'Bill confirmed → Engineering', 'Bill draft', 'Engineering', 'Bill', 'Bill confirmed'),
    move('eng_confirm', 'Engineering confirms → Procurement', 'Engineering', 'Procurement', 'Engineering', 'Engineering confirmed'),
    move('eng_back', 'Send back to Bill', 'Engineering', 'Bill draft', 'Engineering', 'Returned by Engineering', { danger: true, input: { label: 'What needs fixing?', required: true } }),
    move('proc_done', 'Checked → back to Bill for final confirmation', 'Procurement', 'Bill final', 'Procurement', 'Checked by Procurement', { input: { label: 'Comments on prices and availability' } }),
    move('final', 'Final confirmation → Accounts', 'Bill final', 'Sent to accounts', 'Bill', 'Final confirmation'),
    invoiceAction('adv_invoice', 'Raise advance invoice', 'Advance', { label: 'Advance before VAT: an amount, or a % of the bill such as 30%', required: true }),
    invoiceAction('invoice', 'Raise invoice', 'Final bill'),
  ],
};

/** Per-package comparison: BOQ value, costed value, difference and margin. */
export function packageCompare(lines: Row[]) {
  const m = new Map<string, { boq: number; cost: number }>();
  for (const l of lines) {
    const k = l.section ?? '';
    const e = m.get(k) ?? { boq: 0, cost: 0 };
    e.boq += Number(l.boq_amount) || 0; e.cost += Number(l.amount) || 0;
    m.set(k, e);
  }
  return [...m].map(([name, v]) => ({ name, boq: round2(v.boq), cost: round2(v.cost), diff: round2(v.boq - v.cost), margin: v.boq ? round2((v.boq - v.cost) / v.boq * 100) : 0 }));
}

