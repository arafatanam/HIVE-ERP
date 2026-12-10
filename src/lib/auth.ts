import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { randomBytes } from 'node:crypto';
import { hashPassword, verifyPassword, sha256 } from './auth-hash';
import { db } from '@/db';
import { ready } from '@/lib/boot';
import type { ModuleKey } from '@/doctypes/types';

export type Action = 'view' | 'create' | 'edit' | 'delete' | 'print';
export const ACTIONS: Action[] = ['view', 'create', 'edit', 'delete', 'print'];
export const MODULES: { key: ModuleKey; label: string }[] = [
  { key: 'sales', label: 'Sales' },
  { key: 'boq', label: 'BOQ' },
  { key: 'bill', label: 'Bill (costing)' },
  { key: 'projects', label: 'Projects & tasks' },
  { key: 'purchase', label: 'Purchase' },
  { key: 'inventory', label: 'Inventory' },
  { key: 'accounts', label: 'Accounts' },
  { key: 'hr', label: 'Payroll & HR' },
  { key: 'settings', label: 'Settings' },
];

export interface SessionUser {
  id: number;
  username: string;
  full_name: string;
  email: string | null;
  roles: string[];
  employee_id: number | null;
  own_projects_only: boolean;
  perms: Partial<Record<ModuleKey, Action[]>>;
  admin: boolean;
}

export { hashPassword, verifyPassword, sha256 };

const COOKIE = 'hive_session';
const DAYS = 14;

export async function startSession(userId: number) {
  const token = randomBytes(32).toString('base64url');
  const q = await db();
  await q.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '${DAYS} days')`, [sha256(token), userId]);
  await q.query(`DELETE FROM sessions WHERE expires_at < now()`);
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: DAYS * 86400 });
}
export async function endSession() {
  const c = await cookies(), t = c.get(COOKIE)?.value;
  if (t) await (await db()).query(`DELETE FROM sessions WHERE token_hash = $1`, [sha256(t)]);
  c.delete(COOKIE);
}

export async function loadUser(id: number): Promise<SessionUser | null> {
  const q = await db();
  const u = await q.one(`SELECT id, username, full_name, email, roles, employee_id, own_projects_only FROM users WHERE id = $1 AND active`, [id]);
  if (!u) return null;
  const roles = await q.query(`SELECT name, perms FROM roles WHERE name = ANY($1)`, [u.roles]);
  const perms: SessionUser['perms'] = {};
  for (const r of roles) for (const [m, acts] of Object.entries(r.perms as Record<string, Action[]>)) {
    perms[m as ModuleKey] = [...new Set([...(perms[m as ModuleKey] ?? []), ...acts])];
  }
  return { ...(u as any), perms, admin: u.roles.includes('Administrator') };
}

export const currentUser = cache(async (): Promise<SessionUser | null> => {
  // Cookies first: that marks the page dynamic, so `next build` never opens the database while prerendering.
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  await ready();
  const s = await (await db()).one(`SELECT user_id FROM sessions WHERE token_hash = $1 AND expires_at > now()`, [sha256(t)]);
  return s ? loadUser(s.user_id) : null;
});

export async function requireUser() {
  const u = await currentUser();
  if (!u) redirect('/login');
  return u;
}

export const can = (u: SessionUser, m: ModuleKey, a: Action = 'view') => u.admin || !!u.perms[m]?.includes(a);

export async function requireCan(m: ModuleKey, a: Action = 'view') {
  const u = await requireUser();
  if (!can(u, m, a)) throw new Error(`You don't have permission to ${a} in ${MODULES.find(x => x.key === m)?.label ?? m}.`);
  return u;
}
