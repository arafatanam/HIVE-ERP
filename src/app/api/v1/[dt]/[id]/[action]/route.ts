// REST: POST /api/v1/<doctype>/<id>/<action> runs an action: _submit, _approve, _reject, _withdraw, _cancel or the doctype's own ({ input }).
import { hasDoctype, getDoctype } from '@/doctypes';
import { runAction } from '@/lib/docs';
import { can } from '@/lib/auth';
import { apiAct, readJson, HttpError, json } from '@/lib/api';

export async function POST(req: Request, { params }: { params: Promise<{ dt: string; id: string; action: string }> }) {
  const { dt: key, id, action } = await params;
  if (!hasDoctype(key)) return json({ error: 'Unknown document type' }, 404);
  return apiAct(req, async ctx => {
    const dt = getDoctype(key);
    const signing = ['_approve', '_reject', '_withdraw'].includes(action);
    if (!can(ctx.me, dt.module, signing ? 'view' : 'edit')) throw new HttpError(403, 'No permission');
    const body = req.headers.get('content-length') === '0' ? {} : await readJson(req).catch(() => ({}));
    const next = await runAction(ctx, key, Number(id), action, body?.input);
    return { ok: true, next: next ?? null };
  });
}
