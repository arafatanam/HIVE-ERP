import { memoryDb, type DB } from '@/db';
import { syncSchema } from '@/db/schema';
import { seedBase } from '@/db/seed';
import { DOCTYPES } from '@/doctypes';
import { hashPassword } from '@/lib/auth-hash';
import type { Ctx } from '@/doctypes/types';

export async function freshDb(): Promise<DB> {
  const q = await memoryDb();
  await syncSchema(q, DOCTYPES);
  await seedBase(q, { username: 'admin', full_name: 'Admin', password_hash: hashPassword('x') });
  return q;
}

/** A user with the given roles, as an action context. */
export async function as(q: DB, name: string, roles: string[]): Promise<Ctx & { viewer: any }> {
  const r = await q.one(`INSERT INTO users (username, full_name, password_hash, roles) VALUES ($1,$1,'x',$2)
    ON CONFLICT (username) DO UPDATE SET roles = EXCLUDED.roles RETURNING id`, [name, roles]);
  const user = { id: r!.id as number, full_name: name, roles };
  return { q, user, viewer: { ...user, own_projects_only: false } };
}
