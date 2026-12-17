// One dashboard per module: the department's day at a glance (today's documents, what waits for approval,
// and a few figures that matter to that team).
import type { Q } from '@/db';
import { DOCTYPES } from '@/doctypes';
import { positions } from './reports';
import { today, addDays, tk } from './util';

export type DashKpi = { label: string; value: string | number; sub?: string; href?: string };
export type DashRow = { dt: string; label: string; plural: string; today: number; waiting: number; draft: number };
export const MODULE_LABEL: Record<string, string> = { boq: 'BOQ', bill: 'Bill', projects: 'Projects', purchase: 'Purchase', inventory: 'Inventory', accounts: 'Accounts', hr: 'Payroll & HR', sales: 'Sales' };

const num = async (q: Q, sql: string, p: unknown[] = []) => Number((await q.one(sql, p))?.v) || 0;

/** Per document type in the module: made today, waiting for approval, still drafts. */
export async function activity(q: Q, module: string): Promise<DashRow[]> {
  const t = today();
  return Promise.all(DOCTYPES.filter(d => d.module === module).map(async d => {
    const r = await q.one(`SELECT count(*) FILTER (WHERE created_at::date = $1)::int AS today, count(*) FILTER (WHERE status = 'In approval')::int AS waiting,
      count(*) FILTER (WHERE status = 'Draft')::int AS draft FROM ${d.table}`, [t]);
    return { dt: d.key, label: d.label, plural: d.plural, today: r?.today ?? 0, waiting: r?.waiting ?? 0, draft: r?.draft ?? 0 };
  }));
}

export async function kpis(q: Q, module: string): Promise<DashKpi[]> {
  const t = today(), m = t.slice(0, 7), month = `${m}-01`;
  switch (module) {
    case 'boq': return [
      { label: 'BOQs in draft', value: await num(q, `SELECT count(*) v FROM boq WHERE status = 'Draft'`), href: '/d/boq' },
      { label: 'BOQs locked this month', value: await num(q, `SELECT count(*) v FROM boq WHERE status = 'Locked' AND updated_at >= $1`, [month]) },
      { label: 'Price list items', value: await num(q, `SELECT count(*) v FROM item WHERE status = 'Active'`), href: '/d/item' },
      { label: 'Prices changed in 30 days', value: await num(q, `SELECT count(*) v FROM item WHERE updated_at >= $1`, [addDays(t, -30)]) },
    ];
    case 'bill': {
      const st = await q.query(`SELECT status, count(*)::int n FROM costing GROUP BY status`);
      const n = (s: string) => st.find(x => x.status === s)?.n ?? 0;
      return [
        { label: 'With Bill', value: n('Bill draft') + n('Bill final'), href: '/d/costing' },
        { label: 'With Engineering', value: n('Engineering') },
        { label: 'With Procurement', value: n('Procurement') },
        { label: 'Sent to accounts this month', value: await num(q, `SELECT count(*) v FROM costing WHERE status = 'Sent to accounts' AND updated_at >= $1`, [month]) },
      ];
    }
    case 'projects': return [
      { label: 'Running projects', value: await num(q, `SELECT count(*) v FROM project WHERE status = 'Running'`), href: '/d/project' },
      { label: 'Behind schedule', value: await num(q, `SELECT count(*) v FROM project WHERE status = 'Running' AND schedule_days > 0`), sub: 'by the signed timeline' },
      { label: 'Tasks due today', value: await num(q, `SELECT count(*) v FROM task WHERE due_date = $1 AND status <> 'Done'`, [t]), href: '/projects/tasks' },
      { label: 'Tasks overdue', value: await num(q, `SELECT count(*) v FROM task WHERE due_date < $1 AND status <> 'Done'`, [t]) },
    ];
    case 'purchase': return [
      { label: 'Requisitions waiting', value: await num(q, `SELECT count(*) v FROM purchase_requisition WHERE status = 'In approval'`), href: '/d/purchase_requisition' },
      { label: 'Orders this month', value: tk(await num(q, `SELECT COALESCE(SUM(total),0) v FROM purchase_order WHERE status NOT IN ('Draft','Rejected','Cancelled') AND date >= $1`, [month])) },
      { label: 'Goods received today', value: await num(q, `SELECT count(*) v FROM goods_receipt WHERE date = $1`, [t]), href: '/d/goods_receipt' },
      { label: 'Paid to suppliers this month', value: tk(await num(q, `SELECT COALESCE(SUM(amount),0) v FROM supplier_payment WHERE status = 'Approved' AND date >= $1`, [month])) },
    ];
    case 'inventory': {
      const low = await num(q, `SELECT count(*) v FROM item i WHERE i.reorder_level > 0 AND COALESCE((SELECT SUM(qty) FROM stock_ledger s WHERE s.item_id = i.id), 0) < i.reorder_level`);
      return [
        { label: 'Stock value', value: tk((await positions(q)).stock), href: '/inventory/stock' },
        { label: 'Items below low-stock level', value: low, href: '/inventory/stock' },
        { label: 'Issued today', value: await num(q, `SELECT count(*) v FROM store_issue WHERE date = $1`, [t]), href: '/d/store_issue' },
        { label: 'Transfers on the way', value: await num(q, `SELECT count(*) v FROM stock_transfer WHERE status = 'Sent'`), href: '/d/stock_transfer' },
      ];
    }
    case 'accounts': {
      const p = await positions(q);
      const day = await q.one(`SELECT COALESCE(SUM(debit),0) i, COALESCE(SUM(credit),0) o FROM gl_entries WHERE posting_date = $1 AND account_id IN (SELECT id FROM account WHERE sub_type IN ('Cash','Bank'))`, [t]);
      return [
        { label: 'Cash and bank', value: tk(p.cash + p.bank), sub: `cash ${tk(p.cash)} · bank ${tk(p.bank)}`, href: '/accounts/reports/cash-book' },
        { label: 'Received today', value: tk(day?.i), sub: `paid out ${tk(day?.o)}`, href: `/accounts/reports/day-book?from=${t}&to=${t}` },
        { label: 'Clients owe', value: tk(p.receivable), href: '/accounts/reports/ageing' },
        { label: 'We owe suppliers', value: tk(p.payable), href: '/accounts/reports/ageing?kind=Payable' },
      ];
    }
    case 'hr': {
      const staff = await num(q, `SELECT count(*) v FROM employee WHERE status = 'Active'`);
      const att = await q.one(`SELECT count(*) FILTER (WHERE check_in IS NOT NULL)::int AS inn, count(*) FILTER (WHERE status = 'Late')::int AS late FROM attendance WHERE date = $1`, [t]);
      return [
        { label: 'At work today', value: `${att?.inn ?? 0} / ${staff}`, sub: `${att?.late ?? 0} late`, href: '/d/attendance' },
        { label: 'On leave today', value: await num(q, `SELECT count(*) v FROM leave_application WHERE status = 'Approved' AND $1 BETWEEN from_date AND to_date`, [t]), href: '/d/leave_application' },
        { label: 'Out on movement today', value: await num(q, `SELECT count(*) v FROM movement WHERE status = 'Approved' AND date = $1`, [t]), href: '/d/movement' },
        { label: 'Conveyance waiting', value: await num(q, `SELECT count(*) v FROM conveyance_claim WHERE status = 'In approval'`), href: '/d/conveyance_claim' },
      ];
    }
  }
  return [];
}
