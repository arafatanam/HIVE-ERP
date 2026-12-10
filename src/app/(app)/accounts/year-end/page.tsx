import { page } from '@/lib/server';
import { PageHead } from '@/components/ui';
import { CloseYear } from '@/components/AccountsClient';
import { fiscalYear } from '@/lib/reports';
import { getSetting } from '@/lib/core';

export const metadata = { title: 'Year-end closing' };

export default async function YearEnd() {
  const { q } = await page('accounts');
  const cur = await fiscalYear(q);
  const first = await q.one(`SELECT MIN(posting_date) AS d FROM gl_entries`);
  const firstFy = first?.d ? await fiscalYear(q, first.d) : cur;
  const closed = (await getSetting<{ years: number[] }>(q, 'closed_years', { years: [] })).years;
  const years = [];
  for (let y = +firstFy.from.slice(0, 4); y < +cur.from.slice(0, 4); y++) years.push({ start: y, label: `${y}-${String(y + 1).slice(2)}`, closed: closed.includes(y) });
  return (
    <div className="page">
      <PageHead crumbs={[{ href: '/accounts/reports', label: 'Reports' }]} title="Year-end closing" />
      <p className="note" style={{ marginBottom: 14 }}>Closing a past financial year moves its profit or loss to retained earnings, so the new year starts with income and expenses at zero. The current year ({cur.label}) can be closed once it ends.</p>
      {years.length ? <CloseYear years={years.reverse()} /> : <div className="sheet"><div className="empty">No past financial year has postings yet.</div></div>}
    </div>
  );
}
