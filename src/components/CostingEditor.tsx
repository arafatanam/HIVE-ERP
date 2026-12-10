'use client';
// Bill costing lines: the BOQ beside the costed quantity and rate, with a remark on every change.
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { saveDocument } from '@/app/actions';
import { money, qty } from '@/lib/util';

type Row = Record<string, any>;
export default function CostingEditor({ id, lines, editable, units }: { id: number; lines: Row[]; editable: boolean; units: Record<number, string> }) {
  const router = useRouter();
  const [rows, setRows] = useState(lines);
  const [err, setErr] = useState('');
  const [filter, setFilter] = useState('');
  const [busy, start] = useTransition();
  const dirty = rows !== lines;
  const orig = useMemo(() => new Map(lines.map(l => [l.id, l])), [lines]);
  const set = (i: number, k: string, v: string) => setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const changed = (r: Row) => { const o = orig.get(r.id); return !!o && (Number(o.qty) !== Number(r.qty) || Number(o.rate) !== Number(r.rate)); };
  const amount = (r: Row) => (Number(r.qty) || 0) * (Number(r.rate) || 0);
  const tot = rows.reduce((a, r) => ({ boq: a.boq + (Number(r.boq_amount) || 0), cost: a.cost + amount(r) }), { boq: 0, cost: 0 });
  const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => !filter || `${r.sl} ${r.section} ${r.code} ${r.description}`.toLowerCase().includes(filter.toLowerCase()));
  const save = () => start(async () => {
    setErr('');
    const res = await saveDocument('costing', id, {}, { lines: rows.map(r => ({ id: r.id, qty: r.qty, rate: r.rate, remark: r.remark })) });
    if (!res.ok) setErr(res.error); else router.refresh();
  });
  return (
    <div className="sheet">
      <header>
        <h3>Lines</h3>
        <input type="search" placeholder="Find a line…" value={filter} onChange={e => setFilter(e.target.value)} style={{ maxWidth: 280 }} aria-label="Find a line" />
      </header>
      {err && <div className="error-box" style={{ margin: 12 }}>{err}</div>}
      <div className="scroll">
        <table className="grid-table">
          <thead><tr><th>SL</th><th>Code</th><th>Description</th><th className="c">Unit</th><th className="n">BOQ qty</th><th className="n">BOQ rate</th><th className="n">BOQ amount</th>
            <th className="n">Cost qty</th><th className="n">Cost rate</th><th className="n">Cost amount</th><th className="n">Margin</th><th>Remark on change</th></tr></thead>
          <tbody>
            {shown.map(({ r, i }) => {
              const a = amount(r), m = (Number(r.boq_amount) || 0) - a, ch = changed(r);
              return (
                <tr key={r.id} style={ch ? { background: 'var(--orange-bg)' } : undefined}>
                  <td className="ro-cell mute">{r.sl}</td><td className="ro-cell code">{r.code}</td>
                  <td className="ro-cell" style={{ minWidth: 260, maxWidth: 420 }}><div style={{ maxHeight: '4.5em', overflow: 'hidden' }} title={r.description}>{r.description}</div><div className="help">{r.section}</div></td>
                  <td className="ro-cell c">{units[r.unit] ?? ''}</td>
                  <td className="ro-cell n">{qty(r.boq_qty)}</td><td className="ro-cell n">{money(r.boq_rate)}</td><td className="ro-cell n">{money(r.boq_amount)}</td>
                  <td>{editable ? <input inputMode="decimal" style={{ width: 90, textAlign: 'right' }} value={r.qty ?? ''} onChange={e => set(i, 'qty', e.target.value)} aria-label={`Cost qty ${r.sl}`} /> : <div className="ro-cell n">{qty(r.qty)}</div>}</td>
                  <td>{editable ? <input inputMode="decimal" style={{ width: 110, textAlign: 'right' }} value={r.rate ?? ''} onChange={e => set(i, 'rate', e.target.value)} aria-label={`Cost rate ${r.sl}`} /> : <div className="ro-cell n">{money(r.rate)}</div>}</td>
                  <td className="ro-cell n"><b style={{ fontWeight: 600 }}>{money(a)}</b></td>
                  <td className={`ro-cell n${m < 0 ? ' err' : ''}`}>{money(m)}</td>
                  <td style={{ minWidth: 200 }}>{editable ? <input value={r.remark ?? ''} onChange={e => set(i, 'remark', e.target.value)} placeholder={ch ? 'Why did it change?' : ''} required={ch} aria-label={`Remark ${r.sl}`} /> : <div className="ro-cell">{r.remark}</div>}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr><td colSpan={6} className="n"><b>Totals</b></td><td className="n"><b>{money(tot.boq)}</b></td><td colSpan={2} /><td className="n"><b>{money(tot.cost)}</b></td><td className="n"><b>{money(tot.boq - tot.cost)}</b></td><td /></tr></tfoot>
        </table>
      </div>
      <div className="savebar" hidden={!dirty || !editable}>
        <span>Unsaved changes</span>
        <button className="btn ghost" onClick={() => setRows(lines)} disabled={busy}>Discard</button>
        <button className="btn pri" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  );
}
