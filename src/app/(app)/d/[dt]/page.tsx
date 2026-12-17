import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDoctype, hasDoctype } from '@/doctypes';
import { listDocs, linkOptions, optionKey } from '@/lib/docs';
import { can } from '@/lib/auth';
import { page } from '@/lib/server';
import { PageHead, Status, show, isNum } from '@/components/ui';
import { fmtDate, lowerLabel } from '@/lib/util';

export async function generateMetadata({ params }: { params: Promise<{ dt: string }> }) {
  const { dt } = await params;
  return { title: hasDoctype(dt) ? getDoctype(dt).plural : 'Not found' };
}

export default async function List({ params, searchParams }: { params: Promise<{ dt: string }>; searchParams: Promise<Record<string, string>> }) {
  const { dt: key } = await params;
  if (!hasDoctype(key)) notFound();
  const dt = getDoctype(key);
  const { q, me, viewer } = await page(dt.module);
  const sp = await searchParams;
  const filterFields = dt.fields.filter(f => f.filter && (f.type === 'select' || f.type === 'link'));
  const filters = Object.fromEntries(filterFields.map(f => [f.name, sp[f.name] ?? '']));
  const { rows, total, page: pg, per, cols } = await listDocs(q, dt, viewer, { search: sp.q, status: sp.status, filters, page: Number(sp.page) || 1 });
  const opts = filterFields.some(f => f.type === 'link') ? await linkOptions(q, { ...dt, children: [], fields: filterFields }) : {};
  const href = (id: number) => (dt.editor ? `${dt.editor}${id}` : `/d/${key}/${id}`);
  const qs = (p: number) => '?' + new URLSearchParams({ ...sp, page: String(p) }).toString();
  const numbered = !!(dt.prefix || dt.prefixFor || dt.showNo);
  return (
    <div className="page">
      <PageHead title={dt.plural}>
        <a className="btn ghost sm" href={`/api/export/${key}?${new URLSearchParams(sp)}`}>Export to Excel</a>
        {!dt.noCreate && can(me, dt.module, 'create') && <Link className="btn pri" href={`/d/${key}/new`}>New {lowerLabel(dt.label)}</Link>}
      </PageHead>
      <form className="filters">
        <input type="search" name="q" defaultValue={sp.q ?? ''} placeholder={`Search ${dt.plural.toLowerCase()}…`} aria-label="Search" />
        {!!dt.statuses?.length && (
          <select name="status" defaultValue={sp.status ?? ''} aria-label="Status">
            <option value="">Any status</option>{dt.statuses.map(s => <option key={s}>{s}</option>)}
          </select>
        )}
        {filterFields.map(f => (
          <select key={f.name} name={f.name} defaultValue={filters[f.name]} aria-label={f.label}>
            <option value="">{f.label}: any</option>
            {f.type === 'select' ? f.options!.map(o => <option key={o}>{o}</option>)
              : (opts[optionKey(f)] ?? []).map(o => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        ))}
        <button className="btn sm">Filter</button>
      </form>
      <div className="sheet">
        <table>
          <thead><tr>
            {numbered && <th>No</th>}
            {!cols.some(c => c.name === dt.titleField) && <th>{dt.fields.find(f => f.name === dt.titleField)?.label ?? 'Name'}</th>}
            {cols.map(c => <th key={c.name} className={isNum(c) ? 'n' : ''}>{c.label}</th>)}
            <th>Status</th><th>Created</th>
          </tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.id}>
                {numbered && <td><Link href={href(r.id)} className="code">{r.no}</Link></td>}
                {!cols.some(c => c.name === dt.titleField) && <td><Link href={href(r.id)}>{String(r.__title ?? '') || '(untitled)'}</Link></td>}
                {cols.map((c, i) => {
                  const v = show(c, r[c.name], r[c.name + '__label']);
                  return <td key={c.name} className={isNum(c) ? 'n' : ''}>{i === 0 && !numbered && c.name === dt.titleField ? <Link href={href(r.id)}>{v || '(untitled)'}</Link> : v}</td>;
                })}
                <td><Status s={r.status} /></td>
                <td className="mute">{fmtDate(r.created_at)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={cols.length + 4} className="empty">Nothing here yet.</td></tr>}
          </tbody>
        </table>
        <div className="pager">
          <span className="mute">{total} {total === 1 ? 'record' : 'records'}</span>
          <span style={{ display: 'flex', gap: 8 }}>
            {pg > 1 && <Link className="btn ghost sm" href={qs(pg - 1)}>← Previous</Link>}
            {pg * per < total && <Link className="btn ghost sm" href={qs(pg + 1)}>Next →</Link>}
          </span>
        </div>
      </div>
    </div>
  );
}
