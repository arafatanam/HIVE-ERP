'use client';
import DateInput from '@/components/DateInput';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { applyLeave, applyMovement, applyConveyance } from '@/app/(app)/me/actions';
import { today } from '@/lib/util';

function Box({ title, run, children }: { title: string; run: (f: FormData) => Promise<{ ok: boolean; error?: string }>; children: React.ReactNode }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, start] = useTransition();
  return (
    <form className="sheet pad stack" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget), form = e.currentTarget; start(async () => { const r = await run(f); setMsg(r.ok ? { ok: true, text: 'Sent for approval.' } : { ok: false, text: (r as any).error }); if (r.ok) { form.reset(); router.refresh(); } }); }}>
      <h3>{title}</h3>
      {children}
      {msg && <div className={msg.ok ? 'ok-box' : 'error-box'}>{msg.text}</div>}
      <button className="btn pri" disabled={busy}>{busy ? 'Sending…' : 'Send for approval'}</button>
    </form>
  );
}

export function LeaveForm({ types, colleagues }: { types: { id: number; name: string; left: number | null; cover: boolean }[]; colleagues: { id: number; name: string }[] }) {
  const [type, setType] = useState('');
  const cover = types.find(t => String(t.id) === type)?.cover;
  return (
    <Box title="Apply for leave" run={applyLeave}>
      <label>Leave type<select name="leave_type" required value={type} onChange={e => setType(e.target.value)}><option value="" disabled>Choose…</option>{types.map(t => <option key={t.id} value={t.id}>{t.name}{t.left != null ? ` (${t.left} left)` : ''}</option>)}</select></label>
      {cover && <label>Cover (colleague who does your work meanwhile; they agree first)<select name="cover" required defaultValue=""><option value="" disabled>Choose…</option>{colleagues.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
      <div className="grid2"><label>From<DateInput name="from_date" required defaultValue={today()} /></label><label>To<DateInput name="to_date" required defaultValue={today()} /></label></div>
      <label>Reason<input name="reason" required /></label>
    </Box>
  );
}

/** Conveyance: pick from and to from HR's fare list; the amount is HR's, not typed. */
export function ConveyanceForm({ routes, projects }: { routes: { id: number; from_place: string; to_place: string; mode: string; amount: string; both_ways: boolean }[]; projects: { id: number; name: string }[] }) {
  const [from, setFrom] = useState(''), [to, setTo] = useState(''), [trips, setTrips] = useState('1');
  const places = [...new Set(routes.flatMap(r => (r.both_ways ? [r.from_place, r.to_place] : [r.from_place])))].sort();
  const options = routes.filter(r => (r.from_place === from && r.to_place === to) || (r.both_ways && r.to_place === from && r.from_place === to));
  const dests = [...new Set(routes.flatMap(r => (r.from_place === from ? [r.to_place] : r.both_ways && r.to_place === from ? [r.from_place] : [])))].sort();
  const [route, setRoute] = useState('');
  const chosen = options.find(r => String(r.id) === route) ?? (options.length === 1 ? options[0] : undefined);
  if (!routes.length) return <div className="sheet pad"><h3>Conveyance</h3><p className="mute">HR has not set up any routes yet.</p></div>;
  return (
    <Box title="Conveyance bill" run={applyConveyance}>
      <div className="grid3">
        <label>Date<DateInput name="date" required defaultValue={today()} /></label>
        <label>From<select required value={from} onChange={e => { setFrom(e.target.value); setTo(''); setRoute(''); }}><option value="" disabled>Choose…</option>{places.map(p => <option key={p}>{p}</option>)}</select></label>
        <label>To<select required value={to} onChange={e => { setTo(e.target.value); setRoute(''); }} disabled={!from}><option value="" disabled>Choose…</option>{dests.map(p => <option key={p}>{p}</option>)}</select></label>
      </div>
      {options.length > 1 && <label>By<select value={route} onChange={e => setRoute(e.target.value)} required><option value="" disabled>Choose…</option>{options.map(r => <option key={r.id} value={r.id}>{r.mode} · ৳{Number(r.amount)}</option>)}</select></label>}
      <input type="hidden" name="route" value={chosen?.id ?? ''} />
      <div className="grid3">
        <label>Trips<input name="trips" inputMode="numeric" value={trips} onChange={e => setTrips(e.target.value.replace(/\D/g, ''))} required /></label>
        <label>Project<select name="project" defaultValue=""><option value="">— none —</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label>Amount<div className="ro">{chosen ? `৳ ${(Number(chosen.amount) * (Number(trips) || 1)).toLocaleString('en-IN')} (${chosen.mode})` : '—'}</div></label>
      </div>
      <label>Purpose<input name="purpose" required placeholder="e.g. site visit, material pickup" /></label>
    </Box>
  );
}

export function MovementForm() {
  return (
    <Box title="Out of office (movement)" run={applyMovement}>
      <div className="grid3"><label>Date<DateInput name="date" required defaultValue={today()} /></label><label>From<input type="time" name="from_time" required /></label><label>To<input type="time" name="to_time" required /></label></div>
      <label>Place<input name="place" /></label>
      <label>Purpose<input name="purpose" required /></label>
    </Box>
  );
}
