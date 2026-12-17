'use client';
// Interactive settings screens.
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { saveCompany, saveAccountRoles, saveUser, saveRole, saveChain, createApiKey, revokeApiKey, importQuantFile, importCsvFile } from '@/app/(app)/settings/actions';
import { fmtTime } from '@/lib/util';

type Row = Record<string, any>;
function useRun() {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; error?: string; data?: any }>, ok = 'Saved.', after?: (d: any) => void) => start(async () => {
    const r = await fn();
    setMsg(r.ok ? { ok: true, text: ok } : { ok: false, text: r.error! });
    if (r.ok) { after?.(r.data); router.refresh(); }
  });
  const note = msg && <div className={msg.ok ? 'ok-box' : 'error-box'} role="status" style={{ margin: 0 }}>{msg.text}</div>;
  return { run, busy, note };
}

const COMPANY_FIELDS: [string, string, string?][] = [
  ['company', 'Company name'], ['email', 'Email'], ['phone', 'Phone'], ['address', 'Address'], ['currency', 'Currency'], ['bin', 'Our BIN (on invoices)'], ['bank_details', 'Bank details on invoices (separate lines with ;)'],
  ['fiscal_year_start_month', 'Financial year starts in month (1–12)', 'number'], ['vat_pct', 'Default VAT %', 'number'], ['ait_pct', 'Default AIT %', 'number'],
  ['cs_threshold', 'Comparative statement needed above (BDT)', 'number'], ['overhead_pct', 'Overhead fund: default % of every collection (each project can change it)', 'number'], ['work_start', 'Office starts (HH:MM)'], ['grace_minutes', 'Late after (minutes of grace)', 'number'],
  ['weekend', 'Weekend days (0 = Sunday … 5 = Friday, 6 = Saturday; comma-separated)'], ['ping_minutes', 'On-duty location every (minutes)', 'number'],
  ['office_lat', 'Office latitude', 'number'], ['office_lng', 'Office longitude', 'number'], ['office_radius_m', 'Office check-in radius (m)', 'number'],
];

export function CompanyForm({ c }: { c: Row }) {
  const [v, setV] = useState<Row>({ ...c, weekend: (c.weekend ?? []).join(', ') });
  const { run, busy, note } = useRun();
  return (
    <div className="sheet pad stack">
      <div className="grid3">
        {COMPANY_FIELDS.map(([k, label, type]) => <label key={k}>{label}<input type={type === 'number' ? 'text' : 'text'} inputMode={type === 'number' ? 'decimal' : undefined} value={v[k] ?? ''} onChange={e => setV(x => ({ ...x, [k]: e.target.value }))} /></label>)}
        <label className="check"><input type="checkbox" checked={!!v.auto_top_sheet} onChange={e => setV(x => ({ ...x, auto_top_sheet: e.target.checked }))} />Make the PO top sheet automatically when a project’s POs are all approved</label>
      </div>
      <div className="row"><button className="btn pri" disabled={busy} onClick={() => run(() => saveCompany(v))}>Save</button>{note}</div>
    </div>
  );
}

export function AccountRolesForm({ roles, map, accounts }: { roles: Record<string, string>; map: Record<string, number>; accounts: Row[] }) {
  const [v, setV] = useState<Record<string, number | null>>(map);
  const { run, busy, note } = useRun();
  return (
    <div className="sheet pad stack">
      <div className="grid2">
        {Object.entries(roles).map(([k, label]) => (
          <label key={k}>{label}<select value={v[k] ?? ''} onChange={e => setV(x => ({ ...x, [k]: e.target.value ? Number(e.target.value) : null }))}>
            <option value="">—</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.no} {a.name}</option>)}</select></label>
        ))}
      </div>
      <div className="row"><button className="btn pri" disabled={busy} onClick={() => run(() => saveAccountRoles(v))}>Save</button>{note}</div>
    </div>
  );
}

