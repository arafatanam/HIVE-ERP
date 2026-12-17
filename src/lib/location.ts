// Check-in, check-out and on-duty location pings, matched against the office, stores and project sites.
import type { Q, Row } from '@/db';
import { company } from './core';
import { UserError } from '@/doctypes/types';
import { today } from './util';

export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000, rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export async function sites(q: Q) {
  const c = await company(q);
  const list: { kind: string; id: number; name: string; lat: number; lng: number; radius: number }[] = [];
  if (c.office_lat && c.office_lng) list.push({ kind: 'office', id: 0, name: 'Head office', lat: c.office_lat, lng: c.office_lng, radius: c.office_radius_m || 150 });
  for (const s of await q.query(`SELECT id, name, lat, lng, geofence_m FROM store WHERE lat IS NOT NULL AND lng IS NOT NULL`)) list.push({ kind: 'store', id: s.id, name: s.name, lat: Number(s.lat), lng: Number(s.lng), radius: s.geofence_m || 150 });
  for (const p of await q.query(`SELECT id, name, lat, lng, geofence_m FROM project WHERE lat IS NOT NULL AND lng IS NOT NULL AND status <> 'Completed'`)) list.push({ kind: 'project', id: p.id, name: p.name, lat: Number(p.lat), lng: Number(p.lng), radius: p.geofence_m || 150 });
  return list;
}

type Site = Awaited<ReturnType<typeof sites>>[number];
export function nearestOf(list: Site[], lat: number, lng: number) {
  let best: (Site & { distance: number }) | null = null;
  for (const s of list) { const d = metres({ lat, lng }, s); if (!best || d < best.distance) best = { ...s, distance: d }; }
  return best ? { ...best, inside: best.distance <= best.radius } : null;
}
export const nearest = async (q: Q, lat: number, lng: number) => nearestOf(await sites(q), lat, lng);

/** Where someone may check in: the sites of the running projects whose team they are on (or run); else the office and stores. */
export async function allowedSites(q: Q, userId: number) {
  const all = await sites(q);
  const mine = new Set((await q.query(`SELECT p.id FROM project p WHERE p.status IN ('Starting soon','Running','Hold','Ready to hand over')
    AND (p.incharge = $1 OR EXISTS (SELECT 1 FROM project_team t WHERE t.parent_id = p.id AND t.member = $1))`, [userId])).map(r => r.id));
  const proj = all.filter(s => s.kind === 'project' && mine.has(s.id));
  return proj.length ? proj : all.filter(s => s.kind !== 'project');
}

/** Dhaka wall-clock "HH:MM" of an instant. */
const dhakaTime = (iso: string) => new Date(Date.parse(iso) + 6 * 3600_000).toISOString().slice(11, 16);

export interface Fix { lat: number; lng: number; accuracy?: number | null; note?: string | null; at?: string | null }

export async function recordLocation(q: Q, userId: number, kind: 'in' | 'out' | 'ping', f: Fix) {
  if (!Number.isFinite(f.lat) || !Number.isFinite(f.lng) || Math.abs(f.lat) > 90 || Math.abs(f.lng) > 180) throw new UserError('The location is not valid.');
  const u = await q.one(`SELECT u.employee_id, e.track_location, e.consent_on FROM users u LEFT JOIN employee e ON e.id = u.employee_id WHERE u.id = $1`, [userId]);
  if (!u?.employee_id) throw new UserError('Your sign-in is not linked to an employee record. Ask HR to link it.');
  if (kind === 'ping' && !(u.track_location && u.consent_on)) throw new UserError('Location tracking is off for you.');
  if (kind === 'ping' && !(await q.one(`SELECT 1 FROM attendance WHERE employee = $1 AND date = $2 AND check_in IS NOT NULL AND check_out IS NULL`, [u.employee_id, today()])))
    throw new UserError('Not on duty: locations are only shared between check-in and check-out.');
  // Check-in and check-out only count inside one of the person's sites (pings are recorded wherever they are).
  const site = kind === 'ping' ? await nearest(q, f.lat, f.lng) : nearestOf(await allowedSites(q, userId), f.lat, f.lng);
  if (kind !== 'ping' && site && !site.inside) throw new UserError(`You are ${Math.round(site.distance)} m from ${site.name}. Check ${kind} within ${site.radius} m of the site.`);
  // The phone app queues points while offline and sends their real time (up to a day old).
  const stamp = kind === 'ping' && f.at && Date.parse(f.at) > Date.now() - 86400_000 && Date.parse(f.at) <= Date.now() + 60_000 ? new Date(f.at).toISOString() : null;
  const now = stamp ?? new Date().toISOString(), day = today();
  await q.query(`INSERT INTO location_pings (user_id, employee_id, at, kind, lat, lng, accuracy, site_id, site_kind, inside, note) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [userId, u.employee_id, now, kind, f.lat, f.lng, f.accuracy ?? null, site?.id ?? null, site?.kind ?? null, site?.inside ?? null, f.note ?? null]);
  if (kind === 'ping') return { site };
  const where = site ? `${site.name}${site.inside ? '' : ` (${Math.round(site.distance)} m away)`}` : 'Unknown place';
  if (kind === 'in') {
    const c = await company(q);
    const [h, m] = c.work_start.split(':').map(Number), t = dhakaTime(now), [th, tm] = t.split(':').map(Number);
    const late = th * 60 + tm > h * 60 + m + (c.grace_minutes || 0);
    await q.query(
      `INSERT INTO attendance (status, employee, date, check_in, source, site) VALUES ($1,$2,$3,$4,'App',$5)
       ON CONFLICT (employee, date) DO UPDATE SET check_in = COALESCE(attendance.check_in, EXCLUDED.check_in), site = COALESCE(attendance.site, EXCLUDED.site),
         status = CASE WHEN attendance.status IN ('Leave','Holiday') THEN attendance.status WHEN attendance.check_in IS NULL THEN EXCLUDED.status ELSE attendance.status END, updated_at = now()`,
      [late ? 'Late' : 'Present', u.employee_id, day, now, where]);
  } else {
    const a = await q.one(`SELECT id, check_in FROM attendance WHERE employee = $1 AND date = $2`, [u.employee_id, day]);
    if (!a?.check_in) throw new UserError('Check in first.');
    const hours = ((Date.parse(now) - Date.parse(a.check_in)) / 3600_000).toFixed(2);
    await q.query(`UPDATE attendance SET check_out = $1, hours = $2, updated_at = now() WHERE id = $3`, [now, hours, a.id]);
  }
  return { site };
}

export async function myDay(q: Q, userId: number): Promise<Row | null> {
  const u = await q.one(`SELECT employee_id FROM users WHERE id = $1`, [userId]);
  if (!u?.employee_id) return null;
  return q.one(`SELECT * FROM attendance WHERE employee = $1 AND date = $2`, [u.employee_id, today()]);
}
