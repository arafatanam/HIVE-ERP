'use client';
// After a new version goes live, asks open pages to reload: checks when the app comes back to the screen and every 5 minutes.
import { useEffect, useState } from 'react';

const MINE = process.env.NEXT_PUBLIC_BUILD_ID;

export default function UpdatePrompt() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const check = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch('/api/version', { cache: 'no-store' });
        const { v } = await r.json();
        if (v && MINE && v !== MINE) setStale(true);
      } catch { /* offline: try again later */ }
    };
    const t = setInterval(check, 5 * 60_000);
    document.addEventListener('visibilitychange', check);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', check); };
  }, []);
  if (!stale) return null;
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-labelledby="upd-h">
      <div className="modal">
        <h2 id="upd-h">A new version of HIVE is ready</h2>
        <p className="mute">Refresh the app to get the latest updates. Save anything you are typing first.</p>
        <div className="install-btns">
          <button className="btn pri" onClick={() => location.reload()}>Refresh app</button>
          <button className="btn ghost" onClick={() => setStale(false)}>Later</button>
        </div>
      </div>
    </div>
  );
}
