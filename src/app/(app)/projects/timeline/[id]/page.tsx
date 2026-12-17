import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDoctype } from '@/doctypes';
import { actionsFor, assertCanSee, loadDoc } from '@/lib/docs';
import { can } from '@/lib/auth';
import { page } from '@/lib/server';
import { PageHead, Status } from '@/components/ui';
import ActionBar from '@/components/ActionBar';
import TimelineEditor from '@/components/TimelineEditor';
import { fmtDate } from '@/lib/util';
import type { Row } from '@/db';

export const metadata = { title: 'Timeline' };

export default async function Timeline({ params }: { params: Promise<{ id: string }> }) {
  const id = Number((await params).id);
  const { q, me, user, viewer } = await page('projects');
  const dt = getDoctype('timeline');
  const t = await loadDoc(q, dt, id);
  if (!t) notFound();
  await assertCanSee(q, dt, t, viewer);
  const project = await q.one(`SELECT p.*, c.name AS client_name FROM project p LEFT JOIN party c ON c.id = p.client WHERE p.id = $1`, [t.project]);
  const units = await q.query<{ id: number; sym: string }>(`SELECT id, sym FROM unit ORDER BY sym`);
  const usym = new Map(units.map(u => [u.id, u.sym]));
  const rows = (t.rows as Row[]).map(r => ({ ...r, unit_sym: usym.get(r.unit) ?? '' }));
  const revisions = await q.query(`SELECT id, no, revision, status, reason, signed_on FROM timeline WHERE project = $1 ORDER BY revision DESC`, [t.project]);
  const edit = can(me, 'projects', 'edit') && t.status !== 'Superseded';
  return (
    <div className="page">
      <PageHead crumbs={[{ href: '/d/timeline', label: 'Timelines' }, { href: `/d/project/${t.project}`, label: project?.name ?? 'Project' }]}
        title={<>{t.title}{t.revision > 0 && ` · revision ${t.revision}`} <Status s={t.status} /></>}>
        <a className="btn" href={`/api/timeline/${id}`}>Download PDF</a>
        {t.signed_file && <a className="btn ghost" href={`/api/files/${t.signed_file}`} target="_blank">Signed copy</a>}
        <ActionBar dt="timeline" id={id} actions={await actionsFor(q, dt, t, user, can(me, 'projects', 'edit'))} />
      </PageHead>
      {t.status === 'Signed' && <div className="banner">Signed by {t.signed_by} on {fmtDate(t.signed_on)}. This is the baseline. To change planned dates, revise the timeline and have the client sign again.</div>}
      {t.status === 'Superseded' && <div className="banner warn">A later revision replaced this timeline.</div>}
      {t.reason && <p className="note" style={{ marginBottom: 12 }}>Reason for this revision: {t.reason}</p>}
      <TimelineEditor key={`${t.updated_at}${t.status}`} id={id} rows={rows} units={units} start={t.start_date} offDays={t.off_days ?? []} weeklyOff={t.weekly_off ?? []}
        pdfHref={`/api/timeline/${id}`} planEditable={edit && t.status === 'Draft'} progressEditable={edit && t.status !== 'Draft'} signable={edit && ['Draft', 'Sent for signature'].includes(t.status) && rows.length > 0} />
      {revisions.length > 1 && (
        <div className="sheet"><header><h3>Revisions</h3></header>
          <table><tbody>{revisions.map(r => <tr key={r.id}><td><Link href={`/projects/timeline/${r.id}`}>{r.no}</Link>{r.id === id && ' (this one)'}</td><td>Revision {r.revision}</td><td>{r.reason}</td><td>{r.signed_on && `Signed ${fmtDate(r.signed_on)}`}</td><td><Status s={r.status} /></td></tr>)}</tbody></table>
        </div>
      )}
    </div>
  );
}
