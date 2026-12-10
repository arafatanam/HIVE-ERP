// BOQ maths, ported from HIVE Quant (js/store.js) with the AIT/VAT rules agreed on 9 Dec 2026:
//   AIT per unit = rate × AIT %;  VAT per unit = (rate + AIT) × VAT %.
//   VAT is set on the lines or once on the package summary, never both.
// Pure functions over plain data, so the editor in the browser and the server agree to the paisa.
import { round2 } from './util';

export interface Unit { id: number; sym: string; type: string; factor: number | null }
export interface Price { price: number; effective_date: string }
export interface Item { id: number; no: string; name: string; unit: number; prices: Price[] }
export interface AnalysisSnap {
  id: number; code: string; title: string; basis: number; unit: number; description: string;
  ait_pct?: number; vat_pct?: number;
  materials: { item: number; qty: number; unit: number }[];
  labor: { name: string; qty: number; unit: number; price: number }[];
}
export interface Cost {
  mrows: { item: number; code: string; name: string; qty: number; unit: number; price: number; total: number }[];
  lrows: { name: string; qty: number; unit: number; price: number; total: number }[];
  mat: number; lab: number; sub: number; rate: number;
}
export interface Line {
  id?: number; section_id: number; analysis: number | null; code: string | null; description: string | null;
  unit: number | null; qty: number | string | null; rate: number | string | null;
  ait_pct: number | string | null; vat_pct: number | string | null;
  snap: AnalysisSnap | null; frozen: { rate: number; cost: Cost | null; desc?: string; at: string } | null;
}
export interface Section { id: number; package: number; remarks: string | null }
export interface Boq { price_date: string; vat_pct: number | string | null; status: string }
export interface Ctx { units: Map<number, Unit>; items: Map<number, Item>; packages: Map<number, string>; analyses: Map<number, { description: string }> }

const n = (v: unknown) => (v === null || v === undefined || v === '' ? 0 : Number(v) || 0);

export function priceOn(c: Ctx, itemId: number, date: string) {
  const it = c.items.get(itemId);
  if (!it || !it.prices.length) return 0;
  const h = [...it.prices].sort((a, b) => (a.effective_date < b.effective_date ? -1 : a.effective_date > b.effective_date ? 1 : 0));
  let p = n(h[0].price);
  for (const e of h) if (e.effective_date <= date) p = n(e.price);
  return p;
}
/** Material price expressed in another unit of the same type (e.g. a per-ft price used per metre). */
export function priceIn(c: Ctx, itemId: number, unitId: number, date: string) {
  const it = c.items.get(itemId);
  if (!it) return 0;
  const p = priceOn(c, itemId, date);
  if (unitId === it.unit) return p;
  const a = c.units.get(it.unit), b = c.units.get(unitId);
  if (a && b && a.type === b.type && a.factor && b.factor) return p * (b.factor / a.factor);
  return p;
}
export const ratio = (c: Ctx, from: number, to: number) => {
  const a = c.units.get(from), b = c.units.get(to);
  return a && b && from !== to && a.factor && b.factor ? b.factor / a.factor : 1;
};

/** Rate = (materials + labour) ÷ taking quantity, exactly as HIVE's analysis sheet. */
export function analysisCost(c: Ctx, a: AnalysisSnap, date: string): Cost {
  const mrows = a.materials.map(l => {
    const price = priceIn(c, l.item, l.unit, date), it = c.items.get(l.item);
    return { item: l.item, code: it?.no ?? '', name: it?.name ?? 'Missing material', qty: n(l.qty), unit: l.unit, price, total: n(l.qty) * price };
  });
  const lrows = a.labor.map(l => ({ name: l.name, qty: n(l.qty), unit: l.unit, price: n(l.price), total: n(l.qty) * n(l.price) }));
  const mat = mrows.reduce((s, r) => s + r.total, 0), lab = lrows.reduce((s, r) => s + r.total, 0), sub = mat + lab;
  return { mrows, lrows, mat, lab, sub, rate: sub / (n(a.basis) || 1) };
}

