// Payroll and HR (replacing PI): attendance, leave, movement, loans, pay changes, monthly payroll, separation.
import { UserError, type Doctype } from './types';
import type { Row } from '@/db';
import { data, text, int, float, currency, date, datetime, check, select, link, employee, project, pdate, remarks, PAY_MODES } from './fields';
import { acct, postGl } from '@/lib/ledger';
import { calculatePayroll } from '@/lib/payroll';
import { D, Decimal, daysBetween, m2, today } from '@/lib/util';

export const holiday: Doctype = {
  key: 'holiday', table: 'holiday', label: 'Holiday', plural: 'Holidays', module: 'hr', titleField: 'name',
  defaultStatus: 'Active', editableStatuses: ['Active'], order: 't.date DESC',
  fields: [date('date', 'Date', { required: true, inList: true, unique: true }), data('name', 'Holiday', { required: true, inList: true })],
};

export const leaveType: Doctype = {
  key: 'leave_type', table: 'leave_type', label: 'Leave type', plural: 'Leave types', module: 'hr', titleField: 'name',
  defaultStatus: 'Active', editableStatuses: ['Active'], order: 't.name',
  fields: [data('name', 'Leave type', { required: true, inList: true }), int('days_per_year', 'Days per year', { inList: true }), check('paid', 'Paid', { default: true, inList: true })],
};

export async function leaveTaken(q: import('@/db').Q, emp: number, type: number, year: string, exceptId = 0) {
  const r = await q.one(`SELECT COALESCE(SUM(days),0)::float8 AS d FROM leave_application WHERE employee = $1 AND leave_type = $2 AND status IN ('Approved','In approval') AND substr(from_date::text,1,4) = $3 AND id <> $4`, [emp, type, year, exceptId]);
  return Number(r?.d ?? 0);
}

export const leaveApplication: Doctype = {
  key: 'leave_application', table: 'leave_application', label: 'Leave application', plural: 'Leave applications', module: 'hr', prefix: 'LV', titleField: 'reason',
  approval: true,
  fields: [
    employee({ required: true, inList: true, filter: true }),
    link('leave_type', 'Leave type', 'leave_type', { required: true, inList: true }),
    date('from_date', 'From', { required: true, inList: true }),
    date('to_date', 'To', { required: true, inList: true }),
    float('days', 'Days', { readOnly: true, inList: true }),
    float('balance', 'Balance before this', { readOnly: true }),
    data('reason', 'Reason', { required: true, wide: true }),
  ],
  async validate({ q }, d) {
    if (d.to_date < d.from_date) throw new UserError('The leave ends before it starts.');
    d.days = String(daysBetween(d.from_date, d.to_date) + 1);
    const t = await q.one(`SELECT days_per_year FROM leave_type WHERE id = $1`, [d.leave_type]);
    const taken = await leaveTaken(q, d.employee, d.leave_type, d.from_date.slice(0, 4), d.id ?? 0);
    d.balance = String((t?.days_per_year ?? 0) - taken);
    if (t?.days_per_year && Number(d.days) > Number(d.balance)) throw new UserError(`Only ${d.balance} day(s) of this leave are left this year.`);
  },
  async onApproved({ q }, d) {
    // Leave days show as Leave in attendance.
    for (let i = 0; i < Number(d.days); i++) {
      const day = new Date(Date.parse(d.from_date + 'T00:00:00Z') + i * 86400_000).toISOString().slice(0, 10);
      await q.query(`INSERT INTO attendance (no, status, employee, date, source, note) VALUES (NULL, 'Leave', $1, $2, 'Leave', $3)
        ON CONFLICT (employee, date) DO UPDATE SET status = 'Leave', note = EXCLUDED.note`, [d.employee, day, d.no]);
    }
  },
};

