// Right-hand panel of a document: approval trail, comments, files and history.
import type { Q } from '@/db';
import { fmtTime } from '@/lib/util';
import { addComment, attachFile } from '@/app/actions';
import { openRequest, type Step } from '@/lib/approvals';

export default async function SidePanel({ q, dt, id, approval }: { q: Q; dt: string; id: number; approval?: boolean }) {
  const trail = await q.query(
    `SELECT a.*, u.full_name, r.round FROM approval_actions a JOIN approval_requests r ON r.id = a.request_id LEFT JOIN users u ON u.id = a.user_id
     WHERE a.doctype = $1 AND a.doc_id = $2 ORDER BY a.id`, [dt, id]);
  const req = approval ? await openRequest(q, dt, id) : null;
  const comments = await q.query(`SELECT c.*, u.full_name FROM comments c LEFT JOIN users u ON u.id = c.user_id WHERE doctype = $1 AND doc_id = $2 ORDER BY c.id`, [dt, id]);
  const files = await q.query(`SELECT a.id, a.file_name, a.mime, a.size, a.user_id, a.at, u.full_name FROM attachments a LEFT JOIN users u ON u.id = a.user_id WHERE doctype = $1 AND doc_id = $2 ORDER BY a.id`, [dt, id]);
  const hist = await q.query(`SELECT l.*, u.full_name FROM audit_log l LEFT JOIN users u ON u.id = l.user_id WHERE doctype = $1 AND doc_id = $2 ORDER BY l.id DESC LIMIT 40`, [dt, id]);
  const versions = await q.query(`SELECT v.id, v.version, v.label, v.at, u.full_name FROM doc_versions v LEFT JOIN users u ON u.id = v.user_id WHERE doctype = $1 AND doc_id = $2 ORDER BY version DESC`, [dt, id]);
  return (
    <aside>
      {approval && (
        <section className="panel">
          <h3>Approval</h3>
          <div className="body">
            {req && (
              <ol className="list" style={{ margin: 0 }}>
                {(req.steps as Step[]).map((s, i) => (
                  <li key={i} style={{ fontWeight: i === req.step ? 600 : 400, color: i < req.step ? 'var(--green)' : undefined }}>
                    {s.label}{s.can_edit ? ' (can edit)' : ''}{i < req.step ? ' ✓' : i === req.step ? ' ← waiting' : ''}
                  </li>
                ))}
              </ol>
            )}
            {trail.length ? (
              <div className="timeline-list">
                {trail.map(t => (
                  <div key={t.id}><b>{t.action}</b>{t.step_label && ` · ${t.step_label}`} <span className="mute">by {t.full_name}</span>
                    {t.round > 1 && <span className="mute"> · round {t.round}</span>}
                    {t.comment && <div>“{t.comment}”</div>}<div className="help">{fmtTime(t.at)}</div></div>
                ))}
              </div>
            ) : <p className="mute">Not sent for approval yet.</p>}
          </div>
        </section>
      )}
      <section className="panel">
        <h3>Comments</h3>
        <div className="body">
          {comments.map(c => <div key={c.id}><b>{c.full_name}</b> <span className="help" style={{ display: 'inline' }}>{fmtTime(c.at)}</span><div style={{ whiteSpace: 'pre-wrap' }}>{c.body}</div></div>)}
          <form action={addComment.bind(null, dt, id)} style={{ display: 'grid', gap: 8 }}>
            <textarea name="body" rows={2} placeholder="Write a comment. @username to notify someone." aria-label="Comment" required />
            <button className="btn sm">Comment</button>
          </form>
        </div>
      </section>
      <section className="panel">
        <h3>Files</h3>
        <div className="body">
          {files.map(f => <a key={f.id} href={`/api/files/${f.id}`} target="_blank">📎 {f.file_name} <span className="help" style={{ display: 'inline' }}>{f.full_name}, {fmtTime(f.at)}</span></a>)}
          <form action={attachFile.bind(null, dt, id)} style={{ display: 'grid', gap: 8 }}>
            <input type="file" name="file" required aria-label="File" />
            <button className="btn sm">Upload</button>
          </form>
        </div>
      </section>
      {!!versions.length && (
        <section className="panel">
          <h3>Saved versions</h3>
          <div className="body">{versions.map(v => <div key={v.id}><b>v{v.version}</b> {v.label}<div className="help">{fmtTime(v.at)}</div></div>)}</div>
        </section>
      )}
      <section className="panel">
        <h3>History</h3>
        <div className="body timeline-list">
          {hist.map(h => (
            <div key={h.id}>
              <b>{h.action}</b> <span className="mute">{h.full_name}</span>{h.summary && <div>{h.summary}</div>}
              {Array.isArray(h.changes) && h.changes.length > 0 && h.changes.length <= 8 && (
                <ul className="list" style={{ fontSize: 12.5 }}>
                  {h.changes.map((c: any, i: number) => <li key={i}>{c.field}: {typeof c.from === 'object' ? '…' : String(c.from ?? '—')} → {typeof c.to === 'object' ? '…' : String(c.to ?? '—')}</li>)}
                </ul>
              )}
              <div className="help">{fmtTime(h.at)}</div>
            </div>
          ))}
        </div>
      </section>
    </aside>
  );
}