export function lineRate(c: Ctx, b: Boq, l: Line) {
  if (l.frozen) return l.frozen.rate;
  if (l.snap) return analysisCost(c, l.snap, b.price_date).rate;
  return n(l.rate);
}
export function lineBreakdown(c: Ctx, b: Boq, l: Line): Cost | null {
  if (l.frozen?.cost) return l.frozen.cost;
  if (l.snap) return analysisCost(c, l.snap, b.price_date);
  return null;
}
/** The description is final in Analysis: lines show the analysis text, frozen at lock. Custom lines keep their own. */
export function lineDesc(c: Ctx, l: Line) {
  if (l.frozen?.desc !== undefined) return l.frozen.desc;
  if (l.analysis && c.analyses.has(l.analysis)) return c.analyses.get(l.analysis)!.description;
  return l.snap?.description ?? l.description ?? '';
}
export const slNo = (secNo: number, i: number) => `${secNo}.${String(i + 1).padStart(2, '0')}`;

export function boqCalc(c: Ctx, b: Boq, sections: Section[], lines: Line[]) {
  const secs = sections.map((s, si) => {
    const ls = lines.filter(l => Number(l.section_id) === s.id).map((l, i) => {
      const rate = round2(lineRate(c, b, l)), q = n(l.qty);
      const ait = round2(rate * n(l.ait_pct) / 100);
      const vat = round2((rate + ait) * n(l.vat_pct) / 100);
      const unitTotal = round2(rate + ait + vat);
      return {
        ...l, sl: slNo(si + 1, i), desc: lineDesc(c, l), rate, ait, vat, unitTotal,
        base: round2(rate * q), aitAmount: round2(ait * q), vatAmount: round2(vat * q), amount: round2(unitTotal * q),
      };
    });
    return { ...s, no: si + 1, name: c.packages.get(s.package) ?? 'Package', lines: ls, total: round2(ls.reduce((a, l) => a + l.amount, 0)) };
  });
  const all = secs.flatMap(s => s.lines);
  const sub = round2(secs.reduce((a, s) => a + s.total, 0));
  const lineVat = all.some(l => n(l.vat_pct) > 0), lineAit = all.some(l => n(l.ait_pct) > 0);
  // Line VAT wins: summary VAT is ignored if any line carries VAT (the editor refuses both).
  const summaryPct = lineVat ? 0 : n(b.vat_pct);
  const vat = round2(sub * summaryPct / 100);
  return {
    sections: secs, sub, vat, grand: round2(sub + vat), summaryPct,
    show: { ait: lineAit, lineVat, summaryVat: summaryPct > 0 },
    totals: { base: round2(all.reduce((a, l) => a + l.base, 0)), ait: round2(all.reduce((a, l) => a + l.aitAmount, 0)), lineVat: round2(all.reduce((a, l) => a + l.vatAmount, 0)) },
  };
}
export type BoqCalc = ReturnType<typeof boqCalc>;

/** Freeze every line's rate (and description) at print time, like HIVE Quant's "Print and lock". */
export function freezeLines(c: Ctx, b: Boq, lines: Line[], at: string) {
  return lines.map(l => {
    if (l.frozen) return l;
    const cost = l.snap ? analysisCost(c, l.snap, b.price_date) : null;
    return { ...l, frozen: { rate: round2(cost ? cost.rate : n(l.rate)), cost, desc: lineDesc(c, l), at } };
  });
}

/** Material quantities a BOQ needs: per item, line qty ÷ taking × material qty, in the item's own unit. */
export function materialNeeds(c: Ctx, lines: Line[]) {
  const need = new Map<number, number>();
  for (const l of lines) {
    const rows = l.frozen?.cost ? l.frozen.cost.mrows : l.snap?.materials ?? [];
    const basis = n(l.snap?.basis) || 1;
    for (const m of rows) {
      const it = c.items.get(m.item);
      // 10 ft of an item priced per metre is 10 × (0.3048 ÷ 1) metres.
      const inOwn = it ? n(m.qty) * ratio(c, it.unit, m.unit) : n(m.qty);
      need.set(m.item, (need.get(m.item) ?? 0) + (n(l.qty) / basis) * inOwn);
    }
  }
  return need;
}

/** Amount in words, re-exported for exports. */
export { takaWords } from './util';
