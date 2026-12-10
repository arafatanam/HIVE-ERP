import { notFound } from 'next/navigation';
import { getDoctype } from '@/doctypes';
import { actionsFor, assertCanSee } from '@/lib/docs';
import { loadBoq, allSnaps, ctxToJson } from '@/lib/boq-server';
import { can } from '@/lib/auth';
import { page } from '@/lib/server';
import BoqEditor from '@/components/BoqEditor';
import ActionBar from '@/components/ActionBar';

export async function generateMetadata() { return { title: 'BOQ' }; }

export default async function BoqPage({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const { q, me, user, viewer } = await page('boq');
  const L = await loadBoq(q, id);
  if (!L) notFound();
  const dt = getDoctype('boq');
  await assertCanSee(q, dt, L.boq, viewer);
  const actions = await actionsFor(q, dt, L.boq, user, can(me, 'boq', 'edit'));
  const history = (await q.query<{ at: string; summary: string; who: string }>(`SELECT l.at, l.summary, u.full_name AS who FROM audit_log l LEFT JOIN users u ON u.id = l.user_id WHERE doctype = 'boq' AND doc_id = $1 ORDER BY l.id DESC`, [id]));
  return (
    <div className="page">
      <div className="crumbs"><a href="/d/boq">Project BOQs</a>{L.boq.lead && <> / <a href={`/d/lead/${L.boq.lead}`}>Lead</a></>}{L.boq.costing && <> / <a href={`/bill/${L.boq.costing}`}>Costing</a></>}</div>
      <BoqEditor key={`${L.boq.updated_at}${L.boq.status}${L.boq.price_date}`} boq={L.boq} sections={L.sections} lines={L.lines} ctx={ctxToJson(L.ctx)} snaps={await allSnaps(q)}
        canEdit={can(me, 'boq', 'edit')} canUnlock={me.roles.some(r => r === 'Management' || r === 'Administrator')} history={history}
        actionsSlot={actions.length ? <ActionBar dt="boq" id={id} actions={actions} /> : null} />
    </div>
  );
}
