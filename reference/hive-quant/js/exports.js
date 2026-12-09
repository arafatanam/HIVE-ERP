// HIVE Quant exports: BOQ PDF, summary PDF and Excel workbook.
import { S, projectCalc, lineBreakdown, mat, unit, money, qty, sym, fmtDate, takaWords, round2 } from './store.js';

const INK = [22, 16, 12], ORANGE = [255, 147, 29], SAND = [245, 240, 234], CREAM = [250, 246, 241], LINE = [226, 218, 208], MUTE = [110, 100, 92];
let assets = null;

function b64(buf) { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); }
async function loadAssets() {
  if (assets) return assets;
  assets = { logo: null, fonts: null };
  try {
    const r = await fetch('assets/hive-logo.png'); const bl = await r.blob();
    assets.logo = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(bl); });
  } catch (e) { /* logo optional */ }
  try {
    const [a, b] = await Promise.all(['Inter-Regular.ttf', 'Inter-SemiBold.ttf'].map(f => fetch('assets/fonts/' + f).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); })));
    assets.fonts = { reg: b64(a), bold: b64(b) };
  } catch (e) { /* falls back to Helvetica */ }
  return assets;
}

function newDoc() {
  const J = window.jspdf; if (!J || !J.jsPDF) throw new Error('The PDF library did not load. Check your internet connection and try again.');
  const doc = new J.jsPDF({ unit: 'pt', format: 'a4' });
  if (typeof doc.autoTable !== 'function') throw new Error('The PDF table library did not load. Check your internet connection and try again.');
  let F = 'helvetica';
  if (assets.fonts) {
    doc.addFileToVFS('Inter-Regular.ttf', assets.fonts.reg); doc.addFont('Inter-Regular.ttf', 'Inter', 'normal');
    doc.addFileToVFS('Inter-SemiBold.ttf', assets.fonts.bold); doc.addFont('Inter-SemiBold.ttf', 'Inter', 'bold');
    F = 'Inter';
  }
  doc.setFont(F, 'normal');
  return { doc, F, W: doc.internal.pageSize.getWidth(), H: doc.internal.pageSize.getHeight() };
}

/* Letterhead on every page: logo left, contact right, rule with an orange tick. */
function letterhead(ctx) {
  const { doc, F, W } = ctx, s = S.settings;
  if (assets.logo) doc.addImage(assets.logo, 'PNG', 40, 34, 104, 19.6);
  else { doc.setFont(F, 'bold'); doc.setFontSize(18); doc.setTextColor(...INK); doc.text('HIVE', 40, 50); }
  doc.setFont(F, 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTE);
  const lines = [s.email, s.phone, s.address].filter(Boolean);
  lines.forEach((t, i) => doc.text(t, W - 40, 36 + i * 10.5, { align: 'right' }));
  doc.setDrawColor(...INK); doc.setLineWidth(0.6); doc.line(40, 72, W - 40, 72);
  doc.setFillColor(...ORANGE); doc.rect(40, 70.6, 34, 2.8, 'F');
}
function footer(ctx, label) {
  const { doc, F, W, H } = ctx, n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i); doc.setFont(F, 'normal'); doc.setFontSize(7.5); doc.setTextColor(...MUTE);
    doc.setDrawColor(...LINE); doc.setLineWidth(0.5); doc.line(40, H - 38, W - 40, H - 38);
    doc.text(label, 40, H - 26); doc.text(`Page ${i} of ${n}`, W - 40, H - 26, { align: 'right' });
  }
}
function titleBlock(ctx, title, p, y) {
  const { doc, F, W } = ctx;
  doc.setTextColor(...INK); doc.setFont(F, 'bold'); doc.setFontSize(13); doc.text(title, 40, y);
  doc.setFontSize(8.5);
  const L = [['Project', p.name], ['Client', p.client], ['Site', p.site]], R = [['Reference', p.no], ['Date', fmtDate(p.date)], ['Rates as of', fmtDate(p.priceDate)]];
  const row = (pairs, x, vx) => pairs.forEach(([k, v], i) => { doc.setFont(F, 'normal'); doc.setTextColor(...MUTE); doc.text(k, x, y + 20 + i * 13); doc.setTextColor(...INK); doc.text(doc.splitTextToSize(String(v || '—'), W / 2 - 110)[0], vx, y + 20 + i * 13); });
  row(L, 40, 92); row(R, W / 2 + 40, W / 2 + 108);
  return y + 20 + 3 * 13 + 8;
}
const tableBase = ctx => ({
  margin: { top: 92, left: 40, right: 40, bottom: 52 },
  styles: { font: ctx.F, fontSize: 8, cellPadding: { top: 5, bottom: 5, left: 5, right: 5 }, textColor: INK, lineColor: LINE, lineWidth: 0.5, valign: 'top', overflow: 'linebreak' },
  headStyles: { fillColor: INK, textColor: CREAM, fontStyle: 'bold', fontSize: 7.5, valign: 'middle' },
  rowPageBreak: 'avoid', showHead: 'everyPage', theme: 'grid',
  willDrawPage: () => letterhead(ctx)
});

