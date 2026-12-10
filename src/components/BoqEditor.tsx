'use client';
// The project BOQ editor, as in HIVE Quant: packages, lines from rate analyses or custom items,
// live totals, analysis breakdowns, the package summary, AIT/VAT, print-and-lock, and exports.
import { useRouter } from 'next/navigation';
import { Fragment, useMemo, useState, useTransition } from 'react';
import { boqCalc, lineBreakdown, type AnalysisSnap, type Line } from '@/lib/boq';
import { ctxFromJson } from '@/lib/boq-ctx';
import type { CtxJson } from '@/lib/boq-server';
import { fmtDate, fmtTime, money, qty, round2, takaWords, today, tk } from '@/lib/util';
import { saveBoq, lockBoq, unlockBoq, repriceBoq, type BoqSave } from '@/app/(app)/boq/actions';

type L = Line & { _k: string; id?: number };
type Sec = { id: number; package: number; remarks: string | null };
let seq = 0, tmp = -1;
const k = () => `n${++seq}`;

export default function BoqEditor(p: {
  boq: Record<string, any>; sections: Sec[]; lines: Line[]; ctx: CtxJson; snaps: AnalysisSnap[];
  canEdit: boolean; canUnlock: boolean; actionsSlot?: React.ReactNode; history: { at: string; summary: string; who: string }[];
}) {
  const router = useRouter();
  const ctx = useMemo(() => ctxFromJson(p.ctx), [p.ctx]);
  const locked = p.boq.status !== 'Draft';
  const ed = p.canEdit && !locked;
  const [header, setHeader] = useState({ name: p.boq.name ?? '', client_name: p.boq.client_name ?? '', site: p.boq.site ?? '', date: p.boq.date, vat_pct: p.boq.vat_pct ?? '', show_empty: !!p.boq.show_empty });
  const [sections, setSections] = useState<Sec[]>(p.sections);
  const [lines, setLines] = useState<L[]>(() => p.lines.map(l => ({ ...l, _k: k() })));
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<'boq' | 'summary' | 'history'>('boq');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [err, setErr] = useState('');
  const [busy, start] = useTransition();
  const [showTax, setShowTax] = useState(() => p.lines.some(l => Number(l.ait_pct) > 0 || Number(l.vat_pct) > 0));

  const b = { price_date: p.boq.price_date, vat_pct: header.vat_pct, status: p.boq.status };
  const calc = useMemo(() => boqCalc(ctx, b, sections, lines), [ctx, sections, lines, header.vat_pct]); // eslint-disable-line react-hooks/exhaustive-deps
  const snapBy = useMemo(() => new Map(p.snaps.map(s => [s.id, s])), [p.snaps]);
  // What the bill would be at today's prices with the live analyses.
  const now = useMemo(() => {
    if (locked) return null;
    const ls = lines.map(l => (l.analysis && snapBy.get(l.analysis) ? { ...l, snap: snapBy.get(l.analysis)!, frozen: null } : l));
    return boqCalc(ctx, { ...b, price_date: today() }, sections, ls).grand;
  }, [ctx, lines, sections, snapBy, locked, header.vat_pct]); // eslint-disable-line react-hooks/exhaustive-deps
  const sym = (u: number | null | undefined) => (u ? ctx.units.get(u)?.sym ?? '' : '');
  const touch = () => setDirty(true);
  const lineVatUsed = lines.some(l => Number(l.vat_pct) > 0);

  const upd = (key: string, patch: Partial<L>) => { touch(); setLines(ls => ls.map(l => (l._k === key ? { ...l, ...patch } : l))); };
  const addLine = (secId: number, choice: string) => {
    if (!choice) return;
    touch();
    if (choice === 'custom') { setLines(ls => [...ls, { _k: k(), section_id: secId, analysis: null, code: '', description: '', unit: null, qty: 0, rate: 0, ait_pct: null, vat_pct: null, snap: null, frozen: null }]); return; }
    const a = snapBy.get(Number(choice))!;
    setLines(ls => [...ls, { _k: k(), section_id: secId, analysis: a.id, code: a.code, description: null, unit: a.unit, qty: 0, rate: null, ait_pct: a.ait_pct || null, vat_pct: Number(header.vat_pct) > 0 ? null : a.vat_pct || null, snap: a, frozen: null }]);
    if (a.ait_pct || a.vat_pct) setShowTax(true);
  };
  const moveSec = (i: number, d: number) => { touch(); setSections(s => { const n = [...s]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); return n; }); };
  const delSec = (id: number) => {
    if (lines.some(l => l.section_id === id) && !confirm('Remove this package and all its items?')) return;
    touch(); setSections(s => s.filter(x => x.id !== id)); setLines(ls => ls.filter(l => l.section_id !== id));
  };

  async function save() {
    setErr('');
    const data: BoqSave = {
      header: { ...header, client_name: header.client_name || null, site: header.site || null },
      sections,
      lines: lines.map(l => ({ id: l.id, section_id: l.section_id, analysis: l.analysis, code: l.code, description: l.analysis ? null : l.description, unit: l.unit, qty: l.qty, rate: l.analysis ? null : l.rate, ait_pct: l.ait_pct, vat_pct: l.vat_pct, snap: null })),
    };
    const r = await saveBoq(p.boq.id, data);
    if (!r.ok) { setErr(r.error); return false; }
    setDirty(false); router.refresh();
    return true;
  }
  const discard = () => { setHeader({ name: p.boq.name ?? '', client_name: p.boq.client_name ?? '', site: p.boq.site ?? '', date: p.boq.date, vat_pct: p.boq.vat_pct ?? '', show_empty: !!p.boq.show_empty }); setSections(p.sections); setLines(p.lines.map(l => ({ ...l, _k: k() }))); setDirty(false); setErr(''); };
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => start(async () => {
    setErr('');
    if (dirty && !(await save())) return;
    const r = await fn();
    if (!r.ok) setErr((r as any).error); else { after?.(); router.refresh(); }
  });
  const files = (w: string) => window.open(`/api/boq/${p.boq.id}/${w}`, '_blank');

  const used = new Set(sections.map(s => s.package));
  const free = [...ctx.packages].filter(([id]) => !used.has(id));
  const items = calc.sections.reduce((a, s) => a + s.lines.length, 0);
  const frozenDraft = !locked && lines.some(l => l.frozen);
  const showTaxCols = showTax || calc.show.ait || calc.show.lineVat;
  const cols = 8 + (showTaxCols ? 3 : 0);

  return (
    <>
      <section className="head">
        <div>
          <div className="eyebrow">{p.boq.no}</div>
          {ed ? <input aria-label="Project name" value={header.name} onChange={e => { touch(); setHeader(h => ({ ...h, name: e.target.value })); }} style={{ fontSize: 24, fontWeight: 600, minWidth: 'min(560px, 80vw)' }} /> : <h1>{p.boq.name}</h1>}
          <div className="meta">
            <span>{p.boq.client_name}</span>{p.boq.site && <span>{p.boq.site}</span>}<span>Dated {fmtDate(p.boq.date)}</span><span>Rates as of {fmtDate(p.boq.price_date)}</span>
            <span className={`tag ${locked ? 'locked' : 'draft'}`}>{locked ? 'Locked' : 'Draft'}</span>
          </div>
        </div>
        <div className="row">
          {ed && <button className="btn" disabled={busy} onClick={() => confirm("Update every analysis line to today's prices and the live analyses?") && run(() => repriceBoq(p.boq.id))}>Update to today’s prices</button>}
          <button className="btn" onClick={() => files('boq.xlsx')}>Excel</button>
          {locked ? <>
            <button className="btn" onClick={() => files('boq.pdf')}>BOQ PDF</button>
            <button className="btn" onClick={() => files('summary.pdf')}>Summary PDF</button>
          </> : ed && <button className="btn pri" disabled={busy} onClick={() => confirm('Lock the BOQ? Rates freeze at today’s prices and it can’t be edited until management unlocks it.') && run(() => lockBoq(p.boq.id), () => { files('boq.pdf'); files('summary.pdf'); })}>Print and lock</button>}
          {locked && p.canUnlock && <button className="btn ghost" disabled={busy} onClick={() => { const r = prompt('Why does it need unlocking?'); if (r) run(() => unlockBoq(p.boq.id, r)); }}>Unlock</button>}
          {p.actionsSlot}
        </div>
      </section>
      {locked && <div className="banner">Locked on {fmtTime(p.boq.locked_at)}. Rates are frozen.{p.canUnlock ? ' You can unlock it if changes are required.' : ' Management can unlock it if changes are required.'}</div>}
      {frozenDraft && <div className="banner warn">Unlocked by management. Rates stay frozen from the last issue. Update to today’s prices only if the client has agreed to new rates.</div>}
      {err && <div className="error-box" role="alert">{err}</div>}

      <div className="cards">
        <div className="card"><span>Subtotal</span><b>{tk(calc.sub)}</b><small>{items} item{items === 1 ? '' : 's'} in {calc.sections.length} package{calc.sections.length === 1 ? '' : 's'}</small></div>
        <div className="card"><span>VAT</span><b>{tk(calc.show.lineVat ? calc.totals.lineVat : calc.vat)}</b><small>{calc.show.lineVat ? 'On the lines' : `At ${Number(header.vat_pct) || 0}% on the summary`}</small></div>
        {locked ? <div className="card"><span>Rates frozen</span><b>{fmtDate(p.boq.locked_at)}</b><small>Prices as of {fmtDate(p.boq.price_date)}</small></div>
          : <div className="card"><span>At today’s prices</span><b>{tk(now)}</b><small>{Math.abs(calc.grand ? ((now ?? 0) - calc.grand) / calc.grand * 100 : 0) < 0.05 ? 'Rates are current' : `${round2(((now ?? 0) - calc.grand) / calc.grand * 100)}% against ${fmtDate(p.boq.price_date)} rates`}</small></div>}
        <div className="card dark"><span>Grand total</span><b>{tk(calc.grand)}</b><small>Including VAT</small></div>
      </div>

      <div className="tabs" role="tablist">
        {([['boq', 'Bill of quantities'], ['summary', 'Package summary'], ['history', 'History']] as const).map(([key, label]) => (
          <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      {tab === 'boq' && <>
        {ed && <label className="check" style={{ marginBottom: 10, fontWeight: 400 }}><input type="checkbox" checked={showTaxCols} disabled={calc.show.ait || calc.show.lineVat} onChange={e => setShowTax(e.target.checked)} /> Show AIT and VAT columns on the lines</label>}
        {calc.sections.map((s, si) => {
          const raw = sections[si];
          const secLines = lines.filter(l => Number(l.section_id) === raw.id);
          return (
            <div className="sheet" key={raw.id}>
              <header>
                <div className="sec-head"><span className="sec-no">{s.no}</span><span className="sec-name">{s.name}</span></div>
                <div className="row"><span className="mute small">Package total</span><b style={{ fontWeight: 600 }}>৳ {money(s.total)}</b>
                  {ed && <>
                    <button className="icon" disabled={si === 0} onClick={() => moveSec(si, -1)} aria-label="Move package up">↑</button>
                    <button className="icon" disabled={si === sections.length - 1} onClick={() => moveSec(si, 1)} aria-label="Move package down">↓</button>
                    <button className="icon" data-act="delSection" onClick={() => delSec(raw.id)} aria-label="Remove package">✕</button>
                  </>}
                </div>
              </header>
              <div className="scroll">
                <table className="boq">
                  <thead><tr>
                    <th className="c" style={{ width: 64 }}>SL no</th><th style={{ width: 96 }}>Code</th><th>Description</th><th className="c" style={{ width: 90 }}>Unit</th>
                    <th className="n" style={{ width: 120 }}>Qty</th><th className="n" style={{ width: 120 }}>Rate</th>
                    {showTaxCols && <><th className="n" style={{ width: 96 }}>AIT %</th><th className="n" style={{ width: 96 }}>VAT %</th><th className="n" style={{ width: 110 }}>Unit total</th></>}
                    <th className="n" style={{ width: 140 }}>Amount</th><th style={{ width: 48 }} />
                  </tr></thead>
                  <tbody>
                    {s.lines.map((l, li) => {
                      const rl = secLines[li], isA = !!rl.snap, isOpen = open[rl._k];
                      const brk = isA && isOpen ? lineBreakdown(ctx, b, rl) : null;
                      return (
                        <Fragment key={rl._k}>
                          <tr>
                            <td className="c mute small" style={{ paddingTop: 14 }}>{l.sl}</td>
                            <td style={{ paddingTop: 12 }}>{isA
                              ? <button className="btn ghost sm code" onClick={() => setOpen(o => ({ ...o, [rl._k]: !o[rl._k] }))} aria-expanded={!!isOpen} title="Show analysis" style={{ padding: '4px 8px' }}>{l.code} {isOpen ? '▾' : '▸'}</button>
                              : ed ? <input className="inline" style={{ width: 72 }} value={rl.code ?? ''} onChange={e => upd(rl._k, { code: e.target.value })} aria-label="Code" placeholder="Code" /> : (l.code || '—')}</td>
                            <td style={{ minWidth: 320 }}>{ed && !isA
                              ? <textarea className="desc" rows={Math.min(10, Math.max(3, Math.ceil(String(rl.description ?? '').length / 85)))} value={rl.description ?? ''} onChange={e => upd(rl._k, { description: e.target.value })} aria-label="Description" placeholder="Describe the work for this item" />
                              : <div className="desc-ro open">{l.desc}</div>}</td>
                            <td className="c">{ed && !isA
                              ? <select className="inline" value={rl.unit ?? ''} onChange={e => upd(rl._k, { unit: e.target.value ? Number(e.target.value) : null })} aria-label="Unit"><option value="">—</option>{p.ctx.units.map(u => <option key={u.id} value={u.id}>{u.sym}</option>)}</select>
                              : sym(l.unit ?? l.snap?.unit)}</td>
                            <td className="n">{ed ? <input className="inline num" inputMode="decimal" value={rl.qty ?? ''} onChange={e => upd(rl._k, { qty: e.target.value })} aria-label="Quantity" /> : qty(l.qty)}</td>
                            <td className="n">{ed && !isA ? <input className="inline num" inputMode="decimal" value={rl.rate ?? ''} onChange={e => upd(rl._k, { rate: e.target.value })} aria-label="Rate" /> : money(l.rate)}</td>
                            {showTaxCols && <>
                              <td className="n">{ed ? <input className="inline num" style={{ width: 80 }} inputMode="decimal" value={rl.ait_pct ?? ''} onChange={e => upd(rl._k, { ait_pct: e.target.value })} aria-label="AIT percent" /> : `${qty(l.ait_pct)}%`}<div className="help">{money(l.ait)}</div></td>
                              <td className="n">{ed ? <input className="inline num" style={{ width: 80 }} inputMode="decimal" value={rl.vat_pct ?? ''} disabled={Number(header.vat_pct) > 0} title={Number(header.vat_pct) > 0 ? 'VAT is set on the package summary' : undefined} onChange={e => upd(rl._k, { vat_pct: e.target.value })} aria-label="VAT percent" /> : `${qty(l.vat_pct)}%`}<div className="help">{money(l.vat)}</div></td>
                              <td className="n">{money(l.unitTotal)}</td>
                            </>}
                            <td className="n"><b style={{ fontWeight: 600 }}>{money(l.amount)}</b></td>
                            <td className="acts">{ed && <button className="icon" data-act="delLine" onClick={() => { touch(); setLines(ls => ls.filter(x => x._k !== rl._k)); }} aria-label="Remove item">✕</button>}</td>
                          </tr>
                          {brk && (
                            <tr className="brk"><td colSpan={cols}><div className="brk-in">
                              <div className="row between" style={{ marginBottom: 6 }}><b style={{ fontWeight: 600 }}>{rl.snap!.title} · taking {qty(rl.snap!.basis)} {sym(rl.snap!.unit)}</b><span className="mute small">{rl.frozen ? 'Frozen at print' : `Prices as of ${fmtDate(p.boq.price_date)}`}</span></div>
                              <table><thead><tr><th>Material</th><th className="n">Qty</th><th>Unit</th><th className="n">Price</th><th className="n">Total</th></tr></thead>
                                <tbody>{brk.mrows.map((r, i) => <tr key={i}><td>{r.code ? `${r.code} · ` : ''}{r.name}</td><td className="n">{qty(r.qty)}</td><td>{sym(r.unit)}</td><td className="n">{money(r.price)}</td><td className="n">{money(r.total)}</td></tr>)}</tbody></table>
                              <table style={{ marginTop: 8 }}><thead><tr><th>Labour and other charges</th><th className="n">Qty</th><th>Unit</th><th className="n">Price</th><th className="n">Total</th></tr></thead>
                                <tbody>{brk.lrows.map((r, i) => <tr key={i}><td>{r.name}</td><td className="n">{qty(r.qty)}</td><td>{sym(r.unit)}</td><td className="n">{money(r.price)}</td><td className="n">{money(r.total)}</td></tr>)}
                                  <tr><td colSpan={4} className="n"><b style={{ fontWeight: 600 }}>Sub total</b></td><td className="n"><b style={{ fontWeight: 600 }}>{money(brk.sub)}</b></td></tr>
                                  <tr><td colSpan={4} className="n">Rate = {money(brk.sub)} ÷ {qty(rl.snap!.basis)}</td><td className="n"><b style={{ fontWeight: 600 }}>{money(brk.rate)} / {sym(rl.snap!.unit)}</b></td></tr></tbody></table>
                            </div></td></tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {!s.lines.length && <tr><td colSpan={cols} className="empty">{ed ? 'Add the first item below. Pick an analysis code to pull in its rate.' : 'No items.'}</td></tr>}
                  </tbody>
                </table>
              </div>
              {ed && (
                <form className="addline" onSubmit={e => { e.preventDefault(); const f = e.currentTarget; addLine(raw.id, (f.elements.namedItem('a') as HTMLSelectElement).value); f.reset(); }}>
                  <label>Add item<select name="a" required defaultValue=""><option value="" disabled>Choose an item</option>
                    {p.snaps.map(a => <option key={a.id} value={a.id}>{a.code} · {a.title}</option>)}<option value="custom">Custom item · own rate, this project only</option></select></label>
                  <button className="btn">+ Add item</button>
                </form>
              )}
            </div>
          );
        })}
        {!sections.length && <div className="sheet"><div className="empty">{ed ? 'Add a package, such as Civil and interior works, to start the BOQ.' : 'This BOQ has no packages.'}</div></div>}
        {ed && !!free.length && (
          <form className="sheet pad row" style={{ alignItems: 'end' }} onSubmit={e => { e.preventDefault(); const v = Number((e.currentTarget.elements.namedItem('k') as HTMLSelectElement).value); if (v) { touch(); setSections(s => [...s, { id: tmp--, package: v, remarks: null }]); e.currentTarget.reset(); } }}>
            <label style={{ flex: '1 1 280px' }}>Add package<select name="k" required defaultValue=""><option value="" disabled>Choose a package</option>{free.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
            <button className="btn">+ Add package</button>
          </form>
        )}
        <div className="sheet"><div className="totals"><div><span>Total amount {calc.show.lineVat ? 'including line VAT' : 'before VAT'}</span><span>৳ {money(calc.sub)}</span></div></div></div>
      </>}

      {tab === 'summary' && (
        <div className="sheet">
          <header>
            <div><div className="eyebrow">Project: {header.name}</div><h3 style={{ marginTop: 4 }}>Summary for general contracting package</h3></div>
            {ed && <label className="check" style={{ fontWeight: 400 }}><input type="checkbox" checked={header.show_empty} onChange={e => { touch(); setHeader(h => ({ ...h, show_empty: e.target.checked })); }} />List packages with no items</label>}
          </header>
          <div className="scroll"><table>
            <thead><tr><th className="c" style={{ width: 70 }}>Item</th><th>Description</th><th className="n" style={{ width: 200 }}>Total amount (BDT)</th><th style={{ width: '34%' }}>Remarks</th></tr></thead>
            <tbody>
              {calc.sections.map((s, i) => (
                <tr key={sections[i].id}><td className="c">{i + 1}</td><td className="sec-name">{s.name}</td><td className="n"><b style={{ fontWeight: 600 }}>{money(s.total)}</b></td>
                  <td>{ed ? <input className="inline" value={sections[i].remarks ?? ''} placeholder="Remarks" aria-label={`Remarks for ${s.name}`} onChange={e => { touch(); const v = e.target.value; setSections(ss => ss.map((x, j) => (j === i ? { ...x, remarks: v } : x))); }} /> : sections[i].remarks}</td></tr>
              ))}
              {header.show_empty && free.map(([id, n], j) => <tr key={id}><td className="c mute">{calc.sections.length + j + 1}</td><td className="mute">{n}</td><td className="n mute">—</td><td /></tr>)}
              {!calc.sections.length && <tr><td colSpan={4} className="empty">Add packages in the bill of quantities first.</td></tr>}
            </tbody>
          </table></div>
          <div className="totals">
            <div><span>Sub total amount in BDT{calc.show.lineVat ? ' (VAT on the lines)' : ''}</span><span>{money(calc.sub)}</span></div>
            {!lineVatUsed && <div><span className="row" style={{ gap: 8 }}>VAT @ {ed ? <><input className="inline num" style={{ width: 84 }} inputMode="decimal" value={header.vat_pct ?? ''} onChange={e => { touch(); setHeader(h => ({ ...h, vat_pct: e.target.value })); }} aria-label="VAT percent" /> %</> : `${Number(header.vat_pct) || 0}%`}</span><span>{money(calc.vat)}</span></div>}
            <div><span>Grand total amount in BDT</span><span>{money(calc.grand)}</span></div>
          </div>
          {lineVatUsed && ed && <p className="note pad">VAT is on the lines, so the summary has no VAT of its own.</p>}
          <div className="words"><span className="mute">In words: </span>{takaWords(calc.grand)}</div>
        </div>
      )}

      {tab === 'history' && (
        <div className="sheet scroll"><table>
          <thead><tr><th>When</th><th>What happened</th><th>By</th></tr></thead>
          <tbody>{p.history.map((h, i) => <tr key={i}><td style={{ whiteSpace: 'nowrap' }}>{fmtTime(h.at)}</td><td>{h.summary}</td><td>{h.who}</td></tr>)}</tbody>
        </table></div>
      )}

      <div className="savebar" hidden={!dirty}>
        <span>Unsaved changes</span>
        <button className="btn ghost" onClick={discard} disabled={busy}>Discard</button>
        <button className="btn pri" onClick={() => start(async () => { await save(); })} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </>
  );
}
