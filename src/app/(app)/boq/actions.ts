'use server';
// BOQ editor actions: save the whole bill, lock (freeze rates), unlock, and reprice.
import { revalidatePath } from 'next/cache';
import type { Row } from '@/db';
import { act, type Result } from '@/lib/server';
import { UserError } from '@/doctypes/types';
import { audit } from '@/lib/core';
import { freezeBoq, storeBoqTotal, analysisSnap } from '@/lib/boq-server';
import { assertCanSee } from '@/lib/docs';
import { getDoctype } from '@/doctypes';
import { today } from '@/lib/util';

export interface BoqSave {
  header: { name: string; client_name: string | null; site: string | null; date: string; vat_pct: string | number | null; show_empty: boolean };
  sections: { id: number; package: number; remarks: string | null }[];            // id < 0 = new
  lines: { id?: number; section_id: number; analysis: number | null; code: string | null; description: string | null; unit: number | null; qty: any; rate: any; ait_pct: any; vat_pct: any; snap: any }[];
}
const num = (v: unknown) => { const s = String(v ?? '').replace(/,/g, '').trim(); if (s === '') return null; if (!/^-?\d*\.?\d+$/.test(s)) throw new UserError(`"${v}" is not a number.`); return s; };
const boqDt = getDoctype('boq');

async function draftBoq(q: any, viewer: any, id: number) {
  const b = await q.one(`SELECT * FROM boq WHERE id = $1`, [id]);
  if (!b) throw new UserError('This BOQ no longer exists.');
  await assertCanSee(q, boqDt, b, viewer);
  return b as Row;
}

export async function saveBoq(id: number, data: BoqSave): Promise<Result<number>> {
  const r = await act(async ({ q, user, viewer }) => {
    const b = await draftBoq(q, viewer, id);
    if (b.status !== 'Draft') throw new UserError('This BOQ is locked. Unlock it to change it.');
    const h = data.header;
    if (!h.name?.trim()) throw new UserError('Project name is required.');
    const vat = num(h.vat_pct);
    if (data.lines.some(l => Number(l.vat_pct) > 0) && Number(vat) > 0) throw new UserError('VAT is set on the lines or once on the package summary, never both. Clear one of them.');
    await q.query(`UPDATE boq SET name = $1, client_name = $2, site = $3, date = $4, vat_pct = $5, show_empty = $6, updated_at = now() WHERE id = $7`,
      [h.name.trim(), h.client_name, h.site, h.date, vat, !!h.show_empty, id]);
    // Sections: keep, update or add; new ones get real ids that the lines then use.
    const map = new Map<number, number>();
    const keepS = data.sections.filter(s => s.id > 0).map(s => s.id);
    await q.query(`DELETE FROM boq_section WHERE parent_id = $1 AND NOT (id = ANY($2))`, [id, keepS]);
    for (const [i, s] of data.sections.entries()) {
      if (s.id > 0) { await q.query(`UPDATE boq_section SET idx = $1, package = $2, remarks = $3 WHERE id = $4 AND parent_id = $5`, [i, s.package, s.remarks, s.id, id]); map.set(s.id, s.id); }
      else map.set(s.id, (await q.one(`INSERT INTO boq_section (parent_id, idx, package, remarks) VALUES ($1,$2,$3,$4) RETURNING id`, [id, i, s.package, s.remarks]))!.id);
    }
    const old = new Map((await q.query(`SELECT id, frozen, snap FROM boq_line WHERE parent_id = $1`, [id])).map(l => [l.id, l]));
    const keepL = data.lines.filter(l => l.id && old.has(l.id)).map(l => l.id);
    await q.query(`DELETE FROM boq_line WHERE parent_id = $1 AND NOT (id = ANY($2))`, [id, keepL]);
    for (const [i, l] of data.lines.entries()) {
      const sec = map.get(l.section_id);
      if (!sec) throw new UserError('A line belongs to a package that was removed.');
      // A new analysis line takes the live analysis; existing lines keep their snapshot (and any frozen rate).
      const snap = l.id && old.has(l.id) ? old.get(l.id)!.snap : l.analysis ? await analysisSnap(q, l.analysis) : null;
      const vals = [sec, l.analysis, l.code, l.description, l.unit, num(l.qty), num(l.rate), num(l.ait_pct), num(l.vat_pct), snap ? JSON.stringify(snap) : null, i];
      if (l.id && old.has(l.id)) await q.query(`UPDATE boq_line SET section_id=$1, analysis=$2, code=$3, description=$4, unit=$5, qty=$6, rate=$7, ait_pct=$8, vat_pct=$9, snap=$10, idx=$11 WHERE id=$12`, [...vals, l.id]);
      else await q.query(`INSERT INTO boq_line (section_id, analysis, code, description, unit, qty, rate, ait_pct, vat_pct, snap, idx, parent_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`, [...vals, id]);
    }
    await storeBoqTotal(q, id);
    await audit(q, user.id, 'boq', id, 'update', 'Saved the BOQ');
    return id;
  }, ['boq', 'edit']);
  revalidatePath(`/boq/${id}`);
  return r;
}