export async function boqPdf(p) {
  await loadAssets(); const ctx = newDoc(), { doc, F } = ctx, c = projectCalc(p);
  letterhead(ctx);
  const y = titleBlock(ctx, 'BILL OF QUANTITIES', p, 98);
  const body = [];
  c.sections.forEach(s => {
    body.push([{ content: `${s.no}   ${s.name}`, colSpan: 7, styles: { fontStyle: 'bold', fillColor: SAND, fontSize: 8.5 } }]);
    s.lines.forEach(l => body.push([l.sl, l.code || '', l.desc || '', sym(l.unitId), qty(l.qty), money(l.rate), money(l.amount)]));
    body.push([{ content: `Total, ${s.name}`, colSpan: 6, styles: { halign: 'right', fontStyle: 'bold' } }, { content: money(s.total), styles: { halign: 'right', fontStyle: 'bold' } }]);
  });
  body.push([{ content: 'Total amount before VAT (BDT)', colSpan: 6, styles: { halign: 'right', fontStyle: 'bold', fillColor: INK, textColor: CREAM } }, { content: money(c.sub), styles: { halign: 'right', fontStyle: 'bold', fillColor: INK, textColor: CREAM } }]);
  doc.autoTable({
    ...tableBase(ctx), startY: y,
    head: [['SL NO', 'CODE', 'DESCRIPTION', 'UNIT', 'QTY', 'RATE (BDT)', 'AMOUNT (BDT)']], body,
    columnStyles: { 0: { cellWidth: 36 }, 1: { cellWidth: 38 }, 2: { cellWidth: 'auto' }, 3: { cellWidth: 32, halign: 'center' }, 4: { cellWidth: 46, halign: 'right' }, 5: { cellWidth: 62, halign: 'right' }, 6: { cellWidth: 72, halign: 'right' } }
  });
  doc.setFont(F, 'normal');
  footer(ctx, `${p.no} · Bill of quantities · ${S.settings.company}`);
  return doc.output('blob');
}

export async function summaryPdf(p) {
  await loadAssets(); const ctx = newDoc(), { doc, F, W, H } = ctx, c = projectCalc(p);
  letterhead(ctx);
  const y = titleBlock(ctx, 'SUMMARY FOR GENERAL CONTRACTING PACKAGE', p, 98);
  let rows = c.sections.map(s => ({ name: s.name, total: s.total, remarks: s.remarks || '' }));
  if (p.showEmpty) { const used = new Set(p.sections.map(s => s.pkgId)); S.packages.forEach(k => { if (!used.has(k.id)) rows.push({ name: k.name, total: null, remarks: '' }); }); }
  const body = rows.map((r, i) => [i + 1, r.name, r.total == null ? '—' : money(r.total), r.remarks]);
  const foot = (label, val, strong) => [{ content: label, colSpan: 2, styles: { halign: 'right', fontStyle: 'bold', fillColor: strong ? INK : SAND, textColor: strong ? CREAM : INK } }, { content: money(val), styles: { halign: 'right', fontStyle: 'bold', fillColor: strong ? INK : SAND, textColor: strong ? CREAM : INK } }, { content: '', styles: { fillColor: strong ? INK : SAND } }];
  body.push(foot('SUB TOTAL AMOUNT IN BDT', c.sub), foot(`VAT @ ${+p.vat || 0}%`, c.vat), foot('GRAND TOTAL AMOUNT IN BDT', c.grand, true));
  doc.autoTable({
    ...tableBase(ctx), startY: y, head: [['ITEM', 'DESCRIPTION', 'TOTAL AMOUNT (BDT)', 'REMARKS']], body,
    styles: { ...tableBase(ctx).styles, fontSize: 9, cellPadding: 7 },
    columnStyles: { 0: { cellWidth: 40, halign: 'center' }, 1: { cellWidth: 'auto' }, 2: { cellWidth: 120, halign: 'right' }, 3: { cellWidth: 130 } }
  });
  let fy = doc.lastAutoTable.finalY + 18;
  if (fy > H - 150) { doc.addPage(); letterhead(ctx); fy = 110; }
  doc.setFont(F, 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTE); doc.text('In words', 40, fy);
  doc.setTextColor(...INK); doc.setFont(F, 'bold'); doc.text(doc.splitTextToSize(takaWords(c.grand), W - 140), 92, fy);
  const sy = Math.max(fy + 70, H - 120);
  doc.setDrawColor(...INK); doc.setLineWidth(0.5); doc.setFont(F, 'normal'); doc.setFontSize(8.5);
  [['Prepared by', 40], ['Approved by', W - 200]].forEach(([t, x]) => { doc.line(x, sy, x + 160, sy); doc.text(t, x, sy + 13); });
  footer(ctx, `${p.no} · Package summary · ${S.settings.company}`);
  return doc.output('blob');
}

