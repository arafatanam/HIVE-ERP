// Loads what the BOQ maths needs from the database.
import type { Q, Row } from '@/db';
import { boqCalc, freezeLines, type Ctx, type Line, type Section, type AnalysisSnap } from './boq';

export async function loadCtx(q: Q): Promise<Ctx> {
  const units = await q.query(`SELECT id, sym, type, factor FROM unit`);
  const items = await q.query(`SELECT id, no, name, unit FROM item`);
  const prices = await q.query(`SELECT parent_id, price, effective_date FROM item_price`);
  const pk = await q.query(`SELECT id, name FROM package`);
  const an = await q.query(`SELECT id, description FROM analysis`);
  const byItem = new Map<number, { price: number; effective_date: string }[]>();
  for (const p of prices) (byItem.get(p.parent_id) ?? byItem.set(p.parent_id, []).get(p.parent_id)!).push({ price: Number(p.price), effective_date: p.effective_date });
  return {
    units: new Map(units.map(u => [u.id, { id: u.id, sym: u.sym, type: u.type, factor: u.factor == null ? null : Number(u.factor) }])),
    items: new Map(items.map(i => [i.id, { id: i.id, no: i.no, name: i.name, unit: i.unit, prices: byItem.get(i.id) ?? [] }])),
    packages: new Map(pk.map(p => [p.id, p.name])),
    analyses: new Map(an.map(a => [a.id, { description: a.description ?? '' }])),
  };
}

/** A live analysis as a snapshot a BOQ line can keep. */
export async function analysisSnap(q: Q, id: number): Promise<AnalysisSnap | null> {
  const a = await q.one(`SELECT * FROM analysis WHERE id = $1`, [id]);
  if (!a) return null;
  const mats = await q.query(`SELECT item, qty, unit FROM analysis_material WHERE parent_id = $1 ORDER BY idx`, [id]);
  const lab = await q.query(`SELECT name, qty, unit, price FROM analysis_labor WHERE parent_id = $1 ORDER BY idx`, [id]);
  return {
    id: a.id, code: a.no, title: a.title, basis: Number(a.basis) || 1, unit: a.unit, description: a.description ?? '',
    ait_pct: Number(a.ait_pct) || 0, vat_pct: Number(a.vat_pct) || 0,
    materials: mats.map(m => ({ item: m.item, qty: Number(m.qty) || 0, unit: m.unit })),
    labor: lab.map(l => ({ name: l.name ?? '', qty: Number(l.qty) || 0, unit: l.unit, price: Number(l.price) || 0 })),
  };
}

export async function loadBoq(q: Q, id: number, ctx?: Ctx) {
  const boq = await q.one(`SELECT * FROM boq WHERE id = $1`, [id]);
  if (!boq) return null;
  const sections = (await q.query(`SELECT id, package, remarks FROM boq_section WHERE parent_id = $1 ORDER BY idx, id`, [id])) as Section[];
  const lines = (await q.query(`SELECT * FROM boq_line WHERE parent_id = $1 ORDER BY idx, id`, [id])) as unknown as Line[];
  const c = ctx ?? (await loadCtx(q));
  return { boq: boq as Row, sections, lines, ctx: c, calc: boqCalc(c, { price_date: boq.price_date, vat_pct: boq.vat_pct, status: boq.status }, sections, lines) };
}

export async function boqTotals(q: Q, id: number) {
  const b = await loadBoq(q, id);
  return b ? { sub: b.calc.sub, vat: b.calc.vat, grand: b.calc.grand } : { sub: 0, vat: 0, grand: 0 };
}

/** Freeze rates and descriptions on every line that is not frozen yet (print and lock). */
export async function freezeBoq(q: Q, id: number) {
  const b = await loadBoq(q, id);
  if (!b) return;
  const at = new Date().toISOString();
  const frozen = freezeLines(b.ctx, { price_date: b.boq.price_date, vat_pct: b.boq.vat_pct, status: b.boq.status }, b.lines, at);
  for (const l of frozen) if (l.frozen && l.id) await q.query(`UPDATE boq_line SET frozen = $1 WHERE id = $2 AND frozen IS NULL`, [JSON.stringify(l.frozen), l.id]);
  await storeBoqTotal(q, id);
}
export async function storeBoqTotal(q: Q, id: number) {
  const b = await loadBoq(q, id);
  if (b) await q.query(`UPDATE boq SET grand_total = $1 WHERE id = $2`, [b.calc.grand.toFixed(2), id]);
  return b;
}

/** Every analysis as a snapshot, for adding BOQ lines in the editor. */
export async function allSnaps(q: Q): Promise<AnalysisSnap[]> {
  const as = await q.query(`SELECT * FROM analysis WHERE status = 'Active' ORDER BY no`);
  const mats = await q.query(`SELECT parent_id, item, qty, unit FROM analysis_material ORDER BY parent_id, idx`);
  const lab = await q.query(`SELECT parent_id, name, qty, unit, price FROM analysis_labor ORDER BY parent_id, idx`);
  return as.map(a => ({
    id: a.id, code: a.no, title: a.title, basis: Number(a.basis) || 1, unit: a.unit, description: a.description ?? '',
    ait_pct: Number(a.ait_pct) || 0, vat_pct: Number(a.vat_pct) || 0,
    materials: mats.filter(m => m.parent_id === a.id).map(m => ({ item: m.item, qty: Number(m.qty) || 0, unit: m.unit })),
    labor: lab.filter(l => l.parent_id === a.id).map(l => ({ name: l.name ?? '', qty: Number(l.qty) || 0, unit: l.unit, price: Number(l.price) || 0 })),
  }));
}

/** The editor's context as plain arrays (Maps don't cross from server to browser). */
export const ctxToJson = (c: Ctx) => ({ units: [...c.units.values()], items: [...c.items.values()], packages: [...c.packages], analyses: [...c.analyses] });
export type CtxJson = ReturnType<typeof ctxToJson>;
