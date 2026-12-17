'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { NavGroup } from '@/lib/nav';

export default function Shell({ nav, top, children }: { nav: NavGroup[]; top: React.ReactNode; children: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); document.querySelectorAll<HTMLDetailsElement>('details.bell[open]').forEach(d => (d.open = false)); }, [path]);
  // The notifications popover closes on a click outside it, or on Escape.
  useEffect(() => {
    const close = (e: Event) => document.querySelectorAll<HTMLDetailsElement>('details.bell[open]').forEach(d => {
      if (e.type === 'keydown' ? (e as KeyboardEvent).key === 'Escape' : !d.contains(e.target as Node)) d.open = false;
    });
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close); };
  }, []);
  const on = (href: string) => path === href || (href !== '/' && path.startsWith(href + '/'));
  return (
    <div className={`shell${open ? ' open' : ''}`}>
      <aside className="side" aria-label="Main menu">
        <Link className="brand" href="/"><img src="/hive-logo.svg" alt="HIVE" /><span>ERP</span></Link>
        <nav>
          <Link className={`top${path === '/' ? ' on' : ''}`} href="/">Dashboard</Link>
          <Link className={`top${on('/approvals') ? ' on' : ''}`} href="/approvals">Approvals</Link>
          <Link className={`top${on('/me') ? ' on' : ''}`} href="/me">My page</Link>
          {nav.map(g => (
            <details key={g.label} open={g.items.some(i => on(i.href))}>
              <summary>{g.label}</summary>
              {g.items.map(i => <Link key={i.href} href={i.href} className={on(i.href) ? 'on' : ''}>{i.label}</Link>)}
            </details>
          ))}
        </nav>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="btn ghost sm menu-btn" onClick={() => setOpen(o => !o)} aria-label="Menu">☰</button>
          <div className="grow" />
          {top}
        </header>
        {children}
      </div>
    </div>
  );
}
