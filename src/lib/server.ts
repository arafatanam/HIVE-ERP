import 'server-only';
// Glue for server actions and pages: the signed-in user as a document context, and errors as plain results.
import { db, type Q } from '@/db';
import { UserError, type Ctx, type ModuleKey } from '@/doctypes/types';
import { requireUser, can, type Action, type SessionUser } from './auth';
import type { Viewer } from './docs';

export type Result<T = unknown> = { ok: true; data: T } | { ok: false; error: string };

export const ctxUser = (u: SessionUser): Ctx['user'] => ({ id: u.id, full_name: u.full_name, roles: u.roles, admin: u.admin });
export const viewerOf = (u: SessionUser): Viewer => ({ ...ctxUser(u), own_projects_only: u.own_projects_only });

/** Run work in one transaction as the signed-in user. Mistakes the user can fix come back as { error }. */
export async function act<T>(fn: (ctx: Ctx & { viewer: Viewer; me: SessionUser }) => Promise<T>, perm?: [ModuleKey, Action]): Promise<Result<T>> {
  try {
    const me = await requireUser();
    if (perm && !can(me, perm[0], perm[1])) return { ok: false, error: `You don't have permission to do that.` };
    const d = await db();
    const data = await d.tx(q => fn({ q, user: ctxUser(me), viewer: viewerOf(me), me }));
    return { ok: true, data };
  } catch (e: any) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    if (e?.digest?.startsWith?.('NEXT_REDIRECT')) throw e;
    const m = String(e?.message ?? e);
    if (/duplicate key|unique/i.test(m)) return { ok: false, error: 'That code or name is already used.' };
    if (/foreign key/i.test(m)) return { ok: false, error: 'This is used by other documents.' };
    console.error(e);
    return { ok: false, error: 'Something went wrong. Nothing was saved.' };
  }
}

/** For pages: the database and the user, or redirect to sign in. */
export async function page(module?: ModuleKey) {
  const me = await requireUser();
  if (module && !can(me, module, 'view')) throw new UserError(`You don't have access to this page.`);
  return { q: (await db()) as Q, me, user: ctxUser(me), viewer: viewerOf(me) };
}
