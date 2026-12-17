'use client';
// The generic document form: header fields, child grids, live totals, save, and the approval-edit remark.
import DateInput from '@/components/DateInput';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState, useTransition } from 'react';
import { compute } from '@/lib/calc';
import { fmtDate, fmtTime, money, qty, today } from '@/lib/util';
import type { FieldDef, ChildDef } from '@/doctypes/types';
import type { PublicMeta, ActionInfo } from '@/lib/docs';
import { saveDocument } from '@/app/actions';
import ActionBar from './ActionBar';

type Row = Record<string, any>;
type Options = Record<string, Row[]>;
const optKey = (f: FieldDef) => `${f.link}|${f.linkFilter ?? ''}|${Object.values(f.fetch ?? {}).join(',')}`;
const numeric = (f: FieldDef) => ['int', 'float', 'currency', 'percent'].includes(f.type);
const auto = (f: FieldDef) => !!(f.readOnly || f.calc || f.sum);

function text(f: FieldDef, v: any, opts: Options, labels: Record<string, string>) {
  if (v === null || v === undefined || v === '') return '';
  switch (f.type) {
    case 'currency': return money(v);
    case 'float': case 'int': return qty(v);
    case 'percent': return `${qty(v)}%`;
    case 'date': return fmtDate(v);
    case 'datetime': return fmtTime(v);
    case 'check': return v ? 'Yes' : 'No';
    case 'link': return labels[`${f.link}:${v}`] ?? opts[optKey(f)]?.find(o => o.id === Number(v))?.label ?? `#${v}`;
    default: return String(v);
  }
}

