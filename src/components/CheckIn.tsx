'use client';
// Phone check-in: the browser's location, sent with the button press. While this page stays open on duty,
// it also sends a location every few minutes, but only for field staff who agreed to it.
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { checkInOut, setConsent } from '@/app/(app)/me/actions';
import { fmtTime } from '@/lib/util';

function locate(): Promise<GeolocationPosition> {
  return new Promise((res, rej) => {
    if (!navigator.geolocation) return rej(new Error('This browser cannot share its location.'));
    navigator.geolocation.getCurrentPosition(res, e => rej(new Error(e.code === 1 ? 'Allow location for this site in the browser, then try again.' : 'Could not get your location. Try again outside or near a window.')), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
}

export default function CheckIn({ day, tracked, consent, minutes }: { day: Record<string, any> | null; tracked: boolean; consent: boolean; minutes: number }) {
  const router = useRouter();
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, start] = useTransition();
  const [lastPing, setLastPing] = useState<string | null>(null);
  const onDuty = !!day?.check_in && !day?.check_out;
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);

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

  useEffect(() => {
    if (!(tracked && consent && onDuty)) return;
    const ping = async () => {
      try {
        const p = await locate();
        const r = await checkInOut('ping', { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
        if (r.ok) setLastPing(new Date().toISOString());
      } catch { /* try again next time */ }
    };
    ping();
    timer.current = setInterval(ping, Math.max(5, minutes) * 60_000);
    return () => clearInterval(timer.current);
  }, [tracked, consent, onDuty, minutes]);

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
      {tracked && (
        <div className="sheet pad stack">
          <b>On-duty location</b>
          {consent ? <>
            <p className="note">While you are checked in and this page is open, your location is sent every {minutes} minutes so the office can see which site you are at. It stops when you check out.{lastPing && ` Last sent ${fmtTime(lastPing)}.`}</p>
            <button className="btn ghost sm" onClick={() => start(async () => { await setConsent(false); router.refresh(); })}>Stop sharing my location</button>
          </> : <>
            <p className="note">You are set up as field staff. With your agreement, your location is shared every {minutes} minutes while you are on duty, and never after you check out.</p>
            <button className="btn sm" onClick={() => start(async () => { await setConsent(true); router.refresh(); })}>I agree to share my location on duty</button>
          </>}
        </div>
      )}
    </div>
  );
}
