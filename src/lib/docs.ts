// Generic document service: everything a doctype needs to be listed, loaded, saved and acted on.
import type { Q, Row } from '@/db';
import { ident } from '@/db';
import { getDoctype, DOCTYPES } from '@/doctypes';
import { UserError, type ChildDef, type Ctx, type Doctype, type FieldDef } from '@/doctypes/types';
import { audit, diff, nextNo } from './core';
import { approve, canEditInApproval, openRequest, reject, restartAfterEdit, submitForApproval, withdraw, isApprover, type Step } from './approvals';
import { reversePostings } from './ledger';
import { D, today } from './util';
import { compute } from './calc';
export { compute };

/* ---------------- Values ---------------- */
export function normalize(f: FieldDef, v: unknown): unknown {
  if (v === undefined) return undefined;
  if (f.type === 'check') return v === true || v === 'true' || v === 'on' || v === 1 || v === '1';
  if (v === null || v === '') return null;
  switch (f.type) {
    case 'int': case 'link': { const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : null; }
    case 'float': case 'currency': case 'percent': {
      const s = String(v).replace(/,/g, '').trim();
      if (!/^-?\d*\.?\d+(e-?\d+)?$/i.test(s)) throw new UserError(`${f.label}: "${v}" is not a number.`);
      return D(s).toDecimalPlaces(f.type === 'currency' ? 2 : 4).toString();
    }
    case 'date': { const s = String(v).slice(0, 10); if (!/^\d{4}-\d\d-\d\d$/.test(s)) throw new UserError(`${f.label}: not a date.`); return s; }
    case 'datetime': { const t = Date.parse(String(v)); if (Number.isNaN(t)) throw new UserError(`${f.label}: not a date and time.`); return new Date(t).toISOString(); }
    case 'json': return typeof v === 'string' ? JSON.parse(v) : v;
    case 'select': { const s = String(v); if (f.options && !f.options.includes(s)) throw new UserError(`${f.label}: "${s}" is not one of the choices.`); return s; }
    default: return String(v);
  }
}

/* ---------------- Loading ---------------- */
export async function loadDoc(q: Q, dt: Doctype, id: number): Promise<Row | null> {
  const doc = await q.one(`SELECT * FROM ${ident(dt.table)} WHERE id = $1`, [id]);
  if (!doc) return null;
  for (const c of dt.children ?? []) doc[c.name] = await q.query(`SELECT * FROM ${ident(c.table)} WHERE parent_id = $1 ORDER BY idx, id`, [id]);
  return doc;
}

export function titleOf(dt: Doctype, r: Row) {
  const t = r[dt.titleField];
  return dt.prefix || dt.prefixFor || dt.showNo ? [r.no, t && t !== r.no ? t : null].filter(Boolean).join(' · ') : String(t ?? r.no ?? `#${r.id}`);
}

const targetOf = (f: FieldDef) => (f.link === 'user' ? null : getDoctype(f.link!));

/** Options for every link field of a doctype: [{ id, label, ...fetched columns }]. */
export async function linkOptions(q: Q, dt: Doctype) {
  const fields = [...dt.fields, ...(dt.children ?? []).flatMap(c => c.fields)].filter(f => f.type === 'link');
  const out: Record<string, Row[]> = {};
  for (const f of fields) {
    const key = `${f.link}|${f.linkFilter ?? ''}|${Object.values(f.fetch ?? {}).join(',')}`;
    if (out[key]) continue;
    if (f.link === 'user') {
      out[key] = (await q.query(`SELECT id, full_name AS label FROM users WHERE active ORDER BY full_name`));
      continue;
    }
    const t = targetOf(f)!;
    const extra = [...new Set(Object.values(f.fetch ?? {}))].map(c => `, ${ident(c)}`).join('');
    // The description is searched too, so a word from anywhere in it finds the record.
    const hint = t.fields.some(x => x.name === 'description') ? ', description AS hint' : '';
    const rows = await q.query(
      `SELECT id, no, ${ident(t.titleField)} AS title${extra}${hint} FROM ${ident(t.table)} ${f.linkFilter ? `WHERE ${f.linkFilter}` : ''} ORDER BY ${t.prefix ? 'no DESC' : t.showNo ? 'no' : ident(t.titleField)} LIMIT 3000`);
    out[key] = rows.map(r => ({ ...r, label: titleOf(t, { ...r, [t.titleField]: r.title }) }));
  }
  return out;
}
export const optionKey = (f: FieldDef) => `${f.link}|${f.linkFilter ?? ''}|${Object.values(f.fetch ?? {}).join(',')}`;

