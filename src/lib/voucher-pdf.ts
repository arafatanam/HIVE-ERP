// A printed accounting voucher for any document that posted to the ledger: debit and credit lines, the amount in
// words, and Prepared / Checked / Approved / Received signatures, as accountants file them.
import { autoTable } from 'jspdf-autotable';
import type { Q } from '@/db';
import { company } from './core';
import { newDoc, letterhead, footer, tableBase, INK, MUTE } from './boq-export';
import { fmtDate, money, takaWords } from './util';

const TITLE: Record<string, string> = { Payment: 'DEBIT VOUCHER (PAYMENT)', Receipt: 'CREDIT VOUCHER (RECEIPT)', Contra: 'CONTRA VOUCHER', Journal: 'JOURNAL VOUCHER' };

export async function voucherPdf(q: Q, doctype: string, id: number, label: string) {
  const lines = await q.query(`SELECT g.*, a.code, a.name AS acc, p.name AS party, pr.name AS project, e.full_name AS emp FROM gl_entries g JOIN account a ON a.id = g.account_id
    LEFT JOIN party p ON p.id = g.party_id LEFT JOIN project pr ON pr.id = g.project_id LEFT JOIN employee e ON e.id = g.employee_id
    WHERE g.voucher_doctype = $1 AND g.voucher_id = $2 ORDER BY g.posting_date, g.id`, [doctype, id]);
  if (!lines.length) return null;
  const head = doctype === 'voucher' ? await q.one(`SELECT voucher_type, narration FROM voucher WHERE id = $1`, [id]) : null;
  const co = await company(q), x = newDoc(co), { doc, F, W } = x, base = tableBase(x);
  letterhead(x);
  doc.setFont(F, 'bold'); doc.setFontSize(16); doc.setTextColor(...INK);
  doc.text(TITLE[head?.voucher_type] ?? `VOUCHER: ${label.toUpperCase()}`, 40, 104);
  doc.setFont(F, 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTE);
  doc.text(`No. ${lines[0].voucher_no ?? id}`, 40, 120); doc.text(`Date ${fmtDate(lines[0].posting_date)}`, W - 40, 120, { align: 'right' });
  const dr = lines.reduce((s, l) => s + Number(l.debit), 0), cr = lines.reduce((s, l) => s + Number(l.credit), 0);
  autoTable(doc, { ...base, startY: 134,
    head: [['Code', 'Account', 'Particulars', { content: 'Debit', styles: { halign: 'right' } }, { content: 'Credit', styles: { halign: 'right' } }]],
    body: [...lines.map(l => [l.code, l.acc, [l.party, l.emp, l.project, l.remarks].filter(Boolean).join(' · '), Number(l.debit) ? money(l.debit) : '', Number(l.credit) ? money(l.credit) : '']),
      [{ content: 'Total', colSpan: 3, styles: { fontStyle: 'bold' } }, { content: money(dr), styles: { fontStyle: 'bold', halign: 'right' } }, { content: money(cr), styles: { fontStyle: 'bold', halign: 'right' } }]],
    columnStyles: { 0: { cellWidth: 44 }, 1: { cellWidth: 140 }, 3: { cellWidth: 80, halign: 'right' }, 4: { cellWidth: 80, halign: 'right' } } });
  let y = (doc as any).lastAutoTable.finalY + 18;
  doc.setFontSize(9); doc.setTextColor(...INK);
  doc.text(doc.splitTextToSize(`In words: ${takaWords(dr)}`, W - 80), 40, y); y += 16;
  if (head?.narration) { doc.text(doc.splitTextToSize(`Narration: ${head.narration}`, W - 80), 40, y); y += 16; }
  const H = doc.internal.pageSize.getHeight(); if (y + 90 > H - 40) { doc.addPage(); y = 80; }
  const sy = Math.max(y + 60, H - 110), cols = ['Prepared by', 'Checked by', 'Approved by', 'Received by'], cw = (W - 80) / 4;
  doc.setDrawColor(...INK); doc.setFontSize(8);
  cols.forEach((c, i) => { doc.line(40 + i * cw + 6, sy, 40 + (i + 1) * cw - 6, sy); doc.text(c, 40 + i * cw + 6, sy + 12); });
  footer(x, `${lines[0].voucher_no ?? id} · ${co.company}`);
  return Buffer.from(doc.output('arraybuffer'));
}
