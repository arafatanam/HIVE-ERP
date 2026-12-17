// Client invoices from a Bill that reached Accounts. The Bill is the final measured bill: Bill quantities at the
// BOQ's rates, with the BOQ's AIT and VAT. Advance invoices are raised against it; the final invoice deducts
// everything billed before, and the PDF shows what the client has paid and what is still due.
import { autoTable } from 'jspdf-autotable';
import type { Q } from '@/db';
import { loadBoq } from './boq-server';
import { company } from './core';
import { newDoc, letterhead, footer, tableBase, INK, MUTE } from './boq-export';
import { fmtDate, money, qty, round2, takaWords } from './util';

const n = (v: unknown) => Number(v) || 0;
const LIVE = `status NOT IN ('Rejected', 'Cancelled')`;

/** The Bill's value line by line: qty × rate, plus the BOQ's AIT and VAT for that line (matched by SL). */
export async function billTotals(q: Q, costingId: number) {
  const c = await q.one(`SELECT * FROM costing WHERE id = $1`, [costingId]);
  if (!c) throw new Error('Bill not found');
  const lines = await q.query(`SELECT * FROM costing_line WHERE parent_id = $1 ORDER BY idx`, [costingId]);
  const L = c.boq ? await loadBoq(q, c.boq) : null;
  const pcts = new Map((L?.calc.sections ?? []).flatMap(s => s.lines.map(l => [l.sl, { ait: n(l.ait_pct), vat: n(l.vat_pct) }] as const)));
  let base = 0, ait = 0, vat = 0;
  const rows = lines.map(l => {
    const p = pcts.get(l.sl) ?? { ait: 0, vat: 0 }, rate = n(l.rate), k = n(l.qty);
    const a = round2(rate * p.ait / 100), v = round2((rate + a) * p.vat / 100);
    base = round2(base + rate * k); ait = round2(ait + a * k); vat = round2(vat + v * k);
    return { sl: l.sl, section: l.section, description: l.description, unit: l.unit, qty: k, rate, amount: round2(rate * k) };
  });
  const summaryPct = L?.calc.summaryPct ?? 0;
  if (summaryPct) vat = round2((base + ait) * summaryPct / 100);
  return { costing: c, rows, base, ait, vat, beforeVat: round2(base + ait), total: round2(base + ait + vat), units: L ? Object.fromEntries([...L.ctx.units].map(([id, u]) => [id, u.sym])) : {} };
}

/** Invoices already raised on a Bill (not rejected or cancelled). */
export const billInvoices = (q: Q, costingId: number, except = 0) =>
  q.query(`SELECT id, no, date, bill_type, amount, vat_amount, total, status FROM client_invoice WHERE costing = $1 AND id <> $2 AND ${LIVE} ORDER BY date, id`, [costingId, except]);

/**
 * Values for a new client invoice on a Bill. Advance: `ask` is an amount before VAT, or a % of the Bill ("30%").
 * Final: the Bill's value before VAT minus every invoice raised on it so far.
 * shortcut: VAT is carried as one effective % of the amount, so a Bill mixing line VAT rates can be off by paisa; store the VAT amount itself if that matters.
 */
export async function invoiceValues(q: Q, costingId: number, kind: 'Advance' | 'Final bill', ask?: string) {
  const t = await billTotals(q, costingId), c = t.costing;
  const vatPct = t.beforeVat ? Number((t.vat / t.beforeVat * 100).toFixed(4)) : 0;
  const before = await billInvoices(q, costingId);
  const billed = round2(before.reduce((s, b) => s + n(b.amount), 0));
  let amount: number, description: string;
  if (kind === 'Advance') {
    const s = String(ask ?? '').replace(/,/g, '').trim();
    const pctAsk = s.endsWith('%') ? n(s.slice(0, -1)) : null;
    amount = pctAsk != null ? round2(t.beforeVat * pctAsk / 100) : round2(n(s));
    if (!(amount > 0)) return { error: 'Give the advance as an amount before VAT, or as a % of the bill, such as 30%.' };
    if (amount > round2(t.beforeVat - billed)) return { error: `That is more than is left to bill (${money(t.beforeVat - billed)} before VAT).` };
    description = `Advance${pctAsk != null ? ` (${pctAsk}% of the bill)` : ''} — ${c.title}`;
  } else {
    amount = round2(t.beforeVat - billed);
    if (!(amount > 0)) return { error: 'This bill has already been invoiced in full.' };
    description = `${before.length ? 'Final bill, less earlier invoices' : 'Bill'} — ${c.title}`;
  }
  return { values: { project: c.project, client: (await q.one(`SELECT client FROM project WHERE id = $1`, [c.project]))?.client ?? null, costing: c.id, bill_type: kind, description, amount: amount.toFixed(2), vat_pct: vatPct } };
}

