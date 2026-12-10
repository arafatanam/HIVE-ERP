import Link from 'next/link';
import { page } from '@/lib/server';
import { myProjectsSql } from '@/lib/docs';
import { PageHead, Kpi } from '@/components/ui';
import TaskBoard from '@/components/TaskBoard';
import { addDays, fmtDate, today } from '@/lib/util';

export const metadata = { title: 'Tasks' };

export default async function Tasks({ searchParams }: { searchParams: Promise<{ mine?: string; who?: string; project?: string; view?: string; month?: string }> }) {
  const { q, me } = await page('projects');
  const sp = await searchParams;
  const params: unknown[] = [], where: string[] = [`(t.status <> 'Done' OR t.done_on > current_date - 14)`];
  const P = (v: unknown) => { params.push(v); return `$${params.length}`; };
  if (sp.mine) where.push(`t.assignee = ${P(me.id)}`);
  else if (sp.who) where.push(`t.assignee = ${P(Number(sp.who))}`);
  if (sp.project) where.push(`t.project = ${P(Number(sp.project))}`);
  if (me.own_projects_only && !me.admin) where.push(`(t.project IS NULL OR t.project IN ${myProjectsSql(P(me.id))} OR t.assignee = ${P(me.id)})`);
  const tasks = await q.query(
    `SELECT t.id, t.no, t.title, t.status, t.due_date, t.priority, p.name AS project, u.full_name AS who, t.assignee, t.project AS project_id
     FROM task t LEFT JOIN project p ON p.id = t.project LEFT JOIN users u ON u.id = t.assignee WHERE ${where.join(' AND ')} ORDER BY t.due_date NULLS LAST, t.id`, params);
  const users = await q.query(`SELECT id, full_name FROM users WHERE active ORDER BY full_name`);
  const projects = await q.query(`SELECT id, name FROM project WHERE status <> 'Completed' ORDER BY name`);
  const t0 = today(), open = tasks.filter(t => t.status !== 'Done'), late = open.filter(t => t.due_date && t.due_date < t0);
  const by = (k: 'who' | 'project') => {
    const m = new Map<string, [number, number]>();
    for (const t of open) { const key = t[k] ?? '—', v = m.get(key) ?? [0, 0]; m.set(key, [v[0] + 1, v[1] + (t.due_date && t.due_date < t0 ? 1 : 0)]); }
    return [...m].sort((a, b) => b[1][0] - a[1][0]);
  };
  const atRisk = await q.query(
    `SELECT p.id, p.name, count(*)::int n FROM timeline tl JOIN timeline_row r ON r.parent_id = tl.id JOIN project p ON p.id = tl.project
     WHERE tl.status IN ('Signed','Sent for signature','Draft') AND r.actual_end IS NULL AND r.planned_end < current_date AND COALESCE(r.progress, 0) < 100 GROUP BY p.id ORDER BY n DESC`);
  const qs = (extra: Record<string, string>) => '?' + new URLSearchParams({ ...Object.fromEntries(Object.entries(sp).filter(([, v]) => v)), ...extra } as Record<string, string>).toString();
  const month = sp.month ?? t0.slice(0, 7);
  const first = `${month}-01`, startDow = new Date(first + 'T00:00:00Z').getUTCDay();
  const cal = Array.from({ length: 42 }, (_, i) => addDays(first, i - startDow));
  const prev = addDays(first, -1).slice(0, 7), next = addDays(first, 32).slice(0, 7);
  return (
    <div className="page">
      <PageHead title="Tasks">
        <Link className={`btn sm${sp.view !== 'calendar' ? ' pri' : ''}`} href={qs({ view: '' })}>Board</Link>
        <Link className={`btn sm${sp.view === 'calendar' ? ' pri' : ''}`} href={qs({ view: 'calendar' })}>Calendar</Link>
        <Link className="btn sm" href="/d/task">List</Link>
        <Link className="btn pri" href={`/d/task/new${sp.project ? `?project=${sp.project}` : ''}`}>New task</Link>
      </PageHead>
      <form className="filters">
        <label className="check" style={{ flex: '0 0 auto' }}><input type="checkbox" name="mine" value="1" defaultChecked={!!sp.mine} /> My tasks</label>
        <select name="who" defaultValue={sp.who ?? ''} aria-label="Person"><option value="">Everyone</option>{users.map(u => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select>
        <select name="project" defaultValue={sp.project ?? ''} aria-label="Project"><option value="">All projects</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        {sp.view && <input type="hidden" name="view" value={sp.view} />}
        <button className="btn sm">Show</button>
      </form>
      <div className="kpis">
        <Kpi label="Open" value={open.length} />
        <Kpi label="Late" value={late.length} sub={late.length ? 'Past their deadline' : 'None'} />
        <Kpi label="Due this week" value={open.filter(t => t.due_date && t.due_date >= t0 && t.due_date <= addDays(t0, 7)).length} />
        <Kpi label="Projects at risk" value={atRisk.length} sub="Late timeline items" />
      </div>
      {sp.view === 'calendar' ? (
        <div className="sheet">
          <header><Link className="btn ghost sm" href={qs({ month: prev })}>←</Link><h3>{new Date(first + 'T00:00:00Z').toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h3><Link className="btn ghost sm" href={qs({ month: next })}>→</Link></header>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))' }}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(d => <div key={d} className="mute small" style={{ padding: 6, borderBottom: '1px solid var(--line)' }}>{d}</div>)}
            {cal.map(d => (
              <div key={d} style={{ minHeight: 96, padding: 6, borderRight: '1px solid var(--line)', borderBottom: '1px solid var(--line)', background: d.slice(0, 7) !== month ? 'var(--sand)' : d === t0 ? 'var(--orange-bg)' : undefined }}>
                <div className="mute small">{+d.slice(8)}</div>
                {tasks.filter(t => t.due_date === d).map(t => <Link key={t.id} href={`/d/task/${t.id}`} style={{ display: 'block', fontSize: 12.5, textDecoration: t.status === 'Done' ? 'line-through' : undefined, color: t.status !== 'Done' && d < t0 ? 'var(--red)' : undefined }}>{t.title}</Link>)}
              </div>
            ))}
          </div>
        </div>
      ) : <TaskBoard key={tasks.map(t => t.id + t.status).join()} tasks={tasks as any} />}
      <div className="three" style={{ marginTop: 20 }}>
        <div className="sheet"><header><h3>By person</h3></header><table><thead><tr><th>Person</th><th className="n">Open</th><th className="n">Late</th></tr></thead>
          <tbody>{by('who').map(([k, [n, l]]) => <tr key={k}><td>{k}</td><td className="n">{n}</td><td className={`n${l ? ' err' : ''}`}>{l}</td></tr>)}</tbody></table></div>
        <div className="sheet"><header><h3>By project</h3></header><table><thead><tr><th>Project</th><th className="n">Open</th><th className="n">Late</th></tr></thead>
          <tbody>{by('project').map(([k, [n, l]]) => <tr key={k}><td>{k}</td><td className="n">{n}</td><td className={`n${l ? ' err' : ''}`}>{l}</td></tr>)}</tbody></table></div>
        <div className="sheet"><header><h3>At-risk projects</h3></header><table><tbody>
          {atRisk.map(p => <tr key={p.id}><td><Link href={`/d/project/${p.id}`}>{p.name}</Link></td><td className="n err">{p.n} late item{p.n === 1 ? '' : 's'}</td></tr>)}
          {!atRisk.length && <tr><td className="empty">No late timeline items.</td></tr>}</tbody></table></div>
      </div>
      {late.length > 0 && <p className="note" style={{ marginTop: 12 }}>Late tasks send a daily reminder to the person and their manager. Oldest: {late[0].title}, due {fmtDate(late[0].due_date)}.</p>}
    </div>
  );
}
