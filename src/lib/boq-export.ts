// BOQ exports, ported from HIVE Quant's js/exports.js: BOQ PDF, package-summary PDF and the linked Excel workbook.
// AIT and line-VAT columns appear only when a line carries them; summary VAT and line VAT never both show.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import ExcelJS from 'exceljs';
import type { Q } from '@/db';
import { loadBoq } from './boq-server';
import { lineBreakdown, type Cost } from './boq';
import { company, type Company } from './core';
import { fmtDate, money, qty, round2, takaWords } from './util';

type Rgb = [number, number, number];
export const INK: Rgb = [22, 16, 12], ORANGE: Rgb = [255, 147, 29], SAND: Rgb = [245, 240, 234], CREAM: Rgb = [250, 246, 241], LINE: Rgb = [226, 218, 208], MUTE: Rgb = [110, 100, 92];

let assets: { logo: string | null; reg: string | null; bold: string | null } | null = null;
function loadAssets() {
  if (assets) return assets;
  const read = (p: string) => { try { return readFileSync(join(process.cwd(), 'public', p)).toString('base64'); } catch { return null; } };
  const logo = read('hive-logo.png');
  assets = { logo: logo ? `data:image/png;base64,${logo}` : null, reg: read('fonts/Inter-Regular.ttf'), bold: read('fonts/Inter-SemiBold.ttf') };
  return assets;
}

export function newDoc(c: Company, format: 'a4' | 'a3' = 'a4', orientation: 'portrait' | 'landscape' = 'portrait') {
  const a = loadAssets();
  const doc = new jsPDF({ unit: 'pt', format, orientation });
  let F = 'helvetica';
  if (a.reg && a.bold) {
    doc.addFileToVFS('Inter-Regular.ttf', a.reg); doc.addFont('Inter-Regular.ttf', 'Inter', 'normal');
    doc.addFileToVFS('Inter-SemiBold.ttf', a.bold); doc.addFont('Inter-SemiBold.ttf', 'Inter', 'bold');
    F = 'Inter';
  }
  doc.setFont(F, 'normal');
  return { doc, F, W: doc.internal.pageSize.getWidth(), H: doc.internal.pageSize.getHeight(), c, logo: a.logo };
}
export type Ctx = ReturnType<typeof newDoc>;

export function letterhead(x: Ctx) {
  const { doc, F, W, c } = x;
  if (x.logo) doc.addImage(x.logo, 'PNG', 40, 34, 104, 19.6);
  else { doc.setFont(F, 'bold'); doc.setFontSize(18); doc.setTextColor(...INK); doc.text('HIVE', 40, 50); }
  doc.setFont(F, 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTE);
  [c.email, c.phone, c.address].filter(Boolean).forEach((t, i) => doc.text(t, W - 40, 36 + i * 10.5, { align: 'right' }));
  doc.setDrawColor(...INK); doc.setLineWidth(0.6); doc.line(40, 72, W - 40, 72);
  doc.setFillColor(...ORANGE); doc.rect(40, 70.6, 34, 2.8, 'F');
}
export function footer(x: Ctx, label: string) {
  const { doc, F, W, H } = x, n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont(F, 'normal'); doc.setFontSize(7.5); doc.setTextColor(...MUTE);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.5); doc.line(40, H - 38, W - 40, H - 38);
    doc.text(label, 40, H - 26); doc.text(`Page ${i} of ${n}`, W - 40, H - 26, { align: 'right' });
  }
}
function titleBlock(x: Ctx, title: string, b: Record<string, any>, y: number) {
  const { doc, F, W } = x;
  doc.setTextColor(...INK); doc.setFont(F, 'bold'); doc.setFontSize(13); doc.text(title, 40, y);
  doc.setFontSize(8.5);
  const L = [['Project', b.name], ['Client', b.client_name], ['Site', b.site]], R = [['Reference', b.no], ['Date', fmtDate(b.date)], ['Rates as of', fmtDate(b.price_date)]];
  const row = (pairs: string[][], kx: number, vx: number) => pairs.forEach(([k, v], i) => {
    doc.setFont(F, 'normal'); doc.setTextColor(...MUTE); doc.text(k, kx, y + 20 + i * 13);
    doc.setTextColor(...INK); doc.text(doc.splitTextToSize(String(v || '—'), W / 2 - 110)[0], vx, y + 20 + i * 13);
  });
  row(L, 40, 92); row(R, W / 2 + 40, W / 2 + 108);
  return y + 20 + 3 * 13 + 8;
}
export const tableBase = (x: Ctx) => ({
  margin: { top: 92, left: 40, right: 40, bottom: 52 },
  styles: { font: x.F, fontSize: 8, cellPadding: { top: 5, bottom: 5, left: 5, right: 5 }, textColor: INK, lineColor: LINE, lineWidth: 0.5, valign: 'top' as const, overflow: 'linebreak' as const },
  headStyles: { fillColor: INK, textColor: CREAM, fontStyle: 'bold' as const, fontSize: 7.5, valign: 'middle' as const },
  rowPageBreak: 'avoid' as const, showHead: 'everyPage' as const, theme: 'grid' as const,
  willDrawPage: () => letterhead(x),
});