/** The invoice PDF the client receives. */
export async function invoicePdf(q: Q, id: number) {
  const inv = await q.one(`SELECT i.*, p.name AS client_name, p.address AS client_address, p.bin AS client_bin, p.contact_person, pr.name AS project_name, pr.site_address
    FROM client_invoice i LEFT JOIN party p ON p.id = i.client LEFT JOIN project pr ON pr.id = i.project WHERE i.id = $1`, [id]);
  if (!inv) throw new Error('Invoice not found');
  const co = await company(q), x = newDoc(co), { doc, F, W } = x;
  const advance = inv.bill_type === 'Advance';
  const t = inv.costing ? await billTotals(q, inv.costing) : null;
  const earlier = inv.costing ? (await billInvoices(q, inv.costing, id)).filter(b => b.date < inv.date || (b.date === inv.date && b.id < id)) : [];
  const invIds = inv.costing ? (await q.query(`SELECT id FROM client_invoice WHERE costing = $1 AND ${LIVE}`, [inv.costing])).map(r => r.id) : [id];
  const received = n((await q.one(`SELECT COALESCE(SUM(total), 0) v FROM collection WHERE status = 'Approved' AND invoice = ANY($1)`, [invIds]))!.v);
  const billedToDate = round2(earlier.reduce((s, b) => s + n(b.total), 0) + n(inv.total));

  letterhead(x); // autoTable redraws it on each page it starts
  doc.setFont(F, 'bold'); doc.setFontSize(18); doc.setTextColor(...INK);
  doc.text(advance ? 'ADVANCE INVOICE' : 'INVOICE', 40, 104);
  if (inv.status !== 'Approved') { doc.setFontSize(8.5); doc.setTextColor(...MUTE); doc.text(`(${inv.status}: not yet approved by Accounts)`, 40, 116); }
  const kv = (pairs: [string, unknown][], kx: number, vx: number, y: number, w: number) => pairs.forEach(([k, v], i) => {
    doc.setFont(F, 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTE); doc.text(k, kx, y + i * 13);
    doc.setTextColor(...INK); doc.text(doc.splitTextToSize(String(v || '—'), w)[0], vx, y + i * 13);
  });
  doc.setFont(F, 'bold'); doc.setFontSize(9); doc.setTextColor(...INK); doc.text('Bill to', 40, 136);
  doc.setFont(F, 'normal'); doc.text(doc.splitTextToSize([inv.client_name, inv.contact_person && `Attn: ${inv.contact_person}`, inv.client_address, inv.client_bin && `BIN: ${inv.client_bin}`].filter(Boolean).join('\n'), W / 2 - 70), 40, 150);
  kv([['Invoice no.', inv.no], ['Date', fmtDate(inv.date)], ['Due date', fmtDate(inv.due_date)], ['Project', inv.project_name], ['Site', inv.site_address], ['Our BIN', co.bin]], W / 2 + 20, W / 2 + 90, 136, W / 2 - 130);

  let y = 222;
  const base = tableBase(x);
  if (t && !advance) {
    const body: any[] = [];
    let sec = '';
    for (const r of t.rows) {
      if (r.section !== sec) { sec = r.section; body.push([{ content: sec, colSpan: 6, styles: { fontStyle: 'bold', fillColor: [245, 240, 234] } }]); }
      body.push([r.sl, r.description, t.units[r.unit] ?? '', qty(r.qty), money(r.rate), money(r.amount)]);
    }
    autoTable(doc, { ...base, startY: y, head: [['SL', 'Description', 'Unit', 'Qty', 'Rate', 'Amount']], body,
      columnStyles: { 0: { cellWidth: 34 }, 2: { cellWidth: 38, halign: 'center' }, 3: { cellWidth: 52, halign: 'right' }, 4: { cellWidth: 70, halign: 'right' }, 5: { cellWidth: 82, halign: 'right' } },
      didParseCell: (h: any) => { if (h.section === 'head' && h.column.index >= 2) h.cell.styles.halign = h.column.index === 2 ? 'center' : 'right'; } });
    y = (doc as any).lastAutoTable.finalY + 10;
  } else {
    autoTable(doc, { ...base, startY: y, head: [['Description', 'Amount']], body: [[inv.description, money(inv.amount)]], columnStyles: { 1: { cellWidth: 110, halign: 'right' } } });
    y = (doc as any).lastAutoTable.finalY + 10;
  }

  // Totals: the bill, what was billed before, this invoice, then the payment position.
  const sum: [string, string, boolean?][] = [];
  if (t && !advance) {
    sum.push(['Bill value', money(t.base)]);
    if (t.ait) sum.push(['AIT', money(t.ait)]);
    sum.push(['Bill value before VAT', money(t.beforeVat), true]);
    for (const b of earlier) sum.push([`Less: ${b.bill_type.toLowerCase()} ${b.no} (${fmtDate(b.date)})`, `− ${money(b.amount)}`]);
  }
  sum.push(['This invoice before VAT', money(inv.amount), true]);
  if (n(inv.vat_amount)) sum.push([`VAT (${round2(inv.vat_pct)}%)`, money(inv.vat_amount)]);
  sum.push(['THIS INVOICE TOTAL', money(inv.total), true]);
  autoTable(doc, { ...base, startY: y, body: sum.map(([k, v, b]) => [{ content: k, styles: b ? { fontStyle: 'bold' } : {} }, { content: v, styles: { halign: 'right', ...(b ? { fontStyle: 'bold' } : {}) } }]),
    margin: { ...base.margin, left: W / 2 - 20 }, columnStyles: { 1: { cellWidth: 110 } }, showHead: 'never' });
  y = (doc as any).lastAutoTable.finalY + 14;
  doc.setFont(F, 'normal'); doc.setFontSize(8.5); doc.setTextColor(...INK);
  doc.text(doc.splitTextToSize(`In words: ${takaWords(inv.total)}`, W - 80), 40, y); y += 22;

  autoTable(doc, { ...base, startY: y, head: [['Payment position', '']], body: [
    ['Billed to date, including this invoice', money(billedToDate)],
    ['Received to date', money(received)],
    [{ content: 'Balance due', styles: { fontStyle: 'bold' } }, { content: money(round2(billedToDate - received)), styles: { fontStyle: 'bold' } }],
  ], columnStyles: { 1: { cellWidth: 110, halign: 'right' } }, margin: { ...base.margin, right: W / 2 + 20 } });
  y = (doc as any).lastAutoTable.finalY + 18;

  if (co.bank_details) {
    doc.setFont(F, 'bold'); doc.text('Please pay to', 40, y); doc.setFont(F, 'normal');
    String(co.bank_details).split(';').map(s => s.trim()).filter(Boolean).forEach((s, i) => doc.text(s, 40, y + 13 + i * 12));
  }
  // Signatures sit at the foot of the last page.
  const H = doc.internal.pageSize.getHeight(), sy = Math.max(y + 70, H - 110);
  if (sy > H - 60) doc.addPage();
  const yy = sy > H - 60 ? H - 110 : sy;
  doc.setDrawColor(...INK); doc.line(40, yy, 200, yy); doc.line(W - 200, yy, W - 40, yy);
  doc.setFontSize(8); doc.text(`For ${co.company}`, 40, yy + 12); doc.text('Received by (client)', W - 200, yy + 12);
  footer(x, `${inv.no} · ${co.company}`);
  return Buffer.from(doc.output('arraybuffer'));
}
