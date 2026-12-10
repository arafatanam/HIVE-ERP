// Inventory: store requisition → issue to project, transfers between stores, stock counts, gate passes, revaluation.
import { UserError, type Doctype } from './types';
import type { Row } from '@/db';
import { data, float, currency, check, select, link, unit, user, item, project, store, pdate, remarks } from './fields';
import { createDoc } from '@/lib/docs';
import { acct, moveStock, postGl, stockBalance } from '@/lib/ledger';
import { D, m2, today } from '@/lib/util';

const v = (dt: string, d: Row) => ({ doctype: dt, id: d.id, no: d.no, date: d.date });

export const storeRequisition: Doctype = {
  key: 'store_requisition', table: 'store_requisition', label: 'Store requisition', plural: 'Store requisitions', module: 'inventory', prefix: 'SR',
  titleField: 'purpose', approval: true, projectField: 'project', statuses: ['Draft', 'In approval', 'Approved', 'Issued', 'Rejected'],
  fields: [
    project({ required: true, inList: true }),
    store('store', 'Issue from store', { required: true, inList: true }),
    pdate(),
    data('purpose', 'Purpose', { wide: true }),
    user('requested_by', 'Requested by', { default: 'me' }),
  ],
  children: [{ name: 'items', label: 'Items', table: 'store_requisition_item', fields: [
    item({ fetch: { unit: 'unit' } }), unit(), float('qty', 'Qty', { required: true }), data('remark', 'Remark'),
  ] }],
  actions: [{ key: 'issue', label: 'Issue the items', primary: true, show: d => d.status === 'Approved',
    async run(ctx, d) {
      const items = await ctx.q.query(`SELECT item, unit, qty FROM store_requisition_item WHERE parent_id = $1 ORDER BY idx`, [d.id]);
      const id = await createDoc(ctx, 'store_issue', { store: d.store, project: d.project, requisition: d.id, date: today() }, { items });
      return `/d/store_issue/${id}`;
    } }],
};

export const storeIssue: Doctype = {
  key: 'store_issue', table: 'store_issue', label: 'Store issue', plural: 'Store issues', module: 'inventory', prefix: 'SI', titleField: 'remarks',
  approval: true, projectField: 'project',
  fields: [
    store('store', 'From store', { required: true, inList: true }),
    project({ required: true, inList: true }),
    link('requisition', 'Store requisition', 'store_requisition', { readOnly: true }),
    pdate(),
    currency('total', 'Cost charged to the project', { readOnly: true, inList: true }),
    remarks(),
  ],
  children: [{ name: 'items', label: 'Items', table: 'store_issue_item', fields: [
    item({ fetch: { unit: 'unit' } }), unit(), float('qty', 'Qty', { required: true }), currency('rate', 'Average cost', { readOnly: true }), currency('amount', 'Cost', { readOnly: true }),
  ] }],
  async validate({ q }, d) {
    for (const r of d.items as Row[]) {
      const b = await stockBalance(q, r.item, d.store);
      if (b.qty.lt(D(r.qty))) { const it = await q.one(`SELECT name FROM item WHERE id = $1`, [r.item]); throw new UserError(`Only ${b.qty} of ${it?.name} in this store.`); }
      r.rate = b.qty.gt(0) ? m2(b.value.div(b.qty)) : '0';
      r.amount = m2(D(r.rate).times(D(r.qty)));
    }
    d.total = m2((d.items as Row[]).reduce((a, r) => a.plus(D(r.amount)), D(0)));
  },
  async onApproved({ q }, d) {
    let value = D(0);
    for (const r of await q.query(`SELECT * FROM store_issue_item WHERE parent_id = $1 ORDER BY idx`, [d.id])) {
      value = value.plus((await moveStock(q, v('store_issue', d), { item: r.item, store: d.store, qty: D(r.qty).neg().toString(), project: d.project })).neg());
    }
    await postGl(q, v('store_issue', d), [
      { account: await acct(q, 'project_material'), debit: value, project: d.project, remarks: 'Materials issued to site' },
      { account: await acct(q, 'inventory'), credit: value, project: d.project },
    ]);
    await q.query(`UPDATE store_issue SET total = $1 WHERE id = $2`, [m2(value), d.id]);
    if (d.requisition) await q.query(`UPDATE store_requisition SET status = 'Issued' WHERE id = $1`, [d.requisition]);
  },
};

