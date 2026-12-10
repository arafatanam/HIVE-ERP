// Formulas on document fields. Pure, so the browser form can show live totals with the same maths as the server.
import type { Doctype, FieldDef } from '@/doctypes/types';
import { D, round2 } from './util';

type Row = Record<string, any>;
type Fn = (r: Row) => number;
const calcCache = new Map<string, Fn>();

/** Compile "qty * rate" or "(rate + ait) * vat_pct / 100" into closures. No eval: Cloudflare Workers forbid it.
 *  Grammar: sum = product (('+'|'-') product)*; product = unary (('*'|'/') unary)*; unary = '-' unary | number | name | '(' sum ')'. */
function compile(expr: string): Fn {
  const toks = expr.match(/\d+(?:\.\d+)?|[a-z_][a-z0-9_]*|\S/gi) ?? [];
  let i = 0;
  const bad = (): never => { throw new Error(`Bad formula: ${expr}`); };
  const unary = (): Fn => {
    const t = toks[i++];
    if (t === '-') { const a = unary(); return r => -a(r); }
    if (t === '(') { const a = sum(); if (toks[i++] !== ')') bad(); return a; }
    if (t !== undefined && /^\d/.test(t)) { const n = Number(t); return () => n; }
    if (t !== undefined && /^[a-z_]/i.test(t)) return r => +r[t] || 0;
    return bad();
  };
  const product = (): Fn => {
    let a = unary();
    while (toks[i] === '*' || toks[i] === '/') { const op = toks[i++], l = a, b = unary(); a = op === '*' ? r => l(r) * b(r) : r => l(r) / b(r); }
    return a;
  };
  const sum = (): Fn => {
    let a = product();
    while (toks[i] === '+' || toks[i] === '-') { const op = toks[i++], l = a, b = product(); a = op === '+' ? r => l(r) + b(r) : r => l(r) - b(r); }
    return a;
  };
  const fn = sum();
  if (i !== toks.length) bad();
  return fn;
}

/** Evaluate a formula over a row's numbers; missing or blank fields count as 0, and x/0 gives 0. */
export function evalCalc(expr: string, row: Row): number {
  let fn = calcCache.get(expr);
  if (!fn) { fn = compile(expr); calcCache.set(expr, fn); }
  const v = fn(row);
  return Number.isFinite(v) ? v : 0;
}

function computeRow(fields: FieldDef[], row: Row) {
  for (const f of fields) if (f.calc) row[f.name] = f.type === 'currency' ? round2(evalCalc(f.calc, row)).toFixed(2) : String(+evalCalc(f.calc, row).toFixed(4));
}

/** Child formulas, then parent sums, then parent formulas. Runs in the browser too, for live totals. */
export function compute(dt: Pick<Doctype, 'fields' | 'children'>, doc: Row) {
  for (const c of dt.children ?? []) for (const r of (doc[c.name] ?? []) as Row[]) computeRow(c.fields, r);
  for (const f of dt.fields) if (f.sum) {
    const [child, col] = f.sum.split('.');
    doc[f.name] = round2(((doc[child] ?? []) as Row[]).reduce((a, r) => a.plus(D(r[col])), D(0))).toFixed(2);
  }
  computeRow(dt.fields, doc);
  return doc;
}

