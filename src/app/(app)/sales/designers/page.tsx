import Link from 'next/link';
import { page } from '@/lib/server';
import { PageHead, Status } from '@/components/ui';
import { fmtDate, today } from '@/lib/util';

export const metadata = { title: 'Designers' };

export default async function Designers() {
  const { q } = await page('sales');
  const rows = await q.query(
    `SELECT l.id, l.client_name, l.status, l.design_status, l.design_received, l.design_due, l.design_submitted, u.id AS uid, u.full_name AS designer
     FROM lead l JOIN users u ON u.id = l.designer WHERE l.status = 'Design' OR l.design_submitted >= current_date - 60 ORDER BY u.full_name, l.design_due NULLS LAST`);
  const by = new Map<string, typeof rows>();
  for (const r of rows) (by.get(r.designer) ?? by.set(r.designer, []).get(r.designer)!).push(r);
  const t = today();
  return (
    <div className="page">
      <PageHead title="Designers’ workload" />
      {!rows.length && <div className="sheet"><div className="empty">No designs are assigned. The coordinator sets the designer on a lead at the Design stage.</div></div>}
      <div className="two">
        {[...by].map(([name, list]) => {
          const active = list.filter(l => l.status === 'Design');
          return (
            <div className="sheet" key={name}>
              <header><h3>{name}</h3><span className="mute">{active.length} in hand · {active.filter(l => l.design_due && l.design_due < t).length} late</span></header>
              <table>
                <thead><tr><th>Client</th><th>Received</th><th>Due</th><th>Design</th></tr></thead>
                <tbody>{list.map(l => (
                  <tr key={l.id}><td><Link href={`/d/lead/${l.id}`}>{l.client_name}</Link></td><td>{fmtDate(l.design_received)}</td>
                    <td className={l.status === 'Design' && l.design_due && l.design_due < t ? 'err' : ''}>{fmtDate(l.design_due)}</td>
                    <td>{l.design_status ? <Status s={l.design_status} /> : ''}{l.design_submitted && <div className="help">Submitted {fmtDate(l.design_submitted)}</div>}</td></tr>
                ))}</tbody>
              </table>
            </div>
          );
        })}
      </div>
    </div>
  );
}
