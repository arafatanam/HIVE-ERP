import { notFound } from 'next/navigation';
import { getDoctype, hasDoctype } from '@/doctypes';
import { loadDoc, linkLabels, assertCanSee, titleOf } from '@/lib/docs';
import { signatures } from '@/lib/approvals';
import { company } from '@/lib/core';
import { can } from '@/lib/auth';
import { page } from '@/lib/server';
import { show, isNum } from '@/components/ui';
import Letterhead, { PrintButton } from '@/components/Letterhead';
import { takaWords, fmtTime } from '@/lib/util';
import type { Row } from '@/db';

export default async function Print({ params }: { params: Promise<{ dt: string; id: string }> }) {
  const { dt: key, id } = await params;
  if (!hasDoctype(key)) notFound();
  const dt = getDoctype(key);
  const { q, me, viewer } = await page(dt.module);
  if (!can(me, dt.module, 'print') && !can(me, dt.module, 'view')) notFound();
  const doc = await loadDoc(q, dt, Number(id));
  if (!doc) notFound();
  await assertCanSee(q, dt, doc, viewer);
  const [labels, c, signs] = await Promise.all([linkLabels(q, dt, doc), company(q), dt.approval ? signatures(q, key, doc.id) : Promise.resolve([])]);
  const fields = dt.fields.filter(f => !f.hidden && f.type !== 'json' && f.type !== 'text' && doc[f.name] != null && doc[f.name] !== '');
  const texts = dt.fields.filter(f => !f.hidden && f.type === 'text' && doc[f.name]);
  const total = dt.amountField ? doc[dt.amountField] : null;
  const creator = await q.one(`SELECT full_name FROM users WHERE id = $1`, [doc.created_by]);
  return (
    <div className="print-page">
      <PrintButton />
      <Letterhead c={c} />
      <h1>{(dt.printTitle ?? dt.label).toUpperCase()} {doc.status !== 'Approved' && doc.status !== 'Draft' ? <span style={{ fontSize: 13, fontWeight: 500 }}>({doc.status})</span> : null}{doc.status === 'Draft' && <span style={{ fontSize: 13, color: 'var(--red)' }}> DRAFT — NOT APPROVED</span>}</h1>
      <div className="facts2">
        {(dt.prefix || dt.prefixFor) && <div><span>Number</span><b>{doc.no}</b></div>}
        {fields.map(f => <div key={f.name}><span>{f.label}</span><b>{show(f, doc[f.name], labels[`${f.link}:${doc[f.name]}`])}</b></div>)}
      </div>
      {texts.map(f => <div key={f.name} style={{ marginBottom: 12, fontSize: 12.5 }}><b>{f.label}</b><div style={{ whiteSpace: 'pre-wrap' }}>{doc[f.name]}</div></div>)}
      {(dt.children ?? []).map(ch => {
        const rows = (doc[ch.name] ?? []) as Row[];
        if (!rows.length) return null;
        const cols = ch.fields.filter(f => !f.hidden && f.type !== 'json' && rows.some(r => r[f.name] != null && r[f.name] !== ''));
        return (
          <div key={ch.name} style={{ marginBottom: 16 }}>
            <h3 style={{ fontSize: 13, margin: '8px 0' }}>{ch.label}</h3>
            <table>
              <thead><tr><th>SL</th>{cols.map(f => <th key={f.name} className={isNum(f) ? 'n' : ''}>{f.label}</th>)}</tr></thead>
              <tbody>{rows.map((r, i) => <tr key={r.id}><td>{i + 1}</td>{cols.map(f => <td key={f.name} className={isNum(f) ? 'n' : ''} style={{ whiteSpace: 'pre-wrap' }}>{show(f, r[f.name], labels[`${f.link}:${r[f.name]}`])}</td>)}</tr>)}</tbody>
            </table>
          </div>
        );
      })}
      {total != null && Number(total) > 0 && <p style={{ fontSize: 12.5 }}><b>In words:</b> {takaWords(total)}</p>}
      <div className="signs">
        <div><b>Prepared by</b><br />{creator?.full_name}</div>
        {signs.filter(s => s.action === 'Approved').map((s, i) => (
          <div key={i}>{s.signature && <img src={s.signature} alt="" />}<b>{s.step_label}</b><br />{s.full_name}<br /><span className="mute">{fmtTime(s.at)}</span></div>
        ))}
      </div>
      <p className="mute" style={{ fontSize: 10.5, marginTop: 30 }}>{titleOf(dt, doc)} · printed {fmtTime(new Date().toISOString())} by {me.full_name}</p>
    </div>
  );
}
