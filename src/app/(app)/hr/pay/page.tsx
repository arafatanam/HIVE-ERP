import Link from 'next/link';
import { page } from '@/lib/server';
import { PageHead, Status } from '@/components/ui';
import { money, tk } from '@/lib/util';

export const metadata = { title: 'Payroll by employee' };

/** One employee's pay, month by month: earnings, deductions, net, and loans still open. */
export default async function PayByEmployee({ searchParams }: { searchParams: Promise<{ e?: string; y?: string }> }) {
  const { q } = await page('hr');
  const sp = await searchParams;
  const people = await q.query(`SELECT id, no, full_name FROM employee ORDER BY status, full_name`);
  const id = Number(sp.e) || people[0]?.id;
  const emp = id ? await q.one(`SELECT e.*, d.name AS dept, g.name AS desig FROM employee e LEFT JOIN department d ON d.id = e.department LEFT JOIN designation g ON g.id = e.designation WHERE e.id = $1`, [id]) : null;
  const lines = id ? await q.query(`SELECT l.*, r.month, r.status AS run_status, r.id AS run_id FROM payroll_line l JOIN payroll_run r ON r.id = l.parent_id
    WHERE l.employee = $1 AND r.status NOT IN ('Rejected','Cancelled') ORDER BY r.month DESC`, [id]) : [];
  const years = [...new Set(lines.map(l => String(l.month).slice(0, 4)))];
  const year = sp.y ?? years[0];
  const shown = lines.filter(l => !year || String(l.month).startsWith(year));
  const sum = (k: string) => shown.reduce((s, l) => s + (Number(l[k]) || 0), 0);
  const loans = id ? await q.query(`SELECT id, no, purpose, amount, recovered FROM employee_loan WHERE employee = $1 AND status = 'Approved' ORDER BY date`, [id]) : [];
  const cols: [string, string][] = [['gross', 'Gross'], ['absent_deduction', 'Absence'], ['overtime', 'Overtime'], ['bonus', 'Bonus'], ['loan_deduction', 'Loan'], ['tax', 'Tax'], ['other_deduction', 'Other ded.'], ['net', 'Net pay']];
  return (
    <div className="page">
      <PageHead title="Payroll by employee" crumbs={[{ href: '/d/payroll_run', label: 'Payroll runs' }]} />
      <form className="filters">
        <select name="e" defaultValue={id} aria-label="Employee">{people.map(p => <option key={p.id} value={p.id}>{p.no} · {p.full_name}</option>)}</select>
        {years.length > 1 && <select name="y" defaultValue={year} aria-label="Year">{years.map(y => <option key={y}>{y}</option>)}</select>}
        <button className="btn sm">Show</button>
      </form>
      {emp && <>
        <div className="kpis">
          <div className="card dark"><span>{emp.full_name}</span><b>{tk(emp.gross)}</b><small>Gross a month · {[emp.desig, emp.dept].filter(Boolean).join(', ')}</small></div>
          <div className="card"><span>Paid {year ?? ''}</span><b>{tk(sum('net'))}</b><small>{shown.length} month{shown.length === 1 ? '' : 's'}</small></div>
          <div className="card"><span>Tax deducted {year ?? ''}</span><b>{tk(sum('tax'))}</b></div>
          <div className="card"><span>Loans still open</span><b>{tk(loans.reduce((s, l) => s + Number(l.amount) - Number(l.recovered || 0), 0))}</b><small>{loans.length} loan{loans.length === 1 ? '' : 's'}</small></div>
        </div>
        <div className="sheet">
          <header><h3>Month by month</h3><Link className="btn ghost sm" href={`/d/employee/${emp.id}`}>Employee record →</Link></header>
          <div className="scroll"><table>
            <thead><tr><th>Month</th><th className="n">Present</th><th className="n">Leave</th><th className="n">Absent</th>{cols.map(([, l]) => <th key={l} className="n">{l}</th>)}<th>Status</th><th /></tr></thead>
            <tbody>
              {shown.map(l => (
                <tr key={l.id}>
                  <td><Link href={`/d/payroll_run/${l.run_id}`}>{l.month}</Link></td>
                  <td className="n">{l.present_days}</td><td className="n">{l.leave_days}</td><td className="n">{l.absent_days}</td>
                  {cols.map(([k]) => <td key={k} className="n">{k === 'net' ? <b>{money(l[k])}</b> : money(l[k])}</td>)}
                  <td><Status s={l.run_status} /></td>
                  <td>{['Approved', 'Paid'].includes(l.run_status) && <Link className="btn ghost sm" href={`/me/payslip/${l.id}`}>Payslip</Link>}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={13} className="empty">No payroll for this employee yet.</td></tr>}
            </tbody>
            {!!shown.length && <tfoot><tr><td colSpan={4}><b>Total</b></td>{cols.map(([k]) => <td key={k} className="n"><b>{money(sum(k))}</b></td>)}<td colSpan={2} /></tr></tfoot>}
          </table></div>
        </div>
      </>}
    </div>
  );
}
