// Money, dates and formatting shared by server and browser code.
import Decimal from 'decimal.js';

export { Decimal };
export const D = (v: unknown) => new Decimal(v === null || v === undefined || v === '' ? 0 : (v as any));
/** Round half up to 2 places and return a plain number (for display and BOQ maths, like HIVE Quant's round2). */
export const round2 = (n: unknown) => D(n).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toNumber();
export const num = (v: unknown) => (v === null || v === undefined || v === '' ? 0 : Number(v) || 0);
/** Exact 2-place string for storing money. */
export const m2 = (v: unknown) => D(v).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);

const pad = (n: number) => String(n).padStart(2, '0');
// Business dates follow Dhaka time (UTC+6, no daylight saving).
export const today = () => {
  const d = new Date(Date.now() + 6 * 3600_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
export const addDays = (iso: string, n: number) => {
  const d = new Date(iso.slice(0, 10) + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b.slice(0, 10) + 'T00:00:00Z') - Date.parse(a.slice(0, 10) + 'T00:00:00Z')) / 86400_000);

export const fmtDate = (s?: string | null) => {
  if (!s) return '';
  const [y, m, d] = s.slice(0, 10).split('-');
  return `${d}-${m}-${y}`; // dd-mm-yyyy everywhere
};
export const fmtTime = (s?: string | null) => {
  if (!s) return '';
  const d = new Date(Date.parse(s) + 6 * 3600_000);
  return `${fmtDate(d.toISOString())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
export const money = (n: unknown) => num(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const qty = (n: unknown) => num(n).toLocaleString('en-IN', { maximumFractionDigits: 3 });
export const tk = (n: unknown) => '৳ ' + Math.round(num(n)).toLocaleString('en-IN');
export const pct = (n: unknown) => `${round2(n)}%`;

/* Amount in words, Bangladesh style (crore, lakh). */
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const two = (n: number) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : ''));
const three = (n: number) => { const h = Math.floor(n / 100), r = n % 100; return (h ? ONES[h] + ' Hundred' + (r ? ' ' : '') : '') + (r ? two(r) : ''); };
function intWords(n: number): string {
  if (!n) return 'Zero';
  const out: string[] = [];
  const cr = Math.floor(n / 1e7); n %= 1e7;
  const lk = Math.floor(n / 1e5); n %= 1e5;
  const th = Math.floor(n / 1000); n %= 1000;
  if (cr) out.push(intWords(cr) + ' Crore');
  if (lk) out.push(two(lk) + ' Lakh');
  if (th) out.push(two(th) + ' Thousand');
  if (n) out.push(three(n));
  return out.join(' ');
}
export function takaWords(x: unknown) {
  const v = round2(x), t = Math.floor(v), p = Math.round((v - t) * 100);
  return `Taka ${intWords(t)}${p ? ` and ${two(p)} Paisa` : ''} Only`;
}

export const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export const titleCase = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
/** '2026-12' → 'Dec', or 'December 2026' when long. */
export const monthName = (m: string, long = false) => new Date(`${m}-01T00:00:00Z`).toLocaleString('en-GB', { month: long ? 'long' : 'short', year: long ? 'numeric' : undefined, timeZone: 'UTC' });
/** The n months ending at 'YYYY-MM', oldest first. */
export function monthsBack(end: string, n: number) {
  const [y, m] = end.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1)).toISOString().slice(0, 7));
}
/** Chart colours, validated categorical order: blue, orange, aqua. */
export const SERIES = ['#257de0', '#f47230', '#00b894'];
/** ৳ in thousand / lakh / crore, for axis ticks and tight labels. */
export function short(v: number) {
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e7) return `${s}৳${+(a / 1e7).toFixed(a >= 1e8 ? 0 : 1)}Cr`;
  if (a >= 1e5) return `${s}৳${+(a / 1e5).toFixed(a >= 1e6 ? 0 : 1)}L`;
  if (a >= 1e3) return `${s}৳${+(a / 1e3).toFixed(0)}K`;
  return `${s}৳${Math.round(a)}`;
}
/** Lower-case a label for use mid-sentence, keeping acronyms (BOQ, PO, LC) as they are. */
export const lowerLabel = (s: string) => s.split(' ').map(w => (w.length > 1 && w === w.toUpperCase() ? w : w.toLowerCase())).join(' ');
