// Purchase: requisition → approvals → (comparative statement) → many POs per project → PO top sheet
// → goods received → supplier bill → payment, plus purchase returns.
import { UserError, type Ctx, type Doctype } from './types';
import type { Row } from '@/db';
import { data, text, int, float, currency, percent, date, check, select, link, unit, user, item, supplier, project, store, cashBank, pdate, remarks, PAY_MODES } from './fields';
import { createDoc, loadDoc } from '@/lib/docs';
import { getDoctype } from '.';
import { submitForApproval } from '@/lib/approvals';
import { acct, moveStock, postGl } from '@/lib/ledger';
import { company, notify, usersWithRole } from '@/lib/core';
import { loadBoq } from '@/lib/boq-server';
import { materialNeeds } from '@/lib/boq';
import { D, m2, today } from '@/lib/util';

const OPEN_PO = ['Approved', 'Partially received'];

/* ---------------- Requisition ---------------- */
export const purchaseRequisition: Doctype = {
  key: 'purchase_requisition', table: 'purchase_requisition', label: 'Purchase requisition', plural: 'Purchase requisitions', module: 'purchase', prefix: 'PR',
  titleField: 'purpose', approval: true, projectField: 'project', statuses: ['Draft', 'In approval', 'Approved', 'Rejected', 'Ordered', 'Cancelled'],
  fields: [
    project({ required: true, inList: true, filter: true }),
    store('store', 'Deliver to store'),
    pdate(),
    date('required_date', 'Required by', { required: true, inList: true }),
    user('requested_by', 'Requested by', { default: 'me', inList: true }),
    data('purpose', 'Purpose', { wide: true }),
    check('over_budget', 'Over the BOQ quantity', { readOnly: true, inList: true }),
    text('budget_note', 'Budget check', { readOnly: true, wide: true }),
  ],
  children: [{ name: 'items', label: 'Items', table: 'purchase_requisition_item', fields: [
    item({ fetch: { unit: 'unit' } }),
    data('description', 'Specification'),
    unit(),
    float('qty', 'Qty', { required: true }),
    float('boq_qty', 'BOQ qty', { readOnly: true }),
    float('requested_before', 'Already requested', { readOnly: true }),
    date('required_date', 'Needed by'),
    data('remark', 'Remark'),
    float('ordered_qty', 'Ordered', { readOnly: true }),
  ] }],
  async validate({ q }, d, old) {
    // Show the BOQ quantity and what was already requested; flag anything over.
    const p = await q.one(`SELECT boq FROM project WHERE id = $1`, [d.project]);
    let need = new Map<number, number>();
    if (p?.boq) { const b = await loadBoq(q, p.boq); if (b) need = materialNeeds(b.ctx, b.lines); }
    const before = await q.query(
      `SELECT i.item, SUM(i.qty)::float8 AS qty FROM purchase_requisition_item i JOIN purchase_requisition r ON r.id = i.parent_id
       WHERE r.project = $1 AND r.status NOT IN ('Rejected','Cancelled') AND r.id <> $2 GROUP BY i.item`, [d.project, old?.id ?? 0]);
    const prev = new Map(before.map(r => [r.item, Number(r.qty)]));
    const over: string[] = [];
    for (const r of d.items as Row[]) {
      r.boq_qty = need.has(r.item) ? need.get(r.item)!.toFixed(3) : null;
      r.requested_before = String(prev.get(r.item) ?? 0);
      if (r.boq_qty != null && Number(r.requested_before) + Number(r.qty) > Number(r.boq_qty) + 1e-6) {
        const it = await q.one(`SELECT name FROM item WHERE id = $1`, [r.item]);
        over.push(`${it?.name}: ${Number(r.requested_before) + Number(r.qty)} requested against ${Number(r.boq_qty)} in the BOQ`);
      }
    }
    if (!(d.items as Row[]).length) throw new UserError('Add at least one item.');
    d.over_budget = over.length > 0;
    d.budget_note = over.length ? `Over the BOQ: ${over.join('; ')}.` : p?.boq ? 'Within the BOQ quantities.' : 'This project has no BOQ to check against.';
  },
  actions: [
    { key: 'make_po', label: 'Make a purchase order', primary: true, show: d => d.status === 'Approved' || d.status === 'Ordered',
      async run(ctx, d) {
        const items = (await ctx.q.query(`SELECT * FROM purchase_requisition_item WHERE parent_id = $1 ORDER BY idx`, [d.id]))
          .filter(r => Number(r.qty) > Number(r.ordered_qty ?? 0))
          .map(r => ({ item: r.item, description: r.description, unit: r.unit, qty: D(r.qty).minus(D(r.ordered_qty)).toString(), rate: null }));
        if (!items.length) throw new UserError('Everything on this requisition is already ordered.');
        for (const it of items) it.rate = (await ctx.q.one(`SELECT current_price FROM item WHERE id = $1`, [it.item]))?.current_price ?? 0;
        const id = await createDoc(ctx, 'purchase_order', { project: d.project, requisition: d.id, store: d.store, date: today(), delivery_date: d.required_date }, { items });
        return `/d/purchase_order/${id}`;
      } },
    { key: 'make_cs', label: 'Comparative statement', show: d => d.status === 'Approved',
      async run(ctx, d) {
        const items = await ctx.q.query(`SELECT item, qty FROM purchase_requisition_item WHERE parent_id = $1 ORDER BY idx`, [d.id]);
        const id = await createDoc(ctx, 'comparative_statement', { requisition: d.id, project: d.project, date: today() }, { quotes: items.map(i => ({ item: i.item, qty: i.qty })) });
        return `/d/comparative_statement/${id}`;
      } },
  ],
};

