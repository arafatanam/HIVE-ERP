import Link from 'next/link';
import { page } from '@/lib/server';
import { REPORTS } from '@/lib/account-reports';
import { PageHead } from '@/components/ui';

export const metadata = { title: 'Accounting reports' };

export default async function Reports() {
  await page('accounts');
  const groups = [...new Set(REPORTS.map(r => r.group))];
  return (
    <div className="page">
      <PageHead title="Accounting reports">
        <Link className="btn" href="/accounts/year-end">Year-end closing</Link>
      </PageHead>
      <div className="two">
        {groups.map(g => (
          <div className="sheet" key={g}>
            <header><h3>{g}</h3></header>
            <div className="body" style={{ display: 'grid', padding: '8px 16px 14px' }}>
              {REPORTS.filter(r => r.group === g).map(r => <Link key={r.key} href={`/accounts/reports/${r.key}`} style={{ padding: '7px 0', borderBottom: '1px solid var(--line)' }}>{r.label} →</Link>)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
