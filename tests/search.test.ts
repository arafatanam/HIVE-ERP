import { describe, it, expect, beforeAll } from 'vitest';
import { freshDb, as } from './helpers';
import type { DB } from '@/db';
import { ROLES } from '@/db/seed';
import { getDoctype } from '@/doctypes';
import { createDoc, listDocs, linkOptions } from '@/lib/docs';
import { matches } from '@/components/Pick';

let q: DB, ctx: Awaited<ReturnType<typeof as>>;
beforeAll(async () => {
  q = await freshDb();
  ctx = await as(q, 'searcher', ROLES.map(r => r.name));
}, 60_000);

describe('search finds a word anywhere in the description', () => {
  it('pickers match every typed word, at the start, in the middle or at the end', () => {
    const o = { id: 1, label: 'CG-001 · Gypsum board', hint: 'Ceiling board, 12 mm, moisture resistant, from Lafarge' };
    expect(matches(o, ['gypsum'])).toBe(true);
    expect(matches(o, ['moisture'])).toBe(true);            // middle of the description
    expect(matches(o, ['lafarge', '12'])).toBe(true);       // end, and in any order
    expect(matches(o, ['moisture', 'plywood'])).toBe(false);
  });

  it('list search and picker options include the description', async () => {
    const cat = await createDoc(ctx, 'material_category', { name: 'Search cat', prefix: 'SRC' });
    const unit = await createDoc(ctx, 'unit', { sym: 'sheet', name: 'Sheet', type: 'Package' });
    await createDoc(ctx, 'item', { name: 'Board', category: cat, unit, description: 'Ceiling board, 12 mm, moisture resistant' });
    const found = await listDocs(q, getDoctype('item'), ctx.viewer, { search: 'moisture' });
    expect(found.rows.map((r: any) => r.name)).toContain('Board');
    const opts = Object.values(await linkOptions(q, getDoctype('purchase_requisition'))).flat() as any[];
    expect(opts.some(o => String(o.hint ?? '').includes('moisture'))).toBe(true);
  });
});
