import Link from 'next/link';
import { page } from '@/lib/server';
import { myDay } from '@/lib/location';
import { company } from '@/lib/core';
import CheckIn from '@/components/CheckIn';

export const metadata = { title: 'Check in' };

export default async function Mobile() {
  const { q, me } = await page();
  const emp = me.employee_id ? await q.one(`SELECT full_name, track_location, consent_on FROM employee WHERE id = $1`, [me.employee_id]) : null;
  const c = await company(q);
  return (
    <div className="mobile">
      <h1 style={{ marginBottom: 16 }}>Hello, {(emp?.full_name ?? me.full_name).split(' ')[0]}</h1>
      {emp ? <CheckIn day={await myDay(q, me.id)} tracked={!!emp.track_location} consent={!!emp.consent_on} minutes={c.ping_minutes} />
        : <div className="error-box">Your sign-in is not linked to an employee record, so you can’t check in yet. Ask HR to link it.</div>}
      <p style={{ marginTop: 20 }}><Link href="/me">My page: leave, payslips and more →</Link></p>
    </div>
  );
}