export function Users({ users, roles, employees }: { users: Row[]; roles: string[]; employees: Row[] }) {
  const [edit, setEdit] = useState<Row | null>(null);
  const { run, busy, note } = useRun();
  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}><button className="btn pri" onClick={() => setEdit({ id: null, username: '', full_name: '', email: '', roles: ['Employee'], employee_id: null, own_projects_only: false, active: true })}>New user</button>{note}</div>
      <div className="sheet"><table>
        <thead><tr><th>Username</th><th>Name</th><th>Roles</th><th>Employee</th><th>Projects</th><th>Status</th><th /></tr></thead>
        <tbody>{users.map(u => (
          <tr key={u.id}><td className="code">{u.username}</td><td>{u.full_name}</td><td>{u.roles.join(', ')}</td><td>{u.emp_name}</td><td>{u.own_projects_only ? 'Own projects only' : 'All'}</td>
            <td>{u.active ? <span className="st active">Active</span> : <span className="st inactive">Inactive</span>}</td>
            <td className="acts"><button className="btn ghost sm" onClick={() => setEdit({ ...u, password: '' })}>Edit</button></td></tr>
        ))}</tbody>
      </table></div>
      {edit && (
        <div className="ov" onClick={e => e.target === e.currentTarget && setEdit(null)}>
          <div className="dlg mid" role="dialog" aria-modal="true" aria-label="User">
            <h2>{edit.id ? edit.full_name : 'New user'}</h2>
            <form onSubmit={e => { e.preventDefault(); run(() => saveUser(edit.id, edit as any), 'Saved.', () => setEdit(null)); }}>
              <div className="grid2">
                <label>Username<input value={edit.username} onChange={e => setEdit({ ...edit, username: e.target.value })} required autoComplete="off" /></label>
                <label>Full name<input value={edit.full_name} onChange={e => setEdit({ ...edit, full_name: e.target.value })} required /></label>
                <label>Email<input type="email" value={edit.email ?? ''} onChange={e => setEdit({ ...edit, email: e.target.value })} /></label>
                <label>{edit.id ? 'New password (leave empty to keep)' : 'First password'}<input type="password" value={edit.password ?? ''} onChange={e => setEdit({ ...edit, password: e.target.value })} autoComplete="new-password" minLength={8} required={!edit.id} /></label>
                <label>Employee record<select value={edit.employee_id ?? ''} onChange={e => setEdit({ ...edit, employee_id: e.target.value ? Number(e.target.value) : null })}><option value="">—</option>{employees.map(x => <option key={x.id} value={x.id}>{x.no} {x.full_name}</option>)}</select></label>
              </div>
              <fieldset style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 12 }}><legend>Roles</legend>
                <div className="grid3">{roles.map(r => <label key={r} className="check" style={{ fontWeight: 400 }}><input type="checkbox" checked={edit.roles.includes(r)} onChange={e => setEdit({ ...edit, roles: e.target.checked ? [...edit.roles, r] : edit.roles.filter((x: string) => x !== r) })} />{r}</label>)}</div>
              </fieldset>
              <label className="check" style={{ fontWeight: 400 }}><input type="checkbox" checked={edit.own_projects_only} onChange={e => setEdit({ ...edit, own_projects_only: e.target.checked })} />Sees only projects they are in charge of or on the team of</label>
              <label className="check" style={{ fontWeight: 400 }}><input type="checkbox" checked={edit.active} onChange={e => setEdit({ ...edit, active: e.target.checked })} />Can sign in</label>
              <div className="row end"><button type="button" className="btn ghost" onClick={() => setEdit(null)}>Cancel</button><button className="btn pri" disabled={busy}>Save</button></div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}

