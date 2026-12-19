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

const demoUsername = (role: string) => `demo.${role.toLowerCase().replace(/[^a-z]+/g, '.').replace(/\.+$/, '')}`;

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
    const username = demoUsername(r.name);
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
    // Painted work days; the paint stops and restarts, as on a real site.
    { description: 'Site survey and layout', qty: 1, planned_start: s, planned_end: addDays(s, 4), work: [[s, addDays(s, 1)], [addDays(s, 3), addDays(s, 4)]] },
    { description: 'False ceiling', qty: 1800, planned_start: addDays(s, 5), planned_end: addDays(s, 15), work: [[addDays(s, 5), addDays(s, 15)]] },
    { description: 'Paint', qty: 5200, planned_start: addDays(s, 12), planned_end: addDays(s, 26), work: [[addDays(s, 14), addDays(s, 17)], [addDays(s, 19), addDays(s, 19)]] },
    { description: 'Built-in furniture', qty: 14, planned_start: addDays(s, 18), planned_end: addDays(s, 50), work: [[addDays(s, 19), addDays(s, 20)]] },
    { description: 'Handover', qty: 1, planned_start: addDays(s, 85), planned_end: addDays(s, 90) },
  ] });
  await createDoc(ctx, 'task', { title: 'Order the veneer sheets', project, assignee: userIds['Procurement'], due_date: addDays(today(), -2), priority: 'High' });
  await createDoc(ctx, 'task', { title: 'Confirm paint shade with the client', project, assignee: pm, due_date: addDays(today(), 3) });
  await createDoc(ctx, 'task', { title: 'Measure the wardrobe walls', project, assignee: userIds['Site engineer'], due_date: addDays(today(), 1) }, { checklist: [{ item: 'Master bedroom' }, { item: 'Child bedroom' }] });
  await createDoc(ctx, 'store', { name: 'Demo Residence site store', kind: 'Site', project });
  return { logins, skipped: false };
}

// Sample data for a shared test site: the demo data above, but the per-role people cannot sign in
// (only the existing admin can, and it gets every role so it can sign each approval step itself),
// plus more clients, suppliers, leads at every stage and projects in every status for the reports.
const PEOPLE: Record<string, string> = {
  Management: 'Kamrul Hasan', Director: 'Farhana Rahman', 'Project manager': 'Tanvir Ahmed', Sales: 'Nusrat Jahan',
  Designer: 'Sadia Islam', Coordinator: 'Rakib Hossain', Estimator: 'Mahmud Karim', Bill: 'Shirin Akter',
  Engineering: 'Imran Chowdhury', Procurement: 'Arif Mahmud', 'Site engineer': 'Sohel Rana', Store: 'Jahid Hasan',
  Accounts: 'Ruma Begum', 'HR / Payroll': 'Lamia Sultana', Employee: 'Babul Mia',
};

