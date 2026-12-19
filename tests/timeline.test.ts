import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, as } from './helpers';
import type { DB } from '@/db';
import { ROLES } from '@/db/seed';
import { createDoc, saveDoc } from '@/lib/docs';
import { timelinePdf } from '@/lib/gantt-pdf';
import { addDays, today } from '@/lib/util';

let q: DB, ctx: Awaited<ReturnType<typeof as>>;
beforeAll(async () => {
  q = await freshDb();
  ctx = await as(q, 'boss', ROLES.map(r => r.name));
}, 60_000);

describe('project timeline', () => {
  it('keeps the planned dates as typed (overlaps allowed), paints worked days, and tells the project how late it is', async () => {
    const client = await createDoc(ctx, 'party', { name: 'TL Client', party_type: 'Client' });
    const project = await createDoc(ctx, 'project', { name: 'TL Project', client });
    const s = addDays(today(), -10);
    const id = await createDoc(ctx, 'timeline', { project, start_date: s, weekly_off: [] }, { rows: [
      { description: 'Survey', planned_start: s, planned_end: addDays(s, 1) },
      { description: 'Ceiling', planned_start: addDays(s, 1), planned_end: addDays(s, 6) },   // overlaps the survey's last day
      ...Array.from({ length: 40 }, (_, i) => ({ description: `Item ${i + 3} with a longer description to wrap`, planned_start: addDays(s, i * 3), planned_end: addDays(s, i * 3 + 2) })),
    ] });
    const rows = await q.query(`SELECT * FROM timeline_row WHERE parent_id = $1 ORDER BY idx`, [id]);
    expect(rows[1].planned_start).toBe(addDays(s, 1));
    expect(rows[1].planned_end).toBe(addDays(s, 6));

    // Survey: worked day 1, a gap, then day 3: done a day late. Ceiling: not started though due.
    await saveDoc(ctx, 'timeline', id, { values: {}, children: { rows: rows.map((r, i) => ({ ...r, work: i === 0 ? [[s, s], [addDays(s, 2), addDays(s, 2)]] : r.work })) } });
    const r0 = (await q.one(`SELECT * FROM timeline_row WHERE parent_id = $1 ORDER BY idx LIMIT 1`, [id]))!;
    expect(r0.actual_start).toBe(s);
    expect(r0.actual_end).toBe(addDays(s, 2));
    expect(Number(r0.progress)).toBe(100);
    const p = (await q.one(`SELECT schedule_days, forecast_finish FROM project WHERE id = $1`, [project]))!;
    // Ceiling is late, but has slack before the last item ends, so the project is still on time.
    expect(p.schedule_days).toBe(0);
    expect(p.forecast_finish).toBe(rows.at(-1)!.planned_end);

    const pdf = await timelinePdf(q, id);
    expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
    if (process.env.PDF_OUT) (await import('node:fs')).writeFileSync(process.env.PDF_OUT, pdf);
  });
});
