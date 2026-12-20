'use client';
// Phones and tablets use HIVE only as a home-screen app: in a phone browser, this screen covers the site and
// shows the steps for that phone (a one-tap Install where Android Chrome offers it).
import { useEffect, useState } from 'react';

type Kind = 'ios' | 'ios-other' | 'android' | 'inapp';

export default function InstallGate() {
  const [kind, setKind] = useState<Kind | null>(null);
  const [prompt, setPrompt] = useState<any>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const ua = navigator.userAgent;
    const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/.test(ua);
    const installed = matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone;
    if (installed || !(ios || android)) return;
    // Links opened inside WhatsApp, Messenger, Facebook or Instagram can't be added to the home screen.
    const inapp = /FBAN|FBAV|FB_IAB|Instagram|WhatsApp|Line\/|wv\)/.test(ua);
    setKind(inapp ? 'inapp' : ios ? (/CriOS|FxiOS|EdgiOS/.test(ua) ? 'ios-other' : 'ios') : 'android');
    const grab = (e: Event) => { e.preventDefault(); setPrompt(e); };
    addEventListener('beforeinstallprompt', grab);
    return () => removeEventListener('beforeinstallprompt', grab);
  }, []);
  useEffect(() => { document.documentElement.classList.toggle('gated', !!kind); }, [kind]);

  if (!kind) return null;
  const copy = async () => { await navigator.clipboard?.writeText(location.origin).catch(() => {}); setCopied(true); };
  const steps: Record<Kind, React.ReactNode[]> = {
    ios: [<>Tap <b>Share</b> (the square with an arrow up) in the bar at the bottom.</>, <>Scroll down and tap <b>Add to Home Screen</b>.</>, <>Tap <b>Add</b>, then open <b>HIVE</b> from your home screen.</>],
    'ios-other': [<>Tap <b>Share</b> (the square with an arrow up) next to the address bar.</>, <>Tap <b>Add to Home Screen</b>. If you don’t see it, open this link in <b>Safari</b> instead.</>, <>Tap <b>Add</b>, then open <b>HIVE</b> from your home screen.</>],
    android: [<>Tap the <b>⋮</b> menu at the top right of Chrome.</>, <>Tap <b>Add to Home screen</b> or <b>Install app</b>, then <b>Install</b>.</>, <>Open <b>HIVE</b> from your home screen.</>],
    inapp: [<>This link opened inside another app, which can’t add HIVE to your home screen.</>, <>Tap <b>Copy link</b> below, or use the app’s <b>⋮</b> or <b>…</b> menu and choose <b>Open in browser</b>.</>, <>Paste the link in <b>Chrome</b> (Android) or <b>Safari</b> (iPhone) and follow the steps there.</>],
  };
  return (
    <div className="gate" role="dialog" aria-modal="true" aria-labelledby="gate-h">
      <div className="gate-in">
        <img src="/icon-192.png" alt="" width={72} height={72} />
        <h1 id="gate-h">Install HIVE on your phone</h1>
        <p className="mute">On phones, HIVE works as an app on your home screen. It takes a few seconds.</p>
        {prompt
          ? <button className="btn pri big-btn" onClick={() => prompt.prompt()}>Install HIVE</button>
          : <ol>{steps[kind].map((s, i) => <li key={i}><span>{s}</span></li>)}</ol>}
        {kind === 'inapp' && <button className="btn pri big-btn" onClick={copy}>{copied ? 'Link copied' : 'Copy link'}</button>}
        {prompt && <p className="mute small">Or use Chrome’s ⋮ menu → Add to Home screen.</p>}
      </div>
    </div>
  );
}
