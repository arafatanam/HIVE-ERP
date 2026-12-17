// Small shared services: numbering, settings, audit trail, notifications.
import type { Q, Row } from '@/db';
import { today } from './util';

/** Next number for a prefix this year: PR-2026-0001. Atomic, so two people never get the same number. */
export async function nextNo(q: Q, prefix: string, date = today()) {
  const y = date.slice(0, 4), key = `${prefix}-${y}`;
  const r = await q.one<{ n: number }>(
    `INSERT INTO counters (key, n) VALUES ($1, 1) ON CONFLICT (key) DO UPDATE SET n = counters.n + 1 RETURNING n`, [key]);
  return `${key}-${String(r!.n).padStart(4, '0')}`;
}

export async function getSetting<T>(q: Q, key: string, fallback: T): Promise<T> {
  const r = await q.one(`SELECT value FROM settings WHERE key = $1`, [key]);
  return r ? ({ ...(fallback as any), ...(r.value as any) } as T) : fallback;
}
export async function setSetting(q: Q, key: string, value: unknown) {
  await q.query(`INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`, [key, JSON.stringify(value)]);
}

export const COMPANY_DEFAULTS = {
  company: 'HIVE Interiors',
  email: 'info@hiveinteriors.com.bd',
  phone: '+880 1341 66 66 77',
  address: 'House 24/A, Road 1, Gulshan-1, Dhaka-1212',
  currency: 'BDT',
  fiscal_year_start_month: 7,       // July–June, Bangladesh
  vat_pct: 10,
  ait_pct: 0,
  office_lat: 23.7806, office_lng: 90.4163, office_radius_m: 300,
  work_start: '09:30', grace_minutes: 15, weekend: [5],   // 5 = Friday
  ping_minutes: 5,
  cs_threshold: 100000,             // comparative statement needed above this amount
  auto_top_sheet: true,
  bin: '',                          // our BIN, printed on invoices
  bank_details: '',                 // printed on invoices; separate lines with ;
  overhead_pct: 15,                 // default share of every collection put into the overhead fund; each project keeps its own
};
export type Company = typeof COMPANY_DEFAULTS;
export const company = (q: Q) => getSetting<Company>(q, 'company', COMPANY_DEFAULTS);

/** Field-level differences between two versions of a row, for the audit trail. */
export function diff(a: Row | null, b: Row, skip = new Set(['updated_at', 'created_at'])) {
  const out: { field: string; from: unknown; to: unknown }[] = [];
  for (const k of new Set([...Object.keys(a ?? {}), ...Object.keys(b)])) {
    if (skip.has(k)) continue;
    const x = a?.[k] ?? null, y = b[k] ?? null;
    if (JSON.stringify(x) !== JSON.stringify(y)) out.push({ field: k, from: x, to: y });
  }
  return out;
}

export async function audit(q: Q, userId: number | null, doctype: string, docId: number | null, action: string, summary?: string, changes?: unknown) {
  await q.query(`INSERT INTO audit_log (user_id, doctype, doc_id, action, summary, changes) VALUES ($1,$2,$3,$4,$5,$6)`,
    [userId, doctype, docId, action, summary ?? null, changes ? JSON.stringify(changes) : null]);
}

/** Notify users. `dedupe` stops the same reminder being sent twice. */
export async function notify(q: Q, userIds: number[], title: string, link?: string, body?: string, dedupe?: string) {
  for (const id of [...new Set(userIds)].filter(Boolean)) {
    await q.query(`INSERT INTO notifications (user_id, title, body, link, dedupe) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
      [id, title, body ?? null, link ?? null, dedupe ?? null]);
  }
}
export async function usersWithRole(q: Q, role: string) {
  return (await q.query<{ id: number }>(`SELECT id FROM users WHERE active AND $1 = ANY(roles)`, [role])).map(r => r.id);
}
