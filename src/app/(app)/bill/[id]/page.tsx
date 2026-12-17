import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDoctype } from '@/doctypes';
import { COSTING_STAGES, packageCompare } from '@/doctypes/boq';
import { actionsFor, assertCanSee, loadDoc } from '@/lib/docs';
import { can } from '@/lib/auth';
import { page } from '@/lib/server';
import { PageHead, Status } from '@/components/ui';
import ActionBar from '@/components/ActionBar';
import CostingEditor from '@/components/CostingEditor';
import SidePanel from '@/components/SidePanel';
import { money, pct, tk, fmtTime, fmtDate } from '@/lib/util';
import type { Row } from '@/db';
import { billTotals, billInvoices } from '@/lib/invoice';

export const metadata = { title: 'Costing' };
const EDIT_ROLE: Record<string, string> = { 'Bill draft': 'Bill', Engineering: 'Engineering', 'Bill final': 'Bill' };

export default async function Costing({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string }> }) {
  const id = Number((await params).id);
  const { q, me, user, viewer } = await page('bill');
  const dt = getDoctype('costing');
  const d = await loadDoc(q, dt, id);
  if (!d) notFound();
  await assertCanSee(q, dt, d, viewer);
  const role = EDIT_ROLE[d.status];
  const boss = me.roles.includes('Management') || me.admin;
  const editable = !d.locked && !!role && can(me, 'bill', 'edit') && (me.roles.includes(role) || boss);
  const actions = await actionsFor(q, dt, d, user, can(me, 'bill', 'edit'));
  const units = Object.fromEntries((await q.query(`SELECT id, sym FROM unit`)).map(u => [u.id, u.sym]));
  const comp = packageCompare(d.lines as Row[]);
  const versions = await q.query(`SELECT v.*, u.full_name FROM doc_versions v LEFT JOIN users u ON u.id = v.user_id WHERE doctype = 'costing' AND doc_id = $1 ORDER BY version DESC`, [id]);
  const { v: want } = await searchParams;
  const sel = versions.find(v => String(v.version) === want);
  const diffs = sel ? (d.lines as Row[]).map(l => {
    const o = (sel.data.lines as Row[]).find(x => x.id === l.id);
    return o && (Number(o.qty) !== Number(l.qty) || Number(o.rate) !== Number(l.rate)) ? { l, o } : null;
  }).filter(Boolean) as { l: Row; o: Row }[] : [];
  const stageIdx = COSTING_STAGES.indexOf(d.status);
  // Bill against Accounts: what the bill is worth, what was invoiced, what the client paid.
  const acc = d.status === 'Sent to accounts' ? await (async () => {
    const t = await billTotals(q, id), invs = await billInvoices(q, id);
    const received = Number((await q.one(`SELECT COALESCE(SUM(total), 0) v FROM collection WHERE status = 'Approved' AND invoice = ANY($1)`, [invs.map(i => i.id)]))!.v);
    const invoiced = invs.reduce((s, i) => s + Number(i.total), 0);
    return { t, invs, received, invoiced };
  })() : null;
  return (
    <div className="page">
      <PageHead crumbs={[{ href: '/d/costing', label: 'Costings' }, ...(d.boq ? [{ href: `/boq/${d.boq}`, label: 'BOQ' }] : [])]} title={<>{d.no} · {d.title} <Status s={d.status} /></>}>
        <ActionBar dt="costing" id={id} actions={actions} />
      </PageHead>
      <ol className="tabs" style={{ listStyle: 'none', padding: 0 }}>
        {COSTING_STAGES.map((s, i) => <li key={s} style={{ padding: '10px 14px', fontWeight: i === stageIdx ? 600 : 400, color: i < stageIdx ? 'var(--green)' : i === stageIdx ? 'var(--ink)' : 'var(--mute)' }}>{i < stageIdx ? '✓ ' : ''}{s}</li>)}
      </ol>
      {role && <p className="note" style={{ marginBottom: 12 }}>At this stage {role} edits the costing{editable ? ' — that’s you' : ''}. Only the cost quantity can change; a remark is optional.</p>}
      <div className="cards">
        <div className="card"><span>BOQ value</span><b>{tk(d.total_boq)}</b></div>
        <div className="card"><span>Costed value</span><b>{tk(d.total_cost)}</b></div>
        <div className="card"><span>Margin</span><b>{tk(d.margin)}</b><small>{Number(d.total_boq) ? pct((Number(d.margin) / Number(d.total_boq)) * 100) : ''}</small></div>
        <div className="card dark"><span>Stage</span><b>{d.status}</b></div>
      </div>
      <div className="layout2">
        <div>
          <div className="sheet">
            <header><h3>By package</h3></header>
            <table><thead><tr><th>Package</th><th className="n">BOQ</th><th className="n">Cost</th><th className="n">Difference</th><th className="n">Margin</th></tr></thead>
              <tbody>{comp.map(c => <tr key={c.name}><td>{c.name}</td><td className="n">{money(c.boq)}</td><td className="n">{money(c.cost)}</td><td className={`n${c.diff < 0 ? ' err' : ''}`}>{money(c.diff)}</td><td className="n">{pct(c.margin)}</td></tr>)}</tbody></table>
          </div>
          <CostingEditor key={`${d.updated_at}${d.status}`} id={id} lines={d.lines as Row[]} editable={editable} units={units} />
          {sel && (
            <div className="sheet">
              <header><h3>Changed since v{sel.version}: {sel.label}</h3><Link className="btn ghost sm" href={`/bill/${id}`}>Close</Link></header>
              <table><thead><tr><th>SL</th><th>Description</th><th className="n">Qty then → now</th><th className="n">Rate then → now</th><th>Remark</th></tr></thead>
                <tbody>{diffs.map(({ l, o }) => <tr key={l.id}><td>{l.sl}</td><td>{String(l.description).slice(0, 80)}</td><td className="n">{o.qty} → {l.qty}</td><td className="n">{money(o.rate)} → {money(l.rate)}</td><td>{l.remark}</td></tr>)}
                  {!diffs.length && <tr><td colSpan={5} className="empty">No line changed since then.</td></tr>}</tbody></table>
            </div>
          )}
        </div>
        <div>
          {acc && <section className="panel"><h3>With Accounts</h3><div className="body">
            <dl className="facts" style={{ marginTop: 0 }}>
              <dt>Bill value with VAT</dt><dd className="n">{tk(acc.t.total)}</dd>
              <dt>Invoiced</dt><dd>{tk(acc.invoiced)}</dd>
              <dt>Left to invoice</dt><dd>{tk(acc.t.total - acc.invoiced)}</dd>
              <dt>Received</dt><dd>{tk(acc.received)}</dd>
              <dt><b>Client still owes</b></dt><dd><b>{tk(acc.invoiced - acc.received)}</b></dd>
            </dl>
            {acc.invs.map(i => <Link key={i.id} href={`/d/client_invoice/${i.id}`}><b>{i.no ?? 'Draft'}</b> {i.bill_type} · {tk(i.total)}<span className="help">{fmtDate(i.date)} · {i.status}</span></Link>)}
            {!acc.invs.length && <p className="mute">No invoice yet. Use Raise advance invoice or Raise invoice above.</p>}
          </div></section>}
          <section className="panel"><h3>Versions</h3><div className="body">
            {versions.map(v => <Link key={v.id} href={`/bill/${id}?v=${v.version}`}><b>v{v.version}</b> {v.label}<span className="help">{tk(v.data.total_cost)} · {fmtTime(v.at)}</span></Link>)}
            {!versions.length && <p className="mute">A version is saved each time the costing moves to the next desk.</p>}
          </div></section>
          <SidePanel q={q} dt="costing" id={id} />
        </div>
      </div>
    </div>
  );
}
