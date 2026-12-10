// Plain Excel sheets in HIVE's style: a dark header row, frozen, with sensible widths.
import ExcelJS from 'exceljs';

export interface Col { header: string; key: string; width?: number; num?: boolean; money?: boolean }

export async function sheetBook(title: string, cols: Col[], rows: Record<string, unknown>[], subtitle?: string) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'HIVE ERP';
  const ws = wb.addWorksheet(title.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  ws.addRow([title]).font = { bold: true, size: 14 };
  if (subtitle) ws.addRow([subtitle]).font = { color: { argb: 'FF6E645C' } };
  ws.addRow([]);
  const head = ws.addRow(cols.map(c => c.header));
  head.eachCell(c => { c.font = { bold: true, color: { argb: 'FFFAF6F1' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF16100C' } }; });
  for (const r of rows) ws.addRow(cols.map(c => (c.num || c.money) && r[c.key] != null && r[c.key] !== '' ? Number(r[c.key]) : r[c.key] ?? ''));
  cols.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = c.width ?? Math.min(50, Math.max(10, c.header.length + 2));
    if (c.money) col.numFmt = '#,##0.00';
  });
  ws.views = [{ state: 'frozen', ySplit: head.number }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export const xlsxResponse = (buf: Buffer, name: string) => new Response(new Uint8Array(buf), { headers: {
  'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
} });