async function load(q: Q, id: number) {
  const L = await loadBoq(q, id);
  if (!L) throw new Error('BOQ not found');
  const sym = (u: number | null | undefined) => (u ? L.ctx.units.get(u)?.sym ?? '' : '');
  return { ...L, sym, c: await company(q) };
}

export async function boqPdf(q: Q, id: number) {
  const L = await load(q, id), { calc, boq: b, sym } = L, x = newDoc(L.c), { doc } = x, s = calc.show;
  letterhead(x);
  const y = titleBlock(x, 'BILL OF QUANTITIES', b, 98);
  const extra = [...(s.ait ? ['AIT'] : []), ...(s.lineVat ? ['VAT'] : []), ...(s.ait || s.lineVat ? ['UNIT TOTAL'] : [])];
  const span = 6 + extra.length;
  const body: any[] = [];
  for (const sec of calc.sections) {
    body.push([{ content: `${sec.no}   ${sec.name}`, colSpan: span + 1, styles: { fontStyle: 'bold', fillColor: SAND, fontSize: 8.5 } }]);
    for (const l of sec.lines) body.push([l.sl, l.code || '', l.desc || '', sym(l.unit ?? l.snap?.unit), qty(l.qty), money(l.rate),
      ...(s.ait ? [money(l.ait)] : []), ...(s.lineVat ? [money(l.vat)] : []), ...(s.ait || s.lineVat ? [money(l.unitTotal)] : []), money(l.amount)]);
    body.push([{ content: `Total, ${sec.name}`, colSpan: span, styles: { halign: 'right', fontStyle: 'bold' } }, { content: money(sec.total), styles: { halign: 'right', fontStyle: 'bold' } }]);
  }
  const dark = { fontStyle: 'bold', fillColor: INK, textColor: CREAM };
  body.push([{ content: s.lineVat ? 'Total amount including VAT (BDT)' : 'Total amount before VAT (BDT)', colSpan: span, styles: { ...dark, halign: 'right' } }, { content: money(calc.sub), styles: { ...dark, halign: 'right' } }]);
  const numCols = Object.fromEntries(extra.map((_, i) => [6 + i, { cellWidth: 46, halign: 'right' }]));
  autoTable(doc, {
    ...tableBase(x), startY: y,
    head: [['SL NO', 'CODE', 'DESCRIPTION', 'UNIT', 'QTY', 'RATE (BDT)', ...extra, 'AMOUNT (BDT)']], body,
    columnStyles: { 0: { cellWidth: 36 }, 1: { cellWidth: 38 }, 2: { cellWidth: 'auto' }, 3: { cellWidth: 32, halign: 'center' }, 4: { cellWidth: 42, halign: 'right' }, 5: { cellWidth: 56, halign: 'right' }, ...numCols, [6 + extra.length]: { cellWidth: 68, halign: 'right' } } as any,
  });
  footer(x, `${b.no} · Bill of quantities · ${L.c.company}`);
  return Buffer.from(doc.output('arraybuffer'));
}

