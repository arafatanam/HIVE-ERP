// Projects, the client-signed Gantt timeline (with revisions), and tasks.
import { UserError, type Doctype } from './types';
import type { Row } from '@/db';
import { data, text, int, float, currency, percent, date, check, select, link, unit, user, client, project as projectLink } from './fields';
import { createDoc } from '@/lib/docs';
import { notify } from '@/lib/core';
import { today } from '@/lib/util';

export const PROJECT_STATUSES = ['Starting soon', 'Running', 'Hold', 'Ready to hand over', 'Completed'];

export const project: Doctype = {
  key: 'project', table: 'project', label: 'Project', plural: 'Projects', module: 'projects', prefix: 'PRJ', titleField: 'name',
  defaultStatus: 'Starting soon', statuses: PROJECT_STATUSES, editableStatuses: PROJECT_STATUSES,
  fields: [
    data('name', 'Project', { required: true, inList: true }),
    client({ required: true, inList: true }),
    user('incharge', 'Project in-charge', { inList: true, filter: true }),
    data('site_address', 'Site'),
    link('lead', 'From lead', 'lead', { readOnly: true }),
    link('boq', 'BOQ', 'boq', { readOnly: true }),
    text('scope_of_work', 'Scope of work', { wide: true, help: 'Interior, electrical, plumbing, built-in furniture, civil, partition, loose furniture…' }),
    currency('project_value', 'Project value', { section: 'Money', inList: true }),
    currency('estimated_cost', 'Estimated cost (before costing)'),
    currency('project_cost', 'Project cost (budget from the confirmed bill)', { inList: true }),
    currency('approx_profit', 'Approx. profit', { readOnly: true }),
    currency('payment_received', 'Payment received', { readOnly: true }),
    text('payment_schedule', 'Payment schedule', { wide: true }),
    date('next_bill_date', 'Next bill submission'),
    date('start_date', 'Start date', { section: 'Dates and progress', inList: true }),
    date('completion_date', 'Completion date (contract)'),
    date('expected_completion', 'Expected completion'),
    percent('progress_pct', 'Work done %', { inList: true }),
    text('observations', 'Observations and issues', { wide: true }),
    check('exclude_from_totals', 'Leave out of weekly report totals'),
    float('lat', 'Latitude', { section: 'Site location (for check-in geofence)' }),
    float('lng', 'Longitude'),
    int('geofence_m', 'Geofence radius (m)', { default: 150 }),
  ],
  children: [
    { name: 'trades', label: 'Progress by trade', table: 'project_trade', fields: [data('trade', 'Trade', { required: true }), percent('pct', 'Done %'), data('note', 'Note (e.g. ongoing)')] },
    { name: 'team', label: 'Team', table: 'project_team', fields: [user('member', 'Member', { required: true }), data('role', 'Role on the project')] },
  ],
  validate(_c, d) {
    // Profit uses the confirmed budget once there is one, else the estimate.
    const v = Number(d.project_value) || 0, c = Number(d.project_cost) || Number(d.estimated_cost) || 0;
    d.approx_profit = (v - c).toFixed(2);
    if (d.trades?.length && (d.progress_pct == null || d.progress_pct === '')) d.progress_pct = String(Math.round((d.trades as Row[]).reduce((a, t) => a + (Number(t.pct) || 0), 0) / d.trades.length));
  },
  actions: [
    { key: 'set_status', label: 'Change status', input: { label: 'New status', options: PROJECT_STATUSES, required: true },
      show: () => true,
      async run({ q }, d, s) { if (!PROJECT_STATUSES.includes(s!)) throw new UserError('Pick a status.'); await q.query(`UPDATE project SET status = $1, updated_at = now() WHERE id = $2`, [s, d.id]); } },
    { key: 'timeline', label: 'Open timeline', primary: true,
      show: () => true,
      async run(ctx, d) {
        const t = await ctx.q.one(`SELECT id FROM timeline WHERE project = $1 AND status <> 'Superseded' ORDER BY revision DESC LIMIT 1`, [d.id]);
        if (t) return `/projects/timeline/${t.id}`;
        const id = await createDoc(ctx, 'timeline', { project: d.id, start_date: d.start_date ?? today(), revision: 0 });
        return `/projects/timeline/${id}`;
      } },
  ],
};

