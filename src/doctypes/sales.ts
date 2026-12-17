// Sales: lead → accept → meeting → design → BOQ → win (or loss at any step), client bills and collections.
import { UserError, type Ctx, type Doctype, type DocAction } from './types';
import type { Row } from '@/db';
import { data, text, float, currency, percent, date, datetime, select, link, phone, email, user, client, project, cashBank, pdate, remarks, PAY_MODES } from './fields';
import { createDoc, updateFields, compute } from '@/lib/docs';
import { acct, postGl } from '@/lib/ledger';
import { D, today, addDays } from '@/lib/util';
import { company, notify } from '@/lib/core';
import { boqTotals } from '@/lib/boq-server';

export const STAGES = ['Lead', 'Accept', 'Meeting', 'Design', 'BOQ', 'Win', 'Loss'];
const OPEN = ['Lead', 'Accept', 'Meeting', 'Design', 'BOQ'];

async function moveStage(ctx: Ctx, lead: Row, to: string, outcome: string, extra: Row = {}) {
  const { q } = ctx, t = today();
  await q.query(`UPDATE lead_stage SET left_on = $1, outcome = $2 WHERE parent_id = $3 AND left_on IS NULL`, [t, outcome, lead.id]);
  const idx = (await q.one(`SELECT COALESCE(MAX(idx), -1) + 1 AS i FROM lead_stage WHERE parent_id = $1`, [lead.id]))!.i;
  if (to !== 'Win' && to !== 'Loss') await q.query(`INSERT INTO lead_stage (parent_id, idx, stage, entered_on, owner) VALUES ($1,$2,$3,$4,$5)`, [lead.id, idx, to, t, ctx.user.id]);
  await q.query(`UPDATE lead SET status = $1, locked = $2, updated_at = now() WHERE id = $3`, [to, to === 'Win' || to === 'Loss', lead.id]);
  if (Object.keys(extra).length) await updateFields(q, 'lead', lead.id, extra);
}

const step = (key: string, label: string, from: string[], to: string, check?: (l: Row) => string | null, extra?: (l: Row) => Row): DocAction => ({
  key, label, primary: true,
  show: l => from.includes(l.status),
  async run(ctx, l) {
    const err = check?.(l);
    if (err) throw new UserError(err);
    await moveStage(ctx, l, to, 'Yes', extra?.(l) ?? {});
    if (to === 'Design' && l.designer) await notify(ctx.q, [l.designer], `Design assigned: ${l.client_name}`, `/d/lead/${l.id}`);
  },
});

