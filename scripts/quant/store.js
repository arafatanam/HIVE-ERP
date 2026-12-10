// HIVE Quant data layer: storage, units, pricing and calculations.
import { SEED, SEED_PROJECTS } from './seed.js';

export const KEY = 'hive-quant-data-v1';
const pad = n => String(n).padStart(2, '0');
export const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const nowISO = () => new Date().toISOString();
export const uid = (p = '') => p + Math.random().toString(36).slice(2, 10);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const clone = o => JSON.parse(JSON.stringify(o));
export const round2 = n => Math.round((+n || 0) * 100) / 100;
export const money = n => (+n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const qty = n => (+n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDate = s => { if (!s) return ''; const [y, m, d] = s.slice(0, 10).split('-'); return `${+d} ${MON[+m - 1]} ${y}`; };
export const fmtTime = s => { if (!s) return ''; const d = new Date(s); return `${fmtDate(s)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/* ---------- Units ----------
   Each convertible unit stores `factor` = how many base units one of it equals.
   `ref` + `refQty` record how the person defined it ("1 cm = 10 mm") for display.
   Package units (bag, sheet, roll…) have factor null and never convert. */
const U = (id, sym, name, type, factor, ref = null, refQty = null) => ({ id, sym, name, type, factor, ref, refQty });
export const SEED_UNITS = [
  U('u_m', 'm', 'Metre', 'Length', 1),
  U('u_cm', 'cm', 'Centimetre', 'Length', 0.01, 'u_m', 0.01),
  U('u_mm', 'mm', 'Millimetre', 'Length', 0.001, 'u_cm', 0.1),
  U('u_ft', 'ft', 'Foot', 'Length', 0.3048, 'u_m', 0.3048),
  U('u_in', 'in', 'Inch', 'Length', 0.0254, 'u_ft', 1 / 12),
  U('u_rft', 'rft', 'Running foot', 'Length', 0.3048, 'u_ft', 1),
  U('u_rmt', 'rmt', 'Running metre', 'Length', 1, 'u_m', 1),
  U('u_sqm', 'sqm', 'Square metre', 'Area', 1),
  U('u_sft', 'sft', 'Square foot', 'Area', 0.09290304, 'u_sqm', 0.09290304),
  U('u_sqin', 'sq in', 'Square inch', 'Area', 0.00064516, 'u_sft', 1 / 144),
  U('u_cum', 'cum', 'Cubic metre', 'Volume', 1),
  U('u_cft', 'cft', 'Cubic foot', 'Volume', 0.0283168466, 'u_cum', 0.0283168466),
  U('u_l', 'litre', 'Litre', 'Liquid', 1),
  U('u_ml', 'ml', 'Millilitre', 'Liquid', 0.001, 'u_l', 0.001),
  U('u_gal', 'gallon', 'Gallon (US)', 'Liquid', 3.78541, 'u_l', 3.78541),
  U('u_kg', 'kg', 'Kilogram', 'Weight', 1),
  U('u_g', 'g', 'Gram', 'Weight', 0.001, 'u_kg', 0.001),
  U('u_ton', 'ton', 'Metric ton', 'Weight', 1000, 'u_kg', 1000),
  U('u_nos', 'nos', 'Numbers', 'Count', 1),
  U('u_pcs', 'pcs', 'Pieces', 'Count', 1, 'u_nos', 1),
  U('u_pair', 'pair', 'Pair', 'Count', 2, 'u_nos', 2),
  U('u_doz', 'dozen', 'Dozen', 'Count', 12, 'u_nos', 12),
  U('u_bag', 'bag', 'Bag', 'Package', null),
  U('u_sheet', 'sheet', 'Sheet', 'Package', null),
  U('u_roll', 'roll', 'Roll', 'Package', null),
  U('u_box', 'box', 'Box', 'Package', null),
  U('u_coil', 'coil', 'Coil', 'Package', null),
  U('u_set', 'set', 'Set', 'Package', null),
  U('u_ls', 'LS', 'Lump sum', 'Package', null),
  U('u_job', 'job', 'Job', 'Package', null)
];

export let S;
/* The developer sign-in lives in code, not in the data, so no backup, reset or edit can change it. */
export const DEV = Object.freeze({ id: 'st_dev', code: 'DEV', name: 'Developer', pin: '251126', access: 'dev' });
export const people = () => [DEV, ...(S.staff || [])];
export function freshData() { const d = clone(SEED); d.units = clone(SEED_UNITS); d.log = []; return d; }
// Older data had 4-digit procurement PINs and a shared management PIN; move it to per-person access.
function migrate(d) {
  if (!Array.isArray(d.staff) || !d.staff.some(x => x.access === 'owner')) d.staff = clone(SEED.staff);
  if (!Array.isArray(d.log)) d.log = [];
  if (d.settings) delete d.settings.pin;
  return d;
}
export function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) { const d = JSON.parse(raw); if (d && d.materials && d.units) { S = migrate(d); return; } } } catch (e) { /* storage blocked */ }
  const log = S ? S.log : [];
  S = freshData(); S.log = log || []; seedProjects(); save();
}
// The activity log survives a restore: a backup can't erase who did what.
export function replaceData(d) { const log = S.log; S = migrate(d); S.log = log; save(); }
// shortcut: the log lives in browser storage and keeps the newest 3000 entries; move it to the server with cloud storage.
export function addLog(e) { S.log.push(e); if (S.log.length > 3000) S.log.splice(0, S.log.length - 3000); }
export function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch (e) { return false; } }

export const unit = id => S.units.find(u => u.id === id);
export const sym = id => (unit(id) || {}).sym || '?';
export const isBase = u => u && u.type !== 'Package' && !u.ref;
export const convertible = (a, b) => { const x = unit(a), y = unit(b); return !!(x && y && (a === b || (x.type === y.type && x.factor && y.factor))); };
export const unitsLike = id => { const u = unit(id); if (!u) return S.units; if (u.type === 'Package') return [u]; return S.units.filter(x => x.type === u.type); };
export const unitTypes = () => [...new Set(S.units.map(u => u.type))];
export function unitDef(u) {
  if (u.type === 'Package') return 'Standalone, no conversion';
  if (!u.ref) return `Base unit for ${u.type.toLowerCase()}`;
  const r = unit(u.ref); return `1 ${u.sym} = ${qty(u.refQty)} ${r ? r.sym : '?'}`;
}
/* Where a unit is used, so it can't be deleted from under live data. */
export function unitUsage(id) {
  const out = [];
  S.materials.forEach(m => { if (m.unitId === id) out.push(`Material ${m.code} ${m.name}`); });
  S.analyses.forEach(a => {
    if (a.unitId === id || a.materials.some(l => l.unitId === id) || a.labor.some(l => l.unitId === id)) out.push(`Analysis ${a.code}`);
  });
  S.projects.forEach(p => p.sections.forEach(s => s.lines.forEach(l => { if (l.unitId === id) out.push(`Project ${p.no}`); })));
  return [...new Set(out)];
}

/* ---------- Materials and prices ---------- */
export const mat = id => S.materials.find(m => m.id === id);
export const cat = id => S.categories.find(c => c.id === id);
export const pkg = id => S.packages.find(k => k.id === id);
export const analysis = id => S.analyses.find(a => a.id === id);
export const sortHist = m => [...m.history].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
export function priceOn(mid, date) {
  const m = mat(mid); if (!m) return 0; const h = sortHist(m); let p = h.length ? h[0].price : 0;
  for (const e of h) if (e.date <= date) p = e.price; return p;
}
/* Price of a material expressed in another unit of the same type. */
export function priceIn(mid, unitId, date) {
  const m = mat(mid); if (!m) return 0; const p = priceOn(mid, date);
  if (unitId === m.unitId) return p; const a = unit(m.unitId), b = unit(unitId);
  if (a && b && a.type === b.type && a.factor && b.factor) return p * (b.factor / a.factor);
  return p;
}
export function nextMaterialCode(catId) { const c = cat(catId); return c ? `${c.prefix}-${String(c.next).padStart(3, '0')}` : ''; }

/* ---------- Analysis maths (matches HIVE's sheet: subtotal ÷ "taking" quantity) ---------- */
export function analysisCost(a, date) {
  const mrows = a.materials.map(l => { const price = priceIn(l.matId, l.unitId, date); const m = mat(l.matId); return { ...l, code: m ? m.code : '', name: m ? m.name : 'Missing material', price, total: (+l.qty || 0) * price }; });
  const lrows = a.labor.map(l => ({ ...l, total: (+l.qty || 0) * (+l.price || 0) }));
  const mat$ = mrows.reduce((s, r) => s + r.total, 0), lab$ = lrows.reduce((s, r) => s + r.total, 0);
  const sub = mat$ + lab$;
  return { mrows, lrows, mat: mat$, lab: lab$, sub, rate: sub / (+a.basis || 1) };
}

/* ---------- Projects ---------- */
export const project = id => S.projects.find(p => p.id === id);
export function lineRate(p, l) {
  if (l.frozen) return l.frozen.rate;
  if (l.snap) return analysisCost(l.snap, p.priceDate).rate;
  return +l.rate || 0;
}
export function lineBreakdown(p, l) {
  if (l.frozen && l.frozen.cost) return l.frozen.cost;
  if (l.snap) return analysisCost(l.snap, p.priceDate);
  return null;
}
export function sectionNumber(p, s) { return p.sections.indexOf(s) + 1; }
export const slNo = (secNo, i) => `${secNo}.${String(i + 1).padStart(2, '0')}`;
export function projectCalc(p) {
  const sections = p.sections.map((s, si) => {
    const lines = s.lines.map((l, i) => { const rate = round2(lineRate(p, l)); return { ...l, sl: slNo(si + 1, i), rate, amount: round2(rate * (+l.qty || 0)) }; });
    return { ...s, no: si + 1, name: (pkg(s.pkgId) || {}).name || s.name || 'Package', lines, total: round2(lines.reduce((a, l) => a + l.amount, 0)) };
  });
  const sub = round2(sections.reduce((a, s) => a + s.total, 0));
  const vat = round2(sub * (+p.vat || 0) / 100);
  return { sections, sub, vat, grand: round2(sub + vat) };
}
export function nextProjectNo() {
  const y = today().slice(0, 4), pre = S.settings.prefix || 'HQ';
  const n = S.projects.filter(p => p.no.startsWith(`${pre}-${y}-`)).map(p => +p.no.split('-').pop() || 0).reduce((a, b) => Math.max(a, b), 0) + 1;
  return `${pre}-${y}-${String(n).padStart(3, '0')}`;
}
export function newLineFromAnalysis(a) {
  return { id: uid('l'), analysisId: a.id, code: a.code, desc: a.desc || a.title, unitId: a.unitId, qty: 0, snap: clone(a), frozen: null };
}
export function lockProject(p, by) {
  p.sections.forEach(s => s.lines.forEach(l => {
    if (l.frozen) return;
    const cost = l.snap ? analysisCost(l.snap, p.priceDate) : null;
    l.frozen = { rate: round2(cost ? cost.rate : +l.rate || 0), cost, at: nowISO() };
  }));
  p.status = 'locked'; p.lockedAt = nowISO();
  p.history.push({ at: nowISO(), what: 'Locked for printing', by });
}
export function unlockProject(p, reason, by) {
  p.status = 'draft'; p.lockedAt = null;
  p.history.push({ at: nowISO(), what: 'Unlocked' + (reason ? `: ${reason}` : ''), by });
}
export function applyReprice(p) {
  p.priceDate = today();
  p.sections.forEach(s => s.lines.forEach(l => { if (l.snap) { const a = analysis(l.analysisId); if (a) l.snap = clone(a); l.frozen = null; } }));
  return p;
}
export function repriceProject(p, by) {
  applyReprice(p);
  p.history.push({ at: nowISO(), what: `Repriced to ${fmtDate(p.priceDate)} rates`, by });
}

function seedProjects() {
  SEED_PROJECTS.forEach(sp => {
    const p = {
      id: uid('p'), no: sp.no, name: sp.name, client: sp.client, site: sp.site, date: sp.date, priceDate: sp.date,
      vat: S.settings.vat, status: 'draft', lockedAt: null, showEmpty: false,
      sections: sp.sections.map(s => ({ id: uid('s'), pkgId: s.pkg, remarks: s.remarks || '', lines: s.lines.map(l => Array.isArray(l)
        ? Object.assign(newLineFromAnalysis(S.analyses.find(a => a.code === l[0])), { qty: l[1] })
        : { id: uid('l'), analysisId: null, snap: null, frozen: null, ...l }) })),
      history: [{ at: sp.date + 'T10:00:00', what: 'Created', by: 'Rakib Hossain' }]
    };
    if (sp.lockedAt) { lockProject(p, 'Rakib Hossain'); p.lockedAt = sp.lockedAt; p.history[1].at = sp.lockedAt; }
    S.projects.push(p);
  });
}

/* ---------- Amount in words (Bangladesh: crore, lakh) ---------- */
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = n => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''));
const three = n => { const h = Math.floor(n / 100), r = n % 100; return (h ? ONES[h] + ' Hundred' + (r ? ' ' : '') : '') + (r ? two(r) : ''); };
function intWords(n) {
  if (!n) return 'Zero'; const out = [];
  const cr = Math.floor(n / 1e7); n %= 1e7; const lk = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1000); n %= 1000;
  if (cr) out.push(intWords(cr) + ' Crore'); if (lk) out.push(two(lk) + ' Lakh'); if (th) out.push(two(th) + ' Thousand'); if (n) out.push(three(n));
  return out.join(' ');
}
export function takaWords(x) {
  const t = Math.floor(round2(x)), p = Math.round((round2(x) - t) * 100);
  return `Taka ${intWords(t)}${p ? ` and ${two(p)} Paisa` : ''} Only`;
}
