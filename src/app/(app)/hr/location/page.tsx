import Link from 'next/link';
import DateInput from '@/components/DateInput';
import { page } from '@/lib/server';
import { PageHead } from '@/components/ui';
import { fmtTime, today } from '@/lib/util';
import AutoRefresh from '@/components/AutoRefresh';

export const metadata = { title: 'Locations' };
const osm = (lat: number, lng: number) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;

export default async function Locations({ searchParams }: { searchParams: Promise<{ user?: string; date?: string }> }) {
  const { q } = await page('hr');
  const sp = await searchParams;
  const date = sp.date ?? today();
  // The day in Dhaka runs from 18:00 UTC the evening before.
  const from = new Date(Date.parse(`${date}T00:00:00Z`) - 6 * 3600_000).toISOString(), to = new Date(Date.parse(from) + 86400_000).toISOString();
  const latest = await q.query(
    `SELECT DISTINCT ON (p.user_id) p.*, u.full_name, e.no AS code FROM location_pings p JOIN users u ON u.id = p.user_id LEFT JOIN employee e ON e.id = p.employee_id
     WHERE p.at >= $1 AND p.at < $2 ORDER BY p.user_id, p.at DESC`, [from, to]);
  const names = new Map<string, string>();
  for (const s of await q.query(`SELECT 'project' AS k, id, name FROM project UNION ALL SELECT 'store', id, name FROM store`)) names.set(`${s.k}:${s.id}`, s.name);
  const where = (p: Record<string, any>) => (p.site_kind === 'office' ? 'Head office' : names.get(`${p.site_kind}:${p.site_id}`) ?? '—');
  const route = sp.user ? await q.query(`SELECT * FROM location_pings WHERE user_id = $1 AND at >= $2 AND at < $3 ORDER BY at`, [Number(sp.user), from, to]) : [];
  const live = date === today();
  const focus = route.at(-1) ?? latest[0];
  const bbox = (p: Record<string, any>) => { const d = 0.006, lat = Number(p.lat), lng = Number(p.lng); return `${lng - d},${lat - d},${lng + d},${lat + d}`; };
  return (
    <div className="page">
      <PageHead title="Where people are" />
      <p className="note" style={{ marginBottom: 14 }}>Where each person checked in and out, matched to the nearest site. Nothing is recorded between check-in and check-out.</p>
      {live && <AutoRefresh seconds={60} />}
      {focus && (
        <div className="sheet">
          <header><h3>{route.length ? `${latest.find(l => l.user_id === Number(sp.user))?.full_name ?? 'Check-ins'}: last point` : `Latest: ${focus.full_name}`}</h3><span className="help">{fmtTime(focus.at)}{live ? ' · refreshes every minute' : ''}</span></header>
          <iframe title="Map" src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox(focus)}&layer=mapnik&marker=${focus.lat},${focus.lng}`} style={{ width: '100%', height: 320, border: 0 }} loading="lazy" />
        </div>
      )}
      <form className="filters"><label>Day<DateInput name="date" defaultValue={date} /></label>{sp.user && <input type="hidden" name="user" value={sp.user} />}<button className="btn sm" style={{ alignSelf: 'end' }}>Show</button></form>
      <div className="sheet">
        <table>
          <thead><tr><th>Person</th><th>Last seen</th><th>What</th><th>Nearest site</th><th>Inside?</th><th>Map</th><th /></tr></thead>
          <tbody>
            {latest.map(p => (
              <tr key={p.user_id}>
                <td>{p.full_name} <span className="mute small">{p.code}</span></td><td>{fmtTime(p.at)}</td><td>{p.kind === 'in' ? 'Checked in' : 'Checked out'}</td>
                <td>{where(p)}</td><td className={p.inside === false ? 'err' : ''}>{p.inside == null ? '' : p.inside ? 'Yes' : 'No'}</td>
                <td><a href={osm(p.lat, p.lng)} target="_blank" rel="noreferrer">Open map</a></td>
                <td><Link href={`?user=${p.user_id}&date=${date}`}>Day’s check-ins</Link></td>
              </tr>
            ))}
            {!latest.length && <tr><td colSpan={7} className="empty">Nobody checked in on this day.</td></tr>}
          </tbody>
        </table>
      </div>
      {sp.user && (
        <div className="sheet">
          <header><h3>Check-ins</h3><Link className="btn ghost sm" href={`?date=${date}`}>Close</Link></header>
          <table>
            <thead><tr><th>Time</th><th>What</th><th>Nearest site</th><th>Inside?</th><th className="n">Accuracy</th><th>Map</th></tr></thead>
            <tbody>{route.map(p => <tr key={p.id}><td>{fmtTime(p.at)}</td><td>{p.kind}</td><td>{where(p)}</td><td>{p.inside == null ? '' : p.inside ? 'Yes' : 'No'}</td><td className="n">{p.accuracy ? `${Math.round(p.accuracy)} m` : ''}</td><td><a href={osm(p.lat, p.lng)} target="_blank" rel="noreferrer">Open</a></td></tr>)}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
