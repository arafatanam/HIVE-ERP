// Rebuild the BOQ maths context in the browser from its JSON form.
import type { Ctx } from './boq';
import type { CtxJson } from './boq-server';

export const ctxFromJson = (j: CtxJson): Ctx => ({
  units: new Map(j.units.map(u => [u.id, u])),
  items: new Map(j.items.map(i => [i.id, i])),
  packages: new Map(j.packages),
  analyses: new Map(j.analyses),
});
