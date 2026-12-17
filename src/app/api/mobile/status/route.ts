// The phone app's view of its person: tracking switched on by HR, consent, interval, today's attendance.
// POST { consent: true | false } records or withdraws consent to on-duty tracking.
import { apiAct, readJson, HttpError } from '@/lib/api';
import { company, audit } from '@/lib/core';
import { today } from '@/lib/util';

const status = async (q: import('@/db').Q, me: { employee_id: number | null; full_name: string }) => {
  const e = me.employee_id ? await q.one(`SELECT track_location, consent_on FROM employee WHERE id = $1`, [me.employee_id]) : null;
  const day = me.employee_id ? await q.one(`SELECT check_in, check_out, site, status FROM attendance WHERE employee = $1 AND date = $2`, [me.employee_id, today()]) : null;
  return { name: me.full_name, linked: !!me.employee_id, tracked: !!e?.track_location, consent: !!e?.consent_on, minutes: (await company(q)).ping_minutes || 5, today: day };
};

export async function GET(req: Request) {
  return apiAct(req, ({ q, me }) => status(q, me));
}
export async function POST(req: Request) {
  return apiAct(req, async ({ q, me, user }) => {
    const b = await readJson(req);
    if (!me.employee_id) throw new HttpError(400, 'Your sign-in is not linked to an employee record. Ask HR.');
    await q.query(`UPDATE employee SET consent_on = $1 WHERE id = $2`, [b?.consent ? today() : null, me.employee_id]);
    await audit(q, user.id, 'employee', me.employee_id, 'consent', b?.consent ? 'Agreed to on-duty location tracking (phone app)' : 'Withdrew consent (phone app)');
    return status(q, me);
  });
}