function Input({ f, v, set, opts, small }: { f: FieldDef; v: any; set: (v: any, opt?: Row) => void; opts: Options; small?: boolean }) {
  const common = { 'aria-label': small ? f.label : undefined, required: f.required };
  switch (f.type) {
    case 'check': return <input type="checkbox" checked={!!v && v !== 'false'} onChange={e => set(e.target.checked)} aria-label={f.label} />;
    case 'select': return (
      <select {...common} value={v ?? ''} onChange={e => set(e.target.value || null)}>
        <option value="">—</option>{f.options!.map(o => <option key={o}>{o}</option>)}
      </select>
    );
    case 'link': {
      const list = opts[optKey(f)] ?? [];
      return (
        <select {...common} value={v ?? ''} onChange={e => { const id = e.target.value ? Number(e.target.value) : null; set(id, list.find(o => o.id === id)); }}>
          <option value="">—</option>{list.map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      );
    }
    case 'text': return <textarea {...common} rows={small ? 2 : 3} value={v ?? ''} onChange={e => set(e.target.value)} />;
    case 'date': return <DateInput aria-label={common['aria-label']} required={common.required} value={v ? String(v).slice(0, 10) : ''} onChange={x => set(x)} />;
    case 'datetime': {
      const local = v ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
      return <input {...common} type="datetime-local" value={local} onChange={e => set(e.target.value ? new Date(e.target.value).toISOString() : null)} />;
    }
    default:
      if (numeric(f)) return <input {...common} inputMode="decimal" style={{ textAlign: 'right' }} value={v ?? ''} onChange={e => set(e.target.value)} />;
      return <input {...common} type={f.type === 'email' ? 'email' : f.type === 'phone' ? 'tel' : 'text'} value={v ?? ''} onChange={e => set(e.target.value)} />;
  }
}

function defaults(fields: FieldDef[], me: number) {
  const r: Row = {};
  for (const f of fields) if (f.default !== undefined) r[f.name] = f.default === 'today' ? today() : f.default === 'me' ? me : f.default;
  return r;
}

let seq = 0;
const tag = (r: Row) => ({ ...r, _k: r._k ?? `k${++seq}` });

export default function DocForm(p: {
  meta: PublicMeta; doc: Row | null; prefill?: Row; options: Options; labels: Record<string, string>;
  editable: boolean; approvalEdit: boolean; actions: ActionInfo[]; canDelete: boolean; me: number;
}) {
  const { meta, options, labels } = p;
  const router = useRouter();
  const isNew = !p.doc;
  const [doc, setDoc] = useState<Row>(() => {
    const base = p.doc ? { ...p.doc } : { ...defaults(meta.fields, p.me), ...(p.prefill ?? {}) };
    for (const c of meta.children) base[c.name] = ((base[c.name] ?? []) as Row[]).map(tag);
    return base;
  });
  const [dirty, setDirty] = useState(false);
  const [err, setErr] = useState('');
  const [remarks, setRemarks] = useState('');
  const [askRemarks, setAskRemarks] = useState(false);
  const [busy, start] = useTransition();
  const saved = useRef(p.doc);

  const live = useMemo(() => compute(meta as any, structuredClone(doc)), [doc, meta]);
  const ed = p.editable;

  const setField = (f: FieldDef, v: any, opt?: Row) => {
    setDirty(true);
    setDoc(d => {
      const n = { ...d, [f.name]: v };
      if (f.fetch && opt) for (const [mine, theirs] of Object.entries(f.fetch)) n[mine] = opt[theirs] ?? null;
      return n;
    });
  };
  const setCell = (c: ChildDef, i: number, f: FieldDef, v: any, opt?: Row) => {
    setDirty(true);
    setDoc(d => {
      const rows = [...d[c.name]];
      const r = { ...rows[i], [f.name]: v };
      if (f.fetch && opt) for (const [mine, theirs] of Object.entries(f.fetch)) r[mine] = opt[theirs] ?? null;
      rows[i] = r;
      return { ...d, [c.name]: rows };
    });
  };
  const addRow = (c: ChildDef) => { setDirty(true); setDoc(d => ({ ...d, [c.name]: [...d[c.name], tag(defaults(c.fields, p.me))] })); };
  const delRow = (c: ChildDef, i: number) => { setDirty(true); setDoc(d => ({ ...d, [c.name]: d[c.name].filter((_: Row, j: number) => j !== i) })); };

  async function save(rem?: string): Promise<boolean> {
    if (p.approvalEdit && !rem) { setAskRemarks(true); return false; }
    setErr('');
    const values: Row = {};
    for (const f of meta.fields) if (!f.hidden && f.type !== 'json') values[f.name] = doc[f.name];
    const children: Record<string, Row[]> = {};
    for (const c of meta.children) if (!c.readOnly) children[c.name] = doc[c.name].map(({ _k, ...r }: Row) => r);
    const r = await saveDocument(meta.key, p.doc?.id ?? null, values, children, rem);
    if (!r.ok) { setErr(r.error); return false; }
    setDirty(false); setAskRemarks(false); setRemarks('');
    if (isNew) router.push(meta.editor ? `${meta.editor}${r.data}` : `/d/${meta.key}/${r.data}`);
    else router.refresh();
    return true;
  }

  const sections: { title?: string; fields: FieldDef[] }[] = [];
  for (const f of meta.fields) {
    if (f.hidden || f.type === 'json') continue;
    if (f.section || !sections.length) sections.push({ title: f.section, fields: [] });
    sections[sections.length - 1].fields.push(f);
  }

  return (
    <>
      <div className="docbar">
        <div className="row">
          {(ed || isNew) && <button className="btn pri" disabled={busy || (!dirty && !isNew)} onClick={() => start(async () => { await save(); })}>{busy ? 'Saving…' : isNew ? 'Create' : 'Save'}</button>}
          {dirty && !isNew && <button className="btn ghost sm" onClick={() => { setDoc(() => { const b = { ...saved.current! }; for (const c of meta.children) b[c.name] = (b[c.name] as Row[]).map(tag); return b; }); setDirty(false); setErr(''); }}>Discard changes</button>}
          {!isNew && <a className="btn ghost sm" href={`/print/${meta.key}/${p.doc!.id}`} target="_blank">Print</a>}
          {!isNew && meta.module === 'accounts' && !['Draft', 'In approval', 'Rejected'].includes(p.doc!.status) && <a className="btn ghost sm" href={`/api/voucher/${meta.key}/${p.doc!.id}`} target="_blank" rel="noreferrer">Print voucher</a>}
          {!isNew && meta.key === 'client_invoice' && <a className="btn sm" href={`/api/invoice/${p.doc!.id}`}>Download {p.doc!.bill_type === 'Advance' ? 'advance invoice' : 'invoice'} (PDF)</a>}
        </div>
        {!isNew && (
          <div className="row">
            <ActionBar dt={meta.key} id={p.doc!.id} actions={p.actions} canDelete={p.canDelete}
              before={async () => (dirty ? (ed ? save() : (setErr('Save or discard your changes first.'), false)) : true)} />
          </div>
        )}
      </div>
      {p.approvalEdit && <div className="banner warn">You can change this while it waits on you. Saving restarts the approval chain from the first step, and you must say what you changed.</div>}
      {err && <div className="error-box" role="alert">{err}</div>}

      <div className="sheet">
        <div className="form-grid">
          {sections.map((s, si) => [
            s.title ? <h4 key={`h${si}`}>{s.title}</h4> : null,
            ...s.fields.map(f => {
              const v = (auto(f) ? live : doc)[f.name];
              const canType = ed && !auto(f);
              return (
                <label key={f.name} className={f.wide || f.type === 'text' ? 'wide' : ''}>
                  {f.type === 'check' && canType ? (
                    <span className="check"><Input f={f} v={v} set={(x, o) => setField(f, x, o)} opts={options} />{f.label}</span>
                  ) : (<>
                    {f.label}{f.required && canType && <span aria-hidden="true" style={{ color: 'var(--red)' }}> *</span>}
                    {canType ? <Input f={f} v={v} set={(x, o) => setField(f, x, o)} opts={options} />
                      : <div className="ro">{text(f, v, options, labels) || <span className="mute">—</span>}</div>}
                  </>)}
                  {f.help && canType && <span className="help">{f.help}</span>}
                </label>
              );
            }),
            ed && s.fields.some(f => f.name === 'lng') && s.fields.some(f => f.name === 'lat') ? <GpsButton key={`gps${si}`} set={(lat, lng) => { setDirty(true); setDoc(d => ({ ...d, lat, lng })); }} /> : null,
          ])}
        </div>
      </div>

      {meta.children.map(c => {
        const rows: Row[] = live[c.name] ?? [];
        const cols = c.fields.filter(f => !f.hidden && f.type !== 'json');
        const canEditRows = ed && !c.readOnly;
        const sums = cols.filter(f => f.type === 'currency').map(f => f.name);
        return (
          <div className="sheet" key={c.name} style={{ marginTop: 16 }}>
            <header><h3>{c.label}</h3><span className="mute">{rows.length} {rows.length === 1 ? 'row' : 'rows'}</span></header>
            <div style={{ overflowX: 'auto' }}>
              <table className="grid-table">
                <thead><tr><th className="c">#</th>{cols.map(f => <th key={f.name} className={numeric(f) ? 'n' : ''}>{f.label}</th>)}{canEditRows && <th />}</tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={doc[c.name][i]?._k ?? i}>
                      <td className="rownum">{i + 1}</td>
                      {cols.map(f => (canEditRows && !auto(f)
                        ? <td key={f.name} style={{ minWidth: f.type === 'link' ? 200 : f.type === 'text' ? 240 : numeric(f) ? 100 : 140 }}>
                            <Input small f={f} v={doc[c.name][i][f.name]} set={(x, o) => setCell(c, i, f, x, o)} opts={options} />
                          </td>
                        : <td key={f.name} className={`ro-cell${numeric(f) ? ' n' : ''}`} style={{ whiteSpace: f.type === 'text' ? 'pre-wrap' : undefined }}>{text(f, r[f.name], options, labels)}</td>))}
                      {canEditRows && <td><button className="icon" data-act="delRow" aria-label={`Remove row ${i + 1}`} onClick={() => delRow(c, i)}>✕</button></td>}
                    </tr>
                  ))}
                  {!rows.length && <tr><td colSpan={cols.length + 2} className="empty">No rows.</td></tr>}
                </tbody>
                {!!sums.length && rows.length > 1 && (
                  <tfoot><tr><td />{cols.map(f => <td key={f.name} className="n" style={{ fontWeight: 600 }}>{sums.includes(f.name) ? money(rows.reduce((a, r) => a + (Number(r[f.name]) || 0), 0)) : ''}</td>)}{canEditRows && <td />}</tr></tfoot>
                )}
              </table>
            </div>
            {canEditRows && <footer><button className="btn sm" onClick={() => addRow(c)}>+ Add row</button></footer>}
          </div>
        );
      })}

      {askRemarks && (
        <div className="ov">
          <div className="dlg" role="dialog" aria-modal="true" aria-label="What did you change?">
            <h2>What did you change?</h2>
            <p>The document goes back to the first step of the approval chain with your remark.</p>
            <form onSubmit={e => { e.preventDefault(); start(async () => { await save(remarks); }); }}>
              <textarea rows={3} value={remarks} onChange={e => setRemarks(e.target.value)} required autoFocus aria-label="Remarks" />
              {err && <div className="error-box">{err}</div>}
              <div className="row end">
                <button type="button" className="btn ghost" onClick={() => setAskRemarks(false)}>Cancel</button>
                <button className="btn pri" disabled={busy}>Save and restart approval</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

/** Fill latitude and longitude from where this phone or laptop is now (stand on site and press it), or from a pasted Google Maps link. */
function GpsButton({ set }: { set: (lat: string, lng: string) => void }) {
  const [msg, setMsg] = useState('');
  const here = () => {
    setMsg('Finding you…');
    navigator.geolocation?.getCurrentPosition(
      p => { set(p.coords.latitude.toFixed(6), p.coords.longitude.toFixed(6)); setMsg(`Set (accurate to about ${Math.round(p.coords.accuracy)} m). Save to keep it.`); },
      e => setMsg(e.code === 1 ? 'Allow location for this site in the browser.' : 'Could not get the location.'), { enableHighAccuracy: true, timeout: 20000 });
  };
  const paste = (t: string) => {
    const m = t.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/) ?? t.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
    if (m) { set(Number(m[1]).toFixed(6), Number(m[2]).toFixed(6)); setMsg('Set from the link. Save to keep it.'); } else if (t) setMsg('No coordinates found in that text.');
  };
  return (
    <div className="wide row" style={{ gap: 8, alignItems: 'center' }}>
      <button type="button" className="btn sm" onClick={here}>📍 Use my current location</button>
      <input placeholder="…or paste a Google Maps link or “23.78, 90.41”" onChange={e => paste(e.target.value)} style={{ maxWidth: 380 }} aria-label="Paste map coordinates" />
      {msg && <span className="help">{msg}</span>}
    </div>
  );
}