export async function summaryPdf(q: Q, id: number) {
  const L = await load(q, id), { calc, boq: b } = L, x = newDoc(L.c), { doc, F, W, H } = x;
  letterhead(x);
  const y = titleBlock(x, 'SUMMARY FOR GENERAL CONTRACTING PACKAGE', b, 98);
  const rows: { name: string; total: number | null; remarks: string }[] = calc.sections.map(s => ({ name: s.name, total: s.total, remarks: s.remarks ?? '' }));
  if (b.show_empty) { const used = new Set(calc.sections.map(s => s.package)); for (const [pid, name] of L.ctx.packages) if (!used.has(pid)) rows.push({ name, total: null, remarks: '' }); }
  const body: any[] = rows.map((r, i) => [i + 1, r.name, r.total == null ? '—' : money(r.total), r.remarks]);
  const foot = (label: string, val: number, strong?: boolean) => {
    const st = { fontStyle: 'bold', fillColor: strong ? INK : SAND, textColor: strong ? CREAM : INK };
    return [{ content: label, colSpan: 2, styles: { ...st, halign: 'right' } }, { content: money(val), styles: { ...st, halign: 'right' } }, { content: '', styles: { fillColor: st.fillColor } }];
  };
  body.push(foot(calc.show.lineVat ? 'SUB TOTAL AMOUNT IN BDT (VAT INCLUDED ON LINES)' : 'SUB TOTAL AMOUNT IN BDT', calc.sub));
  if (!calc.show.lineVat) body.push(foot(`VAT @ ${calc.summaryPct}%`, calc.vat));
  body.push(foot('GRAND TOTAL AMOUNT IN BDT', calc.grand, true));
  const base = tableBase(x);
  autoTable(doc, {
    ...base, startY: y, head: [['ITEM', 'DESCRIPTION', 'TOTAL AMOUNT (BDT)', 'REMARKS']], body,
    styles: { ...base.styles, fontSize: 9, cellPadding: 7 },
    columnStyles: { 0: { cellWidth: 40, halign: 'center' }, 1: { cellWidth: 'auto' }, 2: { cellWidth: 120, halign: 'right' }, 3: { cellWidth: 130 } },
  });
  let fy = (doc as any).lastAutoTable.finalY + 18;
  if (fy > H - 150) { doc.addPage(); letterhead(x); fy = 110; }
  doc.setFont(F, 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTE); doc.text('In words', 40, fy);
  doc.setTextColor(...INK); doc.setFont(F, 'bold'); doc.text(doc.splitTextToSize(takaWords(calc.grand), W - 140), 92, fy);
  const sy = Math.max(fy + 70, H - 120);
  doc.setDrawColor(...INK); doc.setLineWidth(0.5); doc.setFont(F, 'normal'); doc.setFontSize(8.5);
  ([['Prepared by', 40], ['Approved by', W - 200]] as const).forEach(([t, px]) => { doc.line(px, sy, px + 160, sy); doc.text(t, px, sy + 13); });
  footer(x, `${b.no} · Package summary · ${L.c.company}`);
  return Buffer.from(doc.output('arraybuffer'));
}

/* Workbook laid out like HIVE's BoQ_format.xlsx: Package Summary, one sheet per package, Analysis, Price list, linked by formulas. */
const NOTE = 'Note: The contractor should read the specifications thoroughly and quote the price for each item. The BOQ should read in conjunction with specification, drawing & equipment schedule.';
const sheetTitle = (n: string) => n.toLowerCase().replace(/\band\b/g, '&').replace(/\s+works?\s*$/, '').replace(/(^|[\s&(/-])([a-z])/g, (_, a, b) => a + b.toUpperCase()).trim();
const ACC = '_ * #,##0.00_ ;_ * \\-#,##0.00_ ;_ * "-"??_ ;_ @_ ';
const thin = { style: 'thin' as const, color: { argb: 'FF8C8C8C' } }, box = { top: thin, bottom: thin, left: thin, right: thin };
const fillOf = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });

