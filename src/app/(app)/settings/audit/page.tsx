import Link from 'next/link';
import { page } from '@/lib/server';
import { hasDoctype, getDoctype } from '@/doctypes';
import { PageHead } from '@/components/ui';
import { fmtTime } from '@/lib/util';

export const metadata = { title: 'Audit log' };

export default async function Audit({ searchParams }: { searchParams: Promise<{ user?: string; doctype?: string; page?: string }> }) {
  const { q } = await page('settings');
  const sp = await searchParams;
  const params: unknown[] = [], where: string[] = [];
  if (sp.user) { params.push(Number(sp.user)); where.push(`l.user_id = $${params.length}`); }
  if (sp.doctype) { params.push(sp.doctype); where.push(`l.doctype = $${params.length}`); }
  const pg = Math.max(1, Number(sp.page) || 1);
  const rows = await q.query(`SELECT l.*, u.full_name FROM audit_log l LEFT JOIN users u ON u.id = l.user_id ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY l.id DESC LIMIT 100 OFFSET ${(pg - 1) * 100}`, params);
  const users = await q.query(`SELECT id, full_name FROM users ORDER BY full_name`);
  const types = (await q.query(`SELECT DISTINCT doctype FROM audit_log ORDER BY doctype`)).map(r => r.doctype);
  const label = (d: string) => (hasDoctype(d) ? getDoctype(d).label : d);
  return (
    <div className="page">
      <PageHead title="Audit log" />
      <form className="filters">
        <select name="user" defaultValue={sp.user ?? ''} aria-label="Person"><option value="">Everyone</option>{users.map(u => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select>
        <select name="doctype" defaultValue={sp.doctype ?? ''} aria-label="Document type"><option value="">Every document type</option>{types.map(t => <option key={t} value={t}>{label(t)}</option>)}</select>
        <button className="btn sm">Show</button>
      </form>
      <div className="sheet">
        <table>
          <thead><tr><th>When</th><th>Who</th><th>Document</th><th>What</th><th>Details</th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.id}><td style={{ whiteSpace: 'nowrap' }}>{fmtTime(r.at)}</td><td>{r.full_name}</td>
              <td>{hasDoctype(r.doctype) && r.doc_id ? <Link href={`/d/${r.doctype}/${r.doc_id}`}>{label(r.doctype)} #{r.doc_id}</Link> : label(r.doctype)}</td>
              <td>{r.action}</td><td style={{ maxWidth: 420 }}>{r.summary}</td></tr>
          ))}</tbody>
        </table>
        <div className="pager"><span />{rows.length === 100 && <Link className="btn ghost sm" href={`?${new URLSearchParams({ ...sp, page: String(pg + 1) } as Record<string, string>)}`}>Older →</Link>}</div>
      </div>
    </div>
  );
}
