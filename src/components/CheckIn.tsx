'use client';
// Phone check-in: the browser's location, sent with the button press.
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { checkInOut } from '@/app/(app)/me/actions';
import { fmtTime } from '@/lib/util';

function locate(): Promise<GeolocationPosition> {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('This browser cannot share its location.'));
    navigator.geolocation.getCurrentPosition(res, e => rej(new Error(e.code === 1 ? 'Allow location for this site in the browser, then try again.' : 'Could not get your location. Try again outside or near a window.')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}

export default function CheckIn({ day }: { day: Record<string, any> | null }) {
  const router = useRouter();
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, start] = useTransition();
  const onDuty = !!day?.check_in && !day?.check_out;

  const send = (kind: 'in' | 'out') => start(async () => {
    setErr(''); setMsg('');
    try {
      const p = await locate();
      const r = await checkInOut(kind, { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
      if (!r.ok) { setErr(r.error); return; }
      setMsg(`${kind === 'in' ? 'Checked in' : 'Checked out'}${r.data.where ? ` at ${r.data.where}` : ''}${r.data.inside === false ? ' (outside the site boundary)' : ''}.`);
      router.refresh();
    } catch (e: any) { setErr(e.message); }
  });

  return (
    <div className="stack">
      <div className="card">
        <span>Today</span>
        <b>{day?.check_in ? (day.check_out ? 'Checked out' : 'On duty') : 'Not checked in'}</b>
        <small>{day?.check_in && `In ${fmtTime(day.check_in)}`}{day?.check_out && ` · out ${fmtTime(day.check_out)}`}{day?.site && ` · ${day.site}`}{day?.status && day.status !== 'Present' && ` · ${day.status}`}</small>
      </div>
      {!day?.check_in && <button className="btn pri big-btn" disabled={busy} onClick={() => send('in')}>{busy ? 'Finding you…' : 'Check in'}</button>}
      {onDuty && <button className="btn big-btn" disabled={busy} onClick={() => send('out')}>{busy ? 'Finding you…' : 'Check out'}</button>}
      {msg && <div className="ok-box" role="status">{msg}</div>}
      {err && <div className="error-box" role="alert">{err}</div>}
    </div>
  );
}
