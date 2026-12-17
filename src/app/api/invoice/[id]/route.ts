import { db } from '@/db';
import { currentUser, can } from '@/lib/auth';
import { getDoctype } from '@/doctypes';
import { assertCanSee } from '@/lib/docs';
import { invoicePdf } from '@/lib/invoice';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await currentUser();
  if (!me) return new Response('Sign in first.', { status: 401 });
  if (!can(me, 'sales') && !can(me, 'accounts')) return new Response('No access', { status: 403 });
  const id = Number((await params).id), q = await db();
  const inv = await q.one(`SELECT * FROM client_invoice WHERE id = $1`, [id]);
  if (!inv) return new Response('Not found', { status: 404 });
  try { await assertCanSee(q, getDoctype('client_invoice'), inv, me); } catch { return new Response('No access', { status: 403 }); }
  const name = `${inv.bill_type === 'Advance' ? 'Advance_Invoice' : 'Invoice'}_${inv.no ?? id}.pdf`;
  return new Response(new Uint8Array(await invoicePdf(q, id)), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
}