export function RolesMatrix({ roles, modules, actions }: { roles: Row[]; modules: { key: string; label: string }[]; actions: string[] }) {
  const [sel, setSel] = useState(roles[0]?.name ?? '');
  const [draft, setDraft] = useState<Row | null>(null);
  const { run, busy, note } = useRun();
  const role = draft ?? roles.find(r => r.name === sel);
  const toggle = (m: string, a: string) => { const base = draft ?? { ...role, perms: structuredClone(role!.perms) }; const cur: string[] = base.perms[m] ?? []; base.perms[m] = cur.includes(a) ? cur.filter(x => x !== a) : [...cur, a]; setDraft({ ...base }); };
  return (
    <div className="layout2" style={{ gridTemplateColumns: '260px minmax(0,1fr)' }}>
      <div className="panel"><div className="body">
        {roles.map(r => <button key={r.name} className={`btn ${r.name === sel && !draft?.isNew ? 'pri' : 'ghost'} sm`} style={{ justifyContent: 'flex-start' }} onClick={() => { setSel(r.name); setDraft(null); }}>{r.name}</button>)}
        <button className="btn sm" onClick={() => setDraft({ name: '', description: '', perms: {}, isNew: true })}>+ New role</button>
      </div></div>
      {role && (
        <div className="sheet pad stack">
          {draft?.isNew ? <label>Role name<input value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label> : <h3>{role.name}</h3>}
          <label>Description<input value={role.description ?? ''} onChange={e => setDraft({ ...(draft ?? { ...role, perms: structuredClone(role.perms) }), description: e.target.value })} /></label>
          <table>
            <thead><tr><th>Module</th>{actions.map(a => <th key={a} className="c">{a}</th>)}</tr></thead>
            <tbody>{modules.map(m => <tr key={m.key}><td>{m.label}</td>{actions.map(a => <td key={a} className="c"><input type="checkbox" style={{ width: 18, minHeight: 18 }} aria-label={`${m.label} ${a}`} disabled={role.name === 'Administrator'} checked={role.name === 'Administrator' || !!role.perms[m.key]?.includes(a)} onChange={() => toggle(m.key, a)} /></td>)}</tr>)}</tbody>
          </table>
          <p className="note">Approval steps are signed by role, whatever the module rights. Every signed-in person can use My page and check-in.</p>
          <div className="row"><button className="btn pri" disabled={busy || !draft} onClick={() => run(() => saveRole(draft!.name, draft!.perms, draft!.description ?? '', !!draft!.isNew), 'Saved.', () => { setSel(draft!.name); setDraft(null); })}>Save</button>{note}</div>
        </div>
      )}
    </div>
  );
}

