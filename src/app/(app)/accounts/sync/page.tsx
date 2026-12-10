import { page } from '@/lib/server';
import { PageHead, Kpi, Status } from '@/components/ui';
import { SyncSettingsForm } from '@/components/AccountsClient';
import { syncSettings } from '@/lib/sync';
import { fmtTime } from '@/lib/util';

export const metadata = { title: 'Sync with accounting' };

export default async function Sync() {
  const { q } = await page('accounts');
  const s = await syncSettings(q);
  const counts = Object.fromEntries((await q.query(`SELECT status, count(*)::int n FROM sync_outbox GROUP BY status`)).map(r => [r.status, r.n]));
  const recent = await q.query(`SELECT id, kind, ref_doctype, ref_id, payload->>'no' AS no, status, attempts, last_error, created_at, sent_at FROM sync_outbox ORDER BY id DESC LIMIT 40`);
  const inbound = await q.query(`SELECT * FROM sync_inbound ORDER BY received_at DESC LIMIT 20`);
  return (
    <div className="page">
      <PageHead title="Sync with the accounting software" />
      <p className="note" style={{ marginBottom: 14 }}>
        Every posting in the ERP is queued here and sent to the accounting software as a voucher, signed with your secret (header <code>X-Hive-Signature</code>).
        Vouchers made in the accounting software come back through <code>POST /api/sync/inbound</code> with an API key from Settings → API keys, and are booked once.
      </p>
      <div className="kpis">
        <Kpi label="Waiting to send" value={counts.Pending ?? 0} />
        <Kpi label="Sent" value={counts.Sent ?? 0} />
        <Kpi label="Failed" value={counts.Failed ?? 0} />
        <Kpi label="Received from accounting" value={inbound.length} />
      </div>
      <SyncSettingsForm url={s.webhook_url} enabled={s.enabled} hasSecret={!!s.secret} />
      <div className="sheet">
        <header><h3>Outbox</h3></header>
        <div className="scroll"><table>
          <thead><tr><th>#</th><th>Document</th><th>Queued</th><th>Sent</th><th>Tries</th><th>Status</th><th>Last error</th></tr></thead>
          <tbody>{recent.map(r => <tr key={r.id}><td>{r.id}</td><td>{r.no ?? `${r.ref_doctype} ${r.ref_id}`}</td><td>{fmtTime(r.created_at)}</td><td>{fmtTime(r.sent_at)}</td><td>{r.attempts}</td><td><Status s={r.status} /></td><td className="err small">{r.last_error}</td></tr>)}
            {!recent.length && <tr><td colSpan={7} className="empty">Nothing posted yet.</td></tr>}</tbody>
        </table></div>
      </div>
    </div>
  );
}
