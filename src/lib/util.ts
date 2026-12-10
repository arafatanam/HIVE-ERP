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

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDate = (s?: string | null) => {
  if (!s) return '';
  const [y, m, d] = s.slice(0, 10).split('-');
  return `${+d} ${MON[+m - 1]} ${y}`;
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
