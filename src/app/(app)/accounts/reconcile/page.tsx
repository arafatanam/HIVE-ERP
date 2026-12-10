import { page } from '@/lib/server';
import { PageHead } from '@/components/ui';
import { Reconcile } from '@/components/AccountsClient';

export const metadata = { title: 'Bank reconciliation' };

export default async function ReconcilePage({ searchParams }: { searchParams: Promise<{ account?: string }> }) {
  const { q } = await page('accounts');
  const banks = await q.query(`SELECT id, no, name, bank_name FROM account WHERE sub_type = 'Bank' AND NOT is_group ORDER BY no`);
  const sp = await searchParams;
  const id = sp.account ? Number(sp.account) : banks[0]?.id;
  const rows = id ? await q.query(
    `SELECT g.*, p.name AS party_name FROM gl_entries g LEFT JOIN party p ON p.id = g.party_id WHERE g.account_id = $1 AND (g.cleared_on IS NULL OR g.cleared_on > current_date - 90) ORDER BY g.posting_date, g.id`, [id]) : [];
  const bal = id ? await q.one(`SELECT COALESCE(SUM(debit - credit), 0) AS book, COALESCE(SUM(debit - credit) FILTER (WHERE cleared_on IS NOT NULL), 0) AS cleared FROM gl_entries WHERE account_id = $1`, [id]) : null;
  return (
    <div className="page">
      <PageHead title="Bank reconciliation" />
      <form className="filters">
        <select name="account" defaultValue={id ?? ''} aria-label="Bank account">{banks.map(b => <option key={b.id} value={b.id}>{b.no} {b.name}{b.bank_name ? ` (${b.bank_name})` : ''}</option>)}</select>
        <button className="btn sm">Show</button>
      </form>
      {id ? <Reconcile key={id} rows={rows} bookBalance={Number(bal?.book)} clearedBalance={Number(bal?.cleared)} /> : <div className="sheet"><div className="empty">Add a bank account to the chart of accounts first (kind: Bank).</div></div>}
    </div>
  );
}
