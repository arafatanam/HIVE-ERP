import { db } from '@/db';
import { currentUser, can } from '@/lib/auth';
import { getDoctype } from '@/doctypes';
import { assertCanSee } from '@/lib/docs';
import { timelinePdf } from '@/lib/gantt-pdf';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return new Response('Sign in first.', { status: 401 });
  if (!can(me, 'projects')) return new Response('No access', { status: 403 });
  const id = Number((await params).id), q = await db();
  const t = await q.one(`SELECT * FROM timeline WHERE id = $1`, [id]);
  if (!t) return new Response('Not found', { status: 404 });
  try { await assertCanSee(q, getDoctype('timeline'), t, me); } catch { return new Response('No access', { status: 403 }); }
  const name = `Timeline_${t.no}${t.revision > 0 ? `_rev${t.revision}` : ''}.pdf`;
  return new Response(new Uint8Array(await timelinePdf(q, id)), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
}