export const stockTransfer: Doctype = {
  key: 'stock_transfer', table: 'stock_transfer', label: 'Stock transfer', plural: 'Stock transfers', module: 'inventory', prefix: 'ST', titleField: 'remarks',
  approval: true, statuses: ['Draft', 'In approval', 'Approved', 'Sent', 'Received', 'Rejected'],
  fields: [
    store('from_store', 'From store', { required: true, inList: true }),
    store('to_store', 'To store', { required: true, inList: true }),
    pdate(),
    data('vehicle', 'Vehicle / carried by'),
    remarks(),
  ],
  children: [{ name: 'items', label: 'Items', table: 'stock_transfer_item', fields: [item({ fetch: { unit: 'unit' } }), unit(), float('qty', 'Qty', { required: true })] }],
  validate(_c, d) { if (d.from_store === d.to_store) throw new UserError('Pick two different stores.'); },
  actions: [
    { key: 'send', label: 'Send (goods leave the store)', primary: true, show: d => d.status === 'Approved',
      async run({ q }, d) {
        for (const r of await q.query(`SELECT * FROM stock_transfer_item WHERE parent_id = $1`, [d.id])) {
          const out = await moveStock(q, { doctype: 'stock_transfer', id: d.id, no: d.no }, { item: r.item, store: d.from_store, qty: D(r.qty).neg().toString() });
          await q.query(`UPDATE stock_transfer_item SET value = $1 WHERE id = $2`, [m2(out.neg()), r.id]);
        }
        await q.query(`UPDATE stock_transfer SET status = 'Sent' WHERE id = $1`, [d.id]);
      } },
    { key: 'receive', label: 'Received at the other store', primary: true, show: d => d.status === 'Sent',
      async run({ q }, d) {
        for (const r of await q.query(`SELECT * FROM stock_transfer_item WHERE parent_id = $1`, [d.id])) {
          await moveStock(q, { doctype: 'stock_transfer', id: d.id, no: d.no }, { item: r.item, store: d.to_store, qty: r.qty, value: r.value });
        }
        await q.query(`UPDATE stock_transfer SET status = 'Received' WHERE id = $1`, [d.id]);
      } },
  ],
};
stockTransfer.children![0].fields.push(currency('value', 'Value moved', { readOnly: true }));