/* ---------------- Comparative statement ---------------- */
export const comparativeStatement: Doctype = {
  key: 'comparative_statement', table: 'comparative_statement', label: 'Comparative statement', plural: 'Comparative statements', module: 'purchase', prefix: 'CS',
  titleField: 'note', approval: true, amountField: 'selected_total', projectField: 'project',
  fields: [
    link('requisition', 'Requisition', 'purchase_requisition', { inList: true, readOnly: true }),
    project({ required: true, inList: true }),
    pdate(),
    data('note', 'Note', { wide: true }),
    currency('selected_total', 'Selected total', { readOnly: true, inList: true }),
  ],
  children: [{ name: 'quotes', label: 'Quotations (one row per supplier per item; tick the chosen ones)', table: 'cs_quote', fields: [
    supplier(),
    item({ fetch: {} }),
    float('qty', 'Qty', { required: true }),
    currency('rate', 'Rate quoted'),
    currency('amount', 'Amount', { calc: 'qty * rate', readOnly: true }),
    int('delivery_days', 'Delivery (days)'),
    data('terms', 'Terms'),
    { name: 'selected', label: 'Chosen', type: 'check' },
  ] }],
  validate(_c, d) {
    const sel = (d.quotes as Row[]).filter(r => r.selected);
    for (const r of sel) if (!r.supplier) throw new UserError('Every chosen row needs a supplier.');
    const per = new Map<number, number>();
    for (const r of sel) per.set(r.item, (per.get(r.item) ?? 0) + 1);
    if ([...per.values()].some(n => n > 1)) throw new UserError('Choose one supplier per item.');
    d.selected_total = m2(sel.reduce((a, r) => a.plus(D(r.amount)), D(0)));
  },
  actions: [{ key: 'make_pos', label: 'Make POs for the chosen suppliers', primary: true, show: d => d.status === 'Approved',
    async run(ctx, d) {
      const sel = (await ctx.q.query(`SELECT * FROM cs_quote WHERE parent_id = $1 AND selected ORDER BY idx`, [d.id]));
      const done = await ctx.q.one(`SELECT 1 FROM purchase_order WHERE cs = $1 AND status <> 'Cancelled' LIMIT 1`, [d.id]);
      if (done) throw new UserError('POs were already made from this statement.');
      const req = d.requisition ? await ctx.q.one(`SELECT store, required_date FROM purchase_requisition WHERE id = $1`, [d.requisition]) : null;
      for (const sup of [...new Set(sel.map(r => r.supplier))]) {
        const items = [];
        for (const r of sel.filter(x => x.supplier === sup)) items.push({ item: r.item, unit: (await ctx.q.one(`SELECT unit FROM item WHERE id = $1`, [r.item]))?.unit, qty: r.qty, rate: r.rate });
        await createDoc(ctx, 'purchase_order', { project: d.project, supplier: sup, requisition: d.requisition, cs: d.id, store: req?.store, date: today(), delivery_date: req?.required_date }, { items });
      }
      return `/d/purchase_order?cs=${d.id}`;
    } }],
};

