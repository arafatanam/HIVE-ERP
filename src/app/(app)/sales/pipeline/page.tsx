import Link from 'next/link';
import { page } from '@/lib/server';
import { STAGES } from '@/doctypes/sales';
import { PageHead } from '@/components/ui';
import { fmtDate, tk, today } from '@/lib/util';

export const metadata = { title: 'Sales pipeline' };

export default async function Pipeline({ searchParams }: { searchParams: Promise<{ who?: string; closed?: string }> }) {
  const { q } = await page('sales');
  const sp = await searchParams;
  const users = await q.query(`SELECT DISTINCT u.id, u.full_name FROM lead l JOIN users u ON u.id = l.concern_person ORDER BY u.full_name`);
  const params: unknown[] = [];
  const where = [sp.closed ? `l.updated_at > now() - interval '90 days' OR l.status NOT IN ('Win','Loss')` : `l.status NOT IN ('Win','Loss')`];
  if (sp.who) { params.push(Number(sp.who)); where.push(`l.concern_person = $${params.length}`); }
  const leads = await q.query(
    `SELECT l.id, l.no, l.client_name, l.status, l.project_type, l.expected_budget, l.proposed_value, l.next_action, l.next_action_date, u.full_name AS who, d.full_name AS designer
     FROM lead l LEFT JOIN users u ON u.id = l.concern_person LEFT JOIN users d ON d.id = l.designer WHERE (${where.join(') AND (')}) ORDER BY l.next_action_date NULLS LAST`, params);
  const lanes = sp.closed ? STAGES : STAGES.filter(s => s !== 'Win' && s !== 'Loss');
  return (
    <div className="page">
      <PageHead title="Sales pipeline">
        <Link className="btn pri" href="/d/lead/new">New lead</Link>
      </PageHead>
      <form className="filters">
        <select name="who" defaultValue={sp.who ?? ''} aria-label="Concern person"><option value="">Everyone</option>{users.map(u => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select>
        <label className="check" style={{ flex: '0 0 auto' }}><input type="checkbox" name="closed" value="1" defaultChecked={!!sp.closed} /> Show won and lost (90 days)</label>
        <button className="btn sm">Show</button>
      </form>
      <div className="board">
        {lanes.map(s => {
          const ls = leads.filter(l => l.status === s);
          const v = ls.reduce((a, l) => a + (Number(l.proposed_value) || Number(l.expected_budget) || 0), 0);
          return (
            <section className="lane" key={s}>
              <h3><span>{s}</span><span>{ls.length}</span></h3>
              {v > 0 && <div className="mute" style={{ fontSize: 12, margin: '-6px 4px 8px' }}>{tk(v)}</div>}
              {ls.map(l => (
                <Link key={l.id} href={`/d/lead/${l.id}`} className={`tile${l.next_action_date && l.next_action_date < today() && !['Win', 'Loss'].includes(s) ? ' late' : ''}`}>
                  <b style={{ fontWeight: 600 }}>{l.client_name}</b>
                  <small>{[l.project_type, l.who].filter(Boolean).join(' · ')}</small>
                  {l.next_action && <small>Next: {l.next_action}{l.next_action_date && `, ${fmtDate(l.next_action_date)}`}</small>}
                  {s === 'Design' && l.designer && <small>Designer: {l.designer}</small>}
                </Link>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
