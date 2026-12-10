import { page } from '@/lib/server';
import { company, getSetting } from '@/lib/core';
import { ACCOUNT_ROLES } from '@/lib/ledger';
import { PageHead } from '@/components/ui';
import { CompanyForm, AccountRolesForm } from '@/components/SettingsClient';

export const metadata = { title: 'Settings' };

export default async function Settings() {
  const { q } = await page('settings');
  const accounts = await q.query(`SELECT id, no, name FROM account WHERE NOT is_group ORDER BY no`);
  return (
    <div className="page">
      <PageHead title="Company settings" />
      <CompanyForm c={await company(q)} />
      <h2 style={{ margin: '28px 0 12px' }}>Default accounts</h2>
      <p className="note" style={{ marginBottom: 12 }}>Where the system posts automatically: client bills, supplier bills, stock, salaries and so on.</p>
      <AccountRolesForm roles={ACCOUNT_ROLES} map={await getSetting<Record<string, number>>(q, 'accounts', {})} accounts={accounts} />
    </div>
  );
}
