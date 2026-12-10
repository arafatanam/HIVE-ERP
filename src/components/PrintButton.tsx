'use client';
import { useEffect } from 'react';

export default function PrintButton({ auto }: { auto?: boolean }) {
  useEffect(() => { if (auto) setTimeout(() => window.print(), 400); }, [auto]);
  return (
    <div className="no-print" style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginBottom: 16 }}>
      <button className="btn ghost sm" onClick={() => history.back()}>← Back</button>
      <button className="btn sm pri" onClick={() => window.print()}>Print / save as PDF</button>
    </div>
  );
}
