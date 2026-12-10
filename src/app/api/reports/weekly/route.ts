import ExcelJS from 'exceljs';
import { db } from '@/db';
import { currentUser, can } from '@/lib/auth';
import { weeklyReport, profitOf } from '@/lib/weekly';
import { xlsxResponse } from '@/lib/xlsx';
import { today, fmtDate } from '@/lib/util';

const bold = { bold: true };
const dark = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF16100C' } };
function table(ws: ExcelJS.Worksheet, head: string[], rows: unknown[][], money: number[] = []) {
  const h = ws.addRow(head);
  h.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFAF6F1' } }; c.fill = dark; c.alignment = { wrapText: true, vertical: 'middle' }; });
  for (const r of rows) ws.addRow(r).eachCell((c, i) => { c.alignment = { wrapText: true, vertical: 'top' }; if (money.includes(i)) c.numFmt = '#,##0.00'; });
}

export async function GET() {
  const me = await currentUser();
  if (!me || !can(me, 'projects')) return new Response('No access', { status: 403 });
  const r = await weeklyReport(await db());
  const wb = new ExcelJS.Workbook();
  const main = wb.addWorksheet('Project report');
  main.addRow([`PROJECT REPORT — ${fmtDate(today())}`]).font = { bold: true, size: 14 };
  main.columns = [12, 34, 18, 30, 15, 15, 15, 15, 13, 13, 13, 36, 36].map(width => ({ width }));
  for (const g of r.groups) {
    main.addRow([]); main.addRow([g.label.toUpperCase()]).font = bold;
    table(main, ['Code', 'Project', 'In-charge', 'Scope', 'Value', 'Cost', 'Profit', 'Received', 'Next bill', 'Start', 'Completion', 'Progress', 'Observations'],
      g.rows.map(p => [p.no, `${p.name}${p.client_name ? ` (${p.client_name})` : ''}${p.exclude_from_totals ? ' — not in totals' : ''}`, p.incharge_name, p.scope_of_work, Number(p.project_value) || 0, Number(p.project_cost) || 0, Number(p.approx_profit) || 0, Number(p.payment_received) || 0,
        fmtDate(p.next_bill_date), fmtDate(p.start_date), fmtDate(p.expected_completion ?? p.completion_date), `${p.progress_pct != null ? Math.round(p.progress_pct) + '% ' : ''}${p.trades ?? ''}`, p.observations]), [5, 6, 7, 8]);
    const t = main.addRow(['', 'Total', '', '', g.totals.value, g.totals.cost, g.totals.profit, g.totals.received]);
    t.font = bold; [5, 6, 7, 8].forEach(i => { t.getCell(i).numFmt = '#,##0.00'; });
  }
  main.addRow([]);
  const gt = main.addRow(['', 'ALL PROJECTS', '', '', r.grand.value, r.grand.cost, r.grand.profit, r.grand.received]);
  gt.font = bold; [5, 6, 7, 8].forEach(i => { gt.getCell(i).numFmt = '#,##0.00'; });
  const pot = wb.addWorksheet('Potential');
  pot.columns = [34, 16, 15, 15, 15, 18, 20, 14].map(width => ({ width }));
  table(pot, ['Project', 'Status', 'Value', 'Cost', 'Profit', 'Source', 'Concern person', 'Submitted'],
    r.potential.map(l => [l.client_name, l.quotation_status, Number(l.proposed_value) || 0, Number(l.estimated_cost) || 0, profitOf(l), l.source, l.who, fmtDate(l.quotation_submitted)]), [3, 4, 5]);
  const up = wb.addWorksheet('Upcoming');
  up.columns = [30, 40, 15, 15, 14, 14, 16, 34, 20, 30].map(width => ({ width }));
  table(up, ['Project', 'Proposed work', 'Value', 'Est. cost', 'Design', 'Quotation', 'Source', 'Follow-up / response', 'Concern person', 'Remarks'],
    r.upcoming.map(l => [l.client_name, l.proposed_work, Number(l.proposed_value ?? l.expected_budget) || 0, Number(l.estimated_cost) || 0, l.design_status, l.quotation_status, l.source, l.client_response ?? l.next_action, l.who, l.remarks]), [3, 4]);
  const syn = wb.addWorksheet('Synopsis');
  syn.columns = [30, 10].map(width => ({ width }));
  table(syn, ['Group', 'Projects'], r.synopsis.map(s => [s.label, s.n]));
  return xlsxResponse(Buffer.from(await wb.xlsx.writeBuffer()), `Project report ${today()}.xlsx`);
}
