// One approval engine for every document type.
// A chain is an ordered list of steps; each step is signed by a role or a named user,
// may allow edits (which restart the chain), and may apply only above an amount.
import type { Q, Row } from '@/db';
import { ident } from '@/db';
import { audit, notify, usersWithRole } from './core';
import { UserError, type Ctx, type Doctype } from '@/doctypes/types';
import { D } from './util';

export interface Step { label: string; role?: string | null; user_id?: number | null; can_edit?: boolean; min_amount?: number | null }

export async function chainFor(q: Q, doctype: string): Promise<Step[]> {
  const r = await q.one(`SELECT steps FROM approval_chains WHERE doctype = $1 AND active`, [doctype]);
  return (r?.steps as Step[]) ?? [];
}

export async function openRequest(q: Q, doctype: string, docId: number) {
  return q.one(`SELECT * FROM approval_requests WHERE doctype = $1 AND doc_id = $2 AND status = 'Pending' ORDER BY id DESC LIMIT 1`, [doctype, docId]);
}

/** Named on a step of this document's pending request: may open and sign it without the module's rights. */
export async function namedApprover(q: Q, doctype: string, docId: number, userId: number) {
  const r = await openRequest(q, doctype, docId);
  return !!r && (r.steps as Step[]).some(s => s.user_id === userId);
}

export function isApprover(step: Step | undefined, user: Ctx['user']) {
  if (!step) return false;
  if (step.user_id) return step.user_id === user.id;
  return !!step.role && user.roles.includes(step.role);
}

async function approversOf(q: Q, step: Step) {
  return step.user_id ? [step.user_id] : step.role ? usersWithRole(q, step.role) : [];
}

const link = (dt: Doctype, id: number) => `/d/${dt.key}/${id}`;

async function setStatus(q: Q, dt: Doctype, id: number, status: string, locked: boolean) {
  await q.query(`UPDATE ${ident(dt.table)} SET status = $1, locked = $2, updated_at = now() WHERE id = $3`, [status, locked, id]);
}