/** Human labels for a document's link values, for printing and read-only views. */
export async function linkLabels(q: Q, dt: Doctype, doc: Row) {
  const labels: Record<string, string> = {};
  const want = async (f: FieldDef, v: unknown) => {
    if (v == null || !f.link) return;
    const k = `${f.link}:${v}`;
    if (k in labels) return;
    if (f.link === 'user') { labels[k] = (await q.one(`SELECT full_name FROM users WHERE id = $1`, [v]))?.full_name ?? ''; return; }
    const t = targetOf(f)!;
    const r = await q.one(`SELECT id, no, ${ident(t.titleField)} FROM ${ident(t.table)} WHERE id = $1`, [v]);
    labels[k] = r ? titleOf(t, r) : '';
  };
  for (const f of dt.fields) if (f.type === 'link') await want(f, doc[f.name]);
  for (const c of dt.children ?? []) for (const r of (doc[c.name] ?? []) as Row[]) for (const f of c.fields) if (f.type === 'link') await want(f, r[f.name]);
  return labels;
}

/* ---------------- Access to projects ---------------- */
export interface Viewer { id: number; full_name: string; roles: string[]; admin?: boolean; own_projects_only?: boolean }
export const myProjectsSql = (userParam: string) =>
  `(SELECT id FROM project WHERE incharge = ${userParam} UNION SELECT parent_id FROM project_team WHERE member = ${userParam})`;

export async function assertCanSee(q: Q, dt: Doctype, doc: Row, user: Viewer) {
  if (!user.own_projects_only || user.admin) return;
  const pf = dt.key === 'project' ? 'id' : dt.projectField;
  if (!pf || doc[pf] == null) return;
  const ok = await q.one(`SELECT 1 FROM ${myProjectsSql('$1')} p WHERE p.id = $2`, [user.id, doc[pf]]);
  if (!ok) throw new UserError('This document belongs to a project you are not on.');
}

/* ---------------- Saving ---------------- */
export function checkRequired(dt: Doctype, doc: Row) {
  for (const f of dt.fields) if (f.required && (doc[f.name] == null || doc[f.name] === '')) throw new UserError(`${f.label} is required.`);
  for (const c of dt.children ?? []) for (const [i, r] of ((doc[c.name] ?? []) as Row[]).entries()) for (const f of c.fields) {
    if (f.required && (r[f.name] == null || r[f.name] === '')) throw new UserError(`${c.label}, row ${i + 1}: ${f.label} is required.`);
  }
}

export interface SavePayload { values: Row; children?: Record<string, Row[]>; remarks?: string; system?: boolean } // system: code may set read-only fields

function isEditable(dt: Doctype, doc: Row) {
  return !doc.locked && (dt.editableStatuses ?? ['Draft', 'Rejected']).includes(doc.status);
}

function applyDefaults(fields: FieldDef[], row: Row, userId: number) {
  for (const f of fields) if (row[f.name] == null && f.default !== undefined) {
    row[f.name] = f.default === 'today' ? today() : f.default === 'me' ? userId : f.default;
  }
}

function buildChildren(c: ChildDef, rows: Row[] | undefined, oldRows: Row[], system = false) {
  const byId = new Map(oldRows.map(r => [r.id, r]));
  return (rows ?? []).map((r, i) => {
    const old = r.id ? byId.get(Number(r.id)) : undefined;
    const out: Row = { ...(old ?? {}), id: old?.id, idx: i };
    for (const f of c.fields) {
      if (f.readOnly && !f.calc && !system) continue; // set by code only
      const v = normalize(f, r[f.name]);
      if (v !== undefined) out[f.name] = v;
    }
    return out;
  });
}

