// Demo data for trying the ERP: HIVE Quant's sample price list and BOQs, a few clients and suppliers,
// one user per role, employees, leads at every stage, and a running project with a timeline and tasks.
// Never run against the real company database.
import { randomBytes } from 'node:crypto';
import type { Q } from '@/db';
import type { Ctx } from '@/doctypes/types';
import { importQuant, quantSample } from './quant-import';
import { createDoc, runAction } from './docs';
import { hashPassword } from './auth-hash';
import { addDays, today } from './util';
import { ROLES } from '@/db/seed';

export async function seedDemo(q: Q, quant: { SEED: any; SEED_UNITS: any[]; SEED_PROJECTS: any[] }) {
  if (await q.one(`SELECT 1 FROM users WHERE username = 'demo.sales'`)) return { logins: [] as string[][], skipped: true };
  const admin = (await q.one(`SELECT id, full_name, roles FROM users WHERE 'Administrator' = ANY(roles) ORDER BY id LIMIT 1`))!;
  const ctx: Ctx = { q, user: { id: admin.id, full_name: admin.full_name, roles: admin.roles, admin: true } };
  await importQuant(q, quantSample(quant.SEED, quant.SEED_UNITS, quant.SEED_PROJECTS), admin.id);

  // One sign-in per role, each linked to an employee record. Passwords are random and only written to the git-ignored logins file.
  const logins: string[][] = [];
  const dept = await createDoc(ctx, 'department', { name: 'Operations' });
  const desig = await createDoc(ctx, 'designation', { name: 'Executive' });
  const userIds: Record<string, number> = {};
  for (const [i, r] of ROLES.filter(r => r.name !== 'Administrator').entries()) {
    const username = `demo.${r.name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/\.+$/, '')}`;
    const password = randomBytes(9).toString('base64url');
    const full = `Demo ${r.name}`;
    const emp = await createDoc(ctx, 'employee', {
      code: `E${String(i + 1).padStart(3, '0')}`, full_name: full, department: dept, designation: desig, joining_date: '2025-01-01',
      basic: 30000, house_rent: 15000, medical: 3000, conveyance: 2000, payment_mode: 'Bank', track_location: r.name === 'Site engineer',
    });
    const u = await q.one(`INSERT INTO users (username, full_name, password_hash, roles, employee_id) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [username, full, hashPassword(password), [r.name, ...(r.name === 'Employee' ? [] : ['Employee'])], emp]);
    await q.query(`UPDATE employee SET "user" = $1 WHERE id = $2`, [u!.id, emp]);
    userIds[r.name] = u!.id;
    logins.push([username, password]);
  }

  const party = async (name: string, party_type: string, phone: string) => createDoc(ctx, 'party', { name, party_type, phone });
  const clients = [await party('Demo Bank Ltd', 'Client', '01700000001'), await party('Demo Residence Owner', 'Client', '01700000002')];
  await party('Demo Timber Supply', 'Supplier', '01700000011');
  await party('Demo Paint House', 'Supplier', '01700000012');

  const sales = userIds['Sales'], designer = userIds['Designer'];
  const lead = (v: Record<string, unknown>) => createDoc({ ...ctx, user: { ...ctx.user, id: sales } }, 'lead', { source: 'Internal', concern_person: sales, ...v });
  await lead({ client_name: 'Demo Showroom', project_type: 'Showroom', phone: '01700000101', next_action: 'First call', next_action_date: today(), expected_budget: 2500000 });
  const l2 = await lead({ client_name: 'Demo Office Fit-out', project_type: 'Office', phone: '01700000102', expected_budget: 6000000 });
  await runAction({ ...ctx, viewer: { ...ctx.user } }, 'lead', l2, 'accept');
  const l3 = await lead({ client_name: 'Demo Branch Interior', project_type: 'Bank branch', meeting_at: new Date().toISOString(), designer, design_due: addDays(today(), 10), party: clients[0] });
  for (const a of ['accept', 'meeting', 'design']) await runAction({ ...ctx, viewer: { ...ctx.user } }, 'lead', l3, a);

  // A running project with a timeline and tasks.
  const pm = userIds['Project manager'];
  const project = await createDoc(ctx, 'project', {
    name: 'Demo Residence Interior', client: clients[1], incharge: pm, project_value: 4500000, estimated_cost: 3400000, start_date: addDays(today(), -20),
    completion_date: addDays(today(), 70), scope_of_work: 'Interior, electrical, built-in furniture, false ceiling and paint.', status: 'Running',
  }, { trades: [{ trade: 'False ceiling', pct: 100 }, { trade: 'Paint', pct: 40, note: 'ongoing' }, { trade: 'Built-in furniture', pct: 10 }], team: [{ member: pm, role: 'In-charge' }, { member: userIds['Site engineer'], role: 'Site engineer' }] });
  await q.query(`UPDATE project SET status = 'Running' WHERE id = $1`, [project]);
  const s = addDays(today(), -20);
  await createDoc(ctx, 'timeline', { project, start_date: s, revision: 0 }, { rows: [
    { description: 'Site survey and layout', qty: 1, planned_start: s, planned_end: addDays(s, 3), actual_start: s, actual_end: addDays(s, 4), progress: 100 },
    { description: 'False ceiling', qty: 1800, planned_start: addDays(s, 4), planned_end: addDays(s, 14), actual_start: addDays(s, 5), actual_end: addDays(s, 15), progress: 100 },
    { description: 'Paint', qty: 5200, planned_start: addDays(s, 12), planned_end: addDays(s, 26), actual_start: addDays(s, 14), progress: 40 },
    { description: 'Built-in furniture', qty: 14, planned_start: addDays(s, 18), planned_end: addDays(s, 50), actual_start: addDays(s, 19), progress: 10 },
    { description: 'Handover', qty: 1, planned_start: addDays(s, 85), planned_end: addDays(s, 90) },
  ] });
  await createDoc(ctx, 'task', { title: 'Order the veneer sheets', project, assignee: userIds['Procurement'], due_date: addDays(today(), -2), priority: 'High' });
  await createDoc(ctx, 'task', { title: 'Confirm paint shade with the client', project, assignee: pm, due_date: addDays(today(), 3) });
  await createDoc(ctx, 'task', { title: 'Measure the wardrobe walls', project, assignee: userIds['Site engineer'], due_date: addDays(today(), 1) }, { checklist: [{ item: 'Master bedroom' }, { item: 'Child bedroom' }] });
  await createDoc(ctx, 'store', { name: 'Demo Residence site store', kind: 'Site', project });
  return { logins, skipped: false };
}
