'use server';
// Settings: company, default accounts, users, roles, approval chains, API keys, imports.
import { revalidatePath } from 'next/cache';
import { randomBytes } from 'node:crypto';
import type { Row } from '@/db';
import { act, type Result } from '@/lib/server';
import { UserError } from '@/doctypes/types';
import { audit, setSetting, getSetting, COMPANY_DEFAULTS } from '@/lib/core';
import { hashPassword, sha256, ACTIONS, MODULES } from '@/lib/auth';
import { ACCOUNT_ROLES } from '@/lib/ledger';
import { hasDoctype } from '@/doctypes';
import { importQuant, type QuantData } from '@/lib/quant-import';
import { importCsv } from '@/lib/csv-import';
import type { Step } from '@/lib/approvals';

const S = ['settings', 'edit'] as const;
const done = (p: string) => revalidatePath(p);

export async function saveCompany(values: Row): Promise<Result<void>> {
  const r = await act(async ({ q, user }) => {
    const c = { ...(await getSetting(q, 'company', COMPANY_DEFAULTS)) } as Row;
    for (const [k, def] of Object.entries(COMPANY_DEFAULTS)) {
      if (!(k in values)) continue;
      const v = values[k];
      if (Array.isArray(def)) c[k] = String(v).split(',').map(x => x.trim()).filter(Boolean).map(Number).filter(n => n >= 0 && n <= 6);
      else if (typeof def === 'number') { const n = Number(v); if (!Number.isFinite(n)) throw new UserError(`${k.replace(/_/g, ' ')} must be a number.`); c[k] = n; }
      else if (typeof def === 'boolean') c[k] = v === true || v === 'true' || v === 'on';
      else c[k] = String(v ?? '').trim();
    }
    if (!/^\d\d:\d\d$/.test(c.work_start)) throw new UserError('Work start time is HH:MM, for example 09:30.');
    if (c.fiscal_year_start_month < 1 || c.fiscal_year_start_month > 12) throw new UserError('The financial year starts in month 1 to 12.');
    await setSetting(q, 'company', c);
    await audit(q, user.id, 'settings', null, 'update', 'Company settings');
  }, [...S]);
  done('/settings');
  return r;
}

export async function saveAccountRoles(map: Record<string, number | null>): Promise<Result<void>> {
  const r = await act(async ({ q, user }) => {
    const clean: Record<string, number> = {};
    for (const k of Object.keys(ACCOUNT_ROLES)) if (map[k]) clean[k] = Number(map[k]);
    const bad = await q.query(`SELECT id FROM account WHERE id = ANY($1) AND is_group`, [Object.values(clean)]);
    if (bad.length) throw new UserError('Pick posting accounts, not groups.');
    await setSetting(q, 'accounts', clean);
    await audit(q, user.id, 'settings', null, 'update', 'Default accounts');
  }, [...S]);
  done('/settings');
  return r;
}