export const ATTENDANCE_STATUSES = ['Present', 'Late', 'Half day', 'Absent', 'Leave', 'Holiday'];
export const attendance: Doctype = {
  key: 'attendance', table: 'attendance', label: 'Attendance', plural: 'Attendance', module: 'hr', titleField: 'date',
  indexes: ['CREATE UNIQUE INDEX IF NOT EXISTS attendance_emp_date ON attendance (employee, date)'],
  defaultStatus: 'Present', statuses: ATTENDANCE_STATUSES, editableStatuses: ATTENDANCE_STATUSES, order: 't.date DESC, t.id DESC',
  fields: [
    employee({ required: true, inList: true, filter: true }),
    date('date', 'Date', { required: true, inList: true, default: 'today' }),
    datetime('check_in', 'Check-in', { inList: true }),
    datetime('check_out', 'Check-out', { inList: true }),
    float('hours', 'Hours', { readOnly: true, inList: true }),
    float('overtime_hours', 'Overtime hours'),
    select('source', 'Source', ['App', 'Device', 'Manual', 'Leave'], { default: 'Manual', inList: true }),
    data('site', 'Where', { inList: true }),
    data('note', 'Note'),
  ],
  validate(_c, d) {
    if (d.check_in && d.check_out) {
      const h = (Date.parse(d.check_out) - Date.parse(d.check_in)) / 3600_000;
      if (h < 0) throw new UserError('Check-out is before check-in.');
      d.hours = h.toFixed(2);
    }
  },
};

export const movement: Doctype = {
  key: 'movement', table: 'movement', label: 'Movement', plural: 'Movement (out of office)', module: 'hr', prefix: 'MV', titleField: 'purpose',
  approval: true, projectField: 'project',
  fields: [
    employee({ required: true, inList: true }),
    pdate(),
    data('from_time', 'From (HH:MM)', { required: true }),
    data('to_time', 'To (HH:MM)', { required: true }),
    project({ inList: true }),
    data('place', 'Place', { inList: true }),
    data('purpose', 'Purpose', { required: true, wide: true }),
  ],
};

export const employeeLoan: Doctype = {
  key: 'employee_loan', table: 'employee_loan', label: 'Salary advance / loan', plural: 'Salary advances & loans', module: 'hr', prefix: 'LN', titleField: 'purpose',
  approval: true, amountField: 'amount', statuses: ['Draft', 'In approval', 'Approved', 'Repaid', 'Rejected'],
  fields: [
    employee({ required: true, inList: true }),
    pdate(),
    select('kind', 'Kind', ['Salary advance', 'Loan'], { required: true, inList: true }),
    data('purpose', 'Purpose', { wide: true }),
    currency('amount', 'Amount', { required: true, inList: true }),
    currency('monthly_deduction', 'Deduct each month', { required: true }),
    link('account', 'Paid from', 'account', { linkFilter: `NOT is_group AND sub_type IN ('Cash','Bank')`, required: true }),
    currency('recovered', 'Recovered so far', { readOnly: true, inList: true }),
  ],
  async onApproved({ q }, d) {
    await postGl(q, { doctype: 'employee_loan', id: d.id, no: d.no, date: d.date }, [
      { account: await acct(q, 'staff_loan'), debit: d.amount, employee: d.employee, remarks: d.kind },
      { account: d.account, credit: d.amount },
    ]);
  },
};

export const salaryAdjustment: Doctype = {
  key: 'salary_adjustment', table: 'salary_adjustment', label: 'Pay change', plural: 'Bonus, increment & adjustments', module: 'hr', prefix: 'SA', titleField: 'reason',
  approval: true, amountField: 'amount',
  fields: [
    employee({ required: true, inList: true }),
    select('kind', 'Kind', ['Bonus', 'Incentive', 'Compensation', 'Deduction', 'Increment'], { required: true, inList: true }),
    data('month', 'Payroll month (YYYY-MM)', { required: true, inList: true, help: 'For an increment: the first month at the new pay.' }),
    currency('amount', 'Amount', { required: true, inList: true, help: 'For an increment: the rise in basic per month.' }),
    data('reason', 'Reason', { wide: true }),
  ],
  validate(_c, d) { if (!/^\d{4}-\d\d$/.test(d.month)) throw new UserError('Write the month as YYYY-MM, for example 2026-12.'); },
  async onApproved({ q }, d) {
    if (d.kind === 'Increment') {
      await q.query(`UPDATE employee SET basic = COALESCE(basic,0) + $1 WHERE id = $2`, [d.amount, d.employee]);
      await q.query(`UPDATE employee SET gross = COALESCE(basic,0)+COALESCE(house_rent,0)+COALESCE(medical,0)+COALESCE(conveyance,0)+COALESCE(other_allowance,0) WHERE id = $1`, [d.employee]);
    }
  },
};