/* ---------------- Purchase order ---------------- */
export const PO_STATUSES = ['Draft', 'In approval', 'Approved', 'Partially received', 'Completed', 'Rejected', 'Cancelled'];

async function refreshOrdered(q: Ctx['q'], reqId: number | null) {
  if (!reqId) return;
  await q.query(`UPDATE purchase_requisition_item ri SET ordered_qty = COALESCE((
      SELECT SUM(pi.qty) FROM purchase_order_item pi JOIN purchase_order po ON po.id = pi.parent_id
      WHERE po.requisition = $1 AND pi.item = ri.item AND po.status NOT IN ('Draft','Rejected','Cancelled')), 0)
    WHERE ri.parent_id = $1`, [reqId]);
  const left = await q.one(`SELECT 1 FROM purchase_requisition_item WHERE parent_id = $1 AND qty > COALESCE(ordered_qty,0) LIMIT 1`, [reqId]);
  if (!left) await q.query(`UPDATE purchase_requisition SET status = 'Ordered' WHERE id = $1 AND status = 'Approved'`, [reqId]);
}

/** Make a top sheet of a project's signed POs that are not on one yet, and send it to the second signer group. */
export async function makeTopSheet(ctx: Ctx, projectId: number, force = false) {
  const { q } = ctx;
  if (!force) {
    const pending = await q.one(`SELECT 1 FROM purchase_order WHERE project = $1 AND status IN ('Draft','In approval') LIMIT 1`, [projectId]);
    if (pending) return null; // wait until all of the project's POs are signed
  }
  const pos = await q.query(`SELECT id, supplier, total, date FROM purchase_order WHERE project = $1 AND top_sheet IS NULL AND status IN ('Approved','Partially received','Completed') ORDER BY id`, [projectId]);
  if (!pos.length) return null;
  const p = await q.one(`SELECT project_cost FROM project WHERE id = $1`, [projectId]);
  const spent = await q.one(`SELECT COALESCE(SUM(total),0) AS s FROM po_top_sheet WHERE project = $1 AND status NOT IN ('Rejected','Cancelled')`, [projectId]);
  const id = await createDoc(ctx, 'po_top_sheet', { project: projectId, date: today(), budget: p?.project_cost ?? null, previous_total: spent?.s ?? 0 },
    { lines: pos.map(x => ({ po: x.id, supplier: x.supplier, po_date: x.date, amount: x.total })) });
  await q.query(`UPDATE purchase_order SET top_sheet = $1 WHERE id = ANY($2)`, [id, pos.map(x => x.id)]);
  const ts = await loadDoc(q, getDoctype('po_top_sheet'), id);
  await submitForApproval(ctx, getDoctype('po_top_sheet'), ts!);
  return id;
}

