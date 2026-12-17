import 'server-only';
// API authentication: "Authorization: Bearer hive_…" keys act as the user who owns them; a browser session works too.
import { db, type Row } from '@/db';
import { sha256, loadUser, currentUser, type SessionUser } from './auth';
import { ready } from './boot';
import { UserError } from '@/doctypes/types';
import { ctxUser, viewerOf } from './server';

export async function apiUser(req: Request): Promise<SessionUser | null> {
  await ready();
  const h = req.headers.get('authorization') ?? '';
  const m = /^Bearer\s+(hive_[A-Za-z0-9_-]{20,})$/.exec(h.trim());
  if (m) {
    const q = await db();
    const k = await q.one(`UPDATE api_keys SET last_used_at = now() WHERE key_hash = $1 AND NOT revoked RETURNING user_id`, [sha256(m[1])]);
    return k?.user_id ? loadUser(k.user_id) : null;
  }
  // The phone app signs in at /api/mobile/login and sends its session token.
  const s = /^Bearer\s+(hs_[A-Za-z0-9_-]{20,})$/.exec(h.trim());
  if (s) {
    const r = await (await db()).one(`SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()`, [sha256(s[1].slice(3))]);
    return r?.user_id ? loadUser(r.user_id) : null;
  }
  return currentUser();
}

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

/** Run an API handler in a transaction; user mistakes become 400s, other errors 500s without details. */
export async function apiAct<T>(req: Request, fn: (ctx: { q: import('@/db').Q; user: ReturnType<typeof ctxUser>; viewer: ReturnType<typeof viewerOf>; me: SessionUser }) => Promise<T>) {
  const me = await apiUser(req);
  if (!me) return json({ error: 'Send a valid API key: Authorization: Bearer hive_…' }, 401);
  try {
    const data = await (await db()).tx(q => fn({ q, user: ctxUser(me), viewer: viewerOf(me), me }));
    return json(data as Row);
  } catch (e: any) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    if (e?.status) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Server error' }, 500);
  }
}

export class HttpError extends Error { constructor(public status: number, msg: string) { super(msg); } }

export async function readJson(req: Request) {
  if (Number(req.headers.get('content-length') ?? 0) > 2_000_000) throw new HttpError(413, 'Body too large');
  try { return await req.json(); } catch { throw new HttpError(400, 'Send a JSON body.'); }
}
