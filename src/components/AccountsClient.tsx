'use client';
// Small interactive pieces of the Accounts pages: bank reconciliation, year-end closing, sync settings.
import DateInput from '@/components/DateInput';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { setCleared, closeYear, saveSync, sendNow, retryFailed } from '@/app/(app)/accounts/actions';
import { fmtDate, money, today } from '@/lib/util';

type Row = Record<string, any>;

export function Reconcile({ rows, bookBalance, clearedBalance }: { rows: Row[]; bookBalance: number; clearedBalance: number }) {
  const router = useRouter();
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [on, setOn] = useState(today());
  const [stmt, setStmt] = useState('');
  const [err, setErr] = useState('');
  const [busy, start] = useTransition();
  const pending = rows.filter(r => !r.cleared_on);
  const picked = pending.filter(r => sel.has(r.id)).reduce((a, r) => a + Number(r.debit) - Number(r.credit), 0);
  const after = clearedBalance + picked;
  const run = (ids: number[], date: string | null) => start(async () => {
    setErr('');
    const r = await setCleared(ids, date);
    if (!r.ok) setErr(r.error); else { setSel(new Set()); router.refresh(); }
  });
  return (
    <>
      <div className="kpis">
        <div className="card"><span>Balance in our books</span><b>{money(bookBalance)}</b></div>
        <div className="card"><span>Cleared by the bank</span><b>{money(clearedBalance)}</b><small>After the ticked lines: {money(after)}</small></div>
        <div className="card"><span>Bank statement balance</span><input inputMode="decimal" value={stmt} onChange={e => setStmt(e.target.value)} placeholder="Type it in" aria-label="Bank statement balance" style={{ marginTop: 6 }} />
          {stmt && <small className={Math.abs(Number(stmt.replace(/,/g, '')) - after) < 0.01 ? '' : 'err'}>Difference {money(Number(stmt.replace(/,/g, '')) - after)}</small>}</div>
      </div>
      {err && <div className="error-box">{err}</div>}
      <div className="sheet">
        <header><h3>Not yet cleared ({pending.length})</h3>
          <div className="row"><label className="row" style={{ gap: 6 }}>Cleared on<DateInput value={on} onChange={v => setOn(v ?? '')} style={{ width: 170 }} /></label>
            <button className="btn pri sm" disabled={!sel.size || busy} onClick={() => run([...sel], on)}>Mark {sel.size || ''} cleared</button></div></header>
        <div className="scroll"><table>
          <thead><tr><th><input type="checkbox" aria-label="Tick all" checked={!!pending.length && sel.size === pending.length} onChange={e => setSel(e.target.checked ? new Set(pending.map(r => r.id)) : new Set())} style={{ width: 18, minHeight: 18 }} /></th><th>Date</th><th>Document</th><th>Party</th><th>Narration</th><th className="n">Deposit</th><th className="n">Withdrawal</th></tr></thead>
          <tbody>
            {pending.map(r => (
              <tr key={r.id}>
                <td><input type="checkbox" checked={sel.has(r.id)} onChange={e => setSel(s => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} aria-label={`Tick ${r.voucher_no}`} style={{ width: 18, minHeight: 18 }} /></td>
                <td>{fmtDate(r.posting_date)}</td><td>{r.voucher_no}</td><td>{r.party_name}</td><td>{r.remarks}</td>
                <td className="n">{Number(r.debit) ? money(r.debit) : ''}</td><td className="n">{Number(r.credit) ? money(r.credit) : ''}</td>
              </tr>
            ))}
            {!pending.length && <tr><td colSpan={7} className="empty">Everything is cleared.</td></tr>}
          </tbody>
        </table></div>
      </div>
      <div className="sheet">
        <header><h3>Recently cleared</h3></header>
        <div className="scroll"><table><tbody>
          {rows.filter(r => r.cleared_on).slice(0, 50).map(r => (
            <tr key={r.id}><td>{fmtDate(r.posting_date)}</td><td>{r.voucher_no}</td><td>{r.remarks}</td><td className="n">{money(Number(r.debit) - Number(r.credit))}</td><td className="mute">Cleared {fmtDate(r.cleared_on)}</td>
              <td><button className="btn ghost sm" disabled={busy} onClick={() => run([r.id], null)}>Undo</button></td></tr>
          ))}
        </tbody></table></div>
      </div>
    </>
  );
}

export function CloseYear({ years }: { years: { start: number; label: string; closed: boolean }[] }) {
  const router = useRouter();
  const [msg, setMsg] = useState('');
  const [busy, start] = useTransition();
  return (
    <div className="sheet">
      <table><tbody>
        {years.map(y => (
          <tr key={y.start}><td>{y.label}</td><td>{y.closed ? <span className="st approved">Closed</span> : <span className="st draft">Open</span>}</td>
            <td className="acts">{!y.closed && <button className="btn sm" disabled={busy} onClick={() => confirm(`Close ${y.label}? Its income and expenses move to retained earnings. Post every entry for the year first.`) && start(async () => { const r = await closeYear(y.start); setMsg(r.ok ? `Posted ${r.data}.` : r.error); router.refresh(); })}>Close the year</button>}</td></tr>
        ))}
      </tbody></table>
      {msg && <footer><span>{msg}</span></footer>}
    </div>
  );
}

export function SyncSettingsForm({ url, enabled, hasSecret }: { url: string; enabled: boolean; hasSecret: boolean }) {
  const router = useRouter();
  const [u, setU] = useState(url), [on, setOn] = useState(enabled), [secret, setSecret] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, start] = useTransition();
  return (
    <div className="sheet pad stack">
      <label>Webhook address of the accounting software<input value={u} onChange={e => setU(e.target.value)} placeholder="https://…" /></label>
      <label>Signing secret {hasSecret && <span className="help">A secret is saved. Leave empty to keep it.</span>}<input type="password" value={secret} onChange={e => setSecret(e.target.value)} autoComplete="new-password" /></label>
      <label className="check" style={{ fontWeight: 400 }}><input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} />Send postings automatically</label>
      <div className="row">
        <button className="btn pri" disabled={busy} onClick={() => start(async () => { const r = await saveSync({ webhook_url: u, secret, enabled: on }); setMsg(r.ok ? 'Saved.' : r.error); setSecret(''); router.refresh(); })}>Save</button>
        <button className="btn" disabled={busy} onClick={() => start(async () => { const r = await sendNow(); setMsg(r.ok ? (r.data.skipped ? 'Sync is off or has no address.' : `Sent ${r.data.sent}, failed ${r.data.failed}.`) : r.error); router.refresh(); })}>Send now</button>
        <button className="btn ghost" disabled={busy} onClick={() => start(async () => { await retryFailed(); router.refresh(); })}>Retry failed</button>
        {msg && <span className="mute">{msg}</span>}
      </div>
    </div>
  );
}
