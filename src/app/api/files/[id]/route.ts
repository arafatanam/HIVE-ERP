import { db } from '@/db';
import { currentUser, can } from '@/lib/auth';
import { getDoctype, hasDoctype } from '@/doctypes';
import { loadDoc, assertCanSee } from '@/lib/docs';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return new Response('Sign in first.', { status: 401 });
  const q = await db();
  const f = await q.one(`SELECT id, doctype, doc_id, file_name, mime FROM attachments WHERE id = $1`, [Number((await params).id)]);
  if (!f || !hasDoctype(f.doctype)) return new Response('Not found', { status: 404 });
  const dt = getDoctype(f.doctype);
  if (!can(me, dt.module)) return new Response('No access', { status: 403 });
  const doc = await loadDoc(q, dt, f.doc_id);
  if (!doc) return new Response('Not found', { status: 404 });
  try { await assertCanSee(q, dt, doc, me); } catch { return new Response('No access', { status: 403 }); }
  const body: Uint8Array | null = (await q.one(`SELECT data FROM attachments WHERE id = $1`, [f.id]))?.data ?? null;
  if (!body) return new Response('Not found', { status: 404 });
  const inline = /^(image\/|application\/pdf)/.test(f.mime ?? '');
  return new Response(new Uint8Array(body), { headers: {
    'Content-Type': f.mime || 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.file_name)}`,
    'X-Content-Type-Options': 'nosniff',
  } });
}
