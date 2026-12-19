// Timeline scheduling, shared by the Gantt editor, the PDF and the server: working days per project (days off
// are chosen per timeline), each item's planned start and end (items may overlap), which items set the
// finish date, and how many working days an item or the whole project is ahead or behind.
// Actual work is painted day by day, stored as ranges [[start, end], ...], so an item can stop and resume.
import { addDays, daysBetween } from './util';

export type Cal = { off: Set<string>; weekly: number[] };
export type Seg = [string, string];
export type SRow = Record<string, any> & { planned_start?: string | null; planned_end?: string | null; work?: Seg[] | null };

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
/** Items whose planned end is the project's planned finish: a delay there moves the finish. */
export function critical(rows: SRow[]) {
  const finish = rows.map(r => d10(r.planned_end)).filter(Boolean).sort().at(-1);
  return new Set(rows.flatMap((r, i) => (finish && d10(r.planned_end) === finish ? [i] : [])));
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
