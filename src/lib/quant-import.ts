// Brings HIVE Quant data into the ERP: units, categories, the price list, packages, analyses and project BOQs.
// Input is HIVE Quant's backup file (Management → Settings → Download backup).
import type { Q, Row } from '@/db';
import { setSetting, getSetting, COMPANY_DEFAULTS } from './core';
import { today } from './util';
import { freezeBoq, storeBoqTotal } from './boq-server';

export interface QuantData {
  settings?: Row; units?: Row[]; categories?: Row[]; materials?: Row[]; packages?: Row[]; analyses?: Row[]; projects?: Row[];
}

async function ins(q: Q, table: string, row: Row) {
  const k = Object.keys(row);
  const r = await q.one(`INSERT INTO "${table}" (${k.map(x => `"${x}"`).join(',')}) VALUES (${k.map((_, i) => `$${i + 1}`).join(',')}) RETURNING id`,
    k.map(x => (row[x] !== null && typeof row[x] === 'object' ? JSON.stringify(row[x]) : row[x])));
  return r!.id as number;
}

export async function importQuant(q: Q, d: QuantData, userId: number) {
  const report = { units: 0, categories: 0, items: 0, packages: 0, analyses: 0, boqs: 0, skipped: [] as string[] };
  const U = new Map<string, number>(), C = new Map<string, number>(), M = new Map<string, number>(), K = new Map<string, number>(), A = new Map<string, number>();

  // Units: bases first, then those defined against them.
  const units = [...(d.units ?? [])];
  for (let pass = 0; pass < 10 && units.length; pass++) {
    for (const u of [...units]) {
      if (u.ref && !U.has(u.ref)) continue;
      const have = await q.one(`SELECT id FROM unit WHERE sym = $1`, [u.sym]);
      U.set(u.id, have?.id ?? await ins(q, 'unit', { status: 'Active', sym: u.sym, name: u.name, type: u.type, factor: u.factor, ref: u.ref ? U.get(u.ref) : null, ref_qty: u.refQty ?? null, created_by: userId }));
      if (!have) report.units++;
      units.splice(units.indexOf(u), 1);
    }
  }
  for (const c of d.categories ?? []) {
    const have = await q.one(`SELECT id FROM material_category WHERE prefix = $1`, [c.prefix]);
    C.set(c.id, have?.id ?? await ins(q, 'material_category', { status: 'Active', name: c.name, prefix: c.prefix, next: c.next ?? 1, created_by: userId }));
    if (have) await q.query(`UPDATE material_category SET next = GREATEST(next, $1) WHERE id = $2`, [c.next ?? 1, have.id]); else report.categories++;
  }
  for (const m of d.materials ?? []) {
    const have = await q.one(`SELECT id FROM item WHERE no = $1`, [m.code]);
    if (have) { M.set(m.id, have.id); report.skipped.push(`Item ${m.code} already exists`); continue; }
    const hist = [...(m.history ?? [])].sort((a, b) => (a.date < b.date ? -1 : 1));
    const live = hist.filter(h => h.date <= today()), cur = live[live.length - 1] ?? hist[0];
    const id = await ins(q, 'item', { status: 'Active', no: m.code, name: m.name, category: C.get(m.catId), unit: U.get(m.unitId), item_type: 'Material', current_price: cur?.price ?? null, price_from: cur?.date ?? null, created_by: userId });
    for (const [i, h] of hist.entries()) await ins(q, 'item_price', { parent_id: id, idx: i, price: h.price, effective_date: h.date, note: h.by ? `Set by ${h.by} in HIVE Quant` : 'From HIVE Quant' });
    M.set(m.id, id); report.items++;
  }
  for (const [i, k] of (d.packages ?? []).entries()) {
    const have = await q.one(`SELECT id FROM package WHERE name = $1`, [k.name]);
    K.set(k.id, have?.id ?? await ins(q, 'package', { status: 'Active', name: k.name, sort: i + 1, created_by: userId }));
    if (!have) report.packages++;
  }
  const snapOf = (a: Row) => ({
    id: A.get(a.id) ?? null, code: a.code, title: a.title, basis: Number(a.basis) || 1, unit: U.get(a.unitId), description: a.desc ?? '', ait_pct: 0, vat_pct: 0,
    materials: (a.materials ?? []).map((l: Row) => ({ item: M.get(l.matId), qty: Number(l.qty) || 0, unit: U.get(l.unitId) })),
    labor: (a.labor ?? []).map((l: Row) => ({ name: l.name, qty: Number(l.qty) || 0, unit: U.get(l.unitId), price: Number(l.price) || 0 })),
  });
  for (const a of d.analyses ?? []) {
    const have = await q.one(`SELECT id FROM analysis WHERE no = $1`, [a.code]);
    if (have) { A.set(a.id, have.id); report.skipped.push(`Analysis ${a.code} already exists`); continue; }
    const id = await ins(q, 'analysis', { status: 'Active', no: a.code, code: a.code, title: a.title, basis: a.basis, unit: U.get(a.unitId), description: a.desc ?? '', ait_pct: 0, vat_pct: 0, created_by: userId });
    for (const [i, l] of (a.materials ?? []).entries()) await ins(q, 'analysis_material', { parent_id: id, idx: i, item: M.get(l.matId), qty: l.qty, unit: U.get(l.unitId) });
    for (const [i, l] of (a.labor ?? []).entries()) await ins(q, 'analysis_labor', { parent_id: id, idx: i, name: l.name, qty: l.qty, unit: U.get(l.unitId), price: l.price, total: (Number(l.qty) || 0) * (Number(l.price) || 0) });
    A.set(a.id, id); report.analyses++;
  }
  const costOf = (c: Row | null) => c && {
    ...c,
    mrows: (c.mrows ?? []).map((r: Row) => ({ item: M.get(r.matId), code: r.code, name: r.name, qty: r.qty, unit: U.get(r.unitId), price: r.price, total: r.total })),
    lrows: (c.lrows ?? []).map((r: Row) => ({ name: r.name, qty: r.qty, unit: U.get(r.unitId), price: r.price, total: r.total })),
  };
  for (const p of d.projects ?? []) {
    if (await q.one(`SELECT 1 FROM boq WHERE no = $1`, [p.no])) { report.skipped.push(`BOQ ${p.no} already exists`); continue; }
    const locked = p.status === 'locked';
    const id = await ins(q, 'boq', {
      no: p.no, status: locked ? 'Locked' : 'Draft', locked, name: p.name, client_name: p.client, site: p.site, date: p.date, price_date: p.priceDate ?? p.date,
      vat_pct: p.vat ?? 0, show_empty: !!p.showEmpty, locked_at: p.lockedAt ?? null, created_by: userId,
    });
    for (const [si, s] of (p.sections ?? []).entries()) {
      const sid = await ins(q, 'boq_section', { parent_id: id, idx: si, package: K.get(s.pkgId), remarks: s.remarks ?? null });
      for (const [li, l] of (s.lines ?? []).entries()) {
        await ins(q, 'boq_line', {
          parent_id: id, idx: li, section_id: sid, analysis: l.analysisId ? A.get(l.analysisId) ?? null : null, code: l.code ?? null,
          description: l.desc ?? null, unit: U.get(l.unitId) ?? null, qty: l.qty ?? 0, rate: l.rate ?? null, ait_pct: 0, vat_pct: 0,
          snap: l.snap ? snapOf(l.snap) : null,
          // An issued BOQ keeps the description it was printed with.
          frozen: l.frozen ? { rate: l.frozen.rate, cost: costOf(l.frozen.cost), desc: l.desc ?? '', at: l.frozen.at } : null,
        });
      }
    }
    // Sample data is marked locked without frozen rates: freeze them now. Drafts just get their total stored.
    if (locked) await freezeBoq(q, id); else await storeBoqTotal(q, id);
    const [pre, y, n] = String(p.no).split('-');
    if (pre && y && n) await q.query(`INSERT INTO counters (key, n) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET n = GREATEST(counters.n, EXCLUDED.n)`, [`${pre}-${y}`, Number(n) || 0]);
    report.boqs++;
  }
  if (d.settings) {
    const c = await getSetting(q, 'company', COMPANY_DEFAULTS);
    const s = d.settings;
    await setSetting(q, 'company', { ...c, company: s.company ?? c.company, email: s.email ?? c.email, phone: s.phone ?? c.phone, address: s.address ?? c.address, vat_pct: s.vat ?? c.vat_pct });
  }
  return report;
}

/** HIVE Quant's built-in sample data, shaped like a backup file. */
export function quantSample(SEED: Row, SEED_UNITS: Row[], SEED_PROJECTS: Row[]): QuantData {
  const an = new Map((SEED.analyses as Row[]).map(a => [a.code, a]));
  const projects = SEED_PROJECTS.map(sp => ({
    no: sp.no, name: sp.name, client: sp.client, site: sp.site, date: sp.date, priceDate: sp.date, vat: SEED.settings.vat,
    status: sp.lockedAt ? 'locked' : 'draft', lockedAt: sp.lockedAt ?? null,
    sections: sp.sections.map((s: Row) => ({
      pkgId: s.pkg, remarks: s.remarks ?? '',
      lines: s.lines.map((l: Row) => {
        if (!Array.isArray(l)) return { analysisId: null, snap: null, frozen: null, code: l.code, desc: l.desc, unitId: l.unitId, qty: l.qty, rate: l.rate };
        const a = an.get(l[0])!;
        return { analysisId: a.id, code: a.code, desc: a.desc, unitId: a.unitId, qty: l[1], snap: a, frozen: null };
      }),
    })),
  }));
  return { ...SEED, units: SEED_UNITS, projects };
}