export const purchaseOrder: Doctype = {
  key: 'purchase_order', table: 'purchase_order', label: 'Purchase order', plural: 'Purchase orders', module: 'purchase', prefix: 'PO', titleField: 'payment_terms',
  approval: true, amountField: 'total', projectField: 'project', statuses: PO_STATUSES,
  fields: [
    project({ required: true, inList: true, filter: true }),
    supplier({ required: true, inList: true, filter: true }),
    link('requisition', 'Requisition', 'purchase_requisition', { readOnly: true }),
    link('cs', 'Comparative statement', 'comparative_statement', { readOnly: true }),
    pdate(),
    date('delivery_date', 'Delivery by'),
    store('store', 'Deliver to store'),
    data('payment_terms', 'Payment terms'),
    currency('budget', 'Budget for this PO', { help: 'A PO signer with edit rights may change it; the PO then goes back to be signed again.' }),
    currency('subtotal', 'Subtotal', { sum: 'items.amount', readOnly: true }),
    percent('vat_pct', 'VAT %'),
    currency('vat_amount', 'VAT', { calc: 'subtotal * vat_pct / 100', readOnly: true }),
    currency('total', 'Total', { calc: 'subtotal + vat_amount', readOnly: true, inList: true }),
    link('top_sheet', 'On top sheet', 'po_top_sheet', { readOnly: true, inList: true }),
    text('terms', 'Terms and conditions', { wide: true }),
  ],
  children: [{ name: 'items', label: 'Items', table: 'purchase_order_item', fields: [
    item(),
    data('description', 'Specification'),
    unit(),
    float('qty', 'Qty', { required: true }),
    currency('rate', 'Rate', { required: true }),
    currency('amount', 'Amount', { calc: 'qty * rate', readOnly: true }),
    float('received_qty', 'Received', { readOnly: true }),
  ] }],
  async validate({ q }, d) {
    if (!(d.items as Row[]).length) throw new UserError('Add at least one item.');
    const c = await company(q);
    if (c.cs_threshold > 0 && D(d.total).gt(c.cs_threshold) && !d.cs) {
      throw new UserError(`POs above ৳${c.cs_threshold.toLocaleString('en-IN')} need an approved comparative statement. Make one from the requisition, or ask Management to change the limit in Settings.`);
    }
    if (d.budget && D(d.total).gt(D(d.budget))) throw new UserError(`The PO total (${m2(d.total)}) is above its budget (${m2(d.budget)}).`);
  },
  async onApproved(ctx, d) {
    await refreshOrdered(ctx.q, d.requisition);
    if ((await company(ctx.q)).auto_top_sheet) await makeTopSheet(ctx, d.project);
  },
  actions: [
    { key: 'top_sheet', label: 'Make the top sheet now', show: d => OPEN_PO.includes(d.status) && !d.top_sheet,
      async run(ctx, d) { const id = await makeTopSheet(ctx, d.project, true); if (id) return `/d/po_top_sheet/${id}`; } },
    { key: 'receive', label: 'Receive goods', primary: true, show: d => OPEN_PO.includes(d.status),
      async run(ctx, d) {
        const id = await createDoc(ctx, 'goods_receipt', { po: d.id, supplier: d.supplier, project: d.project, store: d.store, date: today() });
        return `/d/goods_receipt/${id}`;
      } },
  ],
};

export const poTopSheet: Doctype = {
  key: 'po_top_sheet', table: 'po_top_sheet', label: 'PO top sheet', plural: 'PO top sheets', module: 'purchase', prefix: 'TS', titleField: 'note',
  approval: true, amountField: 'total', projectField: 'project', noCreate: true,
  fields: [
    project({ required: true, inList: true, readOnly: true }),
    pdate({ readOnly: true }),
    currency('budget', 'Project budget', { readOnly: true }),
    currency('previous_total', 'On earlier top sheets', { readOnly: true }),
    currency('total', 'This top sheet', { sum: 'lines.amount', readOnly: true, inList: true }),
    data('note', 'Note', { wide: true }),
  ],
  children: [{ name: 'lines', label: 'Purchase orders', table: 'po_top_sheet_line', readOnly: true, fields: [
    link('po', 'PO', 'purchase_order'), supplier(), date('po_date', 'PO date'), currency('amount', 'Amount'),
  ] }],
  async onApproved({ q }, d) {
    await notify(q, await usersWithRole(q, 'Accounts'), `PO top sheet ${d.no} is signed`, `/d/po_top_sheet/${d.id}`);
  },
  async onRejected({ q }, d) {
    // Rejected: free the POs so a corrected top sheet can be made.
    await q.query(`UPDATE purchase_order SET top_sheet = NULL WHERE top_sheet = $1`, [d.id]);
    await q.query(`UPDATE po_top_sheet SET status = 'Cancelled', locked = true WHERE id = $1`, [d.id]);
  },
};

