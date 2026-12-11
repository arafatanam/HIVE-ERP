'use client';
// Small HTML charts: grouped columns and horizontal bars, each mark hoverable, focusable and optionally a link.
import { useState } from 'react';
import { SERIES, short } from '@/lib/util';

const FMT = { money: (v: number) => full(v), short, count: (v: number) => `${v}` };
const full = (v: number) => '৳ ' + Math.round(v).toLocaleString('en-IN');
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v)), f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

export interface Col { label: string; title?: string; values: number[]; href?: string }

export function Columns({ rows, series, height = 210, ranges }: { rows: Col[]; series: string[]; height?: number; ranges?: number[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [range, setRange] = useState(ranges?.at(-1) ?? rows.length);
  const shown = rows.slice(-range);
  const top = Math.max(0, ...shown.flatMap(r => r.values)), max = niceMax(top);
  if (!top) return <div className="empty pad">Nothing to show yet.</div>;
  return (
    <div className="viz">
      <div className="viz-top">
        {series.length > 1 && <div className="viz-legend">{series.map((s, i) => <span key={s}><i style={{ background: SERIES[i] }} />{s}</span>)}</div>}
        {ranges && <div className="seg" role="group" aria-label="Period">{ranges.map(r => <button key={r} type="button" aria-pressed={r === range} onClick={() => setRange(r)}>{r} months</button>)}</div>}
      </div>
      <div className="viz-plot" style={{ height }} onMouseLeave={() => setHover(null)}>
        {[0, .5, 1].map(t => <div key={t} className="viz-grid" style={{ bottom: `${t * 100}%` }}><span>{short(max * t)}</span></div>)}
        <div className="viz-cols">
          {shown.map((r, i) => {
            const tip = `${r.title ?? r.label}: ${series.map((s, j) => `${s} ${full(r.values[j])}`).join(', ')}`;
            const body = <>
              <div className="viz-bars">{r.values.map((v, j) => <i key={j} style={{ height: `${Math.max(0, v) / max * 100}%`, background: SERIES[j] }} />)}</div>
              {hover === i && <div className={`viz-tip${i > shown.length / 2 ? ' left' : ''}`} role="tooltip">
                <b>{r.title ?? r.label}</b>
                {series.map((s, j) => <div key={s}><i style={{ background: SERIES[j] }} />{s}<span>{full(r.values[j])}</span></div>)}
              </div>}
            </>;
            const p = { className: 'viz-col', 'aria-label': tip, onMouseEnter: () => setHover(i), onFocus: () => setHover(i), onBlur: () => setHover(null) };
            return r.href ? <a key={i} {...p} href={r.href}>{body}</a> : <div key={i} {...p} tabIndex={0}>{body}</div>;
          })}
        </div>
      </div>
      <div className="viz-x">{shown.map((r, i) => <span key={i}>{r.label}</span>)}</div>
    </div>
  );
}

export interface HRow { label: string; value: number; note?: string; href?: string; tip?: string }

/** One series of horizontal bars with the value at the end of each. */
export function HBars({ rows, color = SERIES[0], fmt = 'money' }: { rows: HRow[]; color?: string; fmt?: keyof typeof FMT }) {
  const max = Math.max(1, ...rows.map(r => r.value));
  return (
    <div className="hbars">
      {rows.map(r => {
        const body = <>
          <span className="hb-label">{r.label}{r.note && <small>{r.note}</small>}</span>
          <span className="hb-track"><i style={{ width: `${Math.max(r.value > 0 ? 1.5 : 0, r.value / max * 100)}%`, background: color }} /></span>
          <span className="hb-val">{FMT[fmt](r.value)}</span>
        </>;
        return r.href ? <a key={r.label} className="hb-row" href={r.href} title={r.tip}>{body}</a> : <div key={r.label} className="hb-row" title={r.tip}>{body}</div>;
      })}
    </div>
  );
}

/** A thin progress meter: part of whole, coloured red when over. */
export function Meter({ value, of, label }: { value: number; of: number; label: string }) {
  const pct = of > 0 ? value / of * 100 : 0;
  return (
    <span className="meter" title={`${label}: ${full(value)} of ${full(of)} (${Math.round(pct)}%)`}>
      <span className="meter-track"><i style={{ width: `${Math.min(100, pct)}%`, background: pct > 100 ? 'var(--red)' : SERIES[0] }} /></span>
      <small>{of > 0 ? `${Math.round(pct)}%` : '—'}</small>
    </span>
  );
}
