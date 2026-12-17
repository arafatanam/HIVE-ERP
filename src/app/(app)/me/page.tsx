import Link from 'next/link';
import { page } from '@/lib/server';
import { PageHead, Status, Kpi } from '@/components/ui';
import { LeaveForm, MovementForm, ConveyanceForm } from '@/components/SelfForms';
import { leaveTaken } from '@/doctypes/hr';
import { fmtDate, fmtTime, money, today } from '@/lib/util';

export const metadata = { title: 'My page' };

export default async function Me() {
  const { q, me } = await page();
  const emp = me.employee_id ? await q.one(
    `SELECT e.*, d.name AS dept, g.name AS desig FROM employee e LEFT JOIN department d ON d.id = e.department LEFT JOIN designation g ON g.id = e.designation WHERE e.id = $1`, [me.employee_id]) : null;
  if (!emp) return (
    <div className="page"><PageHead title="My page" />
      <div className="sheet"><div className="empty">Your sign-in is not linked to an employee record yet. HR links it on your employee record (“Sign-in account”).</div></div></div>
  );
  const month = today().slice(0, 7), year = today().slice(0, 4);
  const att = await q.query(`SELECT * FROM attendance WHERE employee = $1 AND substr(date::text,1,7) = $2 ORDER BY date DESC`, [emp.id, month]);
  const types = await q.query(`SELECT id, name, days_per_year, needs_cover FROM leave_type WHERE status = 'Active' ORDER BY name`);
  const colleagues = await q.query<{ id: number; name: string }>(`SELECT id, full_name AS name FROM employee WHERE status = 'Active' AND id <> $1 AND "user" IS NOT NULL ORDER BY full_name`, [emp.id]);
  const balances = await Promise.all(types.map(async t => ({ id: t.id, name: t.name, cover: !!t.needs_cover, left: t.days_per_year ? t.days_per_year - (await leaveTaken(q, emp.id, t.id, year)) : null })));
  const routes = await q.query<{ id: number; from_place: string; to_place: string; mode: string; amount: string; both_ways: boolean }>(`SELECT id, from_place, to_place, mode, amount, both_ways FROM conveyance_route WHERE status = 'Active' ORDER BY from_place, to_place`);
  const projects = await q.query<{ id: number; name: string }>(`SELECT id, name FROM project WHERE status <> 'Completed' ORDER BY name`);
  const slips = await q.query(`SELECT l.id, r.month, r.status, l.net, l.gross FROM payroll_line l JOIN payroll_run r ON r.id = l.parent_id WHERE l.employee = $1 AND r.status IN ('Approved','Paid') ORDER BY r.month DESC LIMIT 24`, [emp.id]);
  const requests = await q.query(
    `SELECT 'leave_application' AS dt, id, no, status, reason AS what, created_at FROM leave_application WHERE employee = $1
     UNION ALL SELECT 'movement', id, no, status, purpose, created_at FROM movement WHERE employee = $1
     UNION ALL SELECT 'conveyance_claim', id, no, status, 'Conveyance ৳' || total || ': ' || purpose, created_at FROM conveyance_claim WHERE employee = $1
     UNION ALL SELECT 'employee_loan', id, no, status, kind || ': ' || COALESCE(purpose, ''), created_at FROM employee_loan WHERE employee = $1
     ORDER BY created_at DESC LIMIT 15`, [emp.id]);
  const present = att.filter(a => ['Present', 'Late', 'Half day'].includes(a.status)).length;
  return (
    <div className="page">
      <PageHead title={emp.full_name}><Link className="btn pri" href="/m">Check in / out</Link></PageHead>
      <p className="mute" style={{ marginTop: -10, marginBottom: 18 }}>{[emp.no, emp.desig, emp.dept].filter(Boolean).join(' · ')}</p>
      <div className="kpis">
        <Kpi label={`Days at work in ${month}`} value={present} sub={`${att.filter(a => a.status === 'Late').length} late`} />
        {balances.filter(b => b.left != null).map(b => <Kpi key={b.id} label={`${b.name} left this year`} value={b.left} />)}
      </div>
      <div className="two">
        <LeaveForm types={balances} colleagues={colleagues} />
        <MovementForm />
      </div>
      <div className="two" style={{ marginTop: 20 }}><ConveyanceForm routes={routes} projects={projects} /></div>
      <div className="two" style={{ marginTop: 20 }}>
        <div className="sheet"><header><h3>My requests</h3></header>
          <table><tbody>{requests.map(r => <tr key={`${r.dt}${r.id}`}><td className="code">{r.no}</td><td>{r.what}</td><td><Status s={r.status} /></td></tr>)}
            {!requests.length && <tr><td className="empty">None yet.</td></tr>}</tbody></table></div>
        <div className="sheet"><header><h3>Payslips</h3></header>
          <table><tbody>{slips.map(s => <tr key={s.id}><td>{s.month}</td><td className="n">{money(s.net)}</td><td><Link href={`/me/payslip/${s.id}`}>Open</Link></td></tr>)}
            {!slips.length && <tr><td className="empty">No payslips yet.</td></tr>}</tbody></table></div>
      </div>
      <div className="sheet">
        <header><h3>My attendance this month</h3></header>
        <table><thead><tr><th>Date</th><th>In</th><th>Out</th><th className="n">Hours</th><th>Where</th><th>Status</th></tr></thead>
          <tbody>{att.map(a => <tr key={a.id}><td>{fmtDate(a.date)}</td><td>{fmtTime(a.check_in).slice(-5)}</td><td>{fmtTime(a.check_out).slice(-5)}</td><td className="n">{a.hours}</td><td>{a.site}</td><td><Status s={a.status} /></td></tr>)}
            {!att.length && <tr><td colSpan={6} className="empty">No attendance this month.</td></tr>}</tbody></table>
      </div>
    </div>
  );
}