/* ---------------- Goods received ---------------- */
async function refreshReceived(q: Ctx['q'], poId: number) {
  await q.query(`UPDATE purchase_order_item pi SET received_qty = COALESCE((
      SELECT SUM(g.qty) FROM goods_receipt_item g JOIN goods_receipt r ON r.id = g.parent_id
      WHERE r.po = $1 AND g.po_item = pi.id AND r.status = 'Approved'), 0)
      - COALESCE((SELECT SUM(ri.qty) FROM purchase_return_item ri JOIN purchase_return pr ON pr.id = ri.parent_id
      JOIN goods_receipt r ON r.id = pr.grn WHERE r.po = $1 AND ri.po_item = pi.id AND pr.status = 'Approved'), 0)
    WHERE pi.parent_id = $1`, [poId]);
  const s = await q.one(`SELECT bool_and(COALESCE(received_qty,0) >= qty) AS full, bool_or(COALESCE(received_qty,0) > 0) AS some FROM purchase_order_item WHERE parent_id = $1`, [poId]);
  await q.query(`UPDATE purchase_order SET status = $1 WHERE id = $2 AND status IN ('Approved','Partially received','Completed')`,
    [s?.full ? 'Completed' : s?.some ? 'Partially received' : 'Approved', poId]);
}

export const goodsReceipt: Doctype = {
  key: 'goods_receipt', table: 'goods_receipt', label: 'Goods received note', plural: 'Goods received', module: 'purchase', prefix: 'GRN', titleField: 'challan_no',
  approval: true, amountField: 'total', projectField: 'project',
  fields: [
    link('po', 'Purchase order', 'purchase_order', { required: true, inList: true, linkFilter: `status IN ('Approved','Partially received')`, fetch: { supplier: 'supplier', project: 'project', store: 'store' } }),
    supplier({ required: true, inList: true }),
    project({ inList: true }),
    store('store', 'Into store', { required: true }),
    pdate(),
    data('challan_no', 'Supplier challan no.'),
    currency('total', 'Value received', { sum: 'items.amount', readOnly: true, inList: true }),
    remarks(),
  ],
  children: [{ name: 'items', label: 'Items received', table: 'goods_receipt_item', fields: [
    item({ fetch: {} }),
    unit(),
    float('ordered_qty', 'Ordered', { readOnly: true }),
    float('received_before', 'Received before', { readOnly: true }),
    float('qty', 'Received now', { required: true }),
    currency('rate', 'Rate', { readOnly: true }),
    currency('amount', 'Amount', { calc: 'qty * rate', readOnly: true }),
    int('po_item', 'PO line', { readOnly: true, hidden: true }),
  ] }],
  async validate({ q }, d) {
    const lines = await q.query(`SELECT * FROM purchase_order_item WHERE parent_id = $1 ORDER BY idx`, [d.po]);
    if (!(d.items as Row[]).length) {
      // First save: bring in everything still to come on the PO.
      d.items = lines.filter(l => D(l.qty).gt(D(l.received_qty))).map((l, i) => ({
        idx: i, item: l.item, unit: l.unit, ordered_qty: l.qty, received_before: l.received_qty ?? 0, qty: D(l.qty).minus(D(l.received_qty)).toString(), rate: l.rate, po_item: l.id,
        amount: m2(D(l.qty).minus(D(l.received_qty)).times(D(l.rate))),
      }));
      d.total = m2((d.items as Row[]).reduce((a, r) => a.plus(D(r.amount)), D(0)));
      return;
    }
    for (const r of d.items as Row[]) {
      const l = lines.find(x => x.id === Number(r.po_item)) ?? lines.find(x => x.item === r.item);
      if (!l) throw new UserError('Every item must come from the purchase order.');
      r.po_item = l.id; r.rate = l.rate; r.ordered_qty = l.qty; r.received_before = l.received_qty ?? 0;
      r.amount = m2(D(r.qty).times(D(l.rate)));
      if (D(r.qty).gt(D(l.qty).minus(D(l.received_qty)).plus(0.0005))) throw new UserError(`More received than is left on the PO for one item (${D(l.qty).minus(D(l.received_qty))} left).`);
    }
    d.total = m2((d.items as Row[]).reduce((a, r) => a.plus(D(r.amount)), D(0)));
  },
  async onApproved({ q }, d) {
    const v = { doctype: 'goods_receipt', id: d.id, no: d.no, date: d.date };
    const items = await q.query(`SELECT g.*, i.item_type FROM goods_receipt_item g JOIN item i ON i.id = g.item WHERE g.parent_id = $1`, [d.id]);
    let stock = D(0), service = D(0);
    for (const r of items) {
      if (D(r.qty).lte(0)) continue;
      if (r.item_type === 'Service') { service = service.plus(D(r.amount)); continue; }
      stock = stock.plus(await moveStock(q, v, { item: r.item, store: d.store, qty: r.qty, rate: r.rate, project: d.project }));
    }
    await postGl(q, v, [
      { account: await acct(q, 'inventory'), debit: stock, project: d.project },
      { account: await acct(q, 'project_material'), debit: service, project: d.project },
      { account: await acct(q, 'srnb'), credit: stock.plus(service), party: d.supplier, project: d.project },
    ]);
    await refreshReceived(q, d.po);
  },
};

