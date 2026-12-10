import Link from 'next/link';
import { page } from '@/lib/server';
import { STAGES } from '@/doctypes/sales';
import { Kpi, PageHead, Status } from '@/components/ui';
import { addDays, fmtDate, tk, today } from '@/lib/util';

export const metadata = { title: 'Sales dashboard' };

export default async function SalesDashboard() {
  const { q } = await page('sales');
  const t = today(), in30 = addDays(t, 30);
  const open = await q.query(
    `SELECT l.id, l.no, l.client_name, l.status, l.next_action, l.next_action_date, l.meeting_at, u.full_name AS who FROM lead l LEFT JOIN users u ON u.id = l.concern_person
     WHERE l.status NOT IN ('Win','Loss') ORDER BY l.next_action_date NULLS LAST`);
  const due = open.filter(l => l.next_action_date && l.next_action_date <= t);
  const soon = open.filter(l => l.next_action_date && l.next_action_date > t && l.next_action_date <= in30);
  const later = open.filter(l => !l.next_action_date || l.next_action_date > in30);
  const year = t.slice(0, 4);
  const funnel = await q.query(`SELECT stage, count(DISTINCT parent_id)::int n FROM lead_stage WHERE entered_on >= $1 GROUP BY stage`, [`${year}-01-01`]);
  const results = await q.one(`SELECT count(*) FILTER (WHERE status = 'Win')::int won, count(*) FILTER (WHERE status = 'Loss')::int lost,
    COALESCE(SUM(proposed_value) FILTER (WHERE status = 'Win'), 0) AS won_value FROM lead WHERE updated_at >= $1`, [`${year}-01-01`]);
  const bySource = await q.query(`SELECT source, count(*)::int n, count(*) FILTER (WHERE status = 'Win')::int won FROM lead WHERE created_at >= $1 GROUP BY source ORDER BY n DESC`, [`${year}-01-01`]);
  const lossAt = await q.query(`SELECT lost_at, count(*)::int n FROM lead WHERE status = 'Loss' AND updated_at >= $1 GROUP BY lost_at ORDER BY n DESC`, [`${year}-01-01`]);
  const max = Math.max(1, ...funnel.map(f => f.n));
  const List = ({ title, rows }: { title: string; rows: typeof open }) => (
    <div className="sheet">
      <header><h3>{title}</h3><span className="mute">{rows.length}</span></header>
      <table><tbody>
        {rows.slice(0, 30).map(l => (
          <tr key={l.id}><td><Link href={`/d/lead/${l.id}`}>{l.client_name}</Link><div className="help">{l.next_action ?? ''} · {l.who}</div></td>
            <td className={l.next_action_date && l.next_action_date < t ? 'err' : 'mute'}>{fmtDate(l.next_action_date)}</td><td><Status s={l.status} /></td></tr>
        ))}
        {!rows.length && <tr><td className="empty">None.</td></tr>}
      </tbody></table>
    </div>
  );
  return (
    <div className="page">
      <PageHead title="Sales dashboard"><Link className="btn" href="/sales/pipeline">Pipeline</Link></PageHead>
      <div className="kpis">
        <Kpi label="Open leads" value={open.length} />
        <Kpi label="Due today or overdue" value={due.length} />
        <Kpi label={`Won in ${year}`} value={results?.won ?? 0} sub={tk(results?.won_value)} />
        <Kpi label={`Lost in ${year}`} value={results?.lost ?? 0} />
      </div>
      <div className="three" style={{ marginBottom: 20 }}>
        <List title="Today and overdue" rows={due} />
        <List title="Next 30 days" rows={soon} />
        <List title="Later or no date" rows={later} />
      </div>
      <div className="two">
        <div className="sheet"><header><h3>Funnel this year (leads that reached each stage)</h3></header>
          <div className="bars">{STAGES.filter(s => s !== 'Loss').map(s => { const n = s === 'Win' ? results?.won ?? 0 : funnel.find(f => f.stage === s)?.n ?? 0; return (
            <div className="b" key={s}><span>{s}</span><div className="track"><div className={`fill${s === 'Win' ? ' acc' : ''}`} style={{ width: `${(n / max) * 100}%` }} /></div><span className="n">{n}</span></div>); })}</div>
        </div>
        <div className="sheet"><header><h3>By source, and where we lose</h3></header>
          <table><thead><tr><th>Source</th><th className="n">Leads</th><th className="n">Won</th></tr></thead>
            <tbody>{bySource.map(s => <tr key={s.source ?? '-'}><td>{s.source ?? '—'}</td><td className="n">{s.n}</td><td className="n">{s.won}</td></tr>)}</tbody></table>
          <table><thead><tr><th>Lost at stage</th><th className="n">Leads</th></tr></thead>
            <tbody>{lossAt.map(s => <tr key={s.lost_at ?? '-'}><td>{s.lost_at ?? '—'}</td><td className="n">{s.n}</td></tr>)}{!lossAt.length && <tr><td colSpan={2} className="empty">No losses.</td></tr>}</tbody></table>
        </div>
      </div>
    </div>
  );
}
