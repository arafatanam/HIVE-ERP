'use client';
// On a phone browser, tells people how to put HIVE on their home screen: a one-tap Install on Android Chrome
// when the browser offers it, otherwise the menu steps for Android or the Share steps for iPhone and iPad.
import { useEffect, useState } from 'react';

const KEY = 'hive-install-hidden';

export default function InstallBanner() {
  const [os, setOs] = useState<'ios' | 'android' | null>(null);
  const [prompt, setPrompt] = useState<any>(null);

  useEffect(() => {
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const installed = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
    if (installed || localStorage.getItem(KEY)) return;
    setOs(ios ? 'ios' : /Android/.test(ua) ? 'android' : null);
    const grab = (e: Event) => { e.preventDefault(); setPrompt(e); };
    addEventListener('beforeinstallprompt', grab);
    return () => removeEventListener('beforeinstallprompt', grab);
  }, []);

  if (!os) return null;
  const hide = () => { localStorage.setItem(KEY, '1'); setOs(null); };
  const install = async () => { prompt.prompt(); if ((await prompt.userChoice).outcome === 'accepted') hide(); };

  return (<>
    <div style={{ height: 170 }} aria-hidden />{/* room to scroll past the banner */}
    <div className="install" role="dialog" aria-label="Add HIVE to your home screen">
      <img src="/icon-192.png" alt="" width={44} height={44} />
      <div>
        <b>Add HIVE to your home screen</b>
        {os === 'ios'
          ? <p>In Safari, tap <b>Share</b> (the square with an arrow up) at the bottom, then <b>Add to Home Screen</b>, then <b>Add</b>.</p>
          : prompt
            ? <p>It opens full screen like an app.</p>
            : <p>In Chrome, tap the <b>⋮</b> menu at the top right, then <b>Add to Home screen</b> or <b>Install app</b>.</p>}
        <div className="install-btns">
          {prompt && <button className="btn pri" onClick={install}>Install</button>}
          <button className="btn" onClick={hide}>{prompt ? 'Not now' : 'Got it'}</button>
        </div>
      </div>
    </div>
  </>);
}
