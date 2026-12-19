'use client';
// Day-by-day Gantt. Header rows: month, calendar date (with weekday), and project day (D1, D2…), each labelled.
// Hover a date and click × to make it a day off for this project. Press and drag along an item's row to paint the
// days actually worked (start on a painted day to erase); work can stop and resume any number of times.
import { useEffect, useRef, useState } from 'react';
import { addDays, daysBetween, qty as fmtQty, today as todayIso } from '@/lib/util';
import { isOff, fromSegs, type Cal, type Seg } from '@/lib/schedule';

type Row = Record<string, any>;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const inside = (d: string, a?: string | null, b?: string | null) => !!a && !!b && d >= a.slice(0, 10) && d <= b.slice(0, 10);

export type ItemStatus = { behind: number; done: boolean } | null;
type P = {
  rows: Row[]; start: string; cal: Cal; status: ItemStatus[]; crit: Set<number>;
  paintable?: boolean; offEditable?: boolean;
  onPaint?: (i: number, work: Seg[] | string[]) => void; onToggleOff?: (d: string) => void;
};

export default function Gantt({ rows, start, cal, status, crit, paintable, offEditable, onPaint, onToggleOff }: P) {
  const t = todayIso();
  const dates = rows.flatMap(r => [r.planned_start, r.planned_end, r.baseline_start, r.baseline_end, ...fromSegs(r.work)]).filter(Boolean).map((d: string) => d.slice(0, 10));
  const [touch, setTouch] = useState(false);
  const [paintOn, setPaintOn] = useState(true);
  useEffect(() => { const c = matchMedia('(pointer: coarse)').matches; setTouch(c); setPaintOn(!c); }, []);
  // The row being painted: its days as they will be, and whether this drag adds or erases.
  const drag = useRef<{ i: number; add: boolean; days: Set<string>; last: string } | null>(null);
  const [live, setLive] = useState<{ i: number; days: Set<string> } | null>(null);
  useEffect(() => {
    const up = () => { const d = drag.current; if (d) { onPaint?.(d.i, [...d.days]); drag.current = null; setLive(null); } };
    window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, [onPaint]);

  if (!rows.length || !dates.length) return <div className="empty">Add work items with planned dates to draw the chart.</div>;
  const first = [start, ...dates].sort()[0], last = [...dates, t].sort().at(-1)!; // reaches today, so lateness shows
  const n = Math.min(daysBetween(first, last) + 1, 730);
  const days = Array.from({ length: n }, (_, i) => addDays(first, i));
  const months: { label: string; span: number }[] = [];
  for (const d of days) {
    const label = `${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
    if (months.at(-1)?.label === label) months.at(-1)!.span++; else months.push({ label, span: 1 });
  }
  const can = paintable && paintOn && !!onPaint;
  const daysOf = (i: number) => (live?.i === i ? live.days : new Set(fromSegs(rows[i].work)));
  // Every day between the last cell and this one, so a fast drag doesn't skip cells. Work can't be marked ahead of today.
  const apply = (i: number, d: string) => {
    const g = drag.current; if (!g || g.i !== i) return;
    const [a, b] = g.last < d ? [g.last, d] : [d, g.last];
    for (let x = a; x <= b; x = addDays(x, 1)) if (x <= t) { if (g.add) g.days.add(x); else g.days.delete(x); }
    g.last = d;
    setLive({ i, days: new Set(g.days) });
  };
  const down = (e: React.PointerEvent, i: number, d: string) => {
    if (!can || e.button > 0) return;
    e.preventDefault();
    const cur = new Set(fromSegs(rows[i].work));
    if (d > t) return;
    drag.current = { i, add: !cur.has(d), days: cur, last: d };
    apply(i, d);
  };
  // Pointer capture keeps touch drags on the first cell, so find the cell under the finger instead.
  const move = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('td[data-day]');
    if (el && Number(el.dataset.row) === drag.current.i) apply(drag.current.i, el.dataset.day!);
  };

  return (
    <div className={`gantt${can ? ' painting' : ''}`}>
      {paintable && touch && (
        <div className="gantt-tools"><button type="button" className={`btn sm${paintOn ? ' pri' : ' ghost'}`} onClick={() => setPaintOn(p => !p)}>{paintOn ? '✎ Painting work days (tap to scroll instead)' : '✎ Paint work days'}</button></div>
      )}
      <table onPointerMove={move}>
        <thead>
          <tr><th className="fix" colSpan={2}>Work item</th>{months.map((m, i) => <th key={i} colSpan={m.span} className="mon">{m.span > 2 ? m.label : ''}</th>)}</tr>
          <tr className="hdr-date"><th className="fix" colSpan={2}>Date</th>{days.map(d => {
            const off = isOff(cal, d), wd = new Date(d + 'T00:00:00Z').getUTCDay();
            return (
              <th key={d} className={`${off ? 'off' : ''}${d === t ? ' today' : ''}`} title={`${d.slice(8)}-${d.slice(5, 7)}-${d.slice(0, 4)}${off ? ' · day off' : ''}`}>
                <span className="wd">{WD[wd]}</span>{+d.slice(8)}
                {offEditable && onToggleOff && !cal.weekly.includes(wd) && (
                  <button type="button" className="offx" onClick={() => onToggleOff(d)} aria-label={off ? `Make ${d} a working day` : `Make ${d} a day off`}>{off ? '↺' : '×'}</button>
                )}
              </th>
            );
          })}</tr>
          <tr className="hdr-pday"><th className="fix" colSpan={2}>Project day</th>{days.map(d => { const pd = daysBetween(start, d) + 1; return <th key={d}>{pd >= 1 ? pd : ''}</th>; })}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const s = status[i], worked = daysOf(i);
            return (
              <tr key={r._k ?? r.id ?? i}>
                <td className="fix" title={r.description}>
                  <div className="gi"><span className="mute">{i + 1}</span><span className="gd">{r.description}</span></div>
                  {s && <span className={`gs ${s.done ? 'done' : s.behind > 0 ? 'late' : s.behind < 0 ? 'early' : ''}`}>{s.done ? '✓ ' : ''}{s.behind > 0 ? `${s.behind}d behind` : s.behind < 0 ? `${-s.behind}d ahead` : s.done ? 'on time' : ''}</span>}
                  {crit.has(i) && <span className="gs crit" title="Ends on the project's finish date: any delay here delays the project">sets finish</span>}
                </td>
                <td className="fix2">{r.qty != null && r.qty !== '' ? fmtQty(r.qty) : ''} {r.unit_sym ?? ''}</td>
                {days.map(d => {
                  const w = worked.has(d), outside = w && r.planned_end && d > r.planned_end.slice(0, 10);
                  return (
                    <td key={d} data-day={d} data-row={i} className={`day${isOff(cal, d) ? ' off' : ''}${d === t ? ' today' : ''}`} onPointerDown={e => down(e, i, d)}>
                      {inside(d, r.planned_start, r.planned_end) && <span className={`plan${crit.has(i) ? ' crit' : ''}`} />}
                      {w && <span className={`act${outside ? ' late' : ''}`} />}
                      {inside(d, r.baseline_start, r.baseline_end) && <span className="base" />}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export const GanttLegend = () => (
  <div className="legend">
    <span><i style={{ background: 'var(--line2)' }} />Planned</span>
    <span><i style={{ background: 'var(--line2)', outline: '1.5px solid var(--red)' }} />Planned, sets the finish date</span>
    <span><i style={{ background: 'var(--ink2)' }} />Worked</span>
    <span><i style={{ background: 'var(--red)' }} />Worked past the planned end</span>
    <span><i style={{ background: 'var(--orange)', height: 2 }} />Signed baseline</span>
    <span><i style={{ background: '#E9E3DB' }} />Day off</span>
  </div>
);