async function writeChildren(q: Q, c: ChildDef, parentId: number, rows: Row[]) {
  const keep = rows.filter(r => r.id).map(r => r.id);
  await q.query(`DELETE FROM ${ident(c.table)} WHERE parent_id = $1 ${keep.length ? 'AND NOT (id = ANY($2))' : ''}`, keep.length ? [parentId, keep] : [parentId]);
  for (const r of rows) {
    const cols = c.fields.map(f => f.name).filter(k => k in r);
    const vals = cols.map(k => (c.fields.find(f => f.name === k)!.type === 'json' && r[k] != null ? JSON.stringify(r[k]) : r[k]));
    if (r.id) {
      await q.query(`UPDATE ${ident(c.table)} SET idx = $1${cols.map((k, i) => `, ${ident(k)} = $${i + 3}`).join('')} WHERE id = $2`, [r.idx, r.id, ...vals]);
    } else {
      const row = await q.one(`INSERT INTO ${ident(c.table)} (parent_id, idx${cols.map(k => `, ${ident(k)}`).join('')}) VALUES ($1, $2${cols.map((_, i) => `, $${i + 3}`).join('')}) RETURNING id`, [parentId, r.idx, ...vals]);
      r.id = row!.id;
    }
  }
}

/** Write a parent row's field columns (insert or update). */
export async function writeParent(q: Q, dt: Doctype, doc: Row, isNew: boolean) {
  const cols = dt.fields.map(f => f.name).filter(k => k in doc);
  const vals = cols.map(k => (dt.fields.find(f => f.name === k)!.type === 'json' && doc[k] != null ? JSON.stringify(doc[k]) : doc[k]));
  if (isNew) {
    const r = await q.one(
      `INSERT INTO ${ident(dt.table)} (no, status, created_by${cols.map(k => `, ${ident(k)}`).join('')}) VALUES ($1, $2, $3${cols.map((_, i) => `, $${i + 4}`).join('')}) RETURNING id`,
      [doc.no ?? null, doc.status, doc.created_by, ...vals]);
    return r!.id as number;
  }
  await q.query(`UPDATE ${ident(dt.table)} SET no = $1, updated_at = now()${cols.map((k, i) => `, ${ident(k)} = $${i + 3}`).join('')} WHERE id = $2`, [doc.no ?? null, doc.id, ...vals]);
  return doc.id as number;
}

