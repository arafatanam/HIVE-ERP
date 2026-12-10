import Link from 'next/link';
import { requireUser, can } from '@/lib/auth';
import { db } from '@/db';
import { NAV } from '@/lib/nav';
import Shell from '@/components/Shell';
import { logout, readNotifications } from '../actions';
import { fmtTime } from '@/lib/util';
import { runReminders } from '@/lib/reminders';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  const nav = NAV.map(g => ({ ...g, items: g.items.filter(i => can(me, i.module)) })).filter(g => g.items.length);
  const q = await db();
  await runReminders(q).catch(e => console.error('reminders', e));
  const notes = await q.query(`SELECT id, title, body, link, at, read_at FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 12`, [me.id]);
  const unread = (await q.one<{ n: number }>(`SELECT count(*)::int n FROM notifications WHERE user_id = $1 AND read_at IS NULL`, [me.id]))!.n;
  const top = (
    <>
      <details className="bell" style={{ position: 'relative' }}>
        <summary className="btn ghost sm" aria-label={`Notifications, ${unread} unread`}>🔔{unread > 0 && <b>{unread}</b>}</summary>
        <div className="panel" style={{ position: 'absolute', right: 0, top: 44, width: 360, zIndex: 20, boxShadow: '0 10px 30px rgba(0,0,0,.12)' }}>
          <h3 style={{ display: 'flex', justifyContent: 'space-between' }}>Notifications
            {unread > 0 && <form action={readNotifications}><button className="btn ghost sm">Mark all read</button></form>}</h3>
          <div className="body" style={{ maxHeight: 420, overflow: 'auto' }}>
            {notes.length ? notes.map(n => (
              <Link key={n.id} href={n.link ?? '#'} style={{ display: 'block', fontWeight: n.read_at ? 400 : 600 }}>
                {n.title}{n.body && <span className="help">{n.body}</span>}<span className="help">{fmtTime(n.at)}</span>
              </Link>
            )) : <p className="mute">Nothing new.</p>}
          </div>
        </div>
      </details>
      <span style={{ fontWeight: 500 }}>{me.full_name}</span>
      <form action={logout}><button className="btn ghost sm">Sign out</button></form>
    </>
  );
  return <Shell nav={nav} top={top}>{children}</Shell>;
}