/** Send a document into its chain. With no applicable steps it is approved at once. */
export async function submitForApproval(ctx: Ctx, dt: Doctype, doc: Row, round = 1) {
  const { q } = ctx;
  const amount = dt.amountField ? D(doc[dt.amountField]) : null;
  const steps = [...(dt.approvalSteps ? await dt.approvalSteps(ctx, doc) : []), ...(await chainFor(q, dt.key))].filter(s => !s.min_amount || (amount && amount.gte(s.min_amount)));
  const req = await q.one(
    `INSERT INTO approval_requests (doctype, doc_id, steps, round, project_id, amount) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [dt.key, doc.id, JSON.stringify(steps), round, dt.projectField ? doc[dt.projectField] ?? null : null, amount ? amount.toFixed(2) : null]);
  await q.query(`INSERT INTO approval_actions (request_id, doctype, doc_id, user_id, action) VALUES ($1,$2,$3,$4,$5)`,
    [req!.id, dt.key, doc.id, ctx.user.id, round > 1 ? 'Resubmitted' : 'Submitted']);
  await audit(q, ctx.user.id, dt.key, doc.id, 'submit', `Sent for approval`);
  if (!steps.length) return finishApproved(ctx, dt, doc, req!.id);
  await setStatus(q, dt, doc.id, 'In approval', true);
  await notify(q, await approversOf(q, steps[0]), `${dt.label} ${doc.no ?? ''} waits for your signature`, link(dt, doc.id), steps[0].label);
}

async function finishApproved(ctx: Ctx, dt: Doctype, doc: Row, reqId: number) {
  const { q } = ctx;
  await q.query(`UPDATE approval_requests SET status = 'Approved', finished_at = now() WHERE id = $1`, [reqId]);
  await setStatus(q, dt, doc.id, 'Approved', true);
  const fresh = await q.one(`SELECT * FROM ${ident(dt.table)} WHERE id = $1`, [doc.id]);
  if (dt.onApproved) await dt.onApproved(ctx, fresh!);
  if (doc.created_by) await notify(q, [doc.created_by], `${dt.label} ${doc.no ?? ''} is approved`, link(dt, doc.id));
}

export async function approve(ctx: Ctx, dt: Doctype, doc: Row, comment?: string) {
  const { q } = ctx;
  const req = await openRequest(q, dt.key, doc.id);
  if (!req) throw new UserError('This document is not waiting for approval.');
  const steps = req.steps as Step[], step = steps[req.step];
  if (!isApprover(step, ctx.user)) throw new UserError(`This step (${step?.label}) is not yours to sign.`);
  await q.query(`INSERT INTO approval_actions (request_id, doctype, doc_id, step, step_label, user_id, action, comment) VALUES ($1,$2,$3,$4,$5,$6,'Approved',$7)`,
    [req.id, dt.key, doc.id, req.step, step.label, ctx.user.id, comment || null]);
  await audit(q, ctx.user.id, dt.key, doc.id, 'approve', `Signed: ${step.label}`);
  const next = req.step + 1;
  if (next >= steps.length) return finishApproved(ctx, dt, doc, req.id);
  await q.query(`UPDATE approval_requests SET step = $1 WHERE id = $2`, [next, req.id]);
  await notify(q, await approversOf(q, steps[next]), `${dt.label} ${doc.no ?? ''} waits for your signature`, link(dt, doc.id), steps[next].label);
}

export async function reject(ctx: Ctx, dt: Doctype, doc: Row, comment: string) {
  const { q } = ctx;
  if (!comment?.trim()) throw new UserError('Say why it is rejected, so the creator can fix it.');
  const req = await openRequest(q, dt.key, doc.id);
  if (!req) throw new UserError('This document is not waiting for approval.');
  const steps = req.steps as Step[], step = steps[req.step];
  if (!isApprover(step, ctx.user)) throw new UserError(`This step (${step?.label}) is not yours to sign.`);
  await q.query(`INSERT INTO approval_actions (request_id, doctype, doc_id, step, step_label, user_id, action, comment) VALUES ($1,$2,$3,$4,$5,$6,'Rejected',$7)`,
    [req.id, dt.key, doc.id, req.step, step.label, ctx.user.id, comment]);
  await q.query(`UPDATE approval_requests SET status = 'Rejected', finished_at = now() WHERE id = $1`, [req.id]);
  await setStatus(q, dt, doc.id, 'Rejected', false);
  await audit(q, ctx.user.id, dt.key, doc.id, 'reject', comment);
  if (dt.onRejected) await dt.onRejected(ctx, doc);
  if (doc.created_by) await notify(q, [doc.created_by], `${dt.label} ${doc.no ?? ''} was rejected`, link(dt, doc.id), comment);
}

/** Can this user edit the document while it waits on them? (e.g. site engineer changing quantities) */
export async function canEditInApproval(q: Q, dt: Doctype, doc: Row, user: Ctx['user']) {
  if (doc.status !== 'In approval') return false;
  const req = await openRequest(q, dt.key, doc.id);
  if (!req) return false;
  const step = (req.steps as Step[])[req.step];
  return !!step?.can_edit && isApprover(step, user);
}

/** An approver changed the document: close the current round and start the chain again from step 1. */
export async function restartAfterEdit(ctx: Ctx, dt: Doctype, doc: Row, remarks: string) {
  const { q } = ctx;
  const req = await openRequest(q, dt.key, doc.id);
  if (!req) return;
  const step = (req.steps as Step[])[req.step];
  await q.query(`INSERT INTO approval_actions (request_id, doctype, doc_id, step, step_label, user_id, action, comment) VALUES ($1,$2,$3,$4,$5,$6,'Edited',$7)`,
    [req.id, dt.key, doc.id, req.step, step?.label ?? null, ctx.user.id, remarks]);
  await q.query(`UPDATE approval_requests SET status = 'Restarted', finished_at = now() WHERE id = $1`, [req.id]);
  if (doc.created_by) await notify(q, [doc.created_by], `${dt.label} ${doc.no ?? ''} was changed by ${ctx.user.full_name} and sent for approval again`, link(dt, doc.id), remarks);
  await submitForApproval(ctx, dt, doc, req.round + 1);
}

/** Withdraw a pending document back to Draft (by its creator). */
export async function withdraw(ctx: Ctx, dt: Doctype, doc: Row) {
  const { q } = ctx;
  const req = await openRequest(q, dt.key, doc.id);
  if (req) await q.query(`UPDATE approval_requests SET status = 'Withdrawn', finished_at = now() WHERE id = $1`, [req.id]);
  await setStatus(q, dt, doc.id, 'Draft', false);
  await audit(q, ctx.user.id, dt.key, doc.id, 'withdraw', 'Withdrawn to draft');
}

/** Signatures to print: everyone who signed in the round that approved the document. */
export async function signatures(q: Q, doctype: string, docId: number) {
  const req = await q.one(`SELECT id FROM approval_requests WHERE doctype = $1 AND doc_id = $2 ORDER BY id DESC LIMIT 1`, [doctype, docId]);
  if (!req) return [];
  return q.query(
    `SELECT a.step_label, a.action, a.comment, a.at, u.full_name, u.signature FROM approval_actions a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.request_id = $1 ORDER BY a.id`, [req.id]);
}

/** Everything waiting on this user. */
export async function inbox(q: Q, user: Ctx['user']) {
  const reqs = await q.query(`SELECT * FROM approval_requests WHERE status = 'Pending' ORDER BY started_at`);
  return reqs.filter(r => isApprover((r.steps as Step[])[r.step], user));
}
