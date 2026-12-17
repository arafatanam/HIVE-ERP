'use server';
// Self-service for every employee, whatever their module rights: check in and out, tracking consent, leave and movement.
import { revalidatePath } from 'next/cache';
import { act, type Result } from '@/lib/server';
import { recordLocation, type Fix } from '@/lib/location';
import { createDoc, runAction } from '@/lib/docs';
import { UserError } from '@/doctypes/types';
import { audit } from '@/lib/core';
import { today } from '@/lib/util';

export async function checkInOut(kind: 'in' | 'out' | 'ping', fix: Fix): Promise<Result<{ where: string | null; inside: boolean | null }>> {
  const r = await act(async ({ q, user }) => {
    const { site } = await recordLocation(q, user.id, kind, fix);
    return { where: site?.name ?? null, inside: site?.inside ?? null };
  });
  if (kind !== 'ping') revalidatePath('/m');
  return r;
}

export async function setConsent(on: boolean): Promise<Result<void>> {
  const r = await act(async ({ q, user, me }) => {
    if (!me.employee_id) throw new UserError('Your sign-in is not linked to an employee record.');
    await q.query(`UPDATE employee SET consent_on = $1 WHERE id = $2`, [on ? today() : null, me.employee_id]);
    await audit(q, user.id, 'employee', me.employee_id, 'consent', on ? 'Agreed to on-duty location tracking' : 'Withdrew consent to location tracking');
  });
  revalidatePath('/m');
  return r;
}

const own = (me: { employee_id: number | null }) => { if (!me.employee_id) throw new UserError('Your sign-in is not linked to an employee record. Ask HR.'); return me.employee_id; };

export async function applyLeave(form: FormData): Promise<Result<void>> {
  const r = await act(async ctx => {
    const id = await createDoc(ctx, 'leave_application', {
      employee: own(ctx.me), leave_type: Number(form.get('leave_type')), from_date: String(form.get('from_date')), to_date: String(form.get('to_date')), reason: String(form.get('reason') ?? '').trim(),
      cover: form.get('cover') ? Number(form.get('cover')) : null,
    });
    await runAction(ctx, 'leave_application', id, '_submit');
  });
  revalidatePath('/me');
  return r;
}

export async function applyMovement(form: FormData): Promise<Result<void>> {
  const r = await act(async ctx => {
    const id = await createDoc(ctx, 'movement', {
      employee: own(ctx.me), date: String(form.get('date') || today()), from_time: String(form.get('from_time')), to_time: String(form.get('to_time')),
      place: String(form.get('place') ?? ''), purpose: String(form.get('purpose') ?? '').trim(),
    });
    await runAction(ctx, 'movement', id, '_submit');
  });
  revalidatePath('/me');
  return r;
}

export async function applyConveyance(form: FormData): Promise<Result<void>> {
  const r = await act(async ctx => {
    if (!form.get('route')) throw new UserError('Choose where you went from and to.');
    const id = await createDoc(ctx, 'conveyance_claim', {
      employee: own(ctx.me), date: String(form.get('date') || today()), project: form.get('project') ? Number(form.get('project')) : null, purpose: String(form.get('purpose') ?? '').trim(),
    }, { lines: [{ date: String(form.get('date') || today()), route: Number(form.get('route')), trips: Math.max(1, Number(form.get('trips')) || 1) }] });
    await runAction(ctx, 'conveyance_claim', id, '_submit');
  });
  revalidatePath('/me');
  return r;
}
