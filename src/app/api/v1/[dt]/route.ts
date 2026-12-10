// REST: GET /api/v1/<doctype>?q=&status=&page= lists; POST /api/v1/<doctype> creates ({ values, children }).
import { hasDoctype, getDoctype } from '@/doctypes';
import { listDocs, saveDoc, loadDoc } from '@/lib/docs';
import { can } from '@/lib/auth';
import { apiAct, readJson, HttpError, json } from '@/lib/api';

const dtOf = (key: string) => { if (!hasDoctype(key)) throw new HttpError(404, 'Unknown document type'); return getDoctype(key); };

export async function GET(req: Request, { params }: { params: Promise<{ dt: string }> }) {
  const key = (await params).dt;
  if (!hasDoctype(key)) return json({ error: 'Unknown document type' }, 404);
  return apiAct(req, async ({ q, me, viewer }) => {
    const dt = dtOf(key);
    if (!can(me, dt.module)) throw new HttpError(403, 'No access');
    const sp = Object.fromEntries(new URL(req.url).searchParams);
    const filters = Object.fromEntries(dt.fields.filter(f => f.filter && sp[f.name]).map(f => [f.name, sp[f.name]]));
    const r = await listDocs(q, dt, viewer, { search: sp.q, status: sp.status, filters, page: Number(sp.page) || 1, per: Math.min(Number(sp.per) || 50, 500) });
    return { total: r.total, page: r.page, per: r.per, data: r.rows };
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ dt: string }> }) {
  const key = (await params).dt;
  if (!hasDoctype(key)) return json({ error: 'Unknown document type' }, 404);
  return apiAct(req, async ctx => {
    const dt = dtOf(key);
    if (!can(ctx.me, dt.module, 'create')) throw new HttpError(403, 'No permission to create');
    const body = await readJson(req);
    const id = await saveDoc(ctx, key, null, { values: body.values ?? {}, children: body.children });
    return loadDoc(ctx.q, dt, id);
  });
}
