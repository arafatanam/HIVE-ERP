'use client';
// The project timeline: the Gantt (paint worked days, set days off) and the work items behind it.
// While a draft, each item takes its planned start and end; items may overlap. Working days are counted for it.
// Once the client has it, only worked days and days off change. The client signs the printed PDF; its scan is uploaded.
import DateInput, { toDmy } from '@/components/DateInput';
import Gantt, { GanttLegend } from '@/components/Gantt';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { saveDocument } from '@/app/actions';
import { signTimelineAction } from '@/app/(app)/projects/actions';
import { today } from '@/lib/util';
import { cal as mkCal, critical, itemStatus, projectStatus, aheadBehind, toSegs, workDays } from '@/lib/schedule';

type Row = Record<string, any>;
let seq = 0;
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function TimelineEditor({ id, rows: init, start, offDays, weeklyOff, planEditable, progressEditable, units, signable, pdfHref }: {
  id: number; rows: Row[]; start: string; offDays: string[]; weeklyOff: number[]; planEditable: boolean; progressEditable: boolean;
  units: { id: number; sym: string }[]; signable: boolean; pdfHref: string;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => init.map(r => ({ ...r, qty: r.qty == null || r.qty === "" ? r.qty : String(Number(r.qty)), _k: `k${++seq}` })));
  const [off, setOff] = useState(offDays), [weekly, setWeekly] = useState(weeklyOff);
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState('');
  const [busy, start_] = useTransition();
  const P = planEditable, A = progressEditable || planEditable;
  const c = useMemo(() => mkCal(off, weekly), [off, weekly]);
  const shown = rows;
  const crit = useMemo(() => critical(shown), [shown]);
  const t = today();
  const status = shown.map(r => itemStatus(r, c, t));
  const whole = projectStatus(shown, c, t);

  const touch = () => setDirty(true);
  const set = (i: number, k: string, v: any) => { touch(); setRows(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r))); };
  const save = () => start_(async () => {
    setErr('');
    const res = await saveDocument('timeline', id, { off_days: off, weekly_off: weekly }, { rows: rows.map(({ _k, unit_sym, ...r }) => r) });
    if (!res.ok) setErr(res.error); else { setDirty(false); router.refresh(); }
  });
  const discard = () => { setRows(init.map(r => ({ ...r, _k: `k${++seq}` }))); setOff(offDays); setWeekly(weeklyOff); setDirty(false); };
  const date = (i: number, k: string, on: boolean) => on ? <DateInput value={shown[i][k]?.slice(0, 10) ?? ''} onChange={v => set(i, k, v)} aria-label={k} style={{ minWidth: 168 }} /> : <div className="ro-cell">{toDmy(shown[i][k])}</div>;

  return (
    <>
      <div className="sheet">
        <header style={{ flexWrap: 'wrap', gap: 10 }}>
          <h3>Gantt</h3>
          {whole && <span className={`st ${whole.behind > 0 ? 'rejected' : whole.behind < 0 ? 'approved' : 'draft'}`} title={`Forecast finish ${toDmy(whole.forecast)} against ${toDmy(whole.target)}`}>
            Project: {aheadBehind(whole.behind)} · finish {toDmy(whole.forecast)}</span>}
          <div className="grow" />
          {A && <span className="row small" style={{ gap: 6 }} role="group" aria-label="Weekly days off">Weekly off:
            {WEEK.map((w, i) => <label key={w} className="chip"><input type="checkbox" checked={weekly.includes(i)} onChange={e => { touch(); setWeekly(x => e.target.checked ? [...x, i] : x.filter(y => y !== i)); }} />{w}</label>)}
          </span>}
        </header>
        <div className="pad" style={{ paddingTop: 0, paddingBottom: 0 }}>
          <GanttLegend />
          {A && <p className="help" style={{ marginBottom: 8 }}>Press and drag along an item’s row to mark the days worked; start on a marked day to clear. Hover a date and click × to make it a day off (holiday) for this project.</p>}
        </div>
        <Gantt rows={shown.map(r => ({ ...r, unit_sym: units.find(u => u.id === r.unit)?.sym ?? r.unit_sym }))} start={start} cal={c} status={status} crit={crit}
          paintable={A} offEditable={A}
          onPaint={(i, days) => set(i, 'work', toSegs(days as string[]))}
          onToggleOff={d => { touch(); setOff(o => (o.includes(d) ? o.filter(x => x !== d) : [...o, d].sort())); }} />
      </div>

      <div className="sheet">
        <header><h3>Work items</h3>{!P && A && <span className="mute small">The plan is with the client. Only worked days and days off can change.</span>}</header>
        {err && <div className="error-box" style={{ margin: 12 }}>{err}</div>}
        <div className="scroll">
          <table className="grid-table">
            <thead><tr><th>#</th><th>Description</th><th className="n">Qty</th><th>Unit</th><th>Planned start</th><th>Planned end</th><th className="n" title="Working days from start to end, days off left out">Working days</th><th>Status</th>{P && <th />}</tr></thead>
            <tbody>
              {shown.map((r, i) => {
                const s = status[i], ps = r.planned_start?.slice(0, 10), pe = r.planned_end?.slice(0, 10);
                return (
                  <tr key={r._k}>
                    <td className="rownum">{i + 1}</td>
                    <td style={{ minWidth: 240 }}>{P ? <textarea rows={2} value={r.description ?? ''} onChange={e => set(i, 'description', e.target.value)} aria-label="Description" /> : <div className="ro-cell">{r.description}</div>}</td>
                    <td>{P ? <input inputMode="decimal" style={{ width: 80, textAlign: 'right' }} value={r.qty ?? ''} onChange={e => set(i, 'qty', e.target.value)} aria-label="Qty" /> : <div className="ro-cell n">{r.qty}</div>}</td>
                    <td>{P ? <select value={r.unit ?? ''} onChange={e => set(i, 'unit', e.target.value ? Number(e.target.value) : null)} aria-label="Unit"><option value="">—</option>{units.map(u => <option key={u.id} value={u.id}>{u.sym}</option>)}</select> : <div className="ro-cell">{r.unit_sym}</div>}</td>
                    <td>{date(i, 'planned_start', P)}</td><td>{date(i, 'planned_end', P)}</td>
                    <td className="ro-cell n">{ps && pe ? (pe < ps ? <span className="err">End is before start</span> : workDays(c, ps, pe)) : ''}</td>
                    <td className="ro-cell small" style={{ whiteSpace: 'nowrap' }}>{s ? `${s.done ? 'Done · ' : s.worked ? `${s.worked}/${s.planned} days · ` : ''}${aheadBehind(s.behind)}` : ''}{crit.has(i) && <div className="help">sets the finish date</div>}</td>
                    {P && <td><button className="icon" data-act="delRow" onClick={() => { touch(); setRows(rs => rs.filter((_, j) => j !== i)); }} aria-label="Remove row">✕</button></td>}
                  </tr>
                );
              })}
              {!rows.length && <tr><td colSpan={9} className="empty">No work items yet.</td></tr>}
            </tbody>
          </table>
        </div>
        {P && <footer><button className="btn sm" onClick={() => { touch(); const last = shown.at(-1); const d = last?.planned_end?.slice(0, 10) ?? start ?? today(); setRows(rs => [...rs, { _k: `k${++seq}`, description: '', planned_start: d, planned_end: d }]); }}>+ Add work item</button>
          <span className="help">Give each item its planned start and end. Items can overlap, and days off are left out of the working days.</span></footer>}
      </div>
      <div className="savebar" hidden={!dirty}>
        <span>Unsaved changes</span>
        <button className="btn ghost" onClick={discard} disabled={busy}>Discard</button>
        <button className="btn pri" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
      {signable && <SignBox id={id} pdfHref={pdfHref} dirty={dirty} />}
    </>
  );
}

