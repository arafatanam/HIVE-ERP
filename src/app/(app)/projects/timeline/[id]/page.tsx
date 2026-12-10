import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDoctype } from '@/doctypes';
import { actionsFor, assertCanSee, loadDoc } from '@/lib/docs';
import { company } from '@/lib/core';
import { can } from '@/lib/auth';
import { page } from '@/lib/server';
import { PageHead, Status } from '@/components/ui';
import ActionBar from '@/components/ActionBar';
import Gantt, { GanttLegend } from '@/components/Gantt';
import TimelineEditor from '@/components/TimelineEditor';
import Letterhead from '@/components/Letterhead';
import PrintButton from '@/components/PrintButton';
import { fmtDate } from '@/lib/util';
import type { Row } from '@/db';

export const metadata = { title: 'Timeline' };

export default async function Timeline({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string }> }) {
  const id = Number((await params).id);
  const { q, me, user, viewer } = await page('projects');
  const dt = getDoctype('timeline');
  const t = await loadDoc(q, dt, id);
  if (!t) notFound();
  await assertCanSee(q, dt, t, viewer);
  const project = await q.one(`SELECT p.*, c.name AS client_name FROM project p LEFT JOIN party c ON c.id = p.client WHERE p.id = $1`, [t.project]);
  const units = await q.query<{ id: number; sym: string }>(`SELECT id, sym FROM unit ORDER BY sym`);
  const users = await q.query<{ id: number; label: string }>(`SELECT id, full_name AS label FROM users WHERE active ORDER BY full_name`);
  const usym = new Map(units.map(u => [u.id, u.sym]));
  const rows = (t.rows as Row[]).map(r => ({ ...r, unit_sym: usym.get(r.unit) ?? '' }));
  const c = await company(q);
  const revisions = await q.query(`SELECT id, no, revision, status, reason, signed_on FROM timeline WHERE project = $1 ORDER BY revision DESC`, [t.project]);
  const edit = can(me, 'projects', 'edit') && t.status !== 'Superseded';
  const print = (await searchParams).print === '1';
  const chart = <Gantt rows={rows} start={t.start_date} weekend={c.weekend} confirmation={t.confirmation_date ? fmtDate(t.confirmation_date) : null} />;
  if (print) return (
    <div className="print-page" style={{ maxWidth: 'none' }}>
      <PrintButton />
      <Letterhead c={c} />
      <h1>PROJECT TIMELINE{t.revision > 0 ? ` — REVISION ${t.revision}` : ''}</h1>
      <div className="facts2">
        <div><span>Project</span><b>{project?.name}</b></div><div><span>Client</span><b>{project?.client_name}</b></div>
        <div><span>Reference</span><b>{t.no}</b></div><div><span>Project day 1</span><b>{fmtDate(t.start_date)}</b></div>
      </div>
      {t.reason && <p style={{ fontSize: 12, marginBottom: 10 }}><b>Reason for revision:</b> {t.reason}</p>}
      {chart}<GanttLegend />
      <div className="signs">
        <div><b>For {c.company}</b></div>
        <div>{t.signature && <img src={t.signature} alt="" />}<b>Client’s signature</b><br />{t.signed_by}{t.signed_on && `, ${fmtDate(t.signed_on)}`}</div>
      </div>
    </div>
  );
  return (
    <div className="page">
      <PageHead crumbs={[{ href: '/d/timeline', label: 'Timelines' }, { href: `/d/project/${t.project}`, label: project?.name ?? 'Project' }]}
        title={<>{t.title}{t.revision > 0 && ` · revision ${t.revision}`} <Status s={t.status} /></>}>
        <Link className="btn" href={`?print=1`}>Print for signature</Link>
        <ActionBar dt="timeline" id={id} actions={await actionsFor(q, dt, t, user, can(me, 'projects', 'edit'))} />
      </PageHead>
      {t.status === 'Signed' && <div className="banner">Signed by {t.signed_by} on {fmtDate(t.signed_on)}. This is the baseline. To change planned dates, revise the timeline and have the client sign again.</div>}
      {t.status === 'Superseded' && <div className="banner warn">A later revision replaced this timeline.</div>}
      {t.reason && <p className="note" style={{ marginBottom: 12 }}>Reason for this revision: {t.reason}</p>}
      <GanttLegend />
      {chart}
      <div style={{ height: 16 }} />
      <TimelineEditor key={`${t.updated_at}${t.status}`} id={id} rows={rows} units={units} users={users}
        planEditable={edit && t.status === 'Draft'} progressEditable={edit && t.status !== 'Draft'} signable={edit && ['Draft', 'Sent for signature'].includes(t.status) && rows.length > 0} />
      {revisions.length > 1 && (
        <div className="sheet"><header><h3>Revisions</h3></header>
          <table><tbody>{revisions.map(r => <tr key={r.id}><td><Link href={`/projects/timeline/${r.id}`}>{r.no}</Link>{r.id === id && ' (this one)'}</td><td>Revision {r.revision}</td><td>{r.reason}</td><td>{r.signed_on && `Signed ${fmtDate(r.signed_on)}`}</td><td><Status s={r.status} /></td></tr>)}</tbody></table>
        </div>
      )}
    </div>
  );
}
