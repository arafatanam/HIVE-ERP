// Formulas on document fields. Pure, so the browser form can show live totals with the same maths as the server.
import type { Doctype, FieldDef } from '@/doctypes/types';
import { D, round2 } from './util';

type Row = Record<string, any>;
const calcCache = new Map<string, (r: Row) => number>();
/** Evaluate a formula like "qty * rate" or "(rate + ait) * vat_pct / 100" over a row's numbers. */
export function evalCalc(expr: string, row: Row): number {
  let fn = calcCache.get(expr);
  if (!fn) {
    if (!/^[\w\s+\-*/().]*$/.test(expr)) throw new Error(`Bad formula: ${expr}`);
    const body = expr.replace(/\b([a-z_][a-z0-9_]*)\b/g, (_, k) => `(+r.${k}||0)`);
    fn = new Function('r', `return (${body});`) as (r: Row) => number;
    calcCache.set(expr, fn);
  }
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

