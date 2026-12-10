'use client';
// Timeline rows: the plan while it's a draft, then only daily progress once the client has it.
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { saveDocument } from '@/app/actions';
import { signTimelineAction } from '@/app/(app)/projects/actions';
import { today } from '@/lib/util';

type Row = Record<string, any>;
let seq = 0;

export default function TimelineEditor({ id, rows: init, planEditable, progressEditable, units, users, signable }: {
  id: number; rows: Row[]; planEditable: boolean; progressEditable: boolean; units: { id: number; sym: string }[]; users: { id: number; label: string }[]; signable: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => init.map(r => ({ ...r, _k: `k${++seq}` })));
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState('');
  const [busy, start] = useTransition();
  const set = (i: number, k: string, v: any) => { setDirty(true); setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r))); };
  const save = () => start(async () => {
    setErr('');
    const res = await saveDocument('timeline', id, {}, { rows: rows.map(({ _k, unit_sym, ...r }) => r) });
    if (!res.ok) setErr(res.error); else { setDirty(false); router.refresh(); }
  });
  const date = (i: number, k: string, on: boolean) => on ? <input type="date" value={rows[i][k]?.slice(0, 10) ?? ''} onChange={e => set(i, k, e.target.value || null)} aria-label={k} style={{ minWidth: 130 }} /> : <div className="ro-cell">{rows[i][k] ?? ''}</div>;
  const P = planEditable, A = progressEditable || planEditable;
  return (
    <div className="sheet">
      <header><h3>Work items</h3>{!P && A && <span className="mute small">The plan is with the client. Only actual dates and progress can change.</span>}</header>
      {err && <div className="error-box" style={{ margin: 12 }}>{err}</div>}
      <div className="scroll">
        <table className="grid-table">
          <thead><tr><th>#</th><th>Description</th><th className="n">Qty</th><th>Unit</th><th>Planned start</th><th>Planned end</th><th>Actual start</th><th>Actual end</th><th className="n">Done %</th><th>Owner</th>{P && <th />}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r._k}>
                <td className="rownum">{i + 1}</td>
                <td style={{ minWidth: 260 }}>{P ? <textarea rows={2} value={r.description ?? ''} onChange={e => set(i, 'description', e.target.value)} aria-label="Description" /> : <div className="ro-cell">{r.description}</div>}</td>
                <td>{P ? <input inputMode="decimal" style={{ width: 80, textAlign: 'right' }} value={r.qty ?? ''} onChange={e => set(i, 'qty', e.target.value)} aria-label="Qty" /> : <div className="ro-cell n">{r.qty}</div>}</td>
                <td>{P ? <select value={r.unit ?? ''} onChange={e => set(i, 'unit', e.target.value ? Number(e.target.value) : null)} aria-label="Unit"><option value="">—</option>{units.map(u => <option key={u.id} value={u.id}>{u.sym}</option>)}</select> : <div className="ro-cell">{r.unit_sym}</div>}</td>
                <td>{date(i, 'planned_start', P)}</td><td>{date(i, 'planned_end', P)}</td>
                <td>{date(i, 'actual_start', A)}</td><td>{date(i, 'actual_end', A)}</td>
                <td>{A ? <input inputMode="decimal" style={{ width: 70, textAlign: 'right' }} value={r.progress ?? ''} onChange={e => set(i, 'progress', e.target.value)} aria-label="Progress" /> : <div className="ro-cell n">{r.progress}</div>}</td>
                <td>{A ? <select value={r.owner ?? ''} onChange={e => set(i, 'owner', e.target.value ? Number(e.target.value) : null)} aria-label="Owner"><option value="">—</option>{users.map(u => <option key={u.id} value={u.id}>{u.label}</option>)}</select> : <div className="ro-cell">{users.find(u => u.id === r.owner)?.label}</div>}</td>
                {P && <td><button className="icon" data-act="delRow" onClick={() => { setDirty(true); setRows(rs => rs.filter((_, j) => j !== i)); }} aria-label="Remove row">✕</button></td>}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={11} className="empty">No work items yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {P && <footer><button className="btn sm" onClick={() => { setDirty(true); const last = rows.at(-1); setRows(rs => [...rs, { _k: `k${++seq}`, description: '', planned_start: last?.planned_end ?? today(), planned_end: last?.planned_end ?? today() }]); }}>+ Add work item</button></footer>}
      <div className="savebar" hidden={!dirty}>
        <span>Unsaved changes</span>
        <button className="btn ghost" onClick={() => { setRows(init.map(r => ({ ...r, _k: `k${++seq}` }))); setDirty(false); }} disabled={busy}>Discard</button>
        <button className="btn pri" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
      {signable && <SignBox id={id} />}
    </div>
  );
}

