// The weekly project status report, in the layout of HIVE's "Project Report" Excel.
import type { Q, Row } from '@/db';
import { round2 } from './util';

export const GROUPS = ['Completed', 'Ready to hand over', 'Running', 'Starting soon', 'Hold'] as const;
export const GROUP_LABEL: Record<string, string> = { Completed: 'Completed', 'Ready to hand over': 'Ready to hand over', Running: 'Running', 'Starting soon': 'Will be started soon', Hold: 'Hold' };
const n = (v: unknown) => Number(v) || 0;

export async function weeklyReport(q: Q) {
  const projects = await q.query(
    `SELECT p.*, c.name AS client_name, u.full_name AS incharge_name,
       (SELECT string_agg(t.trade || ' ' || COALESCE(round(t.pct)::text || '%', '') || COALESCE(' (' || t.note || ')', ''), ', ' ORDER BY t.idx) FROM project_trade t WHERE t.parent_id = p.id) AS trades
     FROM project p LEFT JOIN party c ON c.id = p.client LEFT JOIN users u ON u.id = p.incharge
     WHERE p.status <> 'Completed' OR p.updated_at > now() - interval '120 days' ORDER BY p.no`);
  const groups = GROUPS.map(g => {
    const rows = projects.filter(p => p.status === g);
    const counted = rows.filter(p => !p.exclude_from_totals);
    const sum = (k: string) => round2(counted.reduce((a, p) => a + n(p[k]), 0));
    return { key: g, label: GROUP_LABEL[g], rows, totals: { value: sum('project_value'), cost: sum('project_cost'), profit: sum('approx_profit'), received: sum('payment_received') } };
  });
  const potential = await q.query(
    `SELECT l.*, u.full_name AS who FROM lead l LEFT JOIN users u ON u.id = l.concern_person WHERE l.status = 'BOQ' ORDER BY l.quotation_submitted NULLS LAST`);
  const upcoming = await q.query(
    `SELECT l.*, u.full_name AS who FROM lead l LEFT JOIN users u ON u.id = l.concern_person WHERE l.status IN ('Lead','Accept','Meeting','Design') ORDER BY l.created_at`);
  const synopsis = [...groups.map(g => ({ label: g.label, n: g.rows.length })), { label: 'Potential', n: potential.length }, { label: 'Upcoming', n: upcoming.length }];
  const all = groups.flatMap(g => g.rows).filter(p => !p.exclude_from_totals);
  const grand = { value: round2(all.reduce((a, p) => a + n(p.project_value), 0)), cost: round2(all.reduce((a, p) => a + n(p.project_cost), 0)), profit: round2(all.reduce((a, p) => a + n(p.approx_profit), 0)), received: round2(all.reduce((a, p) => a + n(p.payment_received), 0)) };
  return { groups, potential, upcoming, synopsis, grand };
}
export type Weekly = Awaited<ReturnType<typeof weeklyReport>>;
export const profitOf = (l: Row) => n(l.proposed_value) - n(l.estimated_cost);
