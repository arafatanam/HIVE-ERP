'use client';
// A date box that reads and types dd-mm-yyyy (browsers show <input type="date"> in their own locale),
// with a calendar button. It hands out and posts 'YYYY-MM-DD', like the native input did.
import { useRef, useState } from 'react';

export const toDmy = (iso?: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('-') : '');
export function fromDmy(s: string) {
  const m = s.trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return toDmy(new Date(iso + 'T00:00:00Z').toISOString().slice(0, 10)) === toDmy(iso) ? iso : null; // rejects 31-02
}

type P = {
  value?: string | null; defaultValue?: string | null; onChange?: (iso: string | null) => void;
  name?: string; required?: boolean; disabled?: boolean; id?: string; style?: React.CSSProperties; 'aria-label'?: string;
};
export default function DateInput({ value, defaultValue, onChange, name, required, disabled, id, style, ...rest }: P) {
  const [own, setOwn] = useState(defaultValue?.slice(0, 10) ?? '');
  const iso = value !== undefined ? (value ?? '').slice(0, 10) : own;
  const [text, setText] = useState<string | null>(null); // what is being typed, until it parses
  const pick = useRef<HTMLInputElement>(null);
  const commit = (v: string | null) => { if (value === undefined) setOwn(v ?? ''); onChange?.(v); };
  return (
    <span className="date-input" style={style}>
      <input id={id} aria-label={rest['aria-label']} placeholder="dd-mm-yyyy" inputMode="numeric" required={required} disabled={disabled}
        value={text ?? toDmy(iso)} pattern="\d{1,2}-\d{1,2}-\d{4}" title="dd-mm-yyyy"
        onChange={e => { const t = e.target.value; setText(t); if (!t) commit(null); else { const v = fromDmy(t); if (v) commit(v); } }}
        onBlur={() => setText(null)} />
      <button type="button" className="date-btn" aria-label="Open calendar" disabled={disabled} tabIndex={-1}
        onClick={() => { try { pick.current?.showPicker(); } catch { pick.current?.focus(); } }}>📅</button>
      <input ref={pick} type="date" tabIndex={-1} aria-hidden className="date-native" value={iso} disabled={disabled}
        onChange={e => { setText(null); commit(e.target.value || null); }} />
      {name && <input type="hidden" name={name} value={iso} />}
    </span>
  );
}
