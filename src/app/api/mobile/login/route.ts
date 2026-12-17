// The phone app signs in with the person's ERP username and password and gets a 90-day token
// (stored like a browser session, hashed). Send it as "Authorization: Bearer hs_…".
import { randomBytes } from 'node:crypto';
import { db } from '@/db';
import { ready } from '@/lib/boot';
import { sha256, verifyPassword } from '@/lib/auth';
import { json, readJson } from '@/lib/api';

export async function POST(req: Request) {
  await ready();
  const b = await readJson(req).catch(() => null);
  const username = String(b?.username ?? '').trim().toLowerCase(), password = String(b?.password ?? '');
  const q = await db();
  const u = await q.one(`SELECT id, password_hash FROM users WHERE lower(username) = $1 AND active`, [username]);
  if (!u || !verifyPassword(password, u.password_hash)) return json({ error: 'Wrong username or password.' }, 401);
  const token = randomBytes(32).toString('base64url');
  await q.query(`INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + interval '90 days')`, [sha256(token), u.id]);
  return json({ token: `hs_${token}` });
}