export async function saveDoc(ctx: Ctx & { viewer: Viewer }, dtKey: string, id: number | null, p: SavePayload) {
  const dt = getDoctype(dtKey);
  const { q } = ctx;
  const old = id ? await loadDoc(q, dt, id) : null;
  if (id && !old) throw new UserError('This document no longer exists.');
  let approvalEdit = false;
  if (old) {
    await assertCanSee(q, dt, old, ctx.viewer);
    if (!isEditable(dt, old)) {
      approvalEdit = await canEditInApproval(q, dt, old, ctx.user);
      if (!approvalEdit) throw new UserError(`This ${dt.label.toLowerCase()} is ${old.status.toLowerCase()} and can't be changed.`);
      if (!p.remarks?.trim()) throw new UserError('Add a remark saying what you changed and why. The document goes back to the start of the approval chain.');
    }
  } else if (dt.noCreate && !p.system) throw new UserError(`${dt.plural} are created by the system.`);

  const doc: Row = old ? { ...old } : { status: (p.system && p.values.status) || dt.defaultStatus || 'Draft', created_by: ctx.user.id };
  for (const f of dt.fields) {
    if (f.readOnly && !f.calc && !f.sum && !p.system) continue;
    const v = normalize(f, p.values[f.name]);
    if (v !== undefined) doc[f.name] = v;
  }
  if (!old) applyDefaults(dt.fields, doc, ctx.user.id);
  for (const c of dt.children ?? []) {
    if (c.readOnly && !p.system) { doc[c.name] = (old?.[c.name] as Row[]) ?? []; continue; }
    doc[c.name] = buildChildren(c, p.children?.[c.name] ?? (old?.[c.name] as Row[]) ?? [], (old?.[c.name] as Row[]) ?? [], p.system);
    for (const r of doc[c.name] as Row[]) applyDefaults(c.fields, r, ctx.user.id);
  }
  compute(dt, doc);
  // Documents made by the system (a PO from a requisition) may start incomplete; they are checked again on submit.
  if (!p.system) checkRequired(dt, doc);
  if (dt.validate) await dt.validate(ctx, doc, old);
  if (!old && !doc.no && (dt.prefix || dt.prefixFor)) doc.no = await nextNo(q, dt.prefixFor ? dt.prefixFor(doc) : dt.prefix!, String(doc.date ?? today()));
  if (dt.projectField) await assertCanSee(q, dt, doc, ctx.viewer);

  const newId = await writeParent(q, dt, doc, !old);
  doc.id = newId;
  for (const c of dt.children ?? []) if (!c.readOnly || p.system) await writeChildren(q, c, newId, doc[c.name] as Row[]);

  const fresh = (await loadDoc(q, dt, newId))!;
  const changes = old ? diff(strip(dt, old), strip(dt, fresh)) : null;
  await audit(q, ctx.user.id, dt.key, newId, old ? 'update' : 'create', old ? `${changes?.length ?? 0} change(s)` : 'Created', changes);
  if (approvalEdit && changes?.length) {
    await q.query(`INSERT INTO doc_versions (doctype, doc_id, version, label, data, user_id) VALUES ($1,$2,(SELECT COALESCE(MAX(version),0)+1 FROM doc_versions WHERE doctype=$1 AND doc_id=$2),$3,$4,$5)`,
      [dt.key, newId, `Before edit by ${ctx.user.full_name}`, JSON.stringify(strip(dt, old!)), ctx.user.id]);
    await restartAfterEdit(ctx, dt, fresh, p.remarks!);
  }
  if (dt.afterSave) await dt.afterSave(ctx, fresh, old);
  return newId;
}

/** A comparable copy without housekeeping columns; children reduced to their field values. */
function strip(dt: Doctype, d: Row) {
  const o: Row = { status: d.status };
  for (const f of dt.fields) o[f.name] = d[f.name] ?? null;
  for (const c of dt.children ?? []) o[c.name] = ((d[c.name] ?? []) as Row[]).map(r => Object.fromEntries(c.fields.map(f => [f.name, r[f.name] ?? null])));
  return o;
}

/** Create a document from code (e.g. a PO from a requisition), as the acting user. */
export async function createDoc(ctx: Ctx, dtKey: string, values: Row, children?: Record<string, Row[]>) {
  return saveDoc({ ...ctx, viewer: { ...ctx.user, own_projects_only: false } }, dtKey, null, { values, children, system: true });
}
/** Update a document from code, bypassing the editable-status check. */
export async function updateFields(q: Q, dtKey: string, id: number, values: Row) {
  const dt = getDoctype(dtKey), keys = Object.keys(values);
  if (!keys.length) return;
  for (const k of keys) if (!['status', 'locked', 'no'].includes(k) && !dt.fields.some(f => f.name === k)) throw new Error(`${dtKey} has no field ${k}`);
  await q.query(`UPDATE ${ident(dt.table)} SET updated_at = now()${keys.map((k, i) => `, ${ident(k)} = $${i + 2}`).join('')} WHERE id = $1`,
    [id, ...keys.map(k => (values[k] !== null && typeof values[k] === 'object' ? JSON.stringify(values[k]) : values[k]))]);
}

