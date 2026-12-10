import { page } from '@/lib/server';
import { DOCTYPES } from '@/doctypes';
import { PageHead } from '@/components/ui';
import { ChainEditor } from '@/components/SettingsClient';

export const metadata = { title: 'Approval chains' };

export default async function Chains() {
  const { q } = await page('settings');
  const chains = new Map((await q.query(`SELECT doctype, steps, active FROM approval_chains`)).map(c => [c.doctype, c]));
  const roles = (await q.query(`SELECT name FROM roles ORDER BY name`)).map(r => r.name);
  const users = await q.query(`SELECT id, full_name FROM users WHERE active ORDER BY full_name`);
  return (
    <div className="page">
      <PageHead title="Approval chains" />
      <p className="note" style={{ marginBottom: 16 }}>Each document goes through its steps in order. A step marked “can edit” lets that signer change the document; the change restarts the chain from step 1 with their remark. A step with an amount applies only to documents above it.</p>
      {DOCTYPES.filter(d => d.approval).map(d => (
        <ChainEditor key={d.key} doctype={d.key} label={d.plural} chain={(chains.get(d.key) as any) ?? null} roles={roles} users={users} />
      ))}
    </div>
  );
}