/** Print the PDF, have the client sign it, then upload the signed scan or photo (image or PDF). */
function SignBox({ id, pdfHref, dirty }: { id: number; pdfHref: string; dirty: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState('');
  const [busy, start] = useTransition();
  const submit = (fd: FormData) => start(async () => {
    setErr('');
    const res = await signTimelineAction(id, fd);
    if (!res.ok) setErr(res.error); else router.refresh();
  });
  return (
    <div className="sheet pad">
      <h3 style={{ marginBottom: 10 }}>Client signature</h3>
      <ol className="steps">
        <li><a className="btn sm" href={pdfHref}>Download the timeline PDF</a> and print it{dirty && <b className="err"> (save your changes first)</b>}.</li>
        <li>The client signs the printed copy.</li>
        <li>Scan or photograph the signed copy and upload it here. Its planned dates then become the baseline; later changes need a revision signed again.</li>
      </ol>
      <form action={submit} className="grid3" style={{ alignItems: 'end', marginTop: 12 }}>
        <label>Client’s name<input name="name" required /></label>
        <label>Signed on<DateInput name="on" defaultValue={today()} required /></label>
        <label>Signed copy (photo or PDF)<input name="file" type="file" accept="image/*,application/pdf" required /></label>
        {err && <div className="error-box" role="alert" style={{ gridColumn: '1 / -1' }}>{err}</div>}
        <div style={{ gridColumn: '1 / -1' }}><button className="btn pri" disabled={busy}>{busy ? 'Uploading…' : 'Record the signed copy'}</button></div>
      </form>
    </div>
  );
}
