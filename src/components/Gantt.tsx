// A day-by-day Gantt chart: month, day and project-day headers; planned, actual and signed-baseline bars.
import { addDays, daysBetween, today } from '@/lib/util';

type Row = Record<string, any>;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const inside = (d: string, a?: string | null, b?: string | null) => !!a && !!b && d >= a.slice(0, 10) && d <= b.slice(0, 10);

export default function Gantt({ rows, start, weekend, confirmation }: { rows: Row[]; start: string; weekend: number[]; confirmation?: string | null }) {
  const dates = rows.flatMap(r => [r.planned_start, r.planned_end, r.actual_start, r.actual_end, r.baseline_start, r.baseline_end]).filter(Boolean).map((d: string) => d.slice(0, 10));
  if (!rows.length || !dates.length) return <div className="empty">Add work items with planned dates to draw the chart.</div>;
  const first = [start, ...dates].sort()[0], last = dates.sort().at(-1)!;
  const n = Math.min(daysBetween(first, last) + 1, 730);
  const days = Array.from({ length: n }, (_, i) => addDays(first, i));
  const months: { label: string; span: number }[] = [];
  for (const d of days) {
    const label = `${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`;
    if (months.at(-1)?.label === label) months.at(-1)!.span++; else months.push({ label, span: 1 });
  }
  const t = today();
  const off = (d: string) => weekend.includes(new Date(d + 'T00:00:00Z').getUTCDay());
  return (
    <div className="gantt">
      {confirmation && <div style={{ textAlign: 'right', padding: '6px 10px', fontSize: 12 }}>Confirmation date: <b>{confirmation}</b></div>}
      <table>
        <thead>
          <tr><th className="fix" rowSpan={3}>Work item</th><th className="fix2" rowSpan={3}>Qty</th>{months.map((m, i) => <th key={i} colSpan={m.span}>{m.span > 2 ? m.label : ''}</th>)}</tr>
          <tr>{days.map(d => <th key={d} className={off(d) ? 'off' : ''}>{+d.slice(8)}</th>)}</tr>
          <tr>{days.map(d => { const pd = daysBetween(start, d) + 1; return <th key={d} style={{ color: 'var(--mute)' }}>{pd >= 1 ? pd : ''}</th>; })}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const aEnd = r.actual_end ?? (r.actual_start ? (t > (r.planned_end ?? t) && Number(r.progress) < 100 ? t : r.planned_end && r.planned_end > t ? t : r.actual_start) : null);
            const late = (r.actual_end && r.planned_end && r.actual_end > r.planned_end) || (!r.actual_end && r.planned_end && t > r.planned_end && Number(r.progress ?? 0) < 100);
            const early = r.actual_end && r.planned_end && r.actual_end < r.planned_end;
            return (
              <tr key={r.id ?? i}>
                <td className="fix" title={r.description}><div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 300 }}>{r.description}</div>{r.progress != null && r.progress !== '' && <span className="help" style={{ display: 'inline' }}>{Math.round(r.progress)}% done</span>}</td>
                <td className="fix2">{r.qty ?? ''} {r.unit_sym ?? ''}</td>
                {days.map(d => (
                  <td key={d} className={`day${off(d) ? ' off' : ''}${d === t ? ' today' : ''}`}>
                    {inside(d, r.planned_start, r.planned_end) && <span className="plan" />}
                    {inside(d, r.actual_start, aEnd) && <span className={`act${late ? ' late' : early ? ' early' : ''}`} />}
                    {inside(d, r.baseline_start, r.baseline_end) && <span className="base" />}
                  </td>
                ))}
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
    <span><i style={{ background: 'var(--ink2)' }} />Actual</span>
    <span><i style={{ background: 'var(--red)' }} />Late</span>
    <span><i style={{ background: 'var(--green)' }} />Ahead</span>
    <span><i style={{ background: 'var(--orange)', height: 2 }} />Signed baseline</span>
  </div>
);