export async function seedSample(q: Q, quant: { SEED: any; SEED_UNITS: any[]; SEED_PROJECTS: any[] }) {
  const r = await seedDemo(q, quant);
  if (r.skipped) return { skipped: true };
  await q.query(`UPDATE users SET active = false WHERE username LIKE 'demo.%'`);
  for (const [role, name] of Object.entries(PEOPLE)) {
    await q.query(`UPDATE users SET full_name = $1 WHERE username = $2`, [name, demoUsername(role)]);
    await q.query(`UPDATE employee SET full_name = $1 WHERE full_name = $2`, [name, `Demo ${role}`]);
  }
  const admin = (await q.one(`SELECT id, full_name FROM users WHERE 'Administrator' = ANY(roles) ORDER BY id LIMIT 1`))!;
  await q.query(`UPDATE users SET roles = $1 WHERE id = $2`, [ROLES.map(x => x.name), admin.id]);
  const ctx: Ctx = { q, user: { id: admin.id, full_name: admin.full_name, roles: ROLES.map(x => x.name), admin: true } };
  const vctx = { ...ctx, viewer: { ...ctx.user } };
  const uid = async (role: string) => (await q.one(`SELECT id FROM users WHERE username = $1`, [demoUsername(role)]))!.id as number;
  const sales = await uid('Sales'), designer = await uid('Designer'), pm = await uid('Project manager'), se = await uid('Site engineer');

  const party = (name: string, party_type: string, phone: string, contact_person?: string) => createDoc(ctx, 'party', { name, party_type, phone, contact_person });
  const c = {
    green: await party('Green Valley Developers', 'Client', '01711000201', 'Mr. Habib'),
    meridian: await party('Meridian Pharma Ltd', 'Client', '01711000202', 'Ms. Tahmina'),
    skyline: await party('Skyline Textiles', 'Client', '01711000203', 'Mr. Faruk'),
    orchid: await party('Orchid Restaurant', 'Client', '01711000204', 'Mr. Rony'),
  };
  for (const [n, p] of [['Bengal Steel & Hardware', '01811000301'], ['Crystal Glass House', '01811000302'], ['PowerLine Electricals', '01811000303'], ['Dhaka Board & Laminates', '01811000304']])
    await party(n, 'Supplier', p);

  const lead = (v: Record<string, unknown>) => createDoc({ ...ctx, user: { ...ctx.user, id: sales } }, 'lead', { concern_person: sales, ...v });
  const act = async (id: number, ...keys: string[]) => { for (const k of keys) await runAction(vctx, 'lead', id, k); };
  await lead({ client_name: 'Lakeview Apartments', project_type: 'Residence', source: 'Self', phone: '01700000111', expected_budget: 1800000, next_action: 'Call back', next_action_date: addDays(today(), 1) });
  await lead({ client_name: 'Nexa Software Office', project_type: 'Office', source: 'Digital marketing', sub_source: 'Facebook', phone: '01700000112', expected_budget: 9000000, next_action: 'Send company profile', next_action_date: addDays(today(), 45) });
  await act(await lead({ client_name: 'Skyline Textiles HQ', project_type: 'Office', source: 'Digital marketing', sub_source: 'Website', party: c.skyline, expected_budget: 12000000, meeting_at: addDays(today(), 3) + 'T11:00' }), 'accept', 'meeting');
  const d1 = await lead({ client_name: 'Meridian Pharma Depot', project_type: 'Office', source: 'Internal', sub_source: 'MODAFORM', party: c.meridian, expected_budget: 5500000, meeting_at: addDays(today(), -6) + 'T15:00', designer, design_due: addDays(today(), 5) });
  await act(d1, 'accept', 'meeting', 'design');
  const pot = await lead({ client_name: 'Green Valley Duplex', project_type: 'Residence', source: 'Self', party: c.green, proposed_work: 'Full interior, two floors', proposed_value: 6800000, estimated_cost: 5100000, quotation_status: 'Submitted', quotation_submitted: addDays(today(), -4), next_action: 'Follow up on the BOQ', next_action_date: addDays(today(), 2) });
  await act(pot, 'skip_boq');
  await act(await lead({ client_name: 'Lakeside Café', project_type: 'Restaurant', source: 'Digital marketing', sub_source: 'Instagram', meeting_at: addDays(today(), -10) + 'T12:00' }), 'accept', 'meeting');
  await runAction(vctx, 'lead', (await q.one(`SELECT id FROM lead WHERE client_name = 'Lakeside Café'`))!.id, 'lose', 'Budget too low for the scope');
  const lost = await lead({ client_name: 'City Dental Clinic', project_type: 'Healthcare', source: 'Internal', sub_source: 'INTERFORM', proposed_value: 2400000 });
  await act(lost, 'skip_boq');
  await runAction(vctx, 'lead', lost, 'lose', 'Chose another vendor on price');

  // Projects in every status, for the weekly report and the dashboards.
  const proj = async (status: string, v: Record<string, unknown>, trades: [string, number, string?][], received: number) => {
    const id = await createDoc(ctx, 'project', { incharge: pm, ...v }, { trades: trades.map(([trade, pct, note]) => ({ trade, pct, note })), team: [{ member: pm, role: 'In-charge' }, { member: se, role: 'Site engineer' }] });
    await q.query(`UPDATE project SET status = $1, payment_received = $2 WHERE id = $3`, [status, received, id]);
  };
  await proj('Completed', { name: 'Meridian Pharma Regional Office', client: c.meridian, project_value: 7200000, estimated_cost: 5650000, start_date: addDays(today(), -160), completion_date: addDays(today(), -40), scope_of_work: 'Interior, partition, electrical', progress_pct: 100 }, [['Partition', 100], ['False ceiling', 100], ['Electrical', 100]], 7200000);
  await proj('Ready to hand over', { name: 'Skyline Textiles Showroom', client: c.skyline, project_value: 4800000, estimated_cost: 3700000, start_date: addDays(today(), -95), completion_date: addDays(today(), 5), scope_of_work: 'Showroom interior, display units, lighting', observations: 'Snag list sent to the client' }, [['Display units', 100], ['Lighting', 100], ['Paint', 95, 'touch-ups']], 3900000);
  await proj('Starting soon', { name: 'Green Valley Apartment 5B', client: c.green, project_value: 3100000, estimated_cost: 2350000, start_date: addDays(today(), 12), completion_date: addDays(today(), 100), scope_of_work: 'Kitchen, wardrobes, false ceiling' }, [], 600000);
  await proj('Hold', { name: 'Orchid Restaurant, Gulshan', client: c.orchid, project_value: 5600000, estimated_cost: 4300000, start_date: addDays(today(), -50), completion_date: addDays(today(), 60), scope_of_work: 'Restaurant interior, kitchen exhaust, furniture', observations: 'On hold: the client is waiting for a trade licence' }, [['Civil', 60], ['Exhaust', 20]], 1500000);
  return { skipped: false };
}