export const payrollRun: Doctype = {
  key: 'payroll_run', table: 'payroll_run', label: 'Payroll (salary sheet)', plural: 'Payroll runs', module: 'hr', prefix: 'PAY', titleField: 'month',
  approval: true, amountField: 'total_net', statuses: ['Draft', 'In approval', 'Approved', 'Paid', 'Rejected', 'Cancelled'],
  fields: [
    data('month', 'Month (YYYY-MM)', { required: true, inList: true }),
    pdate({ label: 'Prepared on' }),
    int('working_days', 'Working days', { readOnly: true }),
    currency('total_gross', 'Gross', { sum: 'lines.gross', readOnly: true, inList: true }),
    currency('total_net', 'Net pay', { sum: 'lines.net', readOnly: true, inList: true }),
    date('paid_on', 'Paid on', { readOnly: true }),
    remarks(),
  ],
  children: [{ name: 'lines', label: 'Salary sheet', table: 'payroll_line', fields: [
    employee({ required: true }),
    float('present_days', 'Present', { readOnly: true }),
    float('leave_days', 'Leave', { readOnly: true }),
    float('absent_days', 'Absent'),
    currency('gross', 'Gross', { readOnly: true }),
    currency('absent_deduction', 'Absence deduction', { readOnly: true }),
    float('overtime_hours', 'OT hours'),
    currency('overtime', 'Overtime', { readOnly: true }),
    currency('bonus', 'Bonus & incentive', { readOnly: true }),
    currency('loan_deduction', 'Loan / advance', { readOnly: true }),
    currency('tax', 'Tax', { readOnly: true }),
    currency('other_deduction', 'Other deduction'),
    currency('net', 'Net pay', { readOnly: true }),
    select('payment_mode', 'Paid by', PAY_MODES.slice(0, 2), { readOnly: true }),
  ] }],
  async validate({ q }, d, old) {
    if (!/^\d{4}-\d\d$/.test(d.month)) throw new UserError('Write the month as YYYY-MM, for example 2026-12.');
    const dup = await q.one(`SELECT no FROM payroll_run WHERE month = $1 AND id <> $2 AND status NOT IN ('Rejected','Cancelled')`, [d.month, old?.id ?? 0]);
    if (dup) throw new UserError(`Payroll for ${d.month} already exists (${dup.no}).`);
    // First save, or an empty sheet: calculate it. Later saves recalculate rows from what was typed (absent days, OT, other deductions).
    const r = await calculatePayroll(q, d.month, (d.lines as Row[]).length ? (d.lines as Row[]) : null);
    d.working_days = r.workingDays;
    d.lines = r.lines.map((l, i) => ({ ...((d.lines as Row[]).find(x => x.employee === l.employee) ?? {}), ...l, idx: i }));
    d.total_gross = m2((d.lines as Row[]).reduce((a, l) => a.plus(D(l.gross)), D(0)));
    d.total_net = m2((d.lines as Row[]).reduce((a, l) => a.plus(D(l.net)), D(0)));
  },
  async onApproved({ q }, d) {
    const lines = await q.query(`SELECT * FROM payroll_line WHERE parent_id = $1`, [d.id]);
    const sum = (k: string) => lines.reduce((a, l) => a.plus(D(l[k])), D(0));
    const earn = sum('gross').minus(sum('absent_deduction')).plus(sum('overtime')).plus(sum('bonus')).minus(sum('other_deduction'));
    const loanAcct = await acct(q, 'staff_loan');
    await postGl(q, { doctype: 'payroll_run', id: d.id, no: d.no, date: d.date }, [
      { account: await acct(q, 'salary_expense'), debit: earn, remarks: `Salaries ${d.month}` },
      ...lines.filter(l => D(l.loan_deduction).gt(0)).map(l => ({ account: loanAcct, credit: l.loan_deduction, employee: l.employee, remarks: 'Loan / advance recovery' })),
      { account: await acct(q, 'salary_tax'), credit: sum('tax') },
      { account: await acct(q, 'salary_payable'), credit: sum('net') },
    ]);
    // Record recoveries against each employee's loans, oldest first.
    for (const l of lines.filter(x => D(x.loan_deduction).gt(0))) {
      let left = D(l.loan_deduction);
      for (const loan of await q.query(`SELECT id, amount, recovered FROM employee_loan WHERE employee = $1 AND status = 'Approved' ORDER BY date, id`, [l.employee])) {
        if (left.lte(0)) break;
        const take = Decimal.min(left, D(loan.amount).minus(D(loan.recovered)));
        left = left.minus(take);
        await q.query(`UPDATE employee_loan SET recovered = COALESCE(recovered,0) + $1, status = CASE WHEN COALESCE(recovered,0) + $1 >= amount THEN 'Repaid' ELSE status END WHERE id = $2`, [m2(take), loan.id]);
      }
    }
  },
  actions: [{ key: 'pay', label: 'Disburse salaries', primary: true, show: d => d.status === 'Approved',
    async run({ q }, d) {
      const lines = await q.query(`SELECT * FROM payroll_line WHERE parent_id = $1`, [d.id]);
      const by = (m: string) => lines.filter(l => l.payment_mode === m).reduce((a, l) => a.plus(D(l.net)), D(0));
      const bank = by('Bank'), cash = by('Cash');
      await postGl(q, { doctype: 'payroll_run', id: d.id, no: d.no }, [
        { account: await acct(q, 'salary_payable'), debit: bank.plus(cash), remarks: `Salaries ${d.month} paid` },
        { account: await acct(q, 'bank'), credit: bank },
        { account: await acct(q, 'cash'), credit: cash },
      ]);
      await q.query(`UPDATE payroll_run SET status = 'Paid', paid_on = $1 WHERE id = $2`, [today(), d.id]);
    } }],
};