/* ---------------- Supplier bill, payment, return ---------------- */
export const purchaseInvoice: Doctype = {
  key: 'purchase_invoice', table: 'purchase_invoice', label: 'Supplier bill', plural: 'Supplier bills', module: 'purchase', prefix: 'PI', titleField: 'bill_no',
  approval: true, amountField: 'payable', projectField: 'project',
  fields: [
    supplier({ required: true, inList: true, filter: true }),
    link('po', 'Purchase order', 'purchase_order', { fetch: { supplier: 'supplier', project: 'project' } }),
    link('grn', 'Goods received note', 'goods_receipt', { linkFilter: `status = 'Approved'`, fetch: { supplier: 'supplier', project: 'project', po: 'po' } }),
    project({ inList: true }),
    pdate(),
    data('bill_no', "Supplier's bill no.", { inList: true }),
    date('due_date', 'Due date', { inList: true }),
    currency('subtotal', 'Subtotal', { sum: 'items.amount', readOnly: true }),
    percent('vat_pct', 'VAT %'),
    currency('vat_amount', 'VAT (input)', { calc: 'subtotal * vat_pct / 100', readOnly: true }),
    currency('total', 'Bill total', { calc: 'subtotal + vat_amount', readOnly: true }),
    currency('ait_withheld', 'AIT / VDS withheld by us'),
    currency('payable', 'Payable to supplier', { calc: 'total - ait_withheld', readOnly: true, inList: true }),
    remarks(),
  ],
  children: [{ name: 'items', label: 'Items', table: 'purchase_invoice_item', fields: [
    item({ fetch: { rate: 'current_price' } }),
    data('description', 'Description'),
    float('qty', 'Qty', { required: true }),
    currency('rate', 'Rate', { required: true }),
    currency('amount', 'Amount', { calc: 'qty * rate', readOnly: true }),
  ] }],
  async validate({ q }, d) {
    if (!(d.items as Row[]).length && d.grn) {
      d.items = (await q.query(`SELECT item, qty, rate FROM goods_receipt_item WHERE parent_id = $1 ORDER BY idx`, [d.grn])).map((r, i) => ({ idx: i, ...r, amount: m2(D(r.qty).times(D(r.rate))) }));
      d.subtotal = m2((d.items as Row[]).reduce((a, r) => a.plus(D(r.amount)), D(0)));
      d.vat_amount = m2(D(d.subtotal).times(D(d.vat_pct)).div(100));
      d.total = m2(D(d.subtotal).plus(D(d.vat_amount)));
      d.payable = m2(D(d.total).minus(D(d.ait_withheld)));
    }
    if (d.grn) {
      // Three-way match: the bill may not charge for more than was received.
      const got = await q.one(`SELECT COALESCE(SUM(amount),0) AS v FROM goods_receipt_item WHERE parent_id = $1`, [d.grn]);
      const billed = await q.one(`SELECT COALESCE(SUM(subtotal),0) AS v FROM purchase_invoice WHERE grn = $1 AND id <> $2 AND status NOT IN ('Rejected','Cancelled')`, [d.grn, d.id ?? 0]);
      if (D(d.subtotal).plus(D(billed?.v)).gt(D(got?.v).plus(1))) throw new UserError(`The bill (${m2(d.subtotal)}) is more than the goods received but not yet billed (${m2(D(got?.v).minus(D(billed?.v)))}).`);
    }
  },
  async onApproved({ q }, d) {
    await postGl(q, { doctype: 'purchase_invoice', id: d.id, no: d.no, date: d.date }, [
      { account: await acct(q, d.grn ? 'srnb' : 'project_material'), debit: d.subtotal, project: d.project, party: d.grn ? d.supplier : null },
      { account: await acct(q, 'vat_input'), debit: d.vat_amount, project: d.project },
      { account: await acct(q, 'payable'), credit: d.payable, party: d.supplier, project: d.project, remarks: d.bill_no ? `Bill ${d.bill_no}` : null },
      { account: await acct(q, 'ait_payable'), credit: d.ait_withheld, project: d.project },
    ]);
  },
  actions: [{ key: 'pay', label: 'Pay this bill', primary: true, show: d => d.status === 'Approved',
    async run(ctx, d) {
      const paid = await ctx.q.one(`SELECT COALESCE(SUM(amount),0) AS v FROM supplier_payment WHERE invoice = $1 AND status NOT IN ('Rejected','Cancelled')`, [d.id]);
      const id = await createDoc(ctx, 'supplier_payment', { supplier: d.supplier, project: d.project, invoice: d.id, date: today(), mode: 'Bank', amount: D(d.payable).minus(D(paid?.v)).toString() });
      return `/d/supplier_payment/${id}`;
    } }],
};