export const lead: Doctype = {
  key: 'lead', table: 'lead', label: 'Lead', plural: 'Leads', module: 'sales', prefix: 'LD', titleField: 'client_name',
  defaultStatus: 'Lead', statuses: STAGES, editableStatuses: OPEN,
  fields: [
    data('client_name', 'Client', { required: true, inList: true }),
    data('contact_person', 'Contact person'),
    phone('phone', 'Phone', { inList: true }),
    email('email', 'Email'),
    text('address', 'Address', { wide: true }),
    link('party', 'Client record', 'party', { linkFilter: `party_type IN ('Client','Both')`, help: 'Filled when the lead is won, or pick an existing client.' }),
    select('project_type', 'Project type', ['Residence', 'Office', 'Bank branch', 'Showroom', 'Restaurant', 'Hospitality', 'Healthcare', 'Other'], { section: 'Project', inList: true }),
    data('site_location', 'Site location'),
    float('size_sft', 'Size (sft)'),
    currency('expected_budget', 'Expected budget'),
    text('proposed_work', 'Proposed work', { wide: true }),
    select('source', 'Source', ['Internal', 'Digital marketing', 'Self'], { required: true, inList: true, filter: true, section: 'Source and owner' }),
    data('sub_source', 'Agency or person', { help: 'For example MODAFORM, INTERFORM.' }),
    user('concern_person', 'Concern person (sales)', { default: 'me', inList: true, filter: true }),
    date('next_action_date', 'Next follow-up / due date', { inList: true }),
    data('next_action', 'Next action'),
    datetime('meeting_at', 'Meeting date and time', { section: 'Meeting' }),
    text('meeting_outcome', 'Meeting outcome', { wide: true }),
    user('designer', 'Designer', { section: 'Design (set by the coordinator)', inList: true }),
    date('design_received', 'Received date'),
    date('design_due', 'Due date'),
    date('design_submitted', 'Submitted on'),
    select('design_status', 'Design status', ['Not started', 'In progress', 'Submitted', 'Revision', 'Approved']),
    link('boq', 'BOQ', 'boq', { section: 'BOQ and result', readOnly: true }),
    select('quotation_status', 'Quotation status', ['Not submitted', 'Submitted', 'Revised', 'Accepted']),
    date('quotation_submitted', 'Quotation submitted on'),
    currency('proposed_value', 'Proposed value'),
    currency('estimated_cost', 'Estimated cost'),
    text('client_response', 'Client response', { wide: true }),
    link('project', 'Project', 'project', { readOnly: true }),
    data('lost_at', 'Lost at stage', { readOnly: true }),
    text('loss_reason', 'Loss reason', { readOnly: true, wide: true }),
    remarks(),
  ],
  children: [
    {
      name: 'followups', label: 'Follow-ups', table: 'lead_followup',
      fields: [
        date('date', 'Date', { required: true, default: 'today' }),
        select('kind', 'How', ['Call', 'Visit', 'Meeting', 'Email', 'WhatsApp']),
        text('note', 'Note'),
        text('response', "Client's response"),
        date('next_date', 'Next follow-up'),
        user('by', 'By', { default: 'me', readOnly: true }),
      ],
    },
    {
      name: 'stages', label: 'Stage history', table: 'lead_stage', readOnly: true,
      fields: [data('stage', 'Stage'), date('entered_on', 'Entered'), date('left_on', 'Left'), data('outcome', 'Outcome'), user('owner', 'By')],
    },
  ],
  async validate(_ctx, d) {
    // The next follow-up of the newest row drives the due lists, unless a date was set by hand.
    const fu = (d.followups as Row[]).filter(r => r.next_date).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    if (fu && (!d.next_action_date || fu.next_date > d.next_action_date)) d.next_action_date = fu.next_date;
    if (d.design_received && d.design_due && d.design_due < d.design_received) throw new UserError('The design due date is before the received date.');
  },
  async afterSave({ q, user: u }, d, old) {
    if (!old) await q.query(`INSERT INTO lead_stage (parent_id, idx, stage, entered_on, owner) VALUES ($1, 0, 'Lead', $2, $3)`, [d.id, today(), u.id]);
    if (d.designer && d.designer !== old?.designer) await notify(q, [d.designer], `Design assigned: ${d.client_name}`, `/d/lead/${d.id}`, d.design_due ? `Due ${d.design_due}` : undefined);
  },
  actions: [
    step('accept', 'Client interested → Accept', ['Lead'], 'Accept', undefined, () => ({ next_action: 'Set the meeting' })),
    step('meeting', 'Meeting set → Meeting', ['Accept'], 'Meeting', l => (l.meeting_at ? null : 'Set the meeting date and time first.'), l => ({ next_action_date: String(l.meeting_at).slice(0, 10), next_action: 'Hold the meeting' })),
    step('design', 'Meeting held, client confirms → Design', ['Meeting'], 'Design', undefined, l => ({ design_received: l.design_received ?? today(), design_status: 'Not started', next_action: 'Design', next_action_date: l.design_due ?? addDays(today(), 14) })),
    step('to_boq', 'Design accepted → BOQ', ['Design'], 'BOQ', undefined, () => ({ design_status: 'Approved', next_action: 'Prepare and send the BOQ' })),
    step('skip_boq', 'Client already has a design → straight to BOQ', ['Lead', 'Accept', 'Meeting'], 'BOQ', undefined, () => ({ next_action: 'Prepare and send the BOQ' })),
    {
      key: 'make_boq', label: 'Create the BOQ', primary: true,
      show: l => l.status === 'BOQ' && !l.boq,
      async run(ctx, l) {
        const c = await company(ctx.q);
        const id = await createDoc(ctx, 'boq', { name: l.client_name + (l.project_type ? ` — ${l.project_type}` : ''), client_name: l.client_name, client: l.party, lead: l.id, site: l.site_location, date: today(), price_date: today(), vat_pct: c.vat_pct });
        await updateFields(ctx.q, 'lead', l.id, { boq: id });
        return `/boq/${id}`;
      },
    },
    {
      key: 'win', label: 'Client accepted the BOQ → Win', primary: true,
      show: l => l.status === 'BOQ',
      async run(ctx, l) {
        const { q } = ctx;
        let party = l.party;
        if (!party) party = await createDoc(ctx, 'party', { name: l.client_name, party_type: 'Client', contact_person: l.contact_person, phone: l.phone, email: l.email, address: l.address });
        const value = l.boq ? (await boqTotals(q, l.boq)).grand : D(l.proposed_value).toNumber();
        const pid = await createDoc(ctx, 'project', {
          name: l.client_name + (l.project_type ? ` — ${l.project_type}` : ''), client: party, lead: l.id, boq: l.boq, site_address: l.site_location,
          incharge: l.concern_person, scope_of_work: l.proposed_work, project_value: value, estimated_cost: l.estimated_cost,
        });
        if (l.boq) await updateFields(q, 'boq', l.boq, { project: pid, client: party });
        await moveStage(ctx, l, 'Win', 'Yes', { party, project: pid, quotation_status: 'Accepted' });
        return `/d/project/${pid}`;
      },
    },
    {
      key: 'lose', label: 'Client said no → Loss', danger: true, input: { label: 'Why was it lost?', required: true },
      show: l => OPEN.includes(l.status),
      async run(ctx, l, reason) { await moveStage(ctx, l, 'Loss', 'No', { lost_at: l.status, loss_reason: reason }); },
    },
    {
      key: 'reopen', label: 'Reopen', input: { label: 'Why reopen it?', required: true },
      show: (l, u) => l.status === 'Loss' && u.roles.some(r => r === 'Management' || r === 'Administrator'),
      async run(ctx, l) { await moveStage(ctx, l, l.lost_at || 'Lead', 'Reopened', { lost_at: null, loss_reason: null }); },
    },
  ],
};

