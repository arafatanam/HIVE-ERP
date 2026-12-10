// Monthly payroll: gross from the salary structure, less absence, plus overtime and bonuses,
// less loan recovery and tax. Typed values (absent days, OT hours, other deductions) are kept on recalculation.
import type { Q, Row } from '@/db';
import { company } from './core';
import { D, Decimal, m2 } from './util';

export function monthDays(month: string) {
  const [y, m] = month.split('-').map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

export async function workingDays(q: Q, month: string) {
  const c = await company(q);
  const hol = new Set((await q.query(`SELECT date FROM holiday WHERE substr(date::text,1,7) = $1`, [month])).map(h => h.date));
  return monthDays(month).filter(d => !c.weekend.includes(new Date(d + 'T00:00:00Z').getUTCDay()) && !hol.has(d));
}

export async function calculatePayroll(q: Q, month: string, typed: Row[] | null) {
  const days = monthDays(month), first = days[0], last = days[days.length - 1];
  const work = await workingDays(q, month);
  const emps = await q.query(
    `SELECT * FROM employee WHERE (joining_date IS NULL OR joining_date <= $2) AND (status = 'Active' OR left_on >= $1) ORDER BY no`, [first, last]);
  const att = await q.query(`SELECT employee, status, overtime_hours FROM attendance WHERE date BETWEEN $1 AND $2`, [first, last]);
  const adj = await q.query(`SELECT employee, kind, amount FROM salary_adjustment WHERE month = $1 AND status = 'Approved' AND kind <> 'Increment'`, [month]);
  const loans = await q.query(`SELECT employee, SUM(LEAST(monthly_deduction, amount - COALESCE(recovered,0))) AS d FROM employee_loan WHERE status = 'Approved' GROUP BY employee`);
  const lines = emps.map(e => {
    const mine = att.filter(a => a.employee === e.id);
    const prev = typed?.find(t => t.employee === e.id);
    const present = mine.filter(a => a.status === 'Present' || a.status === 'Late').length + mine.filter(a => a.status === 'Half day').length / 2;
    const leave = mine.filter(a => a.status === 'Leave').length;
    // With no attendance records yet (no app or device in use), the person is paid in full.
    const absentCalc = mine.length ? Math.max(0, work.length - present - leave) : 0;
    const absent = prev?.absent_days != null && prev.absent_days !== '' ? Number(prev.absent_days) : absentCalc;
    const gross = D(e.gross);
    const absentDed = gross.div(days.length).times(absent);
    const otHours = prev?.overtime_hours != null && prev.overtime_hours !== '' ? D(prev.overtime_hours) : mine.reduce<Decimal>((a, x) => a.plus(D(x.overtime_hours)), D(0));
    const overtime = D(e.basic).div(208).times(2).times(otHours); // Bangladesh Labour Act: twice the basic hourly rate
    const bonus = adj.filter(a => a.employee === e.id).reduce<Decimal>((a, x) => (x.kind === 'Deduction' ? a.minus(D(x.amount)) : a.plus(D(x.amount))), D(0));
    const loan = D(loans.find(l => l.employee === e.id)?.d);
    const tax = D(e.tax_monthly), other = D(prev?.other_deduction);
    const net = gross.minus(absentDed).plus(overtime).plus(bonus).minus(loan).minus(tax).minus(other);
    return {
      employee: e.id, present_days: String(mine.length ? present : work.length), leave_days: String(leave), absent_days: String(absent),
      gross: m2(gross), absent_deduction: m2(absentDed), overtime_hours: otHours.toString(), overtime: m2(overtime), bonus: m2(bonus),
      loan_deduction: m2(loan), tax: m2(tax), other_deduction: m2(other), net: m2(net), payment_mode: e.payment_mode ?? 'Bank',
    };
  });
  return { workingDays: work.length, lines };
}