export const supplierPayment: Doctype = {
  key: 'supplier_payment', table: 'supplier_payment', label: 'Supplier payment', plural: 'Supplier payments', module: 'purchase', prefix: 'SP', titleField: 'reference',
  approval: true, amountField: 'amount', projectField: 'project',
  fields: [
    supplier({ required: true, inList: true, filter: true }),
    project({ inList: true }),
    link('invoice', 'Against bill', 'purchase_invoice', { linkFilter: `status = 'Approved'`, fetch: { supplier: 'supplier', project: 'project' } }),
    check('is_advance', 'Advance (no bill yet)'),
    pdate(),
    select('mode', 'Paid by', PAY_MODES, { required: true, default: 'Bank', inList: true }),
    cashBank({ required: true }),
    data('reference', 'Cheque / transaction no.'),
    date('cheque_date', 'Cheque date'),
    currency('amount', 'Amount', { required: true, inList: true }),
    remarks(),
  ],
  async onApproved(ctx, d) {
    const { q } = ctx;
    await postGl(q, { doctype: 'supplier_payment', id: d.id, no: d.no, date: d.date }, [
      { account: await acct(q, 'payable'), debit: d.amount, party: d.supplier, project: d.project, remarks: d.is_advance ? 'Advance' : null },
      { account: d.account, credit: d.amount, project: d.project },
    ]);
    if (d.mode === 'Cheque') await createDoc(ctx, 'cheque', { direction: 'Issued', party: d.supplier, account: d.account, cheque_no: d.reference, cheque_date: d.cheque_date ?? d.date, amount: d.amount, ref: d.no, status: 'Pending' });
  },
};