/* Workbook laid out like HIVE's BoQ_format.xlsx: Package Summary, one sheet per package,
   Analysis, then the price list of materials this project uses. Cells are linked by formulas.
   Styling (bold titles, borders, fills, accounting format) needs the xlsx-js-style build of SheetJS. */
const XL = (() => {
  const line = { style: 'thin', color: { rgb: '8C8C8C' } }, box = { top: line, bottom: line, left: line, right: line };
  const ACC = '_ * #,##0.00_ ;_ * \\-#,##0.00_ ;_ * "-"??_ ;_ @_ ';
  const head = fill => ({ font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: fill } }, alignment: { horizontal: 'center', vertical: 'center', wrapText: true }, border: box });
  return {
    title: { font: { bold: true, sz: 16 }, alignment: { horizontal: 'center', vertical: 'center' } },
    bold: { font: { bold: true }, alignment: { vertical: 'center' } },
    note: { font: { bold: true }, alignment: { horizontal: 'left', vertical: 'center', wrapText: true } },
    green: head('006A4D'), teal: head('006666'),
    cell: { border: box, alignment: { vertical: 'top', wrapText: true } },
    mid: { border: box, alignment: { horizontal: 'center', vertical: 'top' } },
    num: { border: box, numFmt: ACC, alignment: { vertical: 'top' } },
    tot: fill => ({ font: { bold: true, color: { rgb: fill ? 'FFFFFF' : '000000' } }, ...(fill ? { fill: { fgColor: { rgb: fill } } } : {}), border: box, numFmt: ACC, alignment: { vertical: 'center', wrapText: true } }),
    // Paint a style onto a block of cells (creating empty ones so borders show); fonts merge so bold survives.
    paint(ws, r0, c0, r1, c1, st, extra = {}) {
      const X = window.XLSX;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const a = X.utils.encode_cell({ r, c }), cell = ws[a] || (ws[a] = { t: 's', v: '' }), old = cell.s || {};
        cell.s = { ...old, ...st, ...extra, font: { ...(old.font || {}), ...(st.font || {}), ...(extra.font || {}) } };
      }
      const ref = X.utils.decode_range(ws['!ref']); ref.e.r = Math.max(ref.e.r, r1); ref.e.c = Math.max(ref.e.c, c1); ws['!ref'] = X.utils.encode_range(ref);
    }
  };
})();
const NOTE = 'Note: The contractor should read the specifications thoroughly and quote the price for each item. The BOQ should read in conjunction with specification, drawing & equipment schedule.';
// "CIVIL & INTERIOR WORKS" -> "Civil & Interior", as the sample names its sheet.
const sheetTitle = n => n.toLowerCase().replace(/\band\b/g, '&').replace(/\s+works?\s*$/, '').replace(/(^|[\s&(/-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).trim();

export function boqXlsx(p) {
  const X = window.XLSX; if (!X) throw new Error('The Excel library did not load. Check your internet connection and try again.');
  const c = projectCalc(p), wb = X.utils.book_new(), F = (f, v) => ({ t: 'n', f, v });
  const used = new Set(['Package Summary', 'Analysis', 'Price list']);
  const sheetName = n => { const b = sheetTitle(n).replace(/[\/?*[\]:']/g, ' ').replace(/\s+/g, ' ').slice(0, 28).trim() || 'Sheet'; let k = b, i = 2; while (used.has(k)) k = `${b} ${i++}`; used.add(k); return k; };
  // Material unit -> line unit multiplier (1 when the analysis uses the material's own unit).
  const ratio = (from, to) => { const a = unit(from), b = unit(to); return a && b && from !== to && a.factor && b.factor ? b.factor / a.factor : 1; };

  // Price list (sheet 4), built first so analysis rows can point at it.
  const pl = [[`PRICE LIST · ${p.name} · rates as of ${fmtDate(p.priceDate)}`], ['SL', 'CODE', 'MATERIAL NAME', 'UNIT', 'RATE']], plRow = new Map(), brk = new Map();
  c.sections.forEach(sec => sec.lines.forEach(l => {
    const b = l.snap ? lineBreakdown(p, l) : null; if (!b) return; brk.set(l.id, b);
    b.mrows.forEach(r => {
      if (plRow.has(r.matId)) return; const m = mat(r.matId), mu = m ? m.unitId : r.unitId;
      pl.push([pl.length - 1, r.code || (m && m.code) || '', r.name, sym(mu), round2(r.price / ratio(mu, r.unitId))]); plRow.set(r.matId, { row: pl.length, mu });
    });
  }));

  // Analysis (sheet 3): one block per analysis item, in BOQ order.
  const an = [], blocks = [], rateRow = new Map();
  c.sections.forEach(sec => sec.lines.forEach(l => {
    const b = brk.get(l.id); if (!b) return; const a = l.snap, top = an.length;
    an.push([l.sl, `${a.title} (${a.code})`, '', '', `Taking ${qty(a.basis)} ${sym(a.unitId)}`], ['#', 'DESCRIPTION', 'QTY', 'UNIT', 'RATE', 'AMOUNT']);
    const start = an.length + 1;
    b.mrows.forEach((r, i) => {
      const R = an.length + 1, pr = plRow.get(r.matId), k = pr ? ratio(pr.mu, r.unitId) : 1;
      an.push([i + 1, r.name, +r.qty || 0, sym(r.unitId), pr ? F(`'Price list'!E${pr.row}${k !== 1 ? `*${k}` : ''}`, r.price) : r.price, F(`C${R}*E${R}`, r.total)]);
    });
    b.lrows.forEach((r, i) => { const R = an.length + 1; an.push([b.mrows.length + i + 1, r.name, +r.qty || 0, sym(r.unitId), +r.price || 0, F(`C${R}*E${R}`, r.total)]); });
    const end = an.length; an.push(['', 'Sub total', '', '', '', F(`SUM(F${start}:F${end})`, b.sub)]);
    an.push(['', `Total per ${sym(a.unitId)} (sub total ÷ ${qty(a.basis)})`, '', '', '', F(`F${end + 1}/${+a.basis || 1}`, b.rate)]);
    rateRow.set(l.id, an.length); blocks.push({ top, start: start - 1, end: an.length - 1 }); an.push([]);
  }));

  // One sheet per package (sheet 2 onwards).
  const refs = c.sections.map(sec => {
    const aoa = [[`BILL OF QUANTITIES FOR ${sec.name}`], [NOTE], ['SL NO', 'CODE', 'DESCRIPTIONS', 'UNIT', 'QTY', 'RATE', 'AMOUNT']];
    sec.lines.forEach(l => { const r = aoa.length + 1, ar = rateRow.get(l.id); aoa.push([l.sl, l.code || '', l.desc || '', sym(l.unitId), +l.qty || 0, ar ? F(`ROUND(Analysis!F${ar},2)`, l.rate) : l.rate, F(`E${r}*F${r}`, l.amount)]); });
    const last = aoa.length; aoa.push(['', '', 'GRAND TOTAL AMOUNT', '', '', '', F(sec.lines.length ? `SUM(G4:G${last})` : '0', sec.total)]);
    const ws = X.utils.aoa_to_sheet(aoa); ws['!cols'] = [{ wch: 8 }, { wch: 8 }, { wch: 90 }, { wch: 8 }, { wch: 11 }, { wch: 14 }, { wch: 16 }];
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } }]; ws['!rows'] = [{ hpt: 24 }, { hpt: 32 }, { hpt: 22 }];
    XL.paint(ws, 0, 0, 0, 6, XL.title, { font: { sz: 12 } }); XL.paint(ws, 1, 0, 1, 6, XL.note); XL.paint(ws, 2, 0, 2, 6, XL.teal);
    if (last > 3) {
      XL.paint(ws, 3, 0, last - 1, 6, XL.cell); XL.paint(ws, 3, 0, last - 1, 0, XL.mid); XL.paint(ws, 3, 1, last - 1, 1, XL.mid, { font: { bold: true } });
      XL.paint(ws, 3, 3, last - 1, 3, XL.mid); XL.paint(ws, 3, 4, last - 1, 6, XL.num);
    }
    XL.paint(ws, last, 0, last, 6, XL.tot('006666'));
    return { nm: sheetName(sec.name), ws, tr: last + 1, sec };
  });

  // Package summary (sheet 1).
  const sum = [[`PROJECT : ${p.name}`], ['SUMMARY FOR GENERAL CONTRACTING PACKAGE'], ['ITEM', 'DESCRIPTION', 'TOTAL AMOUNT', 'REMARKS']];
  refs.forEach((r, i) => sum.push([i + 1, r.sec.name, F(`'${r.nm}'!G${r.tr}`, r.sec.total), r.sec.remarks || '']));
  if (p.showEmpty) { const has = new Set(p.sections.map(x => x.pkgId)); S.packages.filter(k => !has.has(k.id)).forEach(k => sum.push([sum.length - 2, k.name, '', ''])); }
  const lastS = sum.length, sr = lastS + 1;
  sum.push(['', 'SUB TOTAL AMOUNT IN BDT', F(refs.length ? `SUM(C4:C${lastS})` : '0', c.sub)]);
  sum.push(['', `VAT @ ${+p.vat || 0}%`, F(`ROUND(C${sr}*${+p.vat || 0}/100,2)`, c.vat)]);
  sum.push(['', 'GRAND TOTAL AMOUNT IN BDT', F(`C${sr}+C${sr + 1}`, c.grand)]);
  const ws = X.utils.aoa_to_sheet(sum); ws['!cols'] = [{ wch: 7 }, { wch: 42 }, { wch: 20 }, { wch: 30 }];
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 3 } }]; ws['!rows'] = [{ hpt: 26 }, { hpt: 26 }, { hpt: 22 }];
  XL.paint(ws, 0, 0, 1, 3, XL.title); XL.paint(ws, 2, 0, 2, 3, XL.green);
  if (lastS > 3) { XL.paint(ws, 3, 0, lastS - 1, 3, XL.cell, { font: { bold: true } }); XL.paint(ws, 3, 0, lastS - 1, 0, XL.mid); XL.paint(ws, 3, 2, lastS - 1, 2, XL.num, { font: { bold: false } }); XL.paint(ws, 3, 3, lastS - 1, 3, XL.cell, { font: { bold: false } }); }
  XL.paint(ws, lastS, 0, lastS, 3, XL.tot('006A4D')); XL.paint(ws, lastS + 1, 0, lastS + 1, 3, XL.tot()); XL.paint(ws, lastS + 2, 0, lastS + 2, 3, XL.tot('006A4D'));
  X.utils.book_append_sheet(wb, ws, 'Package Summary');
  refs.forEach(r => X.utils.book_append_sheet(wb, r.ws, r.nm));
  if (an.length) {
    const w = X.utils.aoa_to_sheet(an); w['!cols'] = [{ wch: 7 }, { wch: 48 }, { wch: 10 }, { wch: 8 }, { wch: 16 }, { wch: 18 }];
    blocks.forEach(b => {
      XL.paint(w, b.top, 0, b.top, 4, XL.bold, { font: { bold: true, sz: 12 } }); XL.paint(w, b.top + 1, 0, b.top + 1, 5, XL.teal);
      XL.paint(w, b.start, 0, b.end - 2, 5, XL.cell); XL.paint(w, b.start, 0, b.end - 2, 0, XL.mid); XL.paint(w, b.start, 2, b.end - 2, 3, XL.mid); XL.paint(w, b.start, 4, b.end - 2, 5, XL.num);
      XL.paint(w, b.end - 1, 0, b.end - 1, 5, XL.tot()); XL.paint(w, b.end, 0, b.end, 5, XL.tot(), { fill: { fgColor: { rgb: 'DCEBEB' } } });
    });
    X.utils.book_append_sheet(wb, w, 'Analysis');
  }
  if (pl.length > 2) {
    const w = X.utils.aoa_to_sheet(pl); w['!cols'] = [{ wch: 6 }, { wch: 10 }, { wch: 44 }, { wch: 8 }, { wch: 14 }];
    w['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }]; w['!rows'] = [{ hpt: 24 }];
    XL.paint(w, 0, 0, 0, 4, XL.title, { font: { sz: 12 } }); XL.paint(w, 1, 0, 1, 4, XL.teal);
    XL.paint(w, 2, 0, pl.length - 1, 4, XL.cell); XL.paint(w, 2, 0, pl.length - 1, 1, XL.mid); XL.paint(w, 2, 3, pl.length - 1, 3, XL.mid); XL.paint(w, 2, 4, pl.length - 1, 4, XL.num);
    X.utils.book_append_sheet(wb, w, 'Price list');
  }
  return new Blob([X.write(wb, { bookType: 'xlsx', type: 'array' })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
export const fileBase = p => `${p.no}_${String(p.name).replace(/[^\w-]+/g, '_').slice(0, 40)}`;
export { round2 };
