import { db } from '@/db';
import { currentUser, can } from '@/lib/auth';
import { getDoctype, hasDoctype } from '@/doctypes';
import { listDocs } from '@/lib/docs';
import { sheetBook, xlsxResponse } from '@/lib/xlsx';
import { today } from '@/lib/util';

export async function GET(req: Request, { params }: { params: Promise<{ dt: string }> }) {
  const me = await currentUser();
  if (!me) return new Response('Sign in first.', { status: 401 });
  const key = (await params).dt;
  if (!hasDoctype(key)) return new Response('Not found', { status: 404 });
  const dt = getDoctype(key);
  if (!can(me, dt.module)) return new Response('No access', { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const filters = Object.fromEntries(dt.fields.filter(f => f.filter && sp[f.name]).map(f => [f.name, sp[f.name]]));
  const { rows } = await listDocs(await db(), dt, me, { search: sp.q, status: sp.status, filters, per: 20000 });
  const fields = dt.fields.filter(f => !f.hidden && f.type !== 'json');
  const full = await (await db()).query(`SELECT * FROM "${dt.table}" WHERE id = ANY($1) ORDER BY id DESC`, [rows.map(r => r.id)]);
  const cols = [
    ...(dt.prefix || dt.prefixFor || dt.showNo ? [{ header: 'No', key: 'no', width: 16 }] : []),
    ...fields.map(f => ({ header: f.label, key: f.name, num: ['int', 'float', 'percent'].includes(f.type), money: f.type === 'currency', width: f.type === 'text' ? 50 : undefined })),
    { header: 'Status', key: 'status', width: 14 },
  ];
  // Link columns show names, not ids. shortcut: only list columns carry names; other links export as ids until someone needs them.
  const label: Record<string, Map<number, string>> = {};
  for (const r of rows) for (const f of fields) if (f.type === 'link' && r[f.name + '__label']) (label[f.name] ??= new Map()).set(r[f.name], r[f.name + '__label']);
  const out = full.map(r => Object.fromEntries(cols.map(c => [c.key, label[c.key]?.get(r[c.key]) ?? (typeof r[c.key] === 'boolean' ? (r[c.key] ? 'Yes' : 'No') : r[c.key])])));
  return xlsxResponse(await sheetBook(dt.plural, cols, out, `Exported ${today()} by ${me.full_name}`), `${dt.plural} ${today()}.xlsx`);
}