export const separation: Doctype = {
  key: 'separation', table: 'separation', label: 'Separation', plural: 'Separations & final settlement', module: 'hr', prefix: 'SEP', titleField: 'reason',
  approval: true, amountField: 'net',
  fields: [
    employee({ required: true, inList: true }),
    select('kind', 'Kind', ['Resignation', 'Termination', 'Retirement', 'Contract end', 'Other'], { required: true, inList: true }),
    date('last_day', 'Last working day', { required: true, inList: true }),
    data('reason', 'Reason', { wide: true }),
    currency('pending_salary', 'Salary due', { section: 'Final settlement' }),
    currency('leave_encashment', 'Leave encashment'),
    currency('gratuity', 'Gratuity'),
    currency('other_payable', 'Other payable'),
    currency('deductions', 'Deductions (loans, notice pay, assets)'),
    currency('net', 'Net settlement', { calc: 'pending_salary + leave_encashment + gratuity + other_payable - deductions', readOnly: true, inList: true }),
  ],
  async onApproved({ q }, d) {
    await q.query(`UPDATE employee SET status = 'Left', left_on = $1 WHERE id = $2`, [d.last_day, d.employee]);
    await q.query(`UPDATE users SET active = false WHERE id = (SELECT "user" FROM employee WHERE id = $1)`, [d.employee]);
  },
};

