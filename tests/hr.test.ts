import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, as } from './helpers';
import type { DB } from '@/db';
import { ROLES } from '@/db/seed';
import { createDoc, runAction } from '@/lib/docs';
import { openRequest } from '@/lib/approvals';

let q: DB, hr: Awaited<ReturnType<typeof as>>;
const person = async (name: string, dept: number, roles = ['Employee']) => {
  const c = await as(q, name, roles);
  const emp = await createDoc(hr, 'employee', { code: name.toUpperCase(), full_name: name, department: dept, user: c.user.id });
  await q.query(`UPDATE users SET employee_id = $1 WHERE id = $2`, [emp, c.user.id]);
  return { ...c, emp };
};

beforeAll(async () => {
  q = await freshDb();
  hr = await as(q, 'hr', ROLES.map(r => r.name).filter(r => r !== 'Director'));
}, 60_000);

describe('earned leave with a cover', () => {
  it('goes cover → cover’s head of department, or cover → Director for a head, then HR', async () => {
    const design = await createDoc(hr, 'department', { name: 'Design' }), site = await createDoc(hr, 'department', { name: 'Site' });
    const rafi = await person('rafi', design), mita = await person('mita', site), siteHead = await person('sitehead', site), designHead = await person('designhead', design);
    const director = await as(q, 'director', ['Director']);
    await q.query(`UPDATE department SET head = $1 WHERE id = $2`, [siteHead.user.id, site]);
    await q.query(`UPDATE department SET head = $1 WHERE id = $2`, [designHead.user.id, design]);
    const earned = (await q.one(`SELECT id FROM leave_type WHERE needs_cover`))!.id;

    await expect(createDoc(rafi, 'leave_application', { employee: rafi.emp, leave_type: earned, from_date: '2026-12-20', to_date: '2026-12-21', reason: 'Family' }))
      .rejects.toThrow(/needs a cover/);
    const lv = await createDoc(rafi, 'leave_application', { employee: rafi.emp, leave_type: earned, from_date: '2026-12-20', to_date: '2026-12-21', reason: 'Family', cover: mita.emp });
    await runAction(rafi, 'leave_application', lv, '_submit');
    const steps = (await openRequest(q, 'leave_application', lv))!.steps.map((s: any) => s.label);
    expect(steps).toEqual(['Cover: mita agrees', 'Head of Site', 'HR']);
    await expect(runAction(siteHead, 'leave_application', lv, '_approve')).rejects.toThrow(/not yours/);
    await runAction(mita, 'leave_application', lv, '_approve');
    await runAction(siteHead, 'leave_application', lv, '_approve');
    await runAction(hr, 'leave_application', lv, '_approve');
    expect((await q.one(`SELECT status FROM leave_application WHERE id = $1`, [lv]))!.status).toBe('Approved');

    // A head of department: cover, then the Director.
    const lv2 = await createDoc(designHead, 'leave_application', { employee: designHead.emp, leave_type: earned, from_date: '2026-12-22', to_date: '2026-12-22', reason: 'Trip', cover: rafi.emp });
    await runAction(designHead, 'leave_application', lv2, '_submit');
    expect((await openRequest(q, 'leave_application', lv2))!.steps.map((s: any) => s.label)).toEqual(['Cover: rafi agrees', 'Director', 'HR']);
    await runAction(rafi, 'leave_application', lv2, '_approve');
    await runAction(director, 'leave_application', lv2, '_approve');
  });
});

describe('conveyance', () => {
  it('takes the amount from HR’s route list and posts it as owed to the employee', async () => {
    const dept = await createDoc(hr, 'department', { name: 'Field' });
    const emp = await person('runner', dept);
    const route = await createDoc(hr, 'conveyance_route', { from_place: 'Head office', to_place: 'Gulshan site', mode: 'CNG', amount: 250, both_ways: true });
    expect((await q.one(`SELECT label FROM conveyance_route WHERE id = $1`, [route]))!.label).toBe('Head office ⇄ Gulshan site (CNG)');
    const c = await createDoc(emp, 'conveyance_claim', { employee: emp.emp, purpose: 'Site visit' }, { lines: [{ route, trips: 2, rate: 9999 }] });
    expect(Number((await q.one(`SELECT total FROM conveyance_claim WHERE id = $1`, [c]))!.total)).toBe(500);
    await runAction(emp, 'conveyance_claim', c, '_submit');
    await runAction(hr, 'conveyance_claim', c, '_approve');
    await runAction(hr, 'conveyance_claim', c, '_approve');
    const gl = await q.query(`SELECT a.name, g.debit, g.credit FROM gl_entries g JOIN account a ON a.id = g.account_id WHERE voucher_doctype = 'conveyance_claim' AND voucher_id = $1 ORDER BY a.name`, [c]);
    expect(gl.map(g => [g.name, Number(g.debit), Number(g.credit)])).toEqual([['Payable to employees (expense claims)', 0, 500], ['Travel and conveyance', 500, 0]]);
  });
});