/* ---------------- Client billing ---------------- */
async function recomputeReceived(q: Ctx['q'], projectId: number | null) {
  if (!projectId) return;
  await q.query(`UPDATE project SET payment_received = (SELECT COALESCE(SUM(total),0) FROM collection WHERE project = $1 AND status = 'Approved') WHERE id = $1`, [projectId]);
}

/** A new bill or return with no VAT % takes the company's default VAT. */
async function defaultVat({ q }: Ctx, d: Row, old: Row | null, dt: Doctype) {
  if (!old && d.vat_pct == null) { d.vat_pct = (await company(q)).vat_pct; compute(dt, d); }
}

export const clientInvoice: Doctype = {
  key: 'client_invoice', table: 'client_invoice', label: 'Client bill', plural: 'Client bills', module: 'sales', prefix: 'CB', titleField: 'description',
  approval: true, amountField: 'total', projectField: 'project', statuses: ['Draft', 'In approval', 'Approved', 'Rejected', 'Cancelled'],
  fields: [
    project({ required: true, inList: true, fetch: { client: 'client' } }),
    client({ required: true, inList: true }),
    pdate(),
    select('bill_type', 'Bill type', ['Advance', 'Running bill', 'Final bill'], { required: true, inList: true, default: 'Running bill' }),
    data('description', 'Description', { required: true, wide: true }),
    link('costing', 'From bill', 'costing', { readOnly: true }),
    currency('amount', 'Amount before VAT', { required: true }),
    percent('vat_pct', 'VAT %'),
    currency('vat_amount', 'VAT', { calc: 'amount * vat_pct / 100', readOnly: true }),
    currency('total', 'Total billed', { calc: 'amount + vat_amount', readOnly: true, inList: true }),
    date('due_date', 'Due date'),
    remarks(),
  ],
  validate: (ctx, d, old) => defaultVat(ctx, d, old, clientInvoice),
  async onApproved({ q }, d) {
    const v = { doctype: 'client_invoice', id: d.id, no: d.no, date: d.date };
    await postGl(q, v, [
      { account: await acct(q, 'receivable'), debit: d.total, party: d.client, project: d.project, remarks: d.description },
      { account: await acct(q, 'revenue'), credit: d.amount, project: d.project },
      { account: await acct(q, 'vat_output'), credit: d.vat_amount, project: d.project },
    ]);
  },
};

