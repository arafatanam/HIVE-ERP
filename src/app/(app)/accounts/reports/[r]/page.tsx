import Link from 'next/link';
import DateInput from '@/components/DateInput';
import { notFound } from 'next/navigation';
import { page } from '@/lib/server';
import { buildReport, reportFilters, REPORTS } from '@/lib/account-reports';
import { fiscalYear } from '@/lib/reports';
import { PageHead } from '@/components/ui';
import PrintButton from '@/components/PrintButton';
import { money, qty, today } from '@/lib/util';

export async function generateMetadata({ params }: { params: Promise<{ r: string }> }) {
  const { r } = await params;
  return { title: REPORTS.find(x => x.key === r)?.label ?? 'Report' };
}

export default async function ReportPage({ params, searchParams }: { params: Promise<{ r: string }>; searchParams: Promise<Record<string, string>> }) {
  const { r } = await params;
  const { q } = await page('accounts');
  const sp = await searchParams;
  const rep = await buildReport(q, r, sp);
  if (!rep) notFound();
  const f = await reportFilters(q), fy = await fiscalYear(q);
  const accs = r === 'cash-book' ? f.accounts.filter(a => a.sub_type === 'Cash') : r === 'bank-book' ? f.accounts.filter(a => a.sub_type === 'Bank') : f.accounts;
  return (
    <div className="page">
      <div className="no-print">
        <PageHead crumbs={[{ href: '/accounts/reports', label: 'Reports' }]} title={rep.title}>
          <a className="btn" href={`/api/reports/accounts/${r}?${new URLSearchParams(sp)}`}>Excel</a>
        </PageHead>
        <form className="filters">
          {rep.filters.includes('dates') && <><label>From<DateInput name="from" defaultValue={sp.from ?? fy.from} /></label><label>To<DateInput name="to" defaultValue={sp.to ?? today()} /></label></>}
          {rep.filters.includes('asOf') && <label>As of<DateInput name="asOf" defaultValue={sp.asOf ?? today()} /></label>}
          {rep.filters.includes('account') && <label>Account<select name="account" defaultValue={sp.account ?? ''}><option value="">{r === 'general-ledger' ? 'Choose…' : 'All'}</option>{accs.map(a => <option key={a.id} value={a.id}>{a.no} {a.name}</option>)}</select></label>}
          {rep.filters.includes('party') && <label>Client / supplier<select name="party" defaultValue={sp.party ?? ''}><option value="">Choose…</option>{f.parties.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
          {rep.filters.includes('project') && <label>Project<select name="project" defaultValue={sp.project ?? ''}><option value="">Whole company</option>{f.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
          {rep.filters.includes('kind') && <label>Show<select name="kind" defaultValue={sp.kind ?? 'Receivable'}><option value="Receivable">Receivable (clients)</option><option value="Payable">Payable (suppliers)</option></select></label>}
          {rep.filters.includes('budget') && <label>Budget<select name="budget" defaultValue={sp.budget ?? ''}>{f.budgets.map(b => <option key={b.id} value={b.id}>{b.no} · {b.fiscal_year}{b.project ? ` · ${b.project}` : ' · head office'}</option>)}</select></label>}
          <button className="btn sm" style={{ alignSelf: 'end' }}>Show</button>
        </form>
      </div>
      <PrintButton />
      <div className="sheet">
        <header><div><h3>{rep.title}</h3>{rep.sub && <div className="mute small">{rep.sub}</div>}</div></header>
        {rep.cols.length ? (
          <div className="scroll"><table>
            <thead><tr>{rep.cols.map(c => <th key={c.key} className={c.money || c.num ? 'n' : ''}>{c.label}</th>)}</tr></thead>
            <tbody>
              {rep.rows.map((row, i) => row._head
                ? <tr key={i}><td colSpan={rep.cols.length} style={{ background: 'var(--sand)', fontWeight: 600 }}>{row.name}</td></tr>
                : <tr key={i} style={row._total ? { fontWeight: 600, background: '#FCFAF7' } : undefined}>
                    {rep.cols.map(c => {
                      const v = row[c.key];
                      const text = c.money ? (v == null || v === '' ? '' : money(v)) : c.num ? (v == null ? '' : qty(v)) : String(v ?? '');
                      return <td key={c.key} className={`${c.money || c.num ? 'n' : ''}${c.money && Number(v) < 0 ? ' err' : ''}`}>{c.link && row[c.link] ? <Link href={row[c.link]}>{text}</Link> : text}</td>;
                    })}
                  </tr>)}
              {!rep.rows.length && <tr><td colSpan={rep.cols.length} className="empty">Nothing in this period.</td></tr>}
            </tbody>
          </table></div>
        ) : <div className="empty">{rep.sub}</div>}
        {rep.note && <footer><span className="mute small">{rep.note}</span></footer>}
      </div>
    </div>
  );
}