export function ChainEditor({ doctype, label, chain, roles, users }: { doctype: string; label: string; chain: { steps: Row[]; active: boolean } | null; roles: string[]; users: Row[] }) {
  const [steps, setSteps] = useState<Row[]>(chain?.steps ?? []);
  const [active, setActive] = useState(chain?.active ?? true);
  const [dirty, setDirty] = useState(false);
  const { run, busy, note } = useRun();
  const set = (i: number, k: string, v: any) => { setDirty(true); setSteps(s => s.map((x, j) => (j === i ? { ...x, [k]: v } : x))); };
  return (
    <div className="sheet">
      <header><h3>{label}</h3><label className="check" style={{ fontWeight: 400 }}><input type="checkbox" checked={active} onChange={e => { setDirty(true); setActive(e.target.checked); }} />Needs approval</label></header>
      <div className="scroll"><table className="grid-table">
        <thead><tr><th>#</th><th>Step name</th><th>Signed by role</th><th>…or a person</th><th>Can edit</th><th className="n">Only above (BDT)</th><th /></tr></thead>
        <tbody>
          {steps.map((s, i) => (
            <tr key={i}>
              <td className="rownum">{i + 1}</td>
              <td><input value={s.label ?? ''} onChange={e => set(i, 'label', e.target.value)} aria-label="Step name" /></td>
              <td><select value={s.role ?? ''} onChange={e => set(i, 'role', e.target.value || null)} aria-label="Role"><option value="">—</option>{roles.map(r => <option key={r}>{r}</option>)}</select></td>
              <td><select value={s.user_id ?? ''} onChange={e => set(i, 'user_id', e.target.value ? Number(e.target.value) : null)} aria-label="Person"><option value="">—</option>{users.map(u => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></td>
              <td className="c"><input type="checkbox" style={{ width: 18, minHeight: 18 }} checked={!!s.can_edit} onChange={e => set(i, 'can_edit', e.target.checked)} aria-label="Can edit" /></td>
              <td><input inputMode="decimal" style={{ width: 120, textAlign: 'right' }} value={s.min_amount ?? ''} onChange={e => set(i, 'min_amount', e.target.value)} aria-label="Minimum amount" /></td>
              <td className="acts">
                <button className="icon" disabled={i === 0} onClick={() => { setDirty(true); setSteps(s => { const n = [...s]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; }); }} aria-label="Move up">↑</button>
                <button className="icon" data-act="delStep" onClick={() => { setDirty(true); setSteps(s => s.filter((_, j) => j !== i)); }} aria-label="Remove step">✕</button>
              </td>
            </tr>
          ))}
          {!steps.length && <tr><td colSpan={7} className="empty">No steps: documents are approved as soon as they are sent.</td></tr>}
        </tbody>
      </table></div>
      <footer>
        <button className="btn sm" onClick={() => { setDirty(true); setSteps(s => [...s, { label: '', role: null, user_id: null, can_edit: false, min_amount: null }]); }}>+ Add step</button>
        <div className="row">{note}<button className="btn pri sm" disabled={busy || !dirty} onClick={() => run(() => saveChain(doctype, steps as any, active), 'Saved.', () => setDirty(false))}>Save chain</button></div>
      </footer>
    </div>
  );
}

export function ApiKeys({ keys, users, me }: { keys: Row[]; users: Row[]; me: number }) {
  const [name, setName] = useState(''), [uid, setUid] = useState(me), [shown, setShown] = useState('');
  const { run, busy, note } = useRun();
  return (
    <>
      <div className="sheet pad stack">
        <div className="grid3">
          <label>Name<input value={name} onChange={e => setName(e.target.value)} placeholder="Accounting sync" /></label>
          <label>Acts as<select value={uid} onChange={e => setUid(Number(e.target.value))}>{users.map(u => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></label>
          <div style={{ alignSelf: 'end' }}><button className="btn pri" disabled={busy} onClick={() => run(() => createApiKey(name, uid), 'Key created.', k => { setShown(k); setName(''); })}>Create key</button></div>
        </div>
        {note}
        {shown && <div className="banner warn" style={{ display: 'block' }}><b>Copy this key now. It is not shown again.</b><div className="code" style={{ marginTop: 6, wordBreak: 'break-all', userSelect: 'all' }}>{shown}</div></div>}
        <p className="note">The key carries the rights of the person it acts as. Send it as <code>Authorization: Bearer &lt;key&gt;</code>.</p>
      </div>
      <div className="sheet"><table>
        <thead><tr><th>Name</th><th>Key starts</th><th>Acts as</th><th>Created</th><th>Last used</th><th /></tr></thead>
        <tbody>{keys.map(k => (
          <tr key={k.id}><td>{k.name}</td><td className="code">hive_{k.prefix}_…</td><td>{k.full_name}</td><td>{fmtTime(k.created_at)}</td><td>{fmtTime(k.last_used_at)}</td>
            <td className="acts">{k.revoked ? <span className="st cancelled">Revoked</span> : <button className="btn ghost sm dan" onClick={() => confirm('Revoke this key? Anything using it stops working.') && run(() => revokeApiKey(k.id), 'Revoked.')}>Revoke</button>}</td></tr>
        ))}{!keys.length && <tr><td colSpan={6} className="empty">No keys.</td></tr>}</tbody>
      </table></div>
    </>
  );
}

export function Imports({ csvTypes }: { csvTypes: { key: string; label: string }[] }) {
  const { run, busy, note } = useRun();
  const [report, setReport] = useState<Row | null>(null);
  const [dt, setDt] = useState(csvTypes[0]?.key ?? '');
  const read = (f: File | undefined, then: (t: string) => void) => { if (!f) return; if (f.size > 20_000_000) { alert('Files up to 20 MB.'); return; } f.text().then(then); };
  return (
    <div className="two">
      <div className="sheet pad stack">
        <h3>HIVE Quant backup</h3>
        <p className="note">In HIVE Quant: Management → Settings → Download backup. The file brings units, categories, the price list with its history, packages, analyses and project BOQs. Codes that already exist here are skipped.</p>
        <label className="btn" style={{ cursor: 'pointer', justifySelf: 'start' }}>Choose the backup file<input type="file" accept=".json,application/json" hidden onChange={e => read(e.target.files?.[0], t => run(() => importQuantFile(t), 'Imported.', setReport))} /></label>
      </div>
      <div className="sheet pad stack">
        <h3>A list from a spreadsheet (CSV)</h3>
        <p className="note">Save the sheet as CSV. The first row holds the column names, matching the field labels (for example Name, Party type, Phone).</p>
        <label>Import into<select value={dt} onChange={e => setDt(e.target.value)}>{csvTypes.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
        <label className="btn" style={{ cursor: 'pointer', justifySelf: 'start' }}>Choose the CSV file<input type="file" accept=".csv,text/csv" hidden onChange={e => read(e.target.files?.[0], t => run(() => importCsvFile(dt, t), 'Imported.', setReport))} /></label>
      </div>
      <div style={{ gridColumn: '1 / -1' }}>
        {busy && <p className="mute">Importing…</p>}{note}
        {report && <pre className="sheet pad" style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{JSON.stringify(report, null, 2)}</pre>}
      </div>
    </div>
  );
}
