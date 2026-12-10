import { page } from '@/lib/server';
import { PageHead } from '@/components/ui';
import { ApiKeys } from '@/components/SettingsClient';

export const metadata = { title: 'API keys' };

export default async function Api() {
  const { q, me } = await page('settings');
  const keys = await q.query(`SELECT k.id, k.name, k.prefix, k.created_at, k.last_used_at, k.revoked, u.full_name FROM api_keys k LEFT JOIN users u ON u.id = k.user_id ORDER BY k.revoked, k.id DESC`);
  const users = await q.query(`SELECT id, full_name FROM users WHERE active ORDER BY full_name`);
  return (
    <div className="page">
      <PageHead title="API keys" />
      <ApiKeys keys={keys} users={users} me={me.id} />
      <div className="sheet pad">
        <h3 style={{ marginBottom: 8 }}>Endpoints</h3>
        <ul className="list" style={{ fontSize: 13.5 }}>
          <li><code>GET /api/v1/&lt;type&gt;?q=&amp;status=&amp;page=</code> lists documents (types: lead, project, purchase_order, voucher …)</li>
          <li><code>GET /api/v1/&lt;type&gt;/&lt;id&gt;</code> one document with its rows; <code>POST /api/v1/&lt;type&gt;</code> creates; <code>PATCH …/&lt;id&gt;</code> updates</li>
          <li><code>POST /api/v1/&lt;type&gt;/&lt;id&gt;/&lt;action&gt;</code> runs an action: <code>_submit</code>, <code>_approve</code>, <code>_reject</code> …</li>
          <li><code>POST /api/sync/inbound</code> books vouchers from the accounting software; <code>POST /api/mobile/in|out|ping</code> records check-ins</li>
        </ul>
      </div>
    </div>
  );
}