export const purchaseReturn: Doctype = {
  key: 'purchase_return', table: 'purchase_return', label: 'Purchase return', plural: 'Purchase returns', module: 'purchase', prefix: 'PRT', titleField: 'reason',
  approval: true, amountField: 'total', projectField: 'project',
  fields: [
    link('grn', 'Goods received note', 'goods_receipt', { required: true, linkFilter: `status = 'Approved'`, fetch: { supplier: 'supplier', project: 'project', store: 'store' }, inList: true }),
    supplier({ required: true, inList: true }),
    project(),
    store('store', 'From store', { required: true }),
    pdate(),
    select('reason', 'Reason', ['Short', 'Damaged', 'Wrong item', 'Other'], { required: true, inList: true }),
    currency('total', 'Credit from supplier', { sum: 'items.amount', readOnly: true, inList: true }),
    remarks(),
  ],
  children: [{ name: 'items', label: 'Items returned', table: 'purchase_return_item', fields: [
    item({ fetch: {} }),
    float('qty', 'Qty', { required: true }),
    currency('rate', 'Rate', { readOnly: true }),
    currency('amount', 'Amount', { calc: 'qty * rate', readOnly: true }),
    int('po_item', 'PO line', { readOnly: true, hidden: true }),
  ] }],
  async validate({ q }, d) {
    const got = await q.query(`SELECT * FROM goods_receipt_item WHERE parent_id = $1`, [d.grn]);
    for (const r of d.items as Row[]) {
      const g = got.find(x => x.item === r.item);
      if (!g) throw new UserError('Only items on the goods received note can be returned.');
      if (D(r.qty).gt(D(g.qty))) throw new UserError('More returned than was received.');
      r.rate = g.rate; r.po_item = g.po_item; r.amount = m2(D(r.qty).times(D(g.rate)));
    }
    d.total = m2((d.items as Row[]).reduce((a, r) => a.plus(D(r.amount)), D(0)));
  },
  async onApproved({ q }, d) {
    const v = { doctype: 'purchase_return', id: d.id, no: d.no, date: d.date };
    let out = D(0);
    for (const r of await q.query(`SELECT * FROM purchase_return_item WHERE parent_id = $1`, [d.id])) {
      out = out.plus((await moveStock(q, v, { item: r.item, store: d.store, qty: D(r.qty).neg().toString(), rate: r.rate, project: d.project })).neg());
    }
    // The supplier owes us the purchase price; any gap to average stock cost goes to stock adjustment.
    // Before their bill is booked the return reduces "received not billed"; after, it reduces what we owe them.
    const billed = await q.one(`SELECT 1 FROM purchase_invoice WHERE grn = $1 AND status = 'Approved' LIMIT 1`, [d.grn]);
    await postGl(q, v, [
      { account: await acct(q, billed ? 'payable' : 'srnb'), debit: d.total, party: d.supplier, project: d.project, remarks: d.reason },
      { account: await acct(q, 'inventory'), credit: out, project: d.project },
      { account: await acct(q, 'stock_adjustment'), credit: D(d.total).minus(out), project: d.project },
    ]);
    const g = await q.one(`SELECT po FROM goods_receipt WHERE id = $1`, [d.grn]);
    if (g?.po) await refreshReceived(q, g.po);
  },
};

