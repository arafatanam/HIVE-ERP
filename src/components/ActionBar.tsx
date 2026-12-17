'use client';
// Document actions (send for approval, sign, reject, custom steps), with a dialog when an action asks for input.
import DateInput from '@/components/DateInput';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { documentAction, deleteDocument } from '@/app/actions';
import type { ActionInfo } from '@/lib/docs';

export default function ActionBar({ dt, id, actions, canDelete, listHref, before }: { dt: string; id: number; actions: ActionInfo[]; canDelete?: boolean; listHref?: string; before?: () => Promise<boolean> }) {
  const router = useRouter();
  const [ask, setAsk] = useState<ActionInfo | null>(null);
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, start] = useTransition();

  const run = (a: ActionInfo, input?: string) => start(async () => {
    setErr('');
    if (before && !(await before())) return;
    const r = await documentAction(dt, id, a.key, input);
    if (!r.ok) { setErr(r.error); return; }
    setAsk(null); setText('');
    if (typeof r.data === 'string' && r.data) router.push(r.data); else router.refresh();
  });
  const click = (a: ActionInfo) => {
    if (a.input) { setAsk(a); setText(a.input.type === 'date' ? new Date().toISOString().slice(0, 10) : ''); return; }
    if (a.confirm && !window.confirm(a.confirm)) return;
    run(a);
  };
  const del = () => start(async () => {
    if (!window.confirm('Delete this document? This cannot be undone.')) return;
    const r = await deleteDocument(dt, id);
    if (!r.ok) setErr(r.error); else router.push(listHref ?? `/d/${dt}`);
  });

  return (
    <>
      {actions.map(a => (
        <button key={a.key} className={`btn sm${a.primary ? ' pri' : ''}${a.danger ? ' dan' : ''}`} disabled={busy} onClick={() => click(a)}>{a.label}</button>
      ))}
      {canDelete && <button className="btn sm ghost dan" disabled={busy} onClick={del}>Delete</button>}
      {err && !ask && <div className="error-box" role="alert" style={{ flexBasis: '100%', margin: 0 }}>{err}</div>}
      {ask && (
        <div className="ov" onClick={e => e.target === e.currentTarget && setAsk(null)}>
          <div className="dlg" role="dialog" aria-modal="true" aria-label={ask.label}>
            <h2>{ask.label}</h2>
            <form onSubmit={e => { e.preventDefault(); run(ask, text); }}>
              <label>{ask.input!.label}
                {ask.input!.options ? (
                  <select value={text} onChange={e => setText(e.target.value)} required={ask.input!.required} autoFocus>
                    <option value="">Choose…</option>{ask.input!.options.map(o => <option key={o}>{o}</option>)}
                  </select>
                ) : ask.input!.type === 'date' ? (
                  <DateInput value={text} onChange={v => setText(v ?? '')} required={ask.input!.required} />
                ) : ask.input!.type === 'number' ? (
                  <input type={ask.input!.type} value={text} onChange={e => setText(e.target.value)} required={ask.input!.required} autoFocus />
                ) : (
                  <textarea rows={3} value={text} onChange={e => setText(e.target.value)} required={ask.input!.required} autoFocus />
                )}
              </label>
              {err && <div className="error-box" role="alert">{err}</div>}
              <div className="row end">
                <button type="button" className="btn ghost" onClick={() => setAsk(null)}>Cancel</button>
                <button className={`btn ${ask.danger ? 'pri dan' : 'pri'}`} disabled={busy}>{busy ? 'Working…' : ask.label}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
