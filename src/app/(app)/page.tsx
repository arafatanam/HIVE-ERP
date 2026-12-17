import Link from 'next/link';
import { page } from '@/lib/server';
import { can } from '@/lib/auth';
import { inbox } from '@/lib/approvals';
import { ageing, positions } from '@/lib/reports';
import { overheadFund } from '@/lib/overhead';
import { getDoctype } from '@/doctypes';
import { STAGES } from '@/doctypes/sales';
import { Kpi, PageHead, Status } from '@/components/ui';
import { Columns, HBars, Meter } from '@/components/Charts';
import { fmtDate, monthName, monthsBack, SERIES, short, tk, today, lowerLabel } from '@/lib/util';
import { myProjectsSql } from '@/lib/docs';

export const metadata = { title: 'Dashboard' };

export default async function Dashboard() {
  const { q, me, user } = await page();
  const t = today(), thisMonth = t.slice(0, 7);
  const waiting = await inbox(q, user);
  const tasks = await q.query(`SELECT t.id, t.title, t.due_date, t.status, t.priority, p.name AS project FROM task t LEFT JOIN project p ON p.id = t.project
    WHERE t.assignee = $1 AND t.status <> 'Done' ORDER BY t.due_date NULLS LAST LIMIT 8`, [me.id]);
  const overdue = tasks.filter(x => x.due_date && x.due_date < t).length;
  const seeProjects = can(me, 'projects'), seeSales = can(me, 'sales'), seeMoney = can(me, 'accounts');
  const own = me.own_projects_only && !me.admin;

  const projects = seeProjects ? await q.query(
    `SELECT p.id, p.no, p.name, p.status, p.project_value, p.project_cost, p.payment_received, p.progress_pct, p.next_bill_date,
       COALESCE(p.expected_completion, p.completion_date) AS due, u.full_name AS incharge,
       (SELECT COALESCE(SUM(g.debit - g.credit), 0) FROM gl_entries g JOIN account a ON a.id = g.account_id WHERE a.account_type = 'Expense' AND g.project_id = p.id) AS spent
     FROM project p LEFT JOIN users u ON u.id = p.incharge WHERE p.status IN ('Starting soon','Running','Hold','Ready to hand over')
     ${own ? `AND p.id IN ${myProjectsSql('$1')}` : ''} ORDER BY p.no DESC LIMIT 30`, own ? [me.id] : []) : [];
  const late = projects.filter(p => p.status === 'Running' && p.due && p.due < t);
  const sum = (k: string) => projects.reduce((s, p) => s + (Number(p[k]) || 0), 0);

  const funnel = seeSales ? await q.query(`SELECT status, count(*)::int n, COALESCE(SUM(expected_budget), 0) v FROM lead WHERE status NOT IN ('Win','Loss') GROUP BY status`) : [];
  const openLeads = funnel.reduce((s, f) => s + f.n, 0);

  let money: null | {
    pos: Awaited<ReturnType<typeof positions>>; fund: Awaited<ReturnType<typeof overheadFund>>;
    flow: { label: string; title: string; values: number[]; href: string }[]; age: { label: string; value: number }[]; collected: number; lastMonth: number;
  } = null;
  if (seeMoney) {
    const months = monthsBack(thisMonth, 12);
    const rows = await q.query(`SELECT to_char(g.posting_date, 'YYYY-MM') m, SUM(g.debit) i, SUM(g.credit) o FROM gl_entries g JOIN account a ON a.id = g.account_id
      WHERE a.sub_type IN ('Cash','Bank') AND g.voucher_doctype <> 'year_end' AND g.posting_date >= $1 GROUP BY 1`, [`${months[0]}-01`]);
    const by = new Map(rows.map(r => [r.m, r]));
    const end = (m: string) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
    const flow = months.map(m => ({ label: monthName(m), title: monthName(m, true), values: [Number(by.get(m)?.i) || 0, Number(by.get(m)?.o) || 0], href: `/accounts/reports/cash-flow?from=${m}-01&to=${end(m)}` }));
    const a = await ageing(q, 'Receivable', t);
    const age = a.buckets.map((b, i) => ({ label: `${b} days`, value: a.rows.reduce((s, r) => s + r.buckets[i], 0) }));
    const prev = months.at(-2)!;
    const lastMonth = Number((await q.one(`SELECT COALESCE(SUM(amount), 0) v FROM collection WHERE status = 'Approved' AND to_char(date, 'YYYY-MM') = $1`, [prev]))!.v);
    money = { pos: await positions(q), fund: await overheadFund(q), flow, age, collected: flow.at(-1)!.values[0], lastMonth };
  }

  const counts = new Map<string, number>();
  for (const r of waiting) counts.set(r.doctype, (counts.get(r.doctype) ?? 0) + 1);
  const byType = [...counts]
    .map(([dt, n]) => ({ label: getDoctype(dt).plural, value: n, href: '/approvals' })).sort((x, y) => y.value - x.value);

  return (
    <div className="page">
      <PageHead title={`Good day, ${me.full_name.split(' ')[0]}`} />
      <div className="kpis">
        <Kpi label="Waiting for your signature" value={waiting.length} sub={byType[0] ? `Most: ${lowerLabel(byType[0].label)}` : 'All clear'} href="/approvals" />
        <Kpi label="Your open tasks" value={tasks.length} sub={overdue ? `${overdue} overdue` : 'none overdue'} href="/projects/tasks?mine=1" />
        {seeProjects && <Kpi label="Active projects" value={projects.length} sub={late.length ? `${late.length} past their completion date` : `Value ${tk(sum('project_value'))}`} href="/d/project" />}
        {seeSales && <Kpi label="Open leads" value={openLeads} sub={`Expected ${tk(funnel.reduce((s, f) => s + Number(f.v), 0))}`} href="/sales/pipeline" />}
        {money && <>
          <Kpi label="Cash and bank" value={tk(money.pos.cash + money.pos.bank)} sub={`Cash ${tk(money.pos.cash)} · Bank ${tk(money.pos.bank)}`} href="/accounts/reports/cash-book" />
          <Kpi label="Collected this month" value={tk(money.collected)} sub="Into cash and bank" href="/d/collection" />
          <Kpi label="Collected last month" value={tk(money.lastMonth)} sub={`Approved collections in ${monthName(monthsBack(thisMonth, 2)[0], true)}`} href="/d/collection" />
          <Kpi label="Projected collection" value={tk(money.fund.projection[0].total)} sub={`This month · next month ${tk(money.fund.projection[1].total)}`} href="/accounts/overhead" />
          <Kpi label="Clients owe us" value={tk(money.pos.receivable)} sub={`We owe suppliers ${tk(money.pos.payable)}`} href="/accounts/reports/ageing?kind=Receivable" />
          <Kpi label="Overhead fund" value={tk(money.fund.balance)} sub={`+${tk(money.fund.projection.slice(0, 3).reduce((s, p) => s + p.provision, 0))} expected in 3 months`} href="/accounts/overhead" />
        </>}
      </div>

      {money && (
        <div className="dash">
          <div className="sheet span2">
            <header><h3>Money in and out</h3><span className="help">Cash and bank, by month. Click a month for its cash flow.</span></header>
            <Columns series={['In', 'Out']} rows={money.flow} ranges={[6, 12]} />
          </div>
          <div className="sheet">
            <header><h3>Overhead fund</h3><Link className="btn ghost sm" href="/accounts/overhead">Open →</Link></header>
            <div className="pad">
              <div className="hero-num">{tk(money.fund.balance)}</div>
              <div className="help">{money.fund.pct}% of every collection · spent {tk(money.fund.totalOut)} of {tk(money.fund.totalIn)}</div>
            </div>
            <HBars color={SERIES[2]} fmt="short"
              rows={money.fund.projection.slice(0, 4).map(p => ({ label: monthName(p.month, true), value: p.provision, note: `from ${short(p.total)} to collect`, href: '/accounts/overhead' }))} />
          </div>
        </div>
      )}

      <div className="dash">
        {seeSales && (
          <div className="sheet">
            <header><h3>Sales pipeline</h3><Link className="btn ghost sm" href="/sales/dashboard">Sales dashboard →</Link></header>
            <HBars fmt="count" rows={STAGES.filter(s => s !== 'Win' && s !== 'Loss').map(s => {
              const f = funnel.find(x => x.status === s);
              return { label: s, value: f?.n ?? 0, note: f && Number(f.v) ? `${short(Number(f.v))} expected` : undefined, href: '/sales/pipeline' };
            })} />
          </div>
        )}
        {money && (
          <div className="sheet">
            <header><h3>Clients owe us, by age</h3><Link className="btn ghost sm" href="/accounts/reports/ageing?kind=Receivable">Ageing →</Link></header>
            <HBars color={SERIES[1]} fmt="short" rows={money.age.map(a => ({ ...a, href: '/accounts/reports/ageing?kind=Receivable' }))} />
          </div>
        )}
        <div className="sheet">
          <header><h3>Waiting for you</h3><Link className="btn ghost sm" href="/approvals">Approvals →</Link></header>
          {byType.length ? <HBars fmt="count" rows={byType} /> : <div className="empty pad">Nothing waiting for your signature.</div>}
        </div>
      </div>

      {seeProjects && (
        <div className="sheet">
          <header><h3>Active projects</h3><Link className="btn ghost sm" href="/projects/weekly-report">Weekly report →</Link></header>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Project</th><th>In-charge</th><th className="n">Value</th><th>Received of value</th><th>Spent of budget</th><th>Work done</th><th>Next bill</th><th>Status</th></tr></thead>
              <tbody>
                {projects.map(p => (
                  <tr key={p.id}>
                    <td><Link href={`/d/project/${p.id}`}>{p.name}</Link><div className="help">{p.no}{late.includes(p) && <span className="err"> · late since {fmtDate(p.due)}</span>}</div></td>
                    <td>{p.incharge}</td>
                    <td className="n">{short(Number(p.project_value) || 0)}</td>
                    <td><Meter label="Received" value={Number(p.payment_received) || 0} of={Number(p.project_value) || 0} /></td>
                    <td><Meter label="Spent" value={Number(p.spent) || 0} of={Number(p.project_cost) || 0} /></td>
                    <td><Meter label="Work done" value={Number(p.progress_pct) || 0} of={100} /></td>
                    <td className={p.next_bill_date && p.next_bill_date < t ? 'err' : ''}>{fmtDate(p.next_bill_date)}</td>
                    <td><Status s={p.status} /></td>
                  </tr>
                ))}
                {!projects.length && <tr><td colSpan={8} className="empty">No active projects.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="sheet">
        <header><h3>Your tasks</h3><Link className="btn ghost sm" href="/d/task/new">New task</Link></header>
        <table>
          <tbody>
            {tasks.map(x => (
              <tr key={x.id}>
                <td><Link href={`/d/task/${x.id}`}>{x.title}</Link><div className="help">{x.project}</div></td>
                <td className={x.due_date && x.due_date < t ? 'err' : 'mute'}>{fmtDate(x.due_date)}</td>
                <td><Status s={x.status} /></td>
              </tr>
            ))}
            {!tasks.length && <tr><td className="empty">Nothing on your list.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
