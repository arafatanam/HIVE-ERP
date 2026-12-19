import { describe, it, expect } from 'vitest';
import { cal, critical, itemStatus, projectStatus, toSegs, fromSegs, workDays, endAfter } from '@/lib/schedule';

// 2026-12-04 and 2026-12-11 are Fridays.
const c = cal(['2026-12-16'], [5]);   // Fridays off, plus Victory Day

describe('timeline scheduling', () => {
  it('counts working days around weekly and one-off days off', () => {
    expect(workDays(c, '2026-12-01', '2026-12-07')).toBe(6);
    expect(endAfter(c, '2026-12-03', 2)).toBe('2026-12-05');   // Thu, (Fri off), Sat
    expect(workDays(cal(), '2026-12-01', '2026-12-07')).toBe(7);   // nothing off by default
  });

  it('marks the items that end on the finish date, overlapping or not', () => {
    const rows = [
      { planned_start: '2026-12-01', planned_end: '2026-12-10' },
      { planned_start: '2026-12-03', planned_end: '2026-12-12' },   // overlaps the first
      { planned_start: '2026-12-05', planned_end: '2026-12-12' },
    ];
    expect([...critical(rows)].sort()).toEqual([1, 2]);
    expect(critical([]).size).toBe(0);
  });

  it('paints work with gaps, and says how far ahead or behind', () => {
    const work = toSegs(['2026-12-01', '2026-12-02', '2026-12-05', '2026-12-06']);
    expect(work).toEqual([['2026-12-01', '2026-12-02'], ['2026-12-05', '2026-12-06']]);
    expect(fromSegs(work)).toHaveLength(4);
    // Planned 1–3 Dec (3 days); worked 1, 2 then 5: done on the 5th, one working day late (Fri off).
    const r = { planned_start: '2026-12-01', planned_end: '2026-12-03', work };
    const s = itemStatus(r, c, '2026-12-10')!;
    expect(s.done).toBe(true);
    expect(s.finish).toBe('2026-12-05');
    expect(s.behind).toBe(1);
    // Not started, due 1–3 Dec, today the 2nd: forecast 2–4 Dec → Sat 5th, 1 behind.
    expect(itemStatus({ planned_start: '2026-12-01', planned_end: '2026-12-03' }, c, '2026-12-02')!.behind).toBe(1);
    // Future item, untouched: on time.
    expect(itemStatus({ planned_start: '2026-12-20', planned_end: '2026-12-22' }, c, '2026-12-02')!.behind).toBe(0);
    expect(projectStatus([r], c, '2026-12-10')!.behind).toBe(1);
  });
});
