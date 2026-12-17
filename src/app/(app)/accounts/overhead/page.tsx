import Link from 'next/link';
import { page } from '@/lib/server';
import { overheadFund } from '@/lib/overhead';
import { PageHead } from '@/components/ui';
import { Columns } from '@/components/Charts';
import { fmtDate, monthName, tk } from '@/lib/util';

export const metadata = { title: 'Overhead fund' };

export default async function OverheadFund() {
  const { q } = await page('accounts');
  const f = await overheadFund(q);
  const recent = await q.query(`SELECT c.id, c.no, c.date, c.amount, c.overhead_pct, c.overhead_amount, p.name AS client, pr.name AS project
    FROM collection c LEFT JOIN party p ON p.id = c.client LEFT JOIN project pr ON pr.id = c.project
    WHERE c.status = 'Approved' AND c.overhead_amount > 0 ORDER BY c.date DESC, c.id DESC LIMIT 12`);
  const next3 = f.projection.slice(0, 3).reduce((s, p) => s + p.provision, 0);

  return (
    <div className="page">
      <PageHead title="Overhead fund" crumbs={[{ href: '/accounts/reports', label: 'Accounts' }]}>
        <Link className="btn ghost" href="/settings">Default % in Settings</Link>
      </PageHead>
      <p className="lead" style={{ marginTop: -8, marginBottom: 18 }}>
        Each project puts its own share of every approved collection into the overhead fund ({f.pct}% unless the project sets another). Head-office costs (expenses with no project) are paid from it.
      </p>
      <div className="kpis">
        <div className="card dark"><span>In the fund now</span><b>{tk(f.balance)}</b><small>{f.balance < 0 ? 'Overspent: costs are ahead of the fund' : f.start ? `Since ${monthName(f.start, true)}` : 'Nothing collected yet'}</small></div>
        <div className="card"><span>Put in so far</span><b>{tk(f.totalIn)}</b><small>Each project&apos;s % of its collections</small></div>
        <div className="card"><span>Spent on overhead</span><b>{tk(f.totalOut)}</b><small>Expenses with no project</small></div>
        <div className="card"><span>Expected in the next 3 months</span><b>{tk(next3)}</b><small>{tk(f.projected)} over 6 months</small></div>
        <div className="card"><span>Expected spend next month</span><b>{tk(f.expectedOut)}</b><small>Average of {monthName(f.expectedOutMonths[0])}–{monthName(f.expectedOutMonths[2])} · {tk(f.projection[1]?.provision ?? 0)} coming in</small></div>
      </div>
      <div className="two">
        <div className="sheet">
          <header><h3>Fund by month</h3><span className="help">In and out, last 12 months</span></header>
          <Columns series={['Put in', 'Spent']} ranges={[6, 12]}
            rows={f.monthly.map(m => ({ label: monthName(m.month), title: `${monthName(m.month, true)} · balance ${tk(m.balance)}`, values: [m.in, m.out] }))} />
        </div>
        <div className="sheet">
          <header><h3>Projected provision</h3><span className="help">From bills still to collect and project value not yet billed</span></header>
          <Columns series={['From open bills', 'From unbilled work']}
            rows={f.projection.map(p => ({ label: monthName(p.month), title: monthName(p.month, true), values: [p.billsProvision, p.unbilledProvision] }))} />
        </div>
      </div>
      <div className="two">
        <div className="sheet">
          <header><h3>Collection projection</h3></header>
          <table>
            <thead><tr><th>Month</th><th className="n">Open bills</th><th className="n">Unbilled work</th><th className="n">Expected</th><th className="n">To the fund</th></tr></thead>
            <tbody>
              {f.projection.map(p => <tr key={p.month}><td>{monthName(p.month, true)}</td><td className="n">{tk(p.bills)}</td><td className="n">{tk(p.unbilled)}</td><td className="n">{tk(p.total)}</td><td className="n"><b>{tk(p.provision)}</b></td></tr>)}
              <tr><td className="mute">Later, or no bill date</td><td /><td /><td className="n mute">{tk(f.later)}</td><td className="n mute">{tk(f.laterProvision)}</td></tr>
            </tbody>
          </table>
          <footer><span className="help">Overdue bills count as this month. Set a project&apos;s next bill date to place its unbilled value.</span></footer>
        </div>
        <div className="sheet">
          <header><h3>Latest additions</h3><Link className="btn ghost sm" href="/d/collection">All collections →</Link></header>
          <table>
            <thead><tr><th>Collection</th><th>Client / project</th><th className="n">Received</th><th className="n">To the fund</th></tr></thead>
            <tbody>
              {recent.map(r => <tr key={r.id}><td><Link href={`/d/collection/${r.id}`}>{r.no}</Link><div className="help">{fmtDate(r.date)}</div></td><td>{r.client}<div className="help">{r.project}</div></td><td className="n">{tk(r.amount)}</td><td className="n">{tk(r.overhead_amount)}<div className="help">{Number(r.overhead_pct)}%</div></td></tr>)}
              {!recent.length && <tr><td colSpan={4} className="empty">No approved collections yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
