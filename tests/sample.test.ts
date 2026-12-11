import { describe, it, expect } from 'vitest';
import { freshDb } from './helpers';
import { seedSample } from '@/lib/demo';
import { ROLES } from '@/db/seed';

describe('sample data for a shared test site', () => {
  it('only admin can sign in, admin holds every role, and every project status and lead outcome is present', async () => {
    const q = await freshDb();
    const { SEED, SEED_PROJECTS } = await import('../scripts/quant/seed.js');
    const { SEED_UNITS } = await import('../scripts/quant/store.js');
    expect((await q.tx(t => seedSample(t, { SEED, SEED_UNITS, SEED_PROJECTS }))).skipped).toBe(false);
    const active = await q.query(`SELECT username, roles FROM users WHERE active`);
    expect(active.map(u => u.username)).toEqual(['admin']);
    expect([...active[0].roles].sort()).toEqual(ROLES.map(r => r.name).sort());
    // Each sample person keeps their own name (they all share the Employee role).
    expect((await q.one(`SELECT count(DISTINCT full_name)::int n FROM users WHERE username LIKE 'demo.%'`))!.n).toBe(ROLES.length - 1);
    const statuses = (await q.query(`SELECT DISTINCT status FROM project`)).map(r => r.status).sort();
    expect(statuses).toEqual(['Completed', 'Hold', 'Ready to hand over', 'Running', 'Starting soon']);
    const leads = (await q.query(`SELECT DISTINCT status FROM lead`)).map(r => r.status);
    for (const s of ['Lead', 'Accept', 'Meeting', 'Design', 'BOQ', 'Loss']) expect(leads).toContain(s);
    expect((await q.tx(t => seedSample(t, { SEED, SEED_UNITS, SEED_PROJECTS }))).skipped).toBe(true);
  }, 60_000);
});
