import { db } from '@/db';
import { currentUser, can } from '@/lib/auth';
import { getDoctype } from '@/doctypes';
import { assertCanSee } from '@/lib/docs';
import { boqPdf, summaryPdf, boqXlsx, fileBase } from '@/lib/boq-export';
import { freezeBoq } from '@/lib/boq-server';

export async function GET(_: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const me = await currentUser();
  if (!me) return new Response('Sign in first.', { status: 401 });
  if (!can(me, 'boq')) return new Response('No access', { status: 403 });
  const { id: raw, file } = await params, id = Number(raw), q = await db();
  const b = await q.one(`SELECT * FROM boq WHERE id = $1`, [id]);
  if (!b) return new Response('Not found', { status: 404 });
  try { await assertCanSee(q, getDoctype('boq'), b, me); } catch { return new Response('No access', { status: 403 }); }
  if (b.status === 'Locked') await freezeBoq(q, id); // lines added before a lock are always frozen
  const base = fileBase(b as { no: string; name: string });
  const send = (buf: Buffer, type: string, name: string) => new Response(new Uint8Array(buf), { headers: { 'Content-Type': type, 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` } });
  if (file === 'boq.pdf') return send(await boqPdf(q, id), 'application/pdf', `${base}_BOQ.pdf`);
  if (file === 'summary.pdf') return send(await summaryPdf(q, id), 'application/pdf', `${base}_Summary.pdf`);
  if (file === 'boq.xlsx') return send(await boqXlsx(q, id), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', `${base}.xlsx`);
  return new Response('Not found', { status: 404 });
}
