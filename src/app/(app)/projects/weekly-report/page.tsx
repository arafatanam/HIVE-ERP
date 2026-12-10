import Link from 'next/link';
import { page } from '@/lib/server';
import { weeklyReport, profitOf } from '@/lib/weekly';
import { company } from '@/lib/core';
import { PageHead } from '@/components/ui';
import Letterhead from '@/components/Letterhead';
import PrintButton from '@/components/PrintButton';
import { fmtDate, money, today } from '@/lib/util';

export const metadata = { title: 'Weekly project report' };

export default async function Weekly() {
  const { q } = await page('projects');
  const r = await weeklyReport(q);
  const c = await company(q);
  return (
    <div className="page">
      <div className="no-print"><PageHead title="Weekly project report"><a className="btn" href="/api/reports/weekly">Excel</a></PageHead></div>
      <PrintButton />
      <div className="print-only"><Letterhead c={c} /></div>
      <h2 style={{ marginBottom: 4 }}>Project report</h2>
      <p className="mute" style={{ marginBottom: 16 }}>Reporting date {fmtDate(today())}. Projects marked “leave out of totals” are listed but not added up.</p>
      {r.groups.map(g => (
        <div className="sheet" key={g.key}>
          <header><h3>{g.label}</h3><span className="mute">{g.rows.length}</span></header>
          <div className="scroll"><table>
            <thead><tr><th>Code</th><th>Project</th><th>In-charge</th><th>Scope</th><th className="n">Value</th><th className="n">Cost</th><th className="n">Profit</th><th className="n">Received</th><th>Next bill</th><th>Start</th><th>Completion</th><th>Progress</th><th>Observations</th></tr></thead>
            <tbody>
              {g.rows.map(p => (
                <tr key={p.id} style={p.exclude_from_totals ? { color: 'var(--mute)' } : undefined}>
                  <td className="code"><Link href={`/d/project/${p.id}`}>{p.no}</Link></td><td>{p.name}<div className="help">{p.client_name}</div></td><td>{p.incharge_name}</td>
                  <td style={{ maxWidth: 220 }}>{p.scope_of_work}</td>
                  <td className="n">{money(p.project_value)}</td><td className="n">{money(p.project_cost)}</td><td className="n">{money(p.approx_profit)}</td><td className="n">{money(p.payment_received)}</td>
                  <td>{fmtDate(p.next_bill_date)}</td><td>{fmtDate(p.start_date)}</td><td>{fmtDate(p.expected_completion ?? p.completion_date)}</td>
                  <td style={{ maxWidth: 240 }}>{p.progress_pct != null && <b>{Math.round(p.progress_pct)}%</b>} {p.trades}</td><td style={{ maxWidth: 240 }}>{p.observations}</td>
                </tr>
              ))}
              {!g.rows.length && <tr><td colSpan={13} className="empty">None.</td></tr>}
            </tbody>
            {!!g.rows.length && <tfoot><tr><td colSpan={4} className="n"><b>Total</b></td><td className="n"><b>{money(g.totals.value)}</b></td><td className="n"><b>{money(g.totals.cost)}</b></td><td className="n"><b>{money(g.totals.profit)}</b></td><td className="n"><b>{money(g.totals.received)}</b></td><td colSpan={5} /></tr></tfoot>}
          </table></div>
        </div>
      ))}
      <div className="sheet"><div className="totals" style={{ maxWidth: 560 }}>
        <div><span>All projects: value</span><span>{money(r.grand.value)}</span></div><div><span>Cost</span><span>{money(r.grand.cost)}</span></div>
        <div><span>Payment received</span><span>{money(r.grand.received)}</span></div><div><span>Approx. profit</span><span>{money(r.grand.profit)}</span></div>
      </div></div>
      <div className="sheet">
        <header><h3>Potential projects (BOQ submitted, waiting)</h3></header>
        <div className="scroll"><table>
          <thead><tr><th>Project</th><th>Status</th><th className="n">Value</th><th className="n">Cost</th><th className="n">Profit</th><th>Source</th><th>Concern person</th><th>Submitted</th></tr></thead>
          <tbody>{r.potential.map(l => <tr key={l.id}><td><Link href={`/d/lead/${l.id}`}>{l.client_name}</Link></td><td>{l.quotation_status}</td><td className="n">{money(l.proposed_value)}</td><td className="n">{money(l.estimated_cost)}</td><td className="n">{money(profitOf(l))}</td><td>{l.source}</td><td>{l.who}</td><td>{fmtDate(l.quotation_submitted)}</td></tr>)}
            {!r.potential.length && <tr><td colSpan={8} className="empty">None.</td></tr>}</tbody>
        </table></div>
      </div>
      <div className="sheet">
        <header><h3>Upcoming projects (before BOQ)</h3></header>
        <div className="scroll"><table>
          <thead><tr><th>Project</th><th>Proposed work</th><th className="n">Value</th><th className="n">Est. cost</th><th>Design</th><th>Quotation</th><th>Source</th><th>Follow-up / response</th><th>Concern person</th><th>Remarks</th></tr></thead>
          <tbody>{r.upcoming.map(l => <tr key={l.id}><td><Link href={`/d/lead/${l.id}`}>{l.client_name}</Link><div className="help">{l.status}</div></td><td style={{ maxWidth: 240 }}>{l.proposed_work}</td><td className="n">{money(l.proposed_value ?? l.expected_budget)}</td><td className="n">{money(l.estimated_cost)}</td><td>{l.design_status}</td><td>{l.quotation_status}</td><td>{l.source}</td><td style={{ maxWidth: 220 }}>{l.client_response ?? l.next_action}</td><td>{l.who}</td><td style={{ maxWidth: 200 }}>{l.remarks}</td></tr>)}
            {!r.upcoming.length && <tr><td colSpan={10} className="empty">None.</td></tr>}</tbody>
        </table></div>
      </div>
      <div className="sheet" style={{ maxWidth: 420 }}>
        <header><h3>Synopsis</h3></header>
        <table><tbody>{r.synopsis.map(s => <tr key={s.label}><td>{s.label}</td><td className="n">{s.n}</td></tr>)}</tbody></table>
      </div>
    </div>
  );
}
