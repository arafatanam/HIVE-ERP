// For a phone app: POST /api/mobile/in | out | ping with { lat, lng, accuracy?, note? }.
import { recordLocation } from '@/lib/location';
import { apiAct, readJson, HttpError, json } from '@/lib/api';

export async function POST(req: Request, { params }: { params: Promise<{ kind: string }> }) {
  const kind = (await params).kind;
  if (!['in', 'out', 'ping'].includes(kind)) return json({ error: 'Use in, out or ping.' }, 404);
  return apiAct(req, async ({ q, user }) => {
    const b = await readJson(req);
    const lat = Number(b?.lat), lng = Number(b?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new HttpError(400, 'Send lat and lng.');
    const { site } = await recordLocation(q, user.id, kind as 'in' | 'out' | 'ping', { lat, lng, accuracy: b.accuracy == null ? null : Number(b.accuracy), note: b.note ? String(b.note).slice(0, 300) : null, at: b.at ? String(b.at) : null });
    return { ok: true, site: site ? { name: site.name, inside: site.inside, distance_m: Math.round(site.distance) } : null };
  });
}
