'use server';
import { revalidatePath } from 'next/cache';
import { act, type Result } from '@/lib/server';
import { signTimeline } from '@/doctypes/projects';
import { audit } from '@/lib/core';
import { assertCanSee } from '@/lib/docs';
import { getDoctype } from '@/doctypes';
import { UserError } from '@/doctypes/types';

/** Record the client's signature: the signed PDF, scanned or photographed, uploaded as an image or a PDF. */
export async function signTimelineAction(id: number, form: FormData): Promise<Result<void>> {
  const f = form.get('file'), name = String(form.get('name') ?? ''), on = String(form.get('on') ?? '');
  if (!(f instanceof File) || !f.size) return { ok: false, error: 'Upload the signed copy.' };
  if (f.size > 15 * 1024 * 1024) return { ok: false, error: 'Files up to 15 MB.' };
  if (!/^(image\/|application\/pdf)/.test(f.type)) return { ok: false, error: 'Upload a photo (JPG, PNG) or a PDF of the signed copy.' };
  const r = await act(async ({ q, user, viewer }) => {
    const t = await q.one(`SELECT * FROM timeline WHERE id = $1`, [id]);
    if (!t) throw new UserError('Not found.');
    await assertCanSee(q, getDoctype('timeline'), t, viewer);
    const file = await q.one(`INSERT INTO attachments (doctype, doc_id, file_name, data, mime, size, user_id) VALUES ('timeline', $1, $2, $3, $4, $5, $6) RETURNING id`,
      [id, `Signed - ${f.name}`.slice(-200), new Uint8Array(await f.arrayBuffer()), f.type, f.size, user.id]);
    await signTimeline(q, id, name, file!.id, on);
    await audit(q, user.id, 'timeline', id, 'sign', `Signed by ${name}`);
  }, ['projects', 'edit']);
  revalidatePath(`/projects/timeline/${id}`);
  return r;
}

export async function moveTask(id: number, status: string): Promise<Result<void>> {
  return act(async ({ q, user, viewer }) => {
    if (!['To do', 'In progress', 'Done'].includes(status)) throw new UserError('Unknown status.');
    const t = await q.one(`SELECT * FROM task WHERE id = $1`, [id]);
    if (!t) throw new UserError('Not found.');
    await assertCanSee(q, getDoctype('task'), t, viewer);
    await q.query(`UPDATE task SET status = $1, done_on = CASE WHEN $1 = 'Done' THEN current_date ELSE NULL END, start_date = COALESCE(start_date, CASE WHEN $1 <> 'To do' THEN current_date END), updated_at = now() WHERE id = $2`, [status, id]);
    await audit(q, user.id, 'task', id, 'action', `Moved to ${status}`);
  }, ['projects', 'edit']);
}
