// REST: GET one document with its child rows; PATCH updates it ({ values, children, remarks }).
import { hasDoctype, getDoctype } from '@/doctypes';
import { loadDoc, saveDoc, assertCanSee } from '@/lib/docs';
import { can } from '@/lib/auth';
import { apiAct, readJson, HttpError, json } from '@/lib/api';

export async function GET(req: Request, { params }: { params: Promise<{ dt: string; id: string }> }) {
  const { dt: key, id } = await params;
  if (!hasDoctype(key)) return json({ error: 'Unknown document type' }, 404);
  return apiAct(req, async ({ q, me, viewer }) => {
    const dt = getDoctype(key);
    if (!can(me, dt.module)) throw new HttpError(403, 'No access');
    const doc = await loadDoc(q, dt, Number(id));
    if (!doc) throw new HttpError(404, 'Not found');
    await assertCanSee(q, dt, doc, viewer);
    if (dt.key === 'timeline') delete doc.signature;
    return doc;
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ dt: string; id: string }> }) {
  const { dt: key, id } = await params;
  if (!hasDoctype(key)) return json({ error: 'Unknown document type' }, 404);
  return apiAct(req, async ctx => {
    const dt = getDoctype(key);
    if (!can(ctx.me, dt.module, 'edit')) throw new HttpError(403, 'No permission to edit');
    const body = await readJson(req);
    await saveDoc(ctx, key, Number(id), { values: body.values ?? {}, children: body.children, remarks: body.remarks });
    return loadDoc(ctx.q, dt, Number(id));
  });
}
