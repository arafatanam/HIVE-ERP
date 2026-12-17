import Link from 'next/link';
import { notFound } from 'next/navigation';
import { page } from '@/lib/server';
import { inbox } from '@/lib/approvals';
import { Kpi, PageHead, Status } from '@/components/ui';
import { activity, kpis, MODULE_LABEL } from '@/lib/module-dash';
import { fmtTime } from '@/lib/util';
import { DOCTYPES } from '@/doctypes';
import type { ModuleKey } from '@/doctypes/types';

export async function generateMetadata({ params }: { params: Promise<{ m: string }> }) {
  return { title: `${MODULE_LABEL[(await params).m] ?? ''} dashboard` };
}

export default async function ModuleDash({ params }: { params: Promise<{ m: string }> }) {
  const { m } = await params;
  if (!MODULE_LABEL[m] || m === 'sales') notFound();
  const { q, user } = await page(m as ModuleKey);
  const tables = DOCTYPES.filter(d => d.module === m);
  const [figures, rows, waiting] = await Promise.all([kpis(q, m), activity(q, m), inbox(q, user)]);
  const mine = waiting.filter(w => tables.some(d => d.key === w.doctype));
  // Everything this department touched today, newest first.
  const recent = (await Promise.all(tables.map(d => q.query(
    `SELECT '${d.key}' AS dt, '${d.label.replace(/'/g, "''")}' AS label, id, no, ${d.titleField ? `${d.titleField}::text` : 'NULL'} AS title, status, updated_at FROM ${d.table} WHERE updated_at::date = CURRENT_DATE ORDER BY updated_at DESC LIMIT 10`))))
    .flat().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).slice(0, 15);
  return (
    <div className="page">
      <PageHead title={`${MODULE_LABEL[m]} dashboard`} />
      <div className="kpis">{figures.map(k => <Kpi key={k.label} label={k.label} value={k.value} sub={k.sub} href={k.href} />)}</div>
      <div className="two">
        <div className="sheet">
          <header><h3>Waiting for you</h3><span className="mute">{mine.length}</span></header>
          <table><tbody>
            {mine.slice(0, 12).map(w => <tr key={`${w.doctype}${w.doc_id}`}><td><Link href={`/d/${w.doctype}/${w.doc_id}`}>{tables.find(d => d.key === w.doctype)?.label} #{w.doc_id}</Link></td><td>{w.steps[w.step]?.label ?? ''}</td><td className="n">{w.amount ? Number(w.amount).toLocaleString('en-IN') : ''}</td></tr>)}
            {!mine.length && <tr><td className="empty">Nothing waits for you here.</td></tr>}
          </tbody></table>
        </div>
        <div className="sheet">
          <header><h3>Changed today</h3></header>
          <table><tbody>
            {recent.map(r => <tr key={`${r.dt}${r.id}`}><td><Link href={`/d/${r.dt}/${r.id}`}>{r.title || r.no || r.id}</Link><div className="help">{r.label}{r.no && r.title ? ` · ${r.no}` : ''}</div></td><td><Status s={r.status} /></td><td className="mute">{fmtTime(r.updated_at).slice(-5)}</td></tr>)}
            {!recent.length && <tr><td className="empty">Nothing yet today.</td></tr>}
          </tbody></table>
        </div>
      </div>
      <div className="sheet">
        <header><h3>Today by document</h3></header>
        <div className="scroll"><table>
          <thead><tr><th>Document</th><th className="n">Made today</th><th className="n">In approval</th><th className="n">Drafts</th></tr></thead>
          <tbody>{rows.map(r => <tr key={r.dt}><td><Link href={`/d/${r.dt}`}>{r.plural}</Link></td><td className="n">{r.today || ''}</td><td className="n">{r.waiting || ''}</td><td className="n">{r.draft || ''}</td></tr>)}</tbody>
        </table></div>
      </div>
    </div>
  );
}
