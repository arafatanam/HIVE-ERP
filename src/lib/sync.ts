// Two-way link with the company's accounting software.
// Out: every posting queues a voucher in sync_outbox; dispatch() sends it to the configured webhook, signed with HMAC-SHA256.
// In: the other system posts vouchers to /api/sync/inbound with an API key; each is booked once (by its id).
import { createHmac } from 'node:crypto';
import type { Q, Row } from '@/db';
import { getSetting } from './core';
import { postGl } from './ledger';
import { UserError } from '@/doctypes/types';
import { D, today } from './util';

export interface SyncSettings { webhook_url: string; secret: string; enabled: boolean }
export const SYNC_DEFAULTS: SyncSettings = { webhook_url: '', secret: '', enabled: false };
export const syncSettings = (q: Q) => getSetting<SyncSettings>(q, 'sync', SYNC_DEFAULTS);

/** Account codes instead of our internal ids, so the other side can map them. */
async function enrich(q: Q, row: Row) {
  const p = row.payload as Row;
  const ids = [...new Set((p.lines as Row[]).map(l => l.account))];
  const accs = new Map((await q.query(`SELECT id, no, name FROM account WHERE id = ANY($1)`, [ids])).map(a => [a.id, a]));
  const parties = new Map((await q.query(`SELECT id, name FROM party WHERE id = ANY($1)`, [(p.lines as Row[]).map(l => l.party).filter(Boolean)])).map(a => [a.id, a.name]));
  const projects = new Map((await q.query(`SELECT id, no FROM project WHERE id = ANY($1)`, [(p.lines as Row[]).map(l => l.project).filter(Boolean)])).map(a => [a.id, a.no]));
  return {
    id: `hive-${row.id}`, kind: row.kind, source: row.ref_doctype, source_id: row.ref_id, no: p.no, date: p.date,
    lines: (p.lines as Row[]).map(l => ({ account_code: accs.get(l.account)?.no, account_name: accs.get(l.account)?.name, party: parties.get(l.party) ?? null, project: projects.get(l.project) ?? null, debit: l.debit, credit: l.credit, remarks: l.remarks })),
  };
}

export async function dispatch(q: Q, limit = 50) {
  const s = await syncSettings(q);
  if (!s.enabled || !s.webhook_url) return { sent: 0, failed: 0, skipped: true };
  const rows = await q.query(`SELECT * FROM sync_outbox WHERE status IN ('Pending','Failed') AND attempts < 10 ORDER BY id LIMIT $1`, [limit]);
  let sent = 0, failed = 0;
  for (const r of rows) {
    const body = JSON.stringify(await enrich(q, r));
    const sig = createHmac('sha256', s.secret).update(body).digest('hex');
    try {
      const res = await fetch(s.webhook_url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hive-Signature': `sha256=${sig}` }, body, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const their = await res.json().catch(() => null);
      await q.query(`UPDATE sync_outbox SET status = 'Sent', sent_at = now(), attempts = attempts + 1, last_error = NULL WHERE id = $1`, [r.id]);
      if (their?.id) await q.query(`INSERT INTO sync_map (kind, our_id, their_id) VALUES ($1,$2,$3) ON CONFLICT (kind, our_id) DO UPDATE SET their_id = EXCLUDED.their_id`, [r.kind, r.id, String(their.id)]);
      sent++;
    } catch (e: any) {
      await q.query(`UPDATE sync_outbox SET status = 'Failed', attempts = attempts + 1, last_error = $2 WHERE id = $1`, [r.id, String(e?.message ?? e).slice(0, 300)]);
      failed++;
    }
  }
  return { sent, failed, skipped: false };
}

export interface InboundVoucher { id: string; date?: string; no?: string; narration?: string; lines: { account_code: string; debit?: number | string; credit?: number | string; party?: string; project?: string; remarks?: string }[] }

/** Book a voucher made in the accounting software. Sending the same id twice books it once. */
export async function receive(q: Q, v: InboundVoucher) {
  if (!v?.id || !Array.isArray(v.lines) || v.lines.length < 2) throw new UserError('A voucher needs an id and at least two lines.');
  if (v.date && !/^\d{4}-\d\d-\d\d$/.test(v.date)) throw new UserError('date must be YYYY-MM-DD.');
  const seen = await q.one(`SELECT voucher_id FROM sync_inbound WHERE their_id = $1`, [String(v.id)]);
  if (seen) return { duplicate: true, voucher_id: seen.voucher_id };
  const lines = [];
  for (const l of v.lines) {
    const a = await q.one(`SELECT id FROM account WHERE no = $1 AND NOT is_group`, [String(l.account_code)]);
    if (!a) throw new UserError(`Unknown account code ${l.account_code}.`);
    const party = l.party ? (await q.one(`SELECT id FROM party WHERE lower(name) = lower($1)`, [l.party]))?.id ?? null : null;
    const project = l.project ? (await q.one(`SELECT id FROM project WHERE no = $1`, [l.project]))?.id ?? null : null;
    if (D(l.debit).lt(0) || D(l.credit).lt(0)) throw new UserError('Amounts must not be negative.');
    lines.push({ account: a.id, debit: l.debit ?? 0, credit: l.credit ?? 0, party, project, remarks: l.remarks ?? v.narration ?? null });
  }
  const r = await q.one(`INSERT INTO sync_inbound (their_id) VALUES ($1) RETURNING their_id`, [String(v.id)]);
  // Inbound vouchers are posted as "external" so they are not sent back.
  const no = v.no ? `EXT-${v.no}` : `EXT-${v.id}`;
  const idRow = await q.one<{ n: number }>(`SELECT COALESCE(MAX(voucher_id), 0) + 1 AS n FROM gl_entries WHERE voucher_doctype = 'external'`);
  await postGl(q, { doctype: 'external', id: idRow!.n, no, date: v.date ?? today(), external: true }, lines);
  await q.query(`UPDATE sync_inbound SET voucher_id = $1 WHERE their_id = $2`, [idRow!.n, r!.their_id]);
  return { duplicate: false, voucher_id: idRow!.n };
}
