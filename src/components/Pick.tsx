'use client';
// A dropdown you can type into. Every typed word must appear somewhere in the option's text (its name, code or
// description), at the start, in the middle or at the end, so "screw 25" finds "Drywall screw, 25 mm".
import { useEffect, useId, useMemo, useRef, useState } from 'react';

export type PickOpt = { id: number | string; label: string; hint?: string | null };

const words = (s: string) => s.toLowerCase().split(/\s+/).filter(Boolean);
export const matches = (o: PickOpt, w: string[]) => { const h = `${o.label} ${o.hint ?? ''}`.toLowerCase(); return w.every(x => h.includes(x)); };

/** The part of a long description around the first typed word, when the word is not in the name. */
function snippet(o: PickOpt, w: string[]) {
  if (!o.hint || !w.length || w.every(x => o.label.toLowerCase().includes(x))) return null;
  const at = o.hint.toLowerCase().indexOf(w.find(x => !o.label.toLowerCase().includes(x)) ?? w[0]);
  const from = Math.max(0, at - 30);
  return `${from ? '…' : ''}${o.hint.slice(from, from + 100)}${from + 100 < o.hint.length ? '…' : ''}`;
}

export default function Pick({ options, value, onChange, placeholder = 'Type to search…', required, className, ...aria }: {
  options: PickOpt[]; value: number | string | null | undefined; onChange: (id: number | string | null, o: PickOpt | null) => void;
  placeholder?: string; required?: boolean; className?: string; 'aria-label'?: string;
}) {
  const [open, setOpen] = useState(false), [text, setText] = useState(''), [hi, setHi] = useState(0);
  const [at, setAt] = useState<{ left: number; top: number; width: number } | null>(null);
  const input = useRef<HTMLInputElement>(null), listId = useId();
  const sel = options.find(o => String(o.id) === String(value ?? ''));
  const w = words(text);
  const found = useMemo(() => (w.length ? options.filter(o => matches(o, w)) : options), [options, text]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = found.slice(0, 80);

  // The list floats over the page (fixed), so tables that scroll sideways don't cut it off; it follows the box on scroll.
  useEffect(() => {
    if (!open) return;
    const place = (e?: Event) => {
      if ((e?.target as Element)?.closest?.('.pick-list')) return;
      const r = input.current!.getBoundingClientRect();
      setAt({ left: Math.min(r.left, innerWidth - 350), top: r.bottom + 4, width: Math.max(r.width, 340) });
    };
    place();
    addEventListener('scroll', place, true); addEventListener('resize', place);
    return () => { removeEventListener('scroll', place, true); removeEventListener('resize', place); };
  }, [open]);

  const pick = (o: PickOpt | null) => { onChange(o ? o.id : null, o); setText(''); setOpen(false); };
  return (
    <>
      <input ref={input} role="combobox" aria-expanded={open} aria-controls={listId} aria-autocomplete="list" {...aria} className={className}
        required={required && !sel} autoComplete="off"
        value={open ? text : sel?.label ?? ''} placeholder={sel?.label ?? placeholder}
        onFocus={() => { setText(''); setHi(0); setOpen(true); }} onBlur={() => setOpen(false)}
        onChange={e => { setText(e.target.value); setHi(0); setOpen(true); }}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setHi(h => Math.min(h + 1, shown.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setHi(h => Math.max(h - 1, 0)); }
          else if (e.key === 'Enter' && open) { e.preventDefault(); if (shown[hi]) pick(shown[hi]); }
          else if (e.key === 'Escape') setOpen(false);
        }} />
      {open && at && (
        <ul id={listId} role="listbox" className="pick-list" style={at}>
          {!required && sel && !w.length && <li role="option" aria-selected={false} className="mute" onMouseDown={e => { e.preventDefault(); pick(null); }}>— Clear</li>}
          {shown.map((o, i) => (
            <li key={o.id} role="option" aria-selected={i === hi} className={i === hi ? 'on' : undefined}
              onMouseEnter={() => setHi(i)} onMouseDown={e => { e.preventDefault(); pick(o); }}>
              {o.label}{snippet(o, w) && <small>{snippet(o, w)}</small>}
            </li>
          ))}
          {!shown.length && <li className="mute">Nothing matches “{text}”.</li>}
          {found.length > shown.length && <li className="mute">{found.length - shown.length} more: type more words to narrow it down.</li>}
        </ul>
      )}
    </>
  );
}