export async function lockBoq(id: number): Promise<Result<void>> {
  const r = await act(async ({ q, user, viewer }) => {
    const b = await draftBoq(q, viewer, id);
    if (b.status !== 'Draft') throw new UserError('It is already locked.');
    if (!(await q.one(`SELECT 1 FROM boq_line WHERE parent_id = $1 LIMIT 1`, [id]))) throw new UserError('Add items before locking.');
    await freezeBoq(q, id);
    await q.query(`UPDATE boq SET status = 'Locked', locked = true, locked_at = now(), updated_at = now() WHERE id = $1`, [id]);
    await audit(q, user.id, 'boq', id, 'lock', 'Printed and locked: rates frozen');
  }, ['boq', 'edit']);
  revalidatePath(`/boq/${id}`);
  return r;
}

export async function unlockBoq(id: number, reason: string): Promise<Result<void>> {
  const r = await act(async ({ q, user, viewer }) => {
    if (!user.roles.some(x => x === 'Management' || x === 'Administrator')) throw new UserError('Only management can unlock a BOQ.');
    if (!reason?.trim()) throw new UserError('Say why it is being unlocked.');
    const b = await draftBoq(q, viewer, id);
    if (b.costing) throw new UserError('This BOQ has gone to Bill for costing, so it can no longer change.');
    await q.query(`UPDATE boq SET status = 'Draft', locked = false, locked_at = NULL, updated_at = now() WHERE id = $1`, [id]);
    await audit(q, user.id, 'boq', id, 'unlock', `Unlocked: ${reason}`);
  }, ['boq', 'edit']);
  revalidatePath(`/boq/${id}`);
  return r;
}

/** Update to today's prices: analysis lines take the live analysis again and lose their frozen rate. */
export async function repriceBoq(id: number): Promise<Result<void>> {
  const r = await act(async ({ q, user, viewer }) => {
    const b = await draftBoq(q, viewer, id);
    if (b.status !== 'Draft') throw new UserError('Unlock it first.');
    for (const l of await q.query(`SELECT id, analysis FROM boq_line WHERE parent_id = $1 AND analysis IS NOT NULL`, [id])) {
      const snap = await analysisSnap(q, l.analysis);
      if (snap) await q.query(`UPDATE boq_line SET snap = $1, frozen = NULL WHERE id = $2`, [JSON.stringify(snap), l.id]);
    }
    await q.query(`UPDATE boq SET price_date = $1, updated_at = now() WHERE id = $2`, [today(), id]);
    await storeBoqTotal(q, id);
    await audit(q, user.id, 'boq', id, 'reprice', `Repriced to ${today()} rates`);
  }, ['boq', 'edit']);
  revalidatePath(`/boq/${id}`);
  return r;
}