export const collection: Doctype = {
  key: 'collection', table: 'collection', label: 'Collection', plural: 'Collections', module: 'sales', prefix: 'RC', titleField: 'reference',
  approval: true, amountField: 'total', projectField: 'project', statuses: ['Draft', 'In approval', 'Approved', 'Rejected', 'Cancelled'],
  fields: [
    client({ required: true, inList: true }),
    project({ inList: true }),
    link('invoice', 'Against bill', 'client_invoice', { linkFilter: `status = 'Approved'` }),
    pdate(),
    select('mode', 'Received by', PAY_MODES, { required: true, default: 'Bank', inList: true }),
    cashBank({ required: true }),
    data('reference', 'Cheque / transaction no.'),
    date('cheque_date', 'Cheque date'),
    currency('amount', 'Amount received', { required: true }),
    currency('ait_deducted', 'AIT deducted by client'),
    currency('vds_deducted', 'VAT deducted at source (VDS)'),
    currency('total', 'Settles (total)', { calc: 'amount + ait_deducted + vds_deducted', readOnly: true, inList: true }),
    remarks(),
    percent('overhead_pct', 'Overhead fund %', { readOnly: true, section: 'Overhead fund', help: 'Taken from the project (or Settings) when the collection is approved, then kept.' }),
    currency('overhead_amount', 'Put into the overhead fund', { readOnly: true }),
  ],
  async onApproved(ctx, d) {
    const { q } = ctx;
    // Freeze the share (the project's %, else Settings') so a later change does not rewrite history.
    const pp = d.project ? (await q.one(`SELECT overhead_pct FROM project WHERE id = $1`, [d.project]))?.overhead_pct : null;
    const pct = Number(pp ?? (await company(q)).overhead_pct) || 0;
    await updateFields(q, 'collection', d.id, { overhead_pct: pct, overhead_amount: D(d.amount).mul(pct).div(100).toDecimalPlaces(2).toString() });
    await postGl(q, { doctype: 'collection', id: d.id, no: d.no, date: d.date }, [
      { account: d.account, debit: d.amount, project: d.project },
      { account: await acct(q, 'ait_receivable'), debit: d.ait_deducted, project: d.project },
      { account: await acct(q, 'vat_output'), debit: d.vds_deducted, project: d.project, remarks: 'VAT deducted at source' },
      { account: await acct(q, 'receivable'), credit: d.total, party: d.client, project: d.project },
    ]);
    if (d.mode === 'Cheque') await createDoc(ctx, 'cheque', { direction: 'Received', party: d.client, account: d.account, cheque_no: d.reference, cheque_date: d.cheque_date ?? d.date, amount: d.amount, ref: d.no, status: 'Pending' });
    await recomputeReceived(q, d.project);
  },
};

export const salesReturn: Doctype = {
  key: 'sales_return', table: 'sales_return', label: 'Sales return / credit note', plural: 'Sales returns', module: 'sales', prefix: 'SRN', titleField: 'reason',
  approval: true, amountField: 'total', projectField: 'project',
  fields: [
    client({ required: true, inList: true }),
    project({ inList: true }),
    link('invoice', 'Against bill', 'client_invoice', { linkFilter: `status = 'Approved'` }),
    pdate(),
    data('reason', 'Reason', { required: true, wide: true }),
    currency('amount', 'Amount before VAT', { required: true }),
    percent('vat_pct', 'VAT %'),
    currency('vat_amount', 'VAT', { calc: 'amount * vat_pct / 100', readOnly: true }),
    currency('total', 'Total credit', { calc: 'amount + vat_amount', readOnly: true, inList: true }),
  ],
  validate: (ctx, d, old) => defaultVat(ctx, d, old, salesReturn),
  async onApproved({ q }, d) {
    await postGl(q, { doctype: 'sales_return', id: d.id, no: d.no, date: d.date }, [
      { account: await acct(q, 'revenue'), debit: d.amount, project: d.project, remarks: d.reason },
      { account: await acct(q, 'vat_output'), debit: d.vat_amount, project: d.project },
      { account: await acct(q, 'receivable'), credit: d.total, party: d.client, project: d.project },
    ]);
  },
};