export async function deleteDoc(ctx: Ctx & { viewer: Viewer }, dtKey: string, id: number) {
  const dt = getDoctype(dtKey), { q } = ctx;
  const doc = await loadDoc(q, dt, id);
  if (!doc) return;
  await assertCanSee(q, dt, doc, ctx.viewer);
  if (!isEditable(dt, doc) && !(dt.defaultStatus && doc.status === dt.defaultStatus && !doc.locked)) {
    throw new UserError(`Only drafts can be deleted. Cancel it instead.`);
  }
  const posted = await q.one(`SELECT 1 FROM gl_entries WHERE voucher_doctype = $1 AND voucher_id = $2 UNION ALL SELECT 1 FROM stock_ledger WHERE voucher_doctype = $1 AND voucher_id = $2 LIMIT 1`, [dt.key, id]);
  if (posted) throw new UserError('This document has postings in the ledgers. Cancel it instead.');
  try {
    await q.query(`DELETE FROM ${ident(dt.table)} WHERE id = $1`, [id]);
  } catch (e: any) {
    if (String(e?.message).includes('foreign key')) throw new UserError(`This ${dt.label.toLowerCase()} is used by other documents and can't be deleted.`);
    throw e;
  }
  await q.query(`DELETE FROM approval_requests WHERE doctype = $1 AND doc_id = $2`, [dt.key, id]);
  await audit(q, ctx.user.id, dt.key, id, 'delete', `Deleted ${doc.no ?? titleOf(dt, doc)}`, strip(dt, doc));
}

/* ---------------- Actions ---------------- */
export interface ActionInfo { key: string; label: string; primary?: boolean; danger?: boolean; confirm?: string; input?: { label: string; required?: boolean; options?: string[]; type?: string } }

export async function actionsFor(q: Q, dt: Doctype, doc: Row, user: Ctx['user'], canEdit: boolean): Promise<ActionInfo[]> {
  const out: ActionInfo[] = [];
  if (dt.approval) {
    if (canEdit && ['Draft', 'Rejected'].includes(doc.status)) out.push({ key: '_submit', label: 'Send for approval', primary: true });
    if (doc.status === 'In approval') {
      const req = await openRequest(q, dt.key, doc.id);
      const step = req ? (req.steps as Step[])[req.step] : undefined;
      if (isApprover(step, user)) {
        out.push({ key: '_approve', label: `Sign: ${step!.label}`, primary: true, input: { label: 'Comment (optional)' } });
        out.push({ key: '_reject', label: 'Reject', danger: true, input: { label: 'Why is it rejected?', required: true } });
      }
      if (doc.created_by === user.id) out.push({ key: '_withdraw', label: 'Withdraw to draft' });
    }
  }
  for (const a of dt.actions ?? []) if (a.show(doc, user)) out.push({ key: a.key, label: a.label, primary: a.primary, danger: a.danger, confirm: a.confirm, input: a.input });
  if (doc.status === 'Approved' && user.roles.some(r => r === 'Management' || r === 'Administrator') && (await q.one(
    `SELECT 1 FROM gl_entries WHERE voucher_doctype = $1 AND voucher_id = $2 UNION ALL SELECT 1 FROM stock_ledger WHERE voucher_doctype = $1 AND voucher_id = $2 LIMIT 1`, [dt.key, doc.id]))) {
    out.push({ key: '_cancel', label: 'Cancel and reverse postings', danger: true, input: { label: 'Reason for cancelling', required: true } });
  }
  return out;
}

export async function runAction(ctx: Ctx & { viewer: Viewer }, dtKey: string, id: number, action: string, input?: string): Promise<string | void> {
  const dt = getDoctype(dtKey), { q } = ctx;
  const doc = await loadDoc(q, dt, id);
  if (!doc) throw new UserError('This document no longer exists.');
  await assertCanSee(q, dt, doc, ctx.viewer);
  switch (action) {
    case '_submit':
      if (!['Draft', 'Rejected'].includes(doc.status)) throw new UserError('Only drafts can be sent for approval.');
      checkRequired(dt, doc);
      return submitForApproval(ctx, dt, doc);
    case '_approve': return approve(ctx, dt, doc, input);
    case '_reject': return reject(ctx, dt, doc, input ?? '');
    case '_withdraw':
      if (doc.created_by !== ctx.user.id) throw new UserError('Only the creator can withdraw it.');
      return withdraw(ctx, dt, doc);
    case '_cancel':
      if (!input?.trim()) throw new UserError('Give a reason for cancelling.');
      await reversePostings(q, dt.key, id, doc.no);
      await q.query(`UPDATE ${ident(dt.table)} SET status = 'Cancelled', locked = true, updated_at = now() WHERE id = $1`, [id]);
      await audit(q, ctx.user.id, dt.key, id, 'cancel', input);
      return;
  }
  const a = dt.actions?.find(x => x.key === action);
  if (!a || !a.show(doc, ctx.user)) throw new UserError('That action is not available now.');
  if (a.input?.required && !input?.trim()) throw new UserError(`${a.input.label} is required.`);
  const r = await a.run(ctx, doc, input);
  await audit(q, ctx.user.id, dt.key, id, 'action', a.label + (input ? `: ${input}` : ''));
  return r;
}

