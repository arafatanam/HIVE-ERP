// Small presentational helpers shared by server pages.
import { fmtDate, fmtTime, money, qty } from '@/lib/util';
import type { FieldDef } from '@/doctypes/types';

export const slug = (s: string) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
export const Status = ({ s }: { s: string }) => <span className={`st ${slug(s)}`}>{s}</span>;

/** A stored value as text, for lists and read-only views. */
export function show(f: Pick<FieldDef, 'type'>, v: unknown, label?: string): string {
  if (v === null || v === undefined || v === '') return '';
  switch (f.type) {
    case 'currency': return money(v);
    case 'float': case 'int': return qty(v);
    case 'percent': return `${qty(v)}%`;
    case 'date': return fmtDate(String(v));
    case 'datetime': return fmtTime(String(v));
    case 'check': return v ? 'Yes' : 'No';
    case 'link': return label ?? `#${v}`;
    case 'json': return '';
    default: return String(v);
  }
}
export const isNum = (f: Pick<FieldDef, 'type'>) => ['currency', 'float', 'int', 'percent'].includes(f.type);

export function PageHead({ title, crumbs, children }: { title: React.ReactNode; crumbs?: { href: string; label: string }[]; children?: React.ReactNode }) {
  return (
    <div className="page-head" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'end', justifyContent: 'space-between', marginBottom: 18 }}>
      <div>
        {crumbs && <div className="crumbs">{crumbs.map((c, i) => <span key={i}>{i > 0 && ' / '}<a href={c.href}>{c.label}</a></span>)}</div>}
        <h1>{title}</h1>
      </div>
      {children && <div className="row" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{children}</div>}
    </div>
  );
}

export const Kpi = ({ label, value, sub, href }: { label: string; value: React.ReactNode; sub?: React.ReactNode; href?: string }) => {
  const body = <><div className="mute" style={{ fontSize: 13 }}>{label}</div><div style={{ fontSize: 24, fontWeight: 600, marginTop: 4 }}>{value}</div>{sub && <div className="mute" style={{ fontSize: 12.5, marginTop: 2 }}>{sub}</div>}</>;
  return href ? <a className="card" href={href}>{body}</a> : <div className="card">{body}</div>;
};