function paint(ws: ExcelJS.Worksheet, r0: number, c0: number, r1: number, c1: number, st: { font?: Partial<ExcelJS.Font>; fill?: string; num?: boolean; align?: Partial<ExcelJS.Alignment>; border?: boolean }) {
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const cell = ws.getCell(r, c);
    if (st.font) cell.font = { ...(cell.font ?? {}), ...st.font };
    if (st.fill) cell.fill = fillOf(st.fill);
    if (st.num) cell.numFmt = ACC;
    if (st.align) cell.alignment = { ...(cell.alignment ?? {}), ...st.align };
    if (st.border !== false) cell.border = box;
  }
}
const head = (fill: string) => ({ font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill, align: { horizontal: 'center' as const, vertical: 'middle' as const, wrapText: true } });
const f = (formula: string, result: number) => ({ formula, result });

export async function boqXlsx(q: Q, id: number) {
  const L = await load(q, id), { calc, boq: b, sym, ctx } = L, s = calc.show;
  const wb = new ExcelJS.Workbook(); wb.creator = 'HIVE ERP';
  const used = new Set(['Package Summary', 'Analysis', 'Price list']);
  const sheetName = (n: string) => { const base = sheetTitle(n).replace(/[\\/?*[\]:']/g, ' ').replace(/\s+/g, ' ').slice(0, 28).trim() || 'Sheet'; let k = base, i = 2; while (used.has(k)) k = `${base} ${i++}`; used.add(k); return k; };
  const ratio = (from: number, to: number) => { const a = ctx.units.get(from), u = ctx.units.get(to); return a && u && from !== to && a.factor && u.factor ? u.factor / a.factor : 1; };

  // Price list first, so analysis rows can point at it.
  const pl: any[][] = [[`PRICE LIST · ${b.name} · rates as of ${fmtDate(b.price_date)}`], ['SL', 'CODE', 'MATERIAL NAME', 'UNIT', 'RATE']];
  const plRow = new Map<number, { row: number; mu: number }>(), brk = new Map<string, Cost>();
  const key = (si: number, li: number) => `${si}.${li}`;
  calc.sections.forEach((sec, si) => sec.lines.forEach((l, li) => {
    const bd = l.snap ? lineBreakdown(ctx, { price_date: b.price_date, vat_pct: b.vat_pct, status: b.status }, l) : null;
    if (!bd) return;
    brk.set(key(si, li), bd);
    for (const r of bd.mrows) {
      if (plRow.has(r.item)) continue;
      const mu = ctx.items.get(r.item)?.unit ?? r.unit;
      pl.push([pl.length - 1, r.code, r.name, sym(mu), round2(r.price / ratio(mu, r.unit))]);
      plRow.set(r.item, { row: pl.length, mu });
    }
  }));

  const an: any[][] = [], blocks: { top: number; start: number; end: number }[] = [], rateRow = new Map<string, number>();
  calc.sections.forEach((sec, si) => sec.lines.forEach((l, li) => {
    const bd = brk.get(key(si, li)); if (!bd) return;
    const a = l.snap!, top = an.length + 1;
    an.push([l.sl, `${a.title} (${a.code})`, '', '', `Taking ${qty(a.basis)} ${sym(a.unit)}`], ['#', 'DESCRIPTION', 'QTY', 'UNIT', 'RATE', 'AMOUNT']);
    const start = an.length + 1;
    bd.mrows.forEach((r, i) => {
      const R = an.length + 1, pr = plRow.get(r.item), k = pr ? ratio(pr.mu, r.unit) : 1;
      an.push([i + 1, r.name, r.qty, sym(r.unit), pr ? f(`'Price list'!E${pr.row}${k !== 1 ? `*${k}` : ''}`, r.price) : r.price, f(`C${R}*E${R}`, r.total)]);
    });
    bd.lrows.forEach((r, i) => { const R = an.length + 1; an.push([bd.mrows.length + i + 1, r.name, r.qty, sym(r.unit), r.price, f(`C${R}*E${R}`, r.total)]); });
    const end = an.length;
    an.push(['', 'Sub total', '', '', '', f(`SUM(F${start}:F${end})`, bd.sub)]);
    an.push(['', `Total per ${sym(a.unit)} (sub total ÷ ${qty(a.basis)})`, '', '', '', f(`F${end + 1}/${a.basis || 1}`, bd.rate)]);
    rateRow.set(key(si, li), an.length); blocks.push({ top, start, end: an.length }); an.push([]);
  }));

  // Package sheets: rate, then AIT / VAT / unit total columns when used, then amount.
  const extra = [...(s.ait ? ['AIT'] : []), ...(s.lineVat ? ['VAT'] : []), ...(s.ait || s.lineVat ? ['UNIT TOTAL'] : [])];
  const nCols = 7 + extra.length, amtCol = String.fromCharCode(64 + nCols), qtyCol = 'E', rateCol = 'F';
  const ws = wb.addWorksheet('Package Summary'); // first tab; filled once the package sheets exist
  const pkgSheets = calc.sections.map((sec, si) => {
    const nm = sheetName(sec.name), ws = wb.addWorksheet(nm);
    ws.addRow([`BILL OF QUANTITIES FOR ${sec.name}`]); ws.addRow([NOTE]); ws.addRow(['SL NO', 'CODE', 'DESCRIPTIONS', 'UNIT', 'QTY', 'RATE', ...extra, 'AMOUNT']);
    sec.lines.forEach((l, li) => {
      const r = ws.rowCount + 1, ar = rateRow.get(key(si, li));
      const rate = ar ? f(`ROUND(Analysis!F${ar},2)`, l.rate) : l.rate;
      const cols: any[] = [l.sl, l.code || '', l.desc || '', sym(l.unit ?? l.snap?.unit), Number(l.qty) || 0, rate];
      let c = 7;
      const colL = (n: number) => String.fromCharCode(64 + n);
      let aitRef = '0';
      if (s.ait) { cols.push(f(`ROUND(${rateCol}${r}*${Number(l.ait_pct) || 0}/100,2)`, l.ait)); aitRef = `${colL(c)}${r}`; c++; }
      if (s.lineVat) { cols.push(f(`ROUND((${rateCol}${r}+${aitRef})*${Number(l.vat_pct) || 0}/100,2)`, l.vat)); c++; }
      if (extra.length) { cols.push(f(`SUM(${rateCol}${r}:${colL(c - 1)}${r})`, l.unitTotal)); c++; }
      cols.push(f(`${qtyCol}${r}*${colL(c - 1)}${r}`, l.amount));
      ws.addRow(cols);
    });
    const last = ws.rowCount;
    ws.addRow(['', '', 'GRAND TOTAL AMOUNT', ...Array(nCols - 4).fill(''), f(sec.lines.length ? `SUM(${amtCol}4:${amtCol}${last})` : '0', sec.total)]);
    ws.columns = [8, 8, 90, 8, 11, 14, ...extra.map(() => 13), 16].map(w => ({ width: w }));
    ws.mergeCells(1, 1, 1, nCols); ws.mergeCells(2, 1, 2, nCols);
    ws.getRow(1).height = 24; ws.getRow(2).height = 32; ws.getRow(3).height = 22;
    paint(ws, 1, 1, 1, nCols, { font: { bold: true, size: 12 }, align: { horizontal: 'center', vertical: 'middle' }, border: false });
    paint(ws, 2, 1, 2, nCols, { font: { bold: true }, align: { horizontal: 'left', vertical: 'middle', wrapText: true }, border: false });
    paint(ws, 3, 1, 3, nCols, head('FF006666'));
    if (last > 3) {
      paint(ws, 4, 1, last, nCols, { align: { vertical: 'top', wrapText: true } });
      paint(ws, 4, 1, last, 2, { align: { horizontal: 'center' } }); paint(ws, 4, 2, last, 2, { font: { bold: true } });
      paint(ws, 4, 4, last, 4, { align: { horizontal: 'center' } }); paint(ws, 4, 5, last, nCols, { num: true });
    }
    paint(ws, last + 1, 1, last + 1, nCols, { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: 'FF006666', num: true });
    return { nm, total: last + 1, sec };
  });

  // Package summary.
  ws.addRow([`PROJECT : ${b.name}`]); ws.addRow(['SUMMARY FOR GENERAL CONTRACTING PACKAGE']); ws.addRow(['ITEM', 'DESCRIPTION', 'TOTAL AMOUNT', 'REMARKS']);
  pkgSheets.forEach((p, i) => ws.addRow([i + 1, p.sec.name, f(`'${p.nm}'!${amtCol}${p.total}`, p.sec.total), p.sec.remarks ?? '']));
  if (b.show_empty) { const has = new Set(calc.sections.map(x => x.package)); for (const [pid, name] of ctx.packages) if (!has.has(pid)) ws.addRow([ws.rowCount - 2, name, '', '']); }
  const lastS = ws.rowCount, sr = lastS + 1;
  ws.addRow(['', s.lineVat ? 'SUB TOTAL AMOUNT IN BDT (VAT ON LINES)' : 'SUB TOTAL AMOUNT IN BDT', f(pkgSheets.length ? `SUM(C4:C${lastS})` : '0', calc.sub)]);
  if (!s.lineVat) ws.addRow(['', `VAT @ ${calc.summaryPct}%`, f(`ROUND(C${sr}*${calc.summaryPct}/100,2)`, calc.vat)]);
  ws.addRow(['', 'GRAND TOTAL AMOUNT IN BDT', f(s.lineVat ? `C${sr}` : `C${sr}+C${sr + 1}`, calc.grand)]);
  ws.columns = [7, 42, 20, 30].map(w => ({ width: w }));
  ws.mergeCells(1, 1, 1, 4); ws.mergeCells(2, 1, 2, 4);
  paint(ws, 1, 1, 2, 4, { font: { bold: true, size: 16 }, align: { horizontal: 'center', vertical: 'middle' }, border: false });
  paint(ws, 3, 1, 3, 4, head('FF006A4D'));
  if (lastS > 3) { paint(ws, 4, 1, lastS, 4, { font: { bold: true }, align: { vertical: 'top', wrapText: true } }); paint(ws, 4, 1, lastS, 1, { align: { horizontal: 'center' } }); paint(ws, 4, 3, lastS, 3, { num: true, font: { bold: false } }); paint(ws, 4, 4, lastS, 4, { font: { bold: false } }); }
  for (let r = sr; r <= ws.rowCount; r++) paint(ws, r, 1, r, 4, r === sr || r === ws.rowCount ? { font: { bold: true, color: { argb: 'FFFFFFFF' } }, fill: 'FF006A4D', num: true } : { font: { bold: true }, num: true });

  if (an.length) {
    const w = wb.addWorksheet('Analysis');
    an.forEach(r => w.addRow(r));
    w.columns = [7, 48, 10, 8, 16, 18].map(x => ({ width: x }));
    for (const bl of blocks) {
      paint(w, bl.top, 1, bl.top, 5, { font: { bold: true, size: 12 }, border: false });
      paint(w, bl.top + 1, 1, bl.top + 1, 6, head('FF006666'));
      paint(w, bl.start, 1, bl.end - 2, 6, { align: { vertical: 'top', wrapText: true } });
      paint(w, bl.start, 5, bl.end - 2, 6, { num: true });
      paint(w, bl.end - 1, 1, bl.end - 1, 6, { font: { bold: true }, num: true });
      paint(w, bl.end, 1, bl.end, 6, { font: { bold: true }, num: true, fill: 'FFDCEBEB' });
    }
  }
  if (pl.length > 2) {
    const w = wb.addWorksheet('Price list');
    pl.forEach(r => w.addRow(r));
    w.columns = [6, 10, 44, 8, 14].map(x => ({ width: x }));
    w.mergeCells(1, 1, 1, 5);
    paint(w, 1, 1, 1, 5, { font: { bold: true, size: 12 }, align: { horizontal: 'center' }, border: false });
    paint(w, 2, 1, 2, 5, head('FF006666'));
    paint(w, 3, 1, pl.length, 5, {}); paint(w, 3, 5, pl.length, 5, { num: true });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export const fileBase = (b: { no: string; name: string }) => `${b.no}_${String(b.name).replace(/[^\w-]+/g, '_').slice(0, 40)}`;