export const TIMELINE_STATUSES = ['Draft', 'Sent for signature', 'Signed', 'Superseded'];
const PLAN = ['description', 'qty', 'unit', 'planned_start', 'planned_end'];

export const timeline: Doctype = {
  key: 'timeline', table: 'timeline', label: 'Timeline', plural: 'Timelines (Gantt)', module: 'projects', prefix: 'TL', titleField: 'title', editor: '/projects/timeline/',
  statuses: TIMELINE_STATUSES, editableStatuses: ['Draft', 'Sent for signature', 'Signed'], projectField: 'project',
  fields: [
    projectLink({ required: true, inList: true }),
    data('title', 'Title', { inList: true }),
    int('revision', 'Revision', { readOnly: true, inList: true }),
    date('start_date', 'Project day 1', { required: true }),
    date('confirmation_date', 'Confirmation date', { inList: true }),
    text('reason', 'Reason for this revision', { wide: true }),
    data('signed_by', 'Signed by (client)', { readOnly: true }),
    date('signed_on', 'Signed on', { readOnly: true, inList: true }),
    text('signature', 'Signature', { readOnly: true, hidden: true }),
    link('previous', 'Replaces', 'timeline', { readOnly: true }),
  ],
  children: [{ name: 'rows', label: 'Work items', table: 'timeline_row', fields: [
    text('description', 'Description', { required: true }),
    float('qty', 'Qty'),
    unit(),
    date('planned_start', 'Planned start', { required: true }),
    date('planned_end', 'Planned end', { required: true }),
    date('actual_start', 'Actual start'),
    date('actual_end', 'Actual end'),
    percent('progress', 'Done %'),
    date('baseline_start', 'Signed start', { readOnly: true }),
    date('baseline_end', 'Signed end', { readOnly: true }),
    user('owner', 'Owner'),
  ] }],
  async validate({ q }, d, old) {
    const p = await q.one(`SELECT name FROM project WHERE id = $1`, [d.project]);
    if (!d.title) d.title = p?.name ?? 'Timeline';
    if (d.revision == null) d.revision = 0;
    for (const r of d.rows as Row[]) if (r.planned_end < r.planned_start) throw new UserError(`"${String(r.description).slice(0, 40)}": the planned end is before the start.`);
    if (old && old.status !== 'Draft') {
      // After it is sent or signed, only daily progress can change. Planned dates need a revision signed again.
      const before = new Map((old.rows as Row[]).map(r => [r.id, r]));
      if ((d.rows as Row[]).length !== before.size) throw new UserError('Rows can only be added or removed in a revision. Use “Revise timeline”.');
      for (const r of d.rows as Row[]) {
        const o = before.get(r.id);
        if (!o || PLAN.some(k => String(o[k] ?? '') !== String(r[k] ?? ''))) throw new UserError('The signed plan cannot change. Use “Revise timeline” and have the client sign again.');
      }
      if (old.start_date !== d.start_date) throw new UserError('Project day 1 is part of the signed plan.');
    }
  },
  actions: [
    { key: 'send', label: 'Ready: print for the client to sign', primary: true,
      show: d => d.status === 'Draft',
      async run({ q }, d) {
        const n = await q.one(`SELECT count(*)::int n FROM timeline_row WHERE parent_id = $1`, [d.id]);
        if (!n?.n) throw new UserError('Add the work items first.');
        await q.query(`UPDATE timeline SET status = 'Sent for signature', updated_at = now() WHERE id = $1`, [d.id]);
        return `/projects/timeline/${d.id}?print=1`;
      } },
    { key: 'back', label: 'Back to draft', show: d => d.status === 'Sent for signature',
      async run({ q }, d) { await q.query(`UPDATE timeline SET status = 'Draft', updated_at = now() WHERE id = $1`, [d.id]); } },
    { key: 'revise', label: 'Revise timeline (client signs again)', input: { label: 'What changed in the requirements?', required: true },
      show: d => d.status === 'Signed',
      async run(ctx, d, reason) {
        const rows = await ctx.q.query(`SELECT description, qty, unit, planned_start, planned_end, actual_start, actual_end, progress, owner FROM timeline_row WHERE parent_id = $1 ORDER BY idx`, [d.id]);
        const id = await createDoc(ctx, 'timeline', { project: d.project, title: d.title, start_date: d.start_date, revision: Number(d.revision) + 1, reason, previous: d.id }, { rows });
        return `/projects/timeline/${id}`;
      } },
  ],
};

