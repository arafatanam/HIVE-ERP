'use server';
import { revalidatePath } from 'next/cache';
import { act, type Result } from '@/lib/server';
import { signTimeline } from '@/doctypes/projects';
import { audit } from '@/lib/core';
import { assertCanSee } from '@/lib/docs';
import { getDoctype } from '@/doctypes';
import { UserError } from '@/doctypes/types';

export async function signTimelineAction(id: number, name: string, signature: string, on: string): Promise<Result<void>> {
  if (signature.length > 3_000_000) return { ok: false, error: 'The image is too large. Use a photo under 2 MB.' };
  const r = await act(async ({ q, user, viewer }) => {
    const t = await q.one(`SELECT * FROM timeline WHERE id = $1`, [id]);
    if (!t) throw new UserError('Not found.');
    await assertCanSee(q, getDoctype('timeline'), t, viewer);
    await signTimeline(q, id, name, signature, on);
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