/** Sample client bills, collections and head-office costs over the last months, so the overhead fund
 *  and the dashboard charts have history. Runs once: skipped when a collection already fed the fund. */
export async function seedFundSample(q: Q) {
  if (await q.one(`SELECT 1 FROM collection WHERE overhead_amount > 0 LIMIT 1`)) return { skipped: true };
  const admin = (await q.one(`SELECT id, full_name FROM users WHERE 'Administrator' = ANY(roles) ORDER BY id LIMIT 1`))!;
  const ctx: Ctx = { q, user: { id: admin.id, full_name: admin.full_name, roles: ROLES.map(x => x.name), admin: true } };
  const vctx = { ...ctx, viewer: { ...ctx.user } };
  const approve = async (dt: string, id: number) => {
    await runAction(vctx, dt, id, '_submit');
    for (let i = 0; i < 8 && (await q.one(`SELECT status FROM ${dt} WHERE id = $1`, [id]))!.status === 'In approval'; i++) await runAction(vctx, dt, id, '_approve');
  };
  const acc = async (no: string) => (await q.one(`SELECT id FROM account WHERE no = $1`, [no]))!.id as number;
  const bank = (await q.one(`SELECT id FROM account WHERE sub_type = 'Bank' AND NOT is_group ORDER BY id LIMIT 1`))!.id;

  // Each project with money received gets one bill (received plus a part still owed) and the received money
  // in two or three collections over past months; approving them sets payment_received back to the same total.
  // Only the part of payment_received that no approved collection explains yet (the sample projects set it directly).
  const projects = await q.query(`SELECT * FROM (SELECT id, client, name, project_value,
      payment_received - COALESCE((SELECT SUM(c.total) FROM collection c WHERE c.project = p.id AND c.status = 'Approved'), 0) AS missing
    FROM project p) x WHERE missing > 0 ORDER BY id`);
  for (const [i, p] of projects.entries()) {
    const billDay = -140 + i * 28;   // bills spread over the last months, so the ageing has every bucket
    const received = Number(p.missing), owed = Math.round(Number(p.project_value) * (i % 2 ? .1 : .15) / 1000) * 1000;
    const bill = await createDoc(ctx, 'client_invoice', { project: p.id, client: p.client, date: addDays(today(), billDay), bill_type: 'Running bill',
      description: `Running bill: ${p.name}`, amount: received + owed, vat_pct: 0, due_date: addDays(today(), 10 + i * 12) });
    await approve('client_invoice', bill);
    const parts = received > 3000000 ? [.4, .35, .25] : [.6, .4];
    let left = received;
    for (const [j, f] of parts.entries()) {
      const amount = j === parts.length - 1 ? left : Math.round(received * f / 1000) * 1000;
      left -= amount;
      const rc = await createDoc(ctx, 'collection', { client: p.client, project: p.id, invoice: bill, date: addDays(today(), Math.min(-2, billDay + 8 + j * 30)), mode: 'Bank', account: bank, amount, reference: `TRX-${p.id}${j + 1}` });
      await approve('collection', rc);
    }
  }
  // Head-office running costs each month: rent, utilities, conveyance.
  for (let m = 5; m >= 0; m--) {
    const date = addDays(today(), -m * 30 - 3);
    for (const [no, what, amount] of [['5300', 'Office rent', 85000], ['5310', 'Electricity, internet and water', 21000 + m * 800], ['5320', 'Conveyance', 12000 + (m % 3) * 2500]] as const) {
      const v = await createDoc(ctx, 'voucher', { voucher_type: 'Payment', date, narration: `${what}, head office` },
        { lines: [{ account: await acc(no), debit: amount }, { account: bank, credit: amount }] });
      await approve('voucher', v);
    }
  }
  return { skipped: false };
}