/* ---------------- Lists ---------------- */
export interface ListOpts { search?: string; filters?: Record<string, string>; page?: number; per?: number; status?: string }

export async function listDocs(q: Q, dt: Doctype, viewer: Viewer, o: ListOpts = {}) {
  const per = o.per ?? 50, page = Math.max(1, o.page ?? 1);
  const where: string[] = [], params: unknown[] = [];
  const P = (v: unknown) => { params.push(v); return `$${params.length}`; };
  if (o.search?.trim()) {
    const s = P(`%${o.search.trim()}%`);
    const desc = dt.fields.some(f => f.name === 'description') ? ` OR t.description ILIKE ${s}` : '';
    where.push(`(t.no ILIKE ${s} OR t.${ident(dt.titleField)}::text ILIKE ${s}${desc})`);
  }
  if (o.status) where.push(`t.status = ${P(o.status)}`);
  for (const [k, v] of Object.entries(o.filters ?? {})) {
    const f = dt.fields.find(x => x.name === k);
    if (!f || v === '') continue;
    where.push(`t.${ident(k)} = ${P(normalize(f, v))}`);
  }
  const pf = dt.key === 'project' ? 'id' : dt.projectField;
  if (viewer.own_projects_only && !viewer.admin && pf) where.push(`(t.${ident(pf)} IS NULL OR t.${ident(pf)} IN ${myProjectsSql(P(viewer.id))})`);
  const cols = dt.fields.filter(f => f.inList);
  const joins: string[] = [], sel: string[] = ['t.id', 't.no', 't.status', 't.created_at', `t.${ident(dt.titleField)} AS __title`];
  cols.forEach((f, i) => {
    sel.push(`t.${ident(f.name)}`);
    if (f.type === 'link') {
      if (f.link === 'user') { joins.push(`LEFT JOIN users j${i} ON j${i}.id = t.${ident(f.name)}`); sel.push(`j${i}.full_name AS ${ident(f.name + '__label')}`); }
      else {
        const t = getDoctype(f.link!);
        joins.push(`LEFT JOIN ${ident(t.table)} j${i} ON j${i}.id = t.${ident(f.name)}`);
        sel.push(t.prefix || t.prefixFor || t.showNo ? `concat_ws(' · ', j${i}.no, j${i}.${ident(t.titleField)}::text) AS ${ident(f.name + '__label')}` : `j${i}.${ident(t.titleField)}::text AS ${ident(f.name + '__label')}`);
      }
    }
  });
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = (await q.one<{ n: number }>(`SELECT count(*)::int n FROM ${ident(dt.table)} t ${w}`, params))!.n;
  const rows = await q.query(`SELECT ${sel.join(', ')} FROM ${ident(dt.table)} t ${joins.join(' ')} ${w} ORDER BY ${dt.order ?? 't.id DESC'} LIMIT ${per} OFFSET ${(page - 1) * per}`, params);
  return { rows, total, page, per, cols };
}

/** JSON-safe description of a doctype for the browser (no functions). */
export function publicMeta(dt: Doctype) {
  return {
    key: dt.key, label: dt.label, plural: dt.plural, module: dt.module, titleField: dt.titleField,
    prefix: dt.prefix ?? (dt.prefixFor ? 'auto' : undefined), approval: !!dt.approval, noCreate: !!dt.noCreate,
    fields: dt.fields, children: dt.children ?? [], statuses: dt.statuses ?? [], showNo: !!dt.showNo, editor: dt.editor ?? null,
  };
}
export type PublicMeta = ReturnType<typeof publicMeta>;
export { DOCTYPES };
