import Link from 'next/link';
import { page } from '@/lib/server';
import { PageHead, Kpi } from '@/components/ui';
import { fmtDate, money, qty, tk } from '@/lib/util';

export const metadata = { title: 'Stock balance' };

export default async function Stock({ searchParams }: { searchParams: Promise<{ store?: string; q?: string; item?: string }> }) {
  const { q } = await page('inventory');
  const sp = await searchParams;
  const stores = await q.query(`SELECT id, name FROM store ORDER BY name`);
  const params: unknown[] = [];
  const P = (v: unknown) => { params.push(v); return `$${params.length}`; };
  const where = [`b.balance_qty <> 0`];
  if (sp.store) where.push(`b.store_id = ${P(Number(sp.store))}`);
  if (sp.q) { const s = P(`%${sp.q}%`); where.push(`(i.name ILIKE ${s} OR i.no ILIKE ${s})`); }
  const rows = await q.query(
    `WITH b AS (SELECT DISTINCT ON (item_id, store_id) item_id, store_id, balance_qty, balance_value, posting_date FROM stock_ledger ORDER BY item_id, store_id, id DESC)
     SELECT b.*, i.no, i.name AS item, u.sym, s.name AS store FROM b JOIN item i ON i.id = b.item_id JOIN store s ON s.id = b.store_id LEFT JOIN unit u ON u.id = i.unit
     WHERE ${where.join(' AND ')} ORDER BY i.name, s.name`, params);
  const total = rows.reduce((a, r) => a + (Number(r.balance_value) || 0), 0);
  const moves = sp.item ? await q.query(
    `SELECT l.*, s.name AS store, p.name AS project FROM stock_ledger l JOIN store s ON s.id = l.store_id LEFT JOIN project p ON p.id = l.project_id WHERE l.item_id = $1 ORDER BY l.id DESC LIMIT 200`, [Number(sp.item)]) : [];
  const itemName = sp.item ? await q.one(`SELECT no, name FROM item WHERE id = $1`, [Number(sp.item)]) : null;
  const keep = { ...(sp.store ? { store: sp.store } : {}), ...(sp.q ? { q: sp.q } : {}) };
  return (
    <div className="page">
      <PageHead title="Stock balance">
        <Link className="btn" href="/d/stock_count/new">Count / opening stock</Link>
        <Link className="btn pri" href="/d/store_requisition/new">Store requisition</Link>
      </PageHead>
      <form className="filters">
        <input type="search" name="q" defaultValue={sp.q ?? ''} placeholder="Find an item…" aria-label="Find an item" />
        <select name="store" defaultValue={sp.store ?? ''} aria-label="Store"><option value="">All stores and sites</option>{stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <button className="btn sm">Show</button>
      </form>
      <div className="kpis"><Kpi label="Stock value" value={tk(total)} /><Kpi label="Items in stock" value={new Set(rows.map(r => r.item_id)).size} /></div>
      {itemName && (
        <div className="sheet">
          <header><h3>Movements: {itemName.no} · {itemName.name}</h3><Link className="btn ghost sm" href={`?${new URLSearchParams(keep)}`}>Close</Link></header>
          <div className="scroll"><table>
            <thead><tr><th>Date</th><th>Document</th><th>Store</th><th>Project</th><th className="n">In / out</th><th className="n">Rate</th><th className="n">Value</th><th className="n">Balance</th><th className="n">Balance value</th></tr></thead>
            <tbody>{moves.map(m => (
              <tr key={m.id}><td>{fmtDate(m.posting_date)}</td><td><Link href={`/d/${m.voucher_doctype}/${m.voucher_id}`}>{m.voucher_no}</Link></td><td>{m.store}</td><td>{m.project}</td>
                <td className={`n${Number(m.qty) < 0 ? ' err' : ''}`}>{qty(m.qty)}</td><td className="n">{money(m.rate)}</td><td className="n">{money(m.value)}</td><td className="n">{qty(m.balance_qty)}</td><td className="n">{money(m.balance_value)}</td></tr>
            ))}</tbody>
          </table></div>
        </div>
      )}
      <div className="sheet">
        <table>
          <thead><tr><th>Item</th><th>Store / site</th><th className="n">Quantity</th><th>Unit</th><th className="n">Average rate</th><th className="n">Value</th><th>Last movement</th></tr></thead>
          <tbody>
            {rows.map(r => (
              <tr key={`${r.item_id}-${r.store_id}`}>
                <td><Link href={`?${new URLSearchParams({ ...keep, item: String(r.item_id) })}`}><span className="code">{r.no}</span> {r.item}</Link></td>
                <td>{r.store}</td><td className="n">{qty(r.balance_qty)}</td><td>{r.sym}</td>
                <td className="n">{money(Number(r.balance_qty) ? Number(r.balance_value) / Number(r.balance_qty) : 0)}</td><td className="n">{money(r.balance_value)}</td><td className="mute">{fmtDate(r.posting_date)}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="empty">No stock. Receive goods against a PO, or enter opening stock with a stock count.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
