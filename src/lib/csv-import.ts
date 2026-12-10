// Masters from a spreadsheet: CSV with a header row of field names or labels. Link columns take names or codes.
import type { Row } from '@/db';
import { ident } from '@/db';
import { getDoctype } from '@/doctypes';
import { UserError, type Ctx } from '@/doctypes/types';
import { saveDoc, type Viewer } from './docs';

export const CSV_DOCTYPES = ['party', 'item', 'unit', 'material_category', 'package', 'account', 'employee', 'department', 'designation', 'store', 'holiday', 'project'];

/** RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const out: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out.filter(r => r.some(x => x.trim()));
}

export async function importCsv(ctx: Ctx & { viewer: Viewer }, doctype: string, text: string) {
  if (!CSV_DOCTYPES.includes(doctype)) throw new UserError('That list can’t be imported from CSV.');
  const dt = getDoctype(doctype), rows = parseCsv(text);
  if (rows.length < 2) throw new UserError('The file needs a header row and at least one data row.');
  if (rows.length > 5001) throw new UserError('Import at most 5,000 rows at a time.');
  const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const cols = rows[0].map(h => dt.fields.find(f => norm(f.name.replace(/_/g, ' ')) === norm(h) || norm(f.label) === norm(h)) ?? null);
  if (!cols.some(Boolean)) throw new UserError(`No column matches a field of ${dt.plural.toLowerCase()}. Use names like: ${dt.fields.filter(f => !f.readOnly).map(f => f.label).slice(0, 8).join(', ')}.`);
  const report = { created: 0, errors: [] as string[], ignored: rows[0].filter((_, i) => !cols[i]) };
  for (const [n, r] of rows.slice(1).entries()) {
    const values: Row = {};
    try {
      for (const [i, f] of cols.entries()) {
        if (!f || r[i] === undefined || r[i].trim() === '') continue;
        let v: unknown = r[i].trim();
        if (f.type === 'link') {
          if (f.link === 'user') v = (await ctx.q.one(`SELECT id FROM users WHERE lower(username) = lower($1) OR lower(full_name) = lower($1)`, [v]))?.id;
          else {
            const t = getDoctype(f.link!);
            v = (await ctx.q.one(`SELECT id FROM ${ident(t.table)} WHERE no = $1 OR lower(${ident(t.titleField)}::text) = lower($1) LIMIT 1`, [v]))?.id;
          }
          if (v == null) throw new UserError(`${f.label} "${r[i]}" not found`);
        }
        values[f.name] = v;
      }
      // Each row in its own savepoint, so one bad row doesn't stop the rest.
      await ctx.q.exec('SAVEPOINT csv_row');
      try { await saveDoc(ctx, doctype, null, { values }); await ctx.q.exec('RELEASE SAVEPOINT csv_row'); report.created++; }
      catch (e) { await ctx.q.exec('ROLLBACK TO SAVEPOINT csv_row'); throw e; }
    } catch (e: any) {
      report.errors.push(`Row ${n + 2}: ${e instanceof UserError ? e.message : /unique|duplicate/i.test(String(e?.message)) ? 'already exists' : 'could not be saved'}`);
    }
  }
  return report;
}
