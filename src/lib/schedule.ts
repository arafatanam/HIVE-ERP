// Timeline scheduling, shared by the Gantt editor, the PDF and the server (MS Project-style):
// working days per project (days off are chosen per timeline), durations in working days, finish-to-start
// predecessors, the critical path, and how many working days an item or the whole project is ahead or behind.
// Actual work is painted day by day, stored as ranges [[start, end], ...], so an item can stop and resume.
import { addDays, daysBetween } from './util';

export type Cal = { off: Set<string>; weekly: number[] };
export type Seg = [string, string];
export type SRow = Record<string, any> & { planned_start?: string | null; planned_end?: string | null; duration?: number | string | null; predecessors?: string | null; work?: Seg[] | null };

export const cal = (offDays?: string[] | null, weekly?: number[] | null): Cal => ({ off: new Set(offDays ?? []), weekly: weekly ?? [] });
const dow = (d: string) => new Date(d + 'T00:00:00Z').getUTCDay();
export const isOff = (c: Cal, d: string) => c.off.has(d) || c.weekly.includes(dow(d));
const d10 = (s?: string | null) => (s ? s.slice(0, 10) : null);

/** Working days from a to b, both included (0 if b is before a). */
export function workDays(c: Cal, a: string, b: string) {
  let n = 0;
  for (let d = a; d <= b; d = addDays(d, 1)) if (!isOff(c, d)) n++;
  return n;
}
/** The first working day on or after d. */
export const nextWork = (c: Cal, d: string) => { let x = d; for (let i = 0; i < 366 && isOff(c, x); i++) x = addDays(x, 1); return x; };
/** The day the n-th working day falls on, counting from `start` (which counts if it is a working day). */
export function endAfter(c: Cal, start: string, n: number) {
  let d = nextWork(c, start), left = Math.max(1, Math.round(n)) - 1;
  while (left > 0) { d = addDays(d, 1); if (!isOff(c, d)) left--; }
  return d;
}
/** Predecessor row numbers (1-based) from text like "2, 5". */
export const preds = (s?: string | null) => String(s ?? '').split(/[,\s;]+/).map(Number).filter(n => Number.isInteger(n) && n > 0);

/**
 * Fill in planned dates: an item with predecessors starts on the first working day after the last of them ends,
 * and an item with a duration ends that many working days after its start. Rows are 0-indexed; predecessors 1-based.
 */
export function schedule<T extends SRow>(rows: T[], c: Cal): T[] {
  const out = rows.map(r => ({ ...r }));
  for (let pass = 0; pass < out.length + 1; pass++) {
    let changed = false;
    out.forEach((r, i) => {
      const p = preds(r.predecessors).filter(n => n - 1 !== i && out[n - 1]?.planned_end);
      let s = d10(r.planned_start);
      if (p.length) s = nextWork(c, addDays(p.map(n => d10(out[n - 1].planned_end)!).sort().at(-1)!, 1));
      const dur = Number(r.duration) || 0;
      const e = s && dur > 0 ? endAfter(c, s, dur) : d10(r.planned_end);
      if (s !== d10(r.planned_start) || e !== d10(r.planned_end)) { r.planned_start = s; r.planned_end = e; changed = true; }
    });
    if (!changed) break;
  }
  return out;
}

