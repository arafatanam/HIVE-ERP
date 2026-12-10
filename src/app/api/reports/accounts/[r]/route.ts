import { db } from '@/db';
import { currentUser, can } from '@/lib/auth';
import { buildReport } from '@/lib/account-reports';
import { sheetBook, xlsxResponse } from '@/lib/xlsx';
import { today } from '@/lib/util';

export async function GET(req: Request, { params }: { params: Promise<{ r: string }> }) {
  const me = await currentUser();
  if (!me || !can(me, 'accounts')) return new Response('No access', { status: 403 });
  const rep = await buildReport(await db(), (await params).r, Object.fromEntries(new URL(req.url).searchParams));
  if (!rep) return new Response('Not found', { status: 404 });
  const rows = rep.rows.map(r => (r._head ? { [rep.cols[0]?.key ?? 'name']: String(r.name).toUpperCase() } : r));
  return xlsxResponse(await sheetBook(rep.title, rep.cols.map(c => ({ header: c.label || ' ', key: c.key, money: c.money, num: c.num, width: c.money ? 16 : 24 })), rows, rep.sub), `${rep.title} ${today()}.xlsx`);
}