/** Sign a timeline: it becomes the baseline, and the revision it replaces is superseded. */
export async function signTimeline(q: import('@/db').Q, id: number, signedBy: string, signature: string, confirmationDate: string) {
  const t = await q.one(`SELECT * FROM timeline WHERE id = $1`, [id]);
  if (!t || !['Draft', 'Sent for signature'].includes(t.status)) throw new UserError('Only a timeline waiting for signature can be signed.');
  if (!signedBy.trim()) throw new UserError("Type the client's name.");
  if (!signature.startsWith('data:image/')) throw new UserError('Sign in the box, or upload the signed copy.');
  await q.query(`UPDATE timeline_row SET baseline_start = planned_start, baseline_end = planned_end WHERE parent_id = $1`, [id]);
  await q.query(`UPDATE timeline SET status = 'Signed', locked = false, signed_by = $1, signed_on = $2, signature = $3, confirmation_date = COALESCE(confirmation_date, $2), updated_at = now() WHERE id = $4`,
    [signedBy.trim(), confirmationDate || today(), signature, id]);
  if (t.previous) await q.query(`UPDATE timeline SET status = 'Superseded', locked = true, updated_at = now() WHERE id = $1`, [t.previous]);
}

export const TASK_STATUSES = ['To do', 'In progress', 'Done'];
export const task: Doctype = {
  key: 'task', table: 'task', label: 'Task', plural: 'Tasks', module: 'projects', prefix: 'TSK', titleField: 'title',
  defaultStatus: 'To do', statuses: TASK_STATUSES, editableStatuses: TASK_STATUSES, projectField: 'project', order: 't.due_date NULLS LAST, t.id',
  fields: [
    data('title', 'Task', { required: true, inList: true }),
    projectLink({ inList: true, filter: true }),
    link('lead', 'Lead', 'lead'),
    data('timeline_item', 'Timeline item'),
    user('assignee', 'Assigned to', { required: true, inList: true, filter: true, default: 'me' }),
    date('start_date', 'Start date'),
    date('due_date', 'Deadline', { required: true, inList: true }),
    select('priority', 'Priority', ['Low', 'Normal', 'High', 'Urgent'], { default: 'Normal', inList: true, filter: true }),
    date('done_on', 'Done on', { readOnly: true }),
    text('description', 'Details', { wide: true }),
  ],
  children: [{ name: 'checklist', label: 'Checklist', table: 'task_check', fields: [data('item', 'Item', { required: true }), { name: 'done', label: 'Done', type: 'check' }] }],
  async afterSave({ q, user: u }, d, old) {
    if (d.assignee !== old?.assignee && d.assignee !== u.id) await notify(q, [d.assignee], `New task: ${d.title}`, `/d/task/${d.id}`, `Due ${d.due_date}`);
  },
  actions: [
    { key: 'start', label: 'Start', show: d => d.status === 'To do', async run({ q }, d) { await q.query(`UPDATE task SET status = 'In progress', start_date = COALESCE(start_date, $2), updated_at = now() WHERE id = $1`, [d.id, today()]); } },
    { key: 'done', label: 'Mark done', primary: true, show: d => d.status !== 'Done', async run({ q, user: u }, d) {
      await q.query(`UPDATE task SET status = 'Done', done_on = $2, updated_at = now() WHERE id = $1`, [d.id, today()]);
      if (d.created_by && d.created_by !== u.id) await notify(q, [d.created_by], `Done: ${d.title}`, `/d/task/${d.id}`);
    } },
    { key: 'reopen', label: 'Reopen', show: d => d.status === 'Done', async run({ q }, d) { await q.query(`UPDATE task SET status = 'In progress', done_on = NULL, updated_at = now() WHERE id = $1`, [d.id]); } },
  ],
};

