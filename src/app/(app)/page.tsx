import Link from 'next/link';
import { page } from '@/lib/server';
import { can } from '@/lib/auth';
import { inbox } from '@/lib/approvals';
import { positions } from '@/lib/reports';
import { Kpi, PageHead, Status } from '@/components/ui';
import { fmtDate, money, tk, today } from '@/lib/util';
import { myProjectsSql } from '@/lib/docs';

export const metadata = { title: 'Dashboard' };

export default async function Dashboard() {
  const { q, me, user } = await page();
  const waiting = (await inbox(q, user)).length;
  const tasks = await q.query(`SELECT t.id, t.title, t.due_date, t.status, t.priority, p.name AS project FROM task t LEFT JOIN project p ON p.id = t.project
    WHERE t.assignee = $1 AND t.status <> 'Done' ORDER BY t.due_date NULLS LAST LIMIT 10`, [me.id]);
  const overdue = tasks.filter(t => t.due_date && t.due_date < today()).length;
  const seeProjects = can(me, 'projects'), seeSales = can(me, 'sales'), seeMoney = can(me, 'accounts');
  const own = me.own_projects_only && !me.admin;
  const projects = seeProjects ? await q.query(
    `SELECT p.id, p.no, p.name, p.status, p.project_value, p.project_cost, p.payment_received, p.progress_pct, p.next_bill_date, u.full_name AS incharge
     FROM project p LEFT JOIN users u ON u.id = p.incharge WHERE p.status IN ('Starting soon','Running','Hold','Ready to hand over')
     ${own ? `AND p.id IN ${myProjectsSql('$1')}` : ''} ORDER BY p.no DESC LIMIT 30`, own ? [me.id] : []) : [];
  const leads = seeSales ? (await q.one<{ n: number }>(`SELECT count(*)::int n FROM lead WHERE status NOT IN ('Win','Loss')`))!.n : 0;
  const pos = seeMoney ? await positions(q) : null;
  const sum = (k: string) => projects.reduce((s, p) => s + (Number(p[k]) || 0), 0);

  return (
    <div className="page">
      <PageHead title={`Good day, ${me.full_name.split(' ')[0]}`} />
      <div className="kpis">
        <Kpi label="Waiting for your signature" value={waiting} href="/approvals" />
        <Kpi label="Your open tasks" value={tasks.length} sub={overdue ? `${overdue} overdue` : 'none overdue'} href="/projects/tasks?mine=1" />
        {seeProjects && <Kpi label="Active projects" value={projects.length} sub={`Value ${tk(sum('project_value'))}`} href="/d/project" />}
        {seeSales && <Kpi label="Open leads" value={leads} href="/sales/pipeline" />}
        {pos && <>
          <Kpi label="Cash and bank" value={tk(pos.cash + pos.bank)} sub={`Cash ${tk(pos.cash)} · Bank ${tk(pos.bank)}`} href="/accounts/reports/cash-book" />
          <Kpi label="Clients owe us" value={tk(pos.receivable)} href="/accounts/reports/ageing?kind=Receivable" />
          <Kpi label="We owe suppliers" value={tk(pos.payable)} href="/accounts/reports/ageing?kind=Payable" />
          <Kpi label="Stock value" value={tk(pos.stock)} href="/inventory/stock" />
        </>}
      </div>
      <div className="two">
        {seeProjects && (
          <div className="sheet" style={{ gridColumn: '1 / -1' }}>
            <header><h3>Active projects</h3><Link className="btn ghost sm" href="/projects/weekly-report">Weekly report →</Link></header>
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead><tr><th>Project</th><th>In-charge</th><th className="n">Value</th><th className="n">Budget</th><th className="n">Received</th><th className="n">Done</th><th>Next bill</th><th>Status</th></tr></thead>
                <tbody>
                  {projects.map(p => (
                    <tr key={p.id}>
                      <td><Link href={`/d/project/${p.id}`}>{p.name}</Link><div className="help">{p.no}</div></td>
                      <td>{p.incharge}</td>
                      <td className="n">{money(p.project_value)}</td><td className="n">{money(p.project_cost)}</td><td className="n">{money(p.payment_received)}</td>
                      <td className="n">{p.progress_pct != null ? `${Math.round(p.progress_pct)}%` : ''}</td>
                      <td className={p.next_bill_date && p.next_bill_date < today() ? 'err' : ''}>{fmtDate(p.next_bill_date)}</td>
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
              {tasks.map(t => (
                <tr key={t.id}>
                  <td><Link href={`/d/task/${t.id}`}>{t.title}</Link><div className="help">{t.project}</div></td>
                  <td className={t.due_date && t.due_date < today() ? 'err' : 'mute'}>{fmtDate(t.due_date)}</td>
                  <td><Status s={t.status} /></td>
                </tr>
              ))}
              {!tasks.length && <tr><td className="empty">Nothing on your list.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
