'use server';
// Server actions shared by the generic pages: sign in/out, save, act, delete, comment, attach, notifications.
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db, type Row } from '@/db';
import { ready } from '@/lib/boot';
import { startSession, endSession, verifyPassword, requireUser, can } from '@/lib/auth';
import { getDoctype } from '@/doctypes';
import { saveDoc, runAction, deleteDoc, loadDoc, assertCanSee } from '@/lib/docs';
import { act, type Result } from '@/lib/server';
import { namedApprover } from '@/lib/approvals';
import { UserError } from '@/doctypes/types';

export async function login(_: unknown, form: FormData): Promise<string | null> {
  await ready();
  const username = String(form.get('username') ?? '').trim().toLowerCase(), password = String(form.get('password') ?? '');
  const q = await db();
  const u = await q.one(`SELECT id, password_hash FROM users WHERE lower(username) = $1 AND active`, [username]);
  if (!u || !verifyPassword(password, u.password_hash)) return 'Wrong username or password.';
  await startSession(u.id);
  const next = String(form.get('next') ?? '/');
  redirect(next.startsWith('/') && !next.startsWith('//') ? next : '/');
}

export async function logout() {
  await endSession();
  redirect('/login');
}

export async function saveDocument(dtKey: string, id: number | null, values: Row, children: Record<string, Row[]>, remarks?: string): Promise<Result<number>> {
  const dt = getDoctype(dtKey);
  const r = await act(ctx => saveDoc(ctx, dtKey, id, { values, children, remarks }), [dt.module, id ? 'edit' : 'create']);
  if (r.ok) revalidatePath(`/d/${dtKey}`);
  return r;
}

export async function documentAction(dtKey: string, id: number, action: string, input?: string): Promise<Result<string | void>> {
  const dt = getDoctype(dtKey);
  // Signing is open to the approver whatever their module rights; everything else needs edit rights.
  const signing = ['_approve', '_reject', '_withdraw'].includes(action);
  if (!signing) return act(ctx => runAction(ctx, dtKey, id, action, input), [dt.module, 'edit']);
  return act(async ctx => {
    if (!can(ctx.me, dt.module, 'view') && !(await namedApprover(ctx.q, dtKey, id, ctx.user.id))) throw new UserError(`You don't have permission to do that.`);
    return runAction({ ...ctx, viewer: { ...ctx.viewer, own_projects_only: false } }, dtKey, id, action, input);
  });
}

export async function deleteDocument(dtKey: string, id: number): Promise<Result<void>> {
  const dt = getDoctype(dtKey);
  const r = await act(ctx => deleteDoc(ctx, dtKey, id), [dt.module, 'delete']);
  if (r.ok) revalidatePath(`/d/${dtKey}`);
  return r;
}

async function guard(dtKey: string, id: number) {
  const me = await requireUser(), dt = getDoctype(dtKey);
  if (!can(me, dt.module, 'view')) throw new UserError('No access.');
  const q = await db(), doc = await loadDoc(q, dt, id);
  if (!doc) throw new UserError('Not found.');
  await assertCanSee(q, dt, doc, { ...me });
  return { me, q };
}

export async function addComment(dtKey: string, id: number, form: FormData) {
  const body = String(form.get('body') ?? '').trim();
  if (!body) return;
  const { me, q } = await guard(dtKey, id);
  await q.query(`INSERT INTO comments (doctype, doc_id, user_id, body) VALUES ($1,$2,$3,$4)`, [dtKey, id, me.id, body]);
  // Mentions: @username notifies that person.
  for (const m of body.matchAll(/@([a-z0-9._-]+)/gi)) {
    const u = await q.one(`SELECT id FROM users WHERE lower(username) = lower($1)`, [m[1]]);
    if (u) await q.query(`INSERT INTO notifications (user_id, title, body, link) VALUES ($1,$2,$3,$4)`, [u.id, `${me.full_name} mentioned you`, body.slice(0, 200), `/d/${dtKey}/${id}`]);
  }
  revalidatePath(`/d/${dtKey}/${id}`);
}

const MAX = 15 * 1024 * 1024;

export async function attachFile(dtKey: string, id: number, form: FormData) {
  const f = form.get('file');
  if (!(f instanceof File) || !f.size) return;
  if (f.size > MAX) throw new Error('Files up to 15 MB.');
  const { me, q } = await guard(dtKey, id);
  // shortcut: files are kept in Postgres (bytea, 15 MB cap each); move them to R2 if attachments grow past a few GB.
  await q.query(`INSERT INTO attachments (doctype, doc_id, file_name, data, mime, size, user_id) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [dtKey, id, f.name.slice(-200), new Uint8Array(await f.arrayBuffer()), f.type || null, f.size, me.id]);
  revalidatePath(`/d/${dtKey}/${id}`);
}

export async function readNotifications() {
  const me = await requireUser();
  await (await db()).query(`UPDATE notifications SET read_at = now() WHERE user_id = $1 AND read_at IS NULL`, [me.id]);
  revalidatePath('/', 'layout');
}