export async function saveUser(id: number | null, v: { username: string; full_name: string; email: string; roles: string[]; employee_id: number | null; own_projects_only: boolean; active: boolean; password?: string }): Promise<Result<number>> {
  const r = await act(async ({ q, user }) => {
    const username = v.username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{2,40}$/.test(username)) throw new UserError('Username: 2–40 letters, digits, dots, dashes or underscores.');
    if (!v.full_name.trim()) throw new UserError('Full name is required.');
    const roles = (await q.query(`SELECT name FROM roles WHERE name = ANY($1)`, [v.roles])).map(x => x.name);
    if (v.password && v.password.length < 8) throw new UserError('Passwords need at least 8 characters.');
    if (!id && !v.password) throw new UserError('Set a first password for the new user.');
    if (id === user.id && (!v.active || !roles.includes('Administrator')) && user.roles.includes('Administrator')) throw new UserError('You cannot remove your own administrator access.');
    let uid = id;
    if (id) {
      await q.query(`UPDATE users SET username=$1, full_name=$2, email=$3, roles=$4, employee_id=$5, own_projects_only=$6, active=$7 WHERE id=$8`,
        [username, v.full_name.trim(), v.email || null, roles, v.employee_id, v.own_projects_only, v.active, id]);
      if (v.password) { await q.query(`UPDATE users SET password_hash = $1 WHERE id = $2`, [hashPassword(v.password), id]); await q.query(`DELETE FROM sessions WHERE user_id = $1`, [id]); }
      if (!v.active) await q.query(`DELETE FROM sessions WHERE user_id = $1`, [id]);
    } else {
      uid = (await q.one(`INSERT INTO users (username, full_name, email, roles, employee_id, own_projects_only, active, password_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [username, v.full_name.trim(), v.email || null, roles, v.employee_id, v.own_projects_only, v.active, hashPassword(v.password!)]))!.id;
    }
    if (v.employee_id) await q.query(`UPDATE employee SET "user" = $1 WHERE id = $2`, [uid, v.employee_id]);
    await audit(q, user.id, 'users', uid, id ? 'update' : 'create', `${username}: ${roles.join(', ')}`);
    return uid!;
  }, [...S]);
  done('/settings/users');
  return r;
}

export async function saveRole(name: string, perms: Record<string, string[]>, description: string, isNew: boolean): Promise<Result<void>> {
  const r = await act(async ({ q, user }) => {
    const n = name.trim();
    if (!n) throw new UserError('Name the role.');
    const clean: Record<string, string[]> = {};
    for (const m of MODULES) clean[m.key] = (perms[m.key] ?? []).filter(a => (ACTIONS as string[]).includes(a));
    if (isNew) {
      if (await q.one(`SELECT 1 FROM roles WHERE name = $1`, [n])) throw new UserError('A role with that name exists.');
      await q.query(`INSERT INTO roles (name, description, perms) VALUES ($1,$2,$3)`, [n, description, JSON.stringify(clean)]);
    } else {
      if (n === 'Administrator') throw new UserError('The Administrator role always has every permission.');
      await q.query(`UPDATE roles SET perms = $1, description = $2 WHERE name = $3`, [JSON.stringify(clean), description, n]);
    }
    await audit(q, user.id, 'roles', null, isNew ? 'create' : 'update', n, clean);
  }, [...S]);
  done('/settings/roles');
  return r;
}

export async function saveChain(doctype: string, steps: Step[], active: boolean): Promise<Result<void>> {
  const r = await act(async ({ q, user }) => {
    if (!user.roles.some(x => x === 'Management' || x === 'Administrator')) throw new UserError('Only management sets approval chains.');
    if (!hasDoctype(doctype)) throw new UserError('Unknown document type.');
    const clean = steps.map((s, i) => {
      if (!s.label?.trim()) throw new UserError(`Step ${i + 1} needs a name.`);
      if (!s.role && !s.user_id) throw new UserError(`Step ${i + 1}: pick a role or a person.`);
      return { label: s.label.trim(), role: s.user_id ? null : s.role, user_id: s.user_id ? Number(s.user_id) : null, can_edit: !!s.can_edit, min_amount: s.min_amount ? Number(s.min_amount) : null };
    });
    await q.query(`INSERT INTO approval_chains (doctype, steps, active) VALUES ($1,$2,$3) ON CONFLICT (doctype) DO UPDATE SET steps = EXCLUDED.steps, active = EXCLUDED.active`, [doctype, JSON.stringify(clean), active]);
    await audit(q, user.id, 'approval_chains', null, 'update', doctype, clean);
  });
  done('/settings/approvals');
  return r;
}

/** A new API key, shown once. Only its hash is stored. */
export async function createApiKey(name: string, userId: number): Promise<Result<string>> {
  const r = await act(async ({ q, user }) => {
    if (!name.trim()) throw new UserError('Name the key, for example “Accounting sync”.');
    const prefix = randomBytes(4).toString('hex'), key = `hive_${prefix}_${randomBytes(24).toString('base64url')}`;
    await q.query(`INSERT INTO api_keys (name, key_hash, prefix, user_id) VALUES ($1,$2,$3,$4)`, [name.trim(), sha256(key), prefix, userId]);
    await audit(q, user.id, 'api_keys', null, 'create', name);
    return key;
  }, [...S]);
  done('/settings/api');
  return r;
}
export async function revokeApiKey(id: number): Promise<Result<void>> {
  const r = await act(async ({ q, user }) => { await q.query(`UPDATE api_keys SET revoked = true WHERE id = $1`, [id]); await audit(q, user.id, 'api_keys', id, 'revoke'); }, [...S]);
  done('/settings/api');
  return r;
}

export async function importQuantFile(text: string): Promise<Result<Row>> {
  return act(async ({ q, user }) => {
    let data: QuantData;
    try { data = JSON.parse(text); } catch { throw new UserError('That is not a HIVE Quant backup file (JSON).'); }
    if (!data || typeof data !== 'object' || !Array.isArray(data.materials ?? [])) throw new UserError('That is not a HIVE Quant backup file.');
    const rep = await importQuant(q, data, user.id);
    await audit(q, user.id, 'import', null, 'import', `HIVE Quant: ${rep.items} items, ${rep.analyses} analyses, ${rep.boqs} BOQs`);
    return rep;
  }, [...S]);
}

export async function importCsvFile(doctype: string, text: string): Promise<Result<Row>> {
  return act(async ctx => {
    const rep = await importCsv(ctx, doctype, text);
    await audit(ctx.q, ctx.user.id, 'import', null, 'import', `${doctype}: ${rep.created} created`);
    return rep;
  }, [...S]);
}
