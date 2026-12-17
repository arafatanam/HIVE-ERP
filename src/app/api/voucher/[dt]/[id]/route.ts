import { db } from '@/db';
import { currentUser, can } from '@/lib/auth';
import { getDoctype, hasDoctype } from '@/doctypes';
import { assertCanSee } from '@/lib/docs';
import { voucherPdf } from '@/lib/voucher-pdf';

export async function GET(_: Request, { params }: { params: Promise<{ dt: string; id: string }> }) {
  const me = await currentUser();
  if (!me) return new Response('Sign in first.', { status: 401 });
  const { dt: key, id: raw } = await params;
  if (!hasDoctype(key) || !can(me, 'accounts')) return new Response('No access', { status: 403 });
  const dt = getDoctype(key), id = Number(raw), q = await db();
  const d = await q.one(`SELECT * FROM ${dt.table} WHERE id = $1`, [id]);
  if (!d) return new Response('Not found', { status: 404 });
  try { await assertCanSee(q, dt, d, me); } catch { return new Response('No access', { status: 403 }); }
  const pdf = await voucherPdf(q, key, id, dt.label);
  if (!pdf) return new Response('Nothing has been posted to the accounts for this document yet.', { status: 404 });
  return new Response(new Uint8Array(pdf), { headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(`Voucher_${d.no ?? id}.pdf`)}` } });
}
