import type { Company } from '@/lib/core';

export default function Letterhead({ c }: { c: Company }) {
  return (
    <div className="letterhead">
      <img src="/hive-logo.svg" alt={c.company} />
      <div className="contact">{c.address}<br />{c.phone} · {c.email}</div>
    </div>
  );
}

export { default as PrintButton } from './PrintButton';