export const stockCount: Doctype = {
  key: 'stock_count', table: 'stock_count', label: 'Stock count', plural: 'Stock counts & opening stock', module: 'inventory', prefix: 'SC', titleField: 'remarks',
  approval: true,
  fields: [
    store('store', 'Store', { required: true, inList: true }),
    pdate(),
    check('opening', 'Opening stock (rate is the value per unit)'),
    currency('difference_value', 'Value of differences', { readOnly: true, inList: true }),
    remarks(),
  ],
  children: [{ name: 'items', label: 'Counted items', table: 'stock_count_item', fields: [
    item({ fetch: { rate: 'current_price', unit: 'unit' } }),
    unit(),
    float('system_qty', 'In the books', { readOnly: true }),
    float('counted_qty', 'Counted', { required: true }),
    float('difference', 'Difference', { calc: 'counted_qty - system_qty', readOnly: true }),
    currency('rate', 'Rate for gains'),
  ] }],
  async validate({ q }, d) {
    let val = D(0);
    for (const r of d.items as Row[]) {
      const b = await stockBalance(q, r.item, d.store);
      r.system_qty = b.qty.toString();
      r.difference = D(r.counted_qty).minus(b.qty).toString();
      const avg = b.qty.gt(0) ? b.value.div(b.qty) : D(r.rate);
      val = val.plus(D(r.difference).times(D(r.difference).gt(0) && !b.qty.gt(0) ? D(r.rate) : avg));
    }
    d.difference_value = m2(val);
  },
  async onApproved({ q }, d) {
    let val = D(0);
    for (const r of await q.query(`SELECT * FROM stock_count_item WHERE parent_id = $1`, [d.id])) {
      const b = await stockBalance(q, r.item, d.store), diff = D(r.counted_qty).minus(b.qty);
      if (diff.eq(0)) continue;
      const rate = diff.gt(0) && (d.opening || !b.qty.gt(0)) ? r.rate : b.qty.gt(0) ? b.value.div(b.qty).toString() : r.rate;
      val = val.plus(await moveStock(q, v('stock_count', d), { item: r.item, store: d.store, qty: diff.toString(), rate, allowNegative: true }));
    }
    // Opening stock is matched against equity; a count difference is a gain or loss.
    await postGl(q, v('stock_count', d), [
      { account: await acct(q, 'inventory'), debit: val },
      { account: await acct(q, d.opening ? 'retained_earnings' : 'stock_adjustment'), credit: val, remarks: d.opening ? 'Opening stock' : 'Stock count difference' },
    ]);
  },
};

export const gatePass: Doctype = {
  key: 'gate_pass', table: 'gate_pass', label: 'Gate pass', plural: 'Gate passes', module: 'inventory', prefix: 'GP', titleField: 'purpose',
  approval: true, projectField: 'project',
  fields: [
    select('direction', 'Direction', ['Out', 'In'], { required: true, inList: true }),
    store('store', 'Store / gate', { required: true, inList: true }),
    project(),
    pdate(),
    data('carried_by', 'Carried by', { inList: true }),
    data('vehicle', 'Vehicle no.'),
    data('purpose', 'Purpose', { wide: true }),
    check('returnable', 'Returnable'),
  ],
  children: [{ name: 'items', label: 'Items', table: 'gate_pass_item', fields: [link('item', 'Item', 'item'), data('description', 'Description', { required: true }), float('qty', 'Qty', { required: true }), unit()] }],
};

export const stockRevaluation: Doctype = {
  key: 'stock_revaluation', table: 'stock_revaluation', label: 'Stock revaluation', plural: 'Stock revaluations', module: 'inventory', prefix: 'RV', titleField: 'reason',
  approval: true,
  fields: [
    store('store', 'Store', { required: true, inList: true }),
    item({ fetch: {}, inList: true }),
    pdate(),
    float('qty', 'Quantity in store', { readOnly: true }),
    currency('old_rate', 'Current average rate', { readOnly: true }),
    currency('new_rate', 'New rate', { required: true }),
    currency('change', 'Change in value', { readOnly: true, inList: true }),
    data('reason', 'Reason', { required: true, wide: true }),
  ],
  async validate({ q }, d) {
    const b = await stockBalance(q, d.item, d.store);
    if (!b.qty.gt(0)) throw new UserError('There is no stock of this item in the store.');
    d.qty = b.qty.toString(); d.old_rate = m2(b.value.div(b.qty));
    d.change = m2(D(d.new_rate).times(b.qty).minus(b.value));
  },
  async onApproved({ q }, d) {
    const b = await stockBalance(q, d.item, d.store), change = D(d.new_rate).times(b.qty).minus(b.value).toDecimalPlaces(2);
    await moveStock(q, v('stock_revaluation', d), { item: d.item, store: d.store, qty: 0, value: change.toString() });
    await postGl(q, v('stock_revaluation', d), [
      { account: await acct(q, 'inventory'), debit: change },
      { account: await acct(q, 'stock_adjustment'), credit: change, remarks: d.reason },
    ]);
  },
};