/** Rows on the critical path: no working-day slack before the project's planned finish (finish-to-start links). */
export function critical(rows: SRow[], c: Cal) {
  const ends = rows.map(r => d10(r.planned_end)).filter(Boolean) as string[];
  if (!ends.length) return new Set<number>();
  const finish = ends.sort().at(-1)!;
  const succ = rows.map((_, i) => rows.map((r, j) => (preds(r.predecessors).includes(i + 1) ? j : -1)).filter(j => j >= 0));
  const lf = new Map<number, string>();
  const late = (i: number, seen = new Set<number>()): string => {
    if (lf.has(i)) return lf.get(i)!;
    if (seen.has(i)) return finish; // a loop in the links: treat as unconstrained
    seen.add(i);
    let v = finish;
    for (const j of succ[i]) {
      const r = rows[j]; if (!r.planned_start || !r.planned_end) continue;
      const dur = workDays(c, d10(r.planned_start)!, d10(r.planned_end)!);
      // latest start of j = its latest finish less its duration; i must end the working day before
      let ls = late(j, seen), k = Math.max(dur, 1) - 1;
      while (k > 0) { ls = addDays(ls, -1); if (!isOff(c, ls)) k--; }
      let before = addDays(ls, -1); while (isOff(c, before)) before = addDays(before, -1);
      if (before < v) v = before;
    }
    lf.set(i, v); return v;
  };
  const crit = new Set<number>();
  rows.forEach((r, i) => { if (r.planned_end && d10(r.planned_end)! >= late(i)) crit.add(i); });
  return crit;
}

/** Sorted, merged ranges from a set of days. */
export function toSegs(days: Iterable<string>): Seg[] {
  const s = [...new Set(days)].sort(), out: Seg[] = [];
  for (const d of s) { const last = out.at(-1); if (last && addDays(last[1], 1) === d) last[1] = d; else out.push([d, d]); }
  return out;
}
export const fromSegs = (segs?: Seg[] | null) => (segs ?? []).flatMap(([a, b]) => Array.from({ length: Math.max(0, daysBetween(a, b) + 1) }, (_, i) => addDays(a, i)));

/**
 * Where an item stands. Its planned length in working days is the work to do; painted days are work done.
 * done: painted days reached the planned length. finish: the day that happened, or the forecast
 * (today plus the working days still to go). behind: working days late (negative = ahead).
 */
export function itemStatus(r: SRow, c: Cal, today: string) {
  const ps = d10(r.planned_start), pe = d10(r.planned_end);
  if (!ps || !pe) return null;
  const planned = workDays(c, ps, pe), worked = fromSegs(r.work).sort(), done = worked.length >= planned && planned > 0;
  let finish: string, behind: number;
  if (done) finish = worked[planned - 1];
  else {
    // Still to go: forecast from today (or the planned start, if that is later and nothing is done yet).
    const from = !worked.length && ps > today ? ps : nextWork(c, today > (worked.at(-1) ?? '') ? today : addDays(worked.at(-1)!, 1));
    finish = endAfter(c, from, planned - worked.length);
  }
  if (finish > pe) behind = workDays(c, addDays(pe, 1), finish);
  else behind = -workDays(c, addDays(finish, 1), pe);
  // Not started and not yet due to start: on time.
  if (!worked.length && ps > today) behind = 0;
  return { planned, worked: worked.length, done, finish, behind, started: worked[0] ?? null };
}

/** The whole project: forecast finish against the signed (or planned) finish, in working days. */
export function projectStatus(rows: SRow[], c: Cal, today: string) {
  const st = rows.map(r => itemStatus(r, c, today)).filter(Boolean) as NonNullable<ReturnType<typeof itemStatus>>[];
  if (!st.length) return null;
  const target = rows.map(r => d10(r.baseline_end) ?? d10(r.planned_end)).filter(Boolean).sort().at(-1)!;
  const forecast = st.map(s => s.finish).sort().at(-1)!;
  const behind = forecast > target ? workDays(c, addDays(target, 1), forecast) : -workDays(c, addDays(forecast, 1), target);
  return { target, forecast, behind, done: st.filter(s => s.done).length, total: st.length, late: st.filter(s => s.behind > 0).length };
}

/** "3 days behind", "2 days ahead", "On time". */
export const aheadBehind = (n: number) => (n > 0 ? `${n} day${n === 1 ? '' : 's'} behind` : n < 0 ? `${-n} day${n === -1 ? '' : 's'} ahead` : 'On time');
