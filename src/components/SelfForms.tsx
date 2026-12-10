'use client';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { applyLeave, applyMovement } from '@/app/(app)/me/actions';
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

export function LeaveForm({ types }: { types: { id: number; name: string; left: number | null }[] }) {
  return (
    <Box title="Apply for leave" run={applyLeave}>
      <label>Leave type<select name="leave_type" required defaultValue=""><option value="" disabled>Choose…</option>{types.map(t => <option key={t.id} value={t.id}>{t.name}{t.left != null ? ` (${t.left} left)` : ''}</option>)}</select></label>
      <div className="grid2"><label>From<input type="date" name="from_date" required defaultValue={today()} /></label><label>To<input type="date" name="to_date" required defaultValue={today()} /></label></div>
      <label>Reason<input name="reason" required /></label>
    </Box>
  );
}

export function MovementForm() {
  return (
    <Box title="Out of office (movement)" run={applyMovement}>
      <div className="grid3"><label>Date<input type="date" name="date" required defaultValue={today()} /></label><label>From<input type="time" name="from_time" required /></label><label>To<input type="time" name="to_time" required /></label></div>
      <label>Place<input name="place" /></label>
      <label>Purpose<input name="purpose" required /></label>
    </Box>
  );
}
