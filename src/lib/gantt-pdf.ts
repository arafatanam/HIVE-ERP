// The timeline as a print-ready PDF for the client to sign: A3 landscape, the item list repeated on every page,
// long projects split into date ranges across pages, days off shaded, and signature lines on the last page.
import type { Q } from '@/db';
import { company } from './core';
import { newDoc, letterhead, footer, INK, MUTE, ORANGE, SAND, LINE, CREAM } from './boq-export';
import { addDays, daysBetween, fmtDate, qty, today } from './util';
import { cal, isOff, fromSegs, critical, projectStatus, workDays } from './schedule';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WD = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DOWS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export async function timelinePdf(q: Q, id: number) {
  const t = await q.one(`SELECT tl.*, p.name AS project_name, p.site_address, c.name AS client_name FROM timeline tl
    LEFT JOIN project p ON p.id = tl.project LEFT JOIN party c ON c.id = p.client WHERE tl.id = $1`, [id]);
  if (!t) throw new Error('Timeline not found');
  const rows = await q.query(`SELECT r.*, u.sym AS unit_sym FROM timeline_row r LEFT JOIN unit u ON u.id = r.unit WHERE r.parent_id = $1 ORDER BY r.idx`, [id]);
  const co = await company(q), x = newDoc(co, 'a3', 'landscape'), { doc, F, W, H } = x;
  const c = cal(t.off_days, t.weekly_off), crit = critical(rows), st = projectStatus(rows, c, today());

  const dates = rows.flatMap(r => [r.planned_start, r.planned_end, r.baseline_start, r.baseline_end]).filter(Boolean).map((d: string) => d.slice(0, 10));
  const first = [t.start_date, ...dates].sort()[0], last = dates.sort().at(-1) ?? first;
  const all = Array.from({ length: Math.min(daysBetween(first, last) + 1, 730) }, (_, i) => addDays(first, i));

  // Layout (points): left columns, then the day grid.
  const M = 40, cols = [{ k: '#', w: 20 }, { k: 'Work item', w: 230 }, { k: 'Qty', w: 54 }, { k: 'Days', w: 30 }, { k: 'Start', w: 56 }, { k: 'End', w: 56 }];
  const left = cols.reduce((s, col) => s + col.w, 0), gridW = W - 2 * M - left;
  const perPage = Math.max(1, Math.min(all.length, Math.floor(gridW / 14)));
  const cw = Math.min(22, gridW / Math.min(perPage, all.length));
  const chunks: string[][] = [];
  for (let i = 0; i < all.length; i += perPage) chunks.push(all.slice(i, i + perPage));
  const RH = 18, HH = 15, top0 = 182, topN = 92, bottom = H - 50;

  const info = () => {
    doc.setTextColor(...INK); doc.setFont(F, 'bold'); doc.setFontSize(15);
    doc.text(`PROJECT TIMELINE${t.revision > 0 ? ` — REVISION ${t.revision}` : ''}`, M, 104);
    const kv: [string, string][] = [
      ['Project', t.project_name], ['Client', t.client_name], ['Site', t.site_address], ['Reference', t.no],
      ['Project day 1', fmtDate(t.start_date)], ['Planned finish', st ? fmtDate(st.target) : '—'],
      ['Weekly days off', c.weekly.length ? c.weekly.map(d => DOWS[d]).join(', ') : 'None (work every day)'],
      ['Holidays', c.off.size ? [...c.off].sort().map(fmtDate).join(', ') : 'None'],
    ];
    doc.setFontSize(8.5);
    kv.forEach(([k, v], i) => {
      const cx = M + (i % 4) * ((W - 2 * M) / 4), cy = 124 + Math.floor(i / 4) * 24;
      doc.setFont(F, 'normal'); doc.setTextColor(...MUTE); doc.text(k, cx, cy);
      doc.setTextColor(...INK); doc.text(doc.splitTextToSize(String(v || '—'), (W - 2 * M) / 4 - 12)[0], cx, cy + 11);
    });
    if (t.reason) { doc.setTextColor(...MUTE); doc.text(`Reason for this revision: ${t.reason}`.slice(0, 220), M, 170); }
  };

  const header = (days: string[], y: number) => {
    const gx = M + left;
    doc.setFillColor(...INK); doc.rect(M, y, left + days.length * cw, HH * 3, 'F');
    doc.setTextColor(...CREAM); doc.setFont(F, 'bold'); doc.setFontSize(7.5);
    let cx = M;
    for (const col of cols) { doc.text(col.k, cx + 3, y + 10); cx += col.w; }
    // Month band, then dates (white), then project days (orange): three distinct rows, each labelled.
    let mStart = 0;
    days.forEach((d, i) => {
      if (i === days.length - 1 || days[i + 1].slice(0, 7) !== d.slice(0, 7)) {
        const w = (i - mStart + 1) * cw;
        if (w > 30) doc.text(`${MON[+d.slice(5, 7) - 1]} ${d.slice(0, 4)}`, gx + mStart * cw + 3, y + 10);
        doc.setDrawColor(...MUTE); doc.line(gx + (i + 1) * cw, y, gx + (i + 1) * cw, y + HH * 3);
        mStart = i + 1;
      }
    });
    doc.setFontSize(6.5); doc.setFont(F, 'bold'); doc.setTextColor(...CREAM);
    doc.text('DATE', gx - 3, y + HH + 10, { align: 'right' });
    doc.setTextColor(...ORANGE); doc.text('PROJECT DAY', gx - 3, y + HH * 2 + 10, { align: 'right' });
    days.forEach((d, i) => {
      const cx2 = gx + i * cw + cw / 2;
      if (isOff(c, d)) { doc.setFillColor(80, 72, 66); doc.rect(gx + i * cw, y + HH, cw, HH, 'F'); }
      doc.setTextColor(...CREAM); doc.setFontSize(cw < 16 ? 6 : 7);
      doc.text(`${WD[new Date(d + 'T00:00:00Z').getUTCDay()]}`, cx2, y + HH + 6, { align: 'center' });
      doc.text(String(+d.slice(8)), cx2, y + HH + 12.5, { align: 'center' });
      const pd = daysBetween(t.start_date, d) + 1;
      if (pd >= 1) { doc.setTextColor(...ORANGE); doc.text(String(pd), cx2, y + HH * 2 + 10, { align: 'center' }); }
    });
    return y + HH * 3;
  };

  const row = (r: any, i: number, days: string[], y: number) => {
    const gx = M + left;
    if (i % 2) { doc.setFillColor(...CREAM); doc.rect(M, y, left, RH, 'F'); }
    days.forEach((d, j) => { if (isOff(c, d)) { doc.setFillColor(...SAND); doc.rect(gx + j * cw, y, cw, RH, 'F'); } });
    doc.setTextColor(...INK); doc.setFont(F, crit.has(i) ? 'bold' : 'normal'); doc.setFontSize(7.5);
    const vals = [String(i + 1), doc.splitTextToSize(String(r.description ?? ''), cols[1].w - 6)[0], `${r.qty != null ? qty(r.qty) : ''} ${r.unit_sym ?? ''}`.trim(), r.planned_start && r.planned_end ? String(workDays(c, r.planned_start.slice(0, 10), r.planned_end.slice(0, 10))) : '', fmtDate(r.planned_start), fmtDate(r.planned_end)];
    let cx = M;
    vals.forEach((v, k) => { doc.text(v, cx + 3, y + 12); cx += cols[k].w; });
    const span = (a: string | null, b: string | null) => {
      if (!a || !b) return null;
      const s = Math.max(0, daysBetween(days[0], a.slice(0, 10))), e = Math.min(days.length - 1, daysBetween(days[0], b.slice(0, 10)));
      return e < s ? null : [gx + s * cw, (e - s + 1) * cw] as const;
    };
    const p = span(r.planned_start, r.planned_end);
    if (p) { const pc: [number, number, number] = crit.has(i) ? [214, 92, 70] : [120, 110, 100]; doc.setFillColor(...pc); doc.roundedRect(p[0] + 0.5, y + 4, p[1] - 1, 7, 1.5, 1.5, 'F'); }
    const b = span(r.baseline_start, r.baseline_end);
    if (b) { doc.setFillColor(...ORANGE); doc.rect(b[0], y + 13, b[1], 1.6, 'F'); }
    for (const d of fromSegs(r.work)) { const w = span(d, d); if (w) { doc.setFillColor(...INK); doc.rect(w[0] + 1, y + 12, w[1] - 2, 3.5, 'F'); } }
    doc.setDrawColor(...LINE); doc.setLineWidth(0.4); doc.line(M, y + RH, gx + days.length * cw, y + RH);
  };

  // Pages: for each date range, all rows (breaking onto new pages as needed).
  let firstPage = true, lastY = 0;
  for (const [ci, days] of chunks.entries()) {
    if (!firstPage) doc.addPage();
    letterhead(x);
    if (firstPage) info();
    let y = header(days, firstPage ? top0 : topN);
    if (chunks.length > 1) { doc.setFontSize(7.5); doc.setTextColor(...MUTE); doc.text(`Dates ${fmtDate(days[0])} to ${fmtDate(days.at(-1))} (part ${ci + 1} of ${chunks.length})`, W - M, (firstPage ? top0 : topN) - 6, { align: 'right' }); }
    firstPage = false;
    rows.forEach((r, i) => {
      if (y + RH > bottom) { doc.addPage(); letterhead(x); y = header(days, topN); }
      row(r, i, days, y); y += RH;
    });
    lastY = y;
  }

  // Legend and signatures below the chart when they fit, else on a page of their own.
  let y = lastY + 30;
  if (y + 260 > bottom) { doc.addPage(); letterhead(x); y = 110; }
  doc.setFont(F, 'bold'); doc.setFontSize(10); doc.setTextColor(...INK); doc.text('How to read this chart', M, y);
  doc.setFont(F, 'normal'); doc.setFontSize(8.5);
  const legend: [readonly [number, number, number], string][] = [[[120, 110, 100], 'Planned dates'], [[214, 92, 70], 'Planned, ends on the finish date (a delay here delays the project)'], [INK, 'Days worked'], [ORANGE, 'Signed baseline'], [SAND, 'Day off for this project']];
  legend.forEach(([col, label], i) => { doc.setFillColor(...col); doc.rect(M, y + 12 + i * 16, 18, 7, 'F'); doc.text(label, M + 26, y + 18 + i * 16); });
  doc.text('Date row: calendar date with the weekday above it. Project day row (orange): day 1 is the project start.', M, y + 104);
  y += 130;
  doc.setFont(F, 'normal'); doc.setFontSize(9);
  doc.text('We agree to the work items and planned dates in this timeline.', M, y);
  const sig = (label: string, sx: number) => {
    doc.setDrawColor(...INK); doc.setLineWidth(0.6); doc.line(sx, y + 80, sx + 260, y + 80);
    doc.setFont(F, 'bold'); doc.text(label, sx, y + 94);
    doc.setFont(F, 'normal'); doc.setTextColor(...MUTE); doc.text('Name:', sx, y + 114); doc.text('Date:', sx, y + 132); doc.setTextColor(...INK);
  };
  sig(`For ${co.company}`, M); sig(`For the client${t.client_name ? ` (${t.client_name})` : ''}`, W / 2);
  footer(x, `${t.no} · ${t.project_name ?? ''} · project timeline${t.revision > 0 ? ` revision ${t.revision}` : ''}`);
  return Buffer.from(doc.output('arraybuffer'));
}
