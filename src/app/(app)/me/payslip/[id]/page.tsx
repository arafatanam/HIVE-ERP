import { notFound } from 'next/navigation';
import { page } from '@/lib/server';
import { can } from '@/lib/auth';
import { company } from '@/lib/core';
import Letterhead from '@/components/Letterhead';
import PrintButton from '@/components/PrintButton';
import { money, takaWords } from '@/lib/util';

export const metadata = { title: 'Payslip' };

export default async function Payslip({ params }: { params: Promise<{ id: string }> }) {
  const { q, me } = await page();
  const l = await q.one(
    `SELECT l.*, r.month, r.status AS run_status, r.working_days, e.full_name, e.no AS code, e.bank_name, e.bank_account, d.name AS dept, g.name AS desig
     FROM payroll_line l JOIN payroll_run r ON r.id = l.parent_id JOIN employee e ON e.id = l.employee LEFT JOIN department d ON d.id = e.department LEFT JOIN designation g ON g.id = e.designation
     WHERE l.id = $1 AND r.status IN ('Approved','Paid')`, [Number((await params).id)]);
  // Your own payslip, or anyone's for HR.
  if (!l || (l.employee !== me.employee_id && !can(me, 'hr'))) notFound();
  const c = await company(q);
  const rows: [string, unknown, boolean?][] = [
    ['Gross salary', l.gross], ['Absence deduction', l.absent_deduction, true], ['Overtime', l.overtime], ['Bonus and incentive', l.bonus],
    ['Loan / advance recovery', l.loan_deduction, true], ['Tax deducted at source', l.tax, true], ['Other deduction', l.other_deduction, true],
  ];
  return (
    <div className="print-page" style={{ maxWidth: 720 }}>
      <PrintButton />
      <Letterhead c={c} />
      <h1>PAYSLIP · {l.month}</h1>
      <div className="facts2">
        <div><span>Employee</span><b>{l.full_name}</b></div><div><span>ID</span><b>{l.code}</b></div>
        <div><span>Designation</span><b>{l.desig}</b></div><div><span>Department</span><b>{l.dept}</b></div>
        <div><span>Working days</span><b>{l.working_days}</b></div><div><span>Present / leave / absent</span><b>{l.present_days} / {l.leave_days} / {l.absent_days}</b></div>
        <div><span>Paid by</span><b>{l.payment_mode}{l.payment_mode === 'Bank' && l.bank_name ? `, ${l.bank_name}` : ''}</b></div>
      </div>
      <table>
        <tbody>
          {rows.filter(([, v]) => Number(v)).map(([k, v, minus]) => <tr key={k}><td>{k}</td><td className="n">{minus ? `− ${money(v)}` : money(v)}</td></tr>)}
          <tr><td><b>Net pay</b></td><td className="n"><b>{money(l.net)}</b></td></tr>
        </tbody>
      </table>
      <p style={{ fontSize: 12.5, marginTop: 10 }}><b>In words:</b> {takaWords(l.net)}</p>
      <p className="mute" style={{ fontSize: 11, marginTop: 30 }}>Computer-generated payslip; no signature needed.</p>
    </div>
  );
}