/** The client signs on screen, or the signed paper copy is photographed and uploaded. */
function SignBox({ id }: { id: number }) {
  const router = useRouter();
  const ref = useRef<HTMLCanvasElement>(null);
  const [name, setName] = useState('');
  const [on, setOn] = useState(today());
  const [img, setImg] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [busy, start] = useTransition();
  const drawing = useRef(false), drawn = useRef(false);
  const pos = (e: React.PointerEvent) => { const c = ref.current!, r = c.getBoundingClientRect(); return [(e.clientX - r.left) * (c.width / r.width), (e.clientY - r.top) * (c.height / r.height)]; };
  const down = (e: React.PointerEvent) => { drawing.current = true; const g = ref.current!.getContext('2d')!; const [x, y] = pos(e); g.beginPath(); g.moveTo(x, y); ref.current!.setPointerCapture(e.pointerId); };
  const move = (e: React.PointerEvent) => { if (!drawing.current) return; const g = ref.current!.getContext('2d')!; g.lineWidth = 2.2; g.lineCap = 'round'; g.strokeStyle = '#16100C'; const [x, y] = pos(e); g.lineTo(x, y); g.stroke(); drawn.current = true; };
  const clear = () => { const c = ref.current!; c.getContext('2d')!.clearRect(0, 0, c.width, c.height); drawn.current = false; setImg(null); };
  const upload = (f?: File) => { if (!f) return; const r = new FileReader(); r.onload = () => setImg(String(r.result)); r.readAsDataURL(f); };
  const sign = () => start(async () => {
    setErr('');
    const sig = img ?? (drawn.current ? ref.current!.toDataURL('image/png') : '');
    const res = await signTimelineAction(id, name, sig, on);
    if (!res.ok) setErr(res.error); else router.refresh();
  });
  return (
    <div className="pad" style={{ borderTop: '1px solid var(--line)' }}>
      <h3 style={{ marginBottom: 10 }}>Client signature</h3>
      <p className="note" style={{ marginBottom: 12 }}>Once signed, these planned dates become the baseline. Changes after that need a revision the client signs again.</p>
      <div className="grid2">
        <label>Client’s name<input value={name} onChange={e => setName(e.target.value)} /></label>
        <label>Signed on<input type="date" value={on} onChange={e => setOn(e.target.value)} /></label>
      </div>
      {img ? <img src={img} alt="Signed copy" style={{ maxHeight: 220, marginTop: 12, border: '1px solid var(--line)' }} />
        : <canvas ref={ref} width={900} height={220} className="sigpad" style={{ marginTop: 12 }} onPointerDown={down} onPointerMove={move} onPointerUp={() => { drawing.current = false; }} aria-label="Sign here" />}
      <div className="row" style={{ marginTop: 10 }}>
        <button className="btn ghost sm" onClick={clear}>Clear</button>
        <label className="btn ghost sm" style={{ cursor: 'pointer' }}>Upload the signed copy instead<input type="file" accept="image/*" hidden onChange={e => upload(e.target.files?.[0])} /></label>
        <div style={{ flex: 1 }} />
        {err && <span className="err">{err}</span>}
        <button className="btn pri" disabled={busy} onClick={sign}>Record the signature</button>
      </div>
    </div>
  );
}
