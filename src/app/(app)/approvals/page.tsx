import Link from 'next/link';
import { page } from '@/lib/server';
import { inbox, type Step } from '@/lib/approvals';
import { getDoctype, hasDoctype } from '@/doctypes';
import { PageHead, Status } from '@/components/ui';
import { fmtTime, money } from '@/lib/util';
import { ident } from '@/db';

export const metadata = { title: 'Approvals' };

export default async function Approvals() {
  const { q, me, user } = await page();
  const mine = await inbox(q, user);
  const rows = [];
  for (const r of mine) {
    if (!hasDoctype(r.doctype)) continue;
    const dt = getDoctype(r.doctype);
    const d = await q.one(`SELECT id, no, ${ident(dt.titleField)}::text AS title, created_by FROM ${ident(dt.table)} WHERE id = $1`, [r.doc_id]);
    if (!d) continue;
    const by = await q.one(`SELECT full_name FROM users WHERE id = $1`, [d.created_by]);
    rows.push({ r, dt, d, by: by?.full_name, step: (r.steps as Step[])[r.step] });
  }
  const sent = await q.query(
    `SELECT DISTINCT ON (r.doctype, r.doc_id) r.*, a.action FROM approval_requests r JOIN approval_actions a ON a.request_id = r.id AND a.action IN ('Submitted','Resubmitted')
     WHERE a.user_id = $1 ORDER BY r.doctype, r.doc_id, r.id DESC`, [me.id]);
  const recent = [];
  for (const r of sent.sort((a, b) => (a.started_at < b.started_at ? 1 : -1)).slice(0, 25)) {
    if (!hasDoctype(r.doctype)) continue;
    const dt = getDoctype(r.doctype);
    const d = await q.one(`SELECT id, no, status, ${ident(dt.titleField)}::text AS title FROM ${ident(dt.table)} WHERE id = $1`, [r.doc_id]);
    if (d) recent.push({ r, dt, d, step: (r.steps as Step[])[r.step] });
  }
  const href = (dt: { key: string; editor?: string }, id: number) => (dt.editor ? `${dt.editor}${id}` : `/d/${dt.key}/${id}`);
  return (
    <div className="page">
      <PageHead title="Approvals" />
      <div className="sheet" style={{ marginBottom: 20 }}>
        <header><h3>Waiting for your signature</h3><span className="mute">{rows.length}</span></header>
        <table>
          <thead><tr><th>Document</th><th>Type</th><th>Your step</th><th className="n">Amount</th><th>From</th><th>Since</th></tr></thead>
          <tbody>
            {rows.map(({ r, dt, d, by, step }) => (
              <tr key={r.id}>
                <td><Link href={href(dt, d.id)}><span className="code">{d.no}</span> {d.title}</Link>{r.round > 1 && <div className="help">Round {r.round}, after changes</div>}</td>
                <td>{dt.label}</td><td>{step?.label}{step?.can_edit && <div className="help">You may edit it</div>}</td>
                <td className="n">{r.amount != null ? money(r.amount) : ''}</td><td>{by}</td><td className="mute">{fmtTime(r.started_at)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="empty">Nothing waits for you.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="sheet">
        <header><h3>What you sent</h3></header>
        <table>
          <thead><tr><th>Document</th><th>Type</th><th>Where it is</th><th>Status</th></tr></thead>
          <tbody>
            {recent.map(({ r, dt, d, step }) => (
              <tr key={r.id}>
                <td><Link href={href(dt, d.id)}><span className="code">{d.no}</span> {d.title}</Link></td><td>{dt.label}</td>
                <td>{r.status === 'Pending' ? `With ${step?.label ?? '—'}` : r.status}</td><td><Status s={d.status} /></td>
              </tr>
            ))}
            {!recent.length && <tr><td colSpan={4} className="empty">You haven’t sent anything for approval.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
