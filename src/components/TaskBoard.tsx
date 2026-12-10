'use client';
// Drag a card to another column (or use its buttons) to move a task.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { moveTask } from '@/app/(app)/projects/actions';
import { fmtDate, today } from '@/lib/util';

type T = { id: number; no: string; title: string; status: string; due_date: string | null; priority: string; project: string | null; who: string | null };
const COLS = ['To do', 'In progress', 'Done'];

export default function TaskBoard({ tasks }: { tasks: T[] }) {
  const router = useRouter();
  const [list, setList] = useState(tasks);
  const [err, setErr] = useState('');
  const [, start] = useTransition();
  const move = (id: number, status: string) => {
    const before = list;
    setList(l => l.map(t => (t.id === id ? { ...t, status } : t)));
    start(async () => { const r = await moveTask(id, status); if (!r.ok) { setErr(r.error); setList(before); } else router.refresh(); });
  };
  const t0 = today();
  return (
    <>
      {err && <div className="error-box">{err}</div>}
      <div className="board" style={{ gridAutoColumns: 'minmax(260px, 1fr)' }}>
        {COLS.map((c, ci) => (
          <section key={c} className="lane" onDragOver={e => e.preventDefault()} onDrop={e => { const id = Number(e.dataTransfer.getData('text/plain')); if (id) move(id, c); }}>
            <h3><span>{c}</span><span>{list.filter(t => t.status === c).length}</span></h3>
            {list.filter(t => t.status === c).map(t => {
              const late = c !== 'Done' && t.due_date && t.due_date < t0;
              return (
                <div key={t.id} className={`tile${late ? ' late' : ''}`} draggable onDragStart={e => e.dataTransfer.setData('text/plain', String(t.id))}>
                  <Link href={`/d/task/${t.id}`} style={{ fontWeight: 600 }}>{t.title}</Link>
                  <small>{[t.project, t.who].filter(Boolean).join(' · ')}</small>
                  <small className={late ? 'err' : ''}>{t.due_date ? `Due ${fmtDate(t.due_date)}` : 'No deadline'}{t.priority !== 'Normal' ? ` · ${t.priority}` : ''}</small>
                  <div className="row" style={{ marginTop: 6, gap: 4 }}>
                    {ci > 0 && <button className="btn ghost sm" onClick={() => move(t.id, COLS[ci - 1])} aria-label={`Move to ${COLS[ci - 1]}`}>←</button>}
                    {ci < 2 && <button className="btn ghost sm" onClick={() => move(t.id, COLS[ci + 1])}>{COLS[ci + 1]} →</button>}
                  </div>
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </>
  );
}
