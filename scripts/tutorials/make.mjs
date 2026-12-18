// Make the tutorial videos: node scripts/tutorials/make.mjs [name …]   (TUT_PASSWORD, and TUT_URL if not localhost:3100)
// Record against a database made with `db:setup -- --fresh`, so the screens show the samples.
import { TUTORIALS } from './modules.mjs';
import { makeTutorial } from './lib.mjs';
const want = process.argv.slice(2);
for (const t of TUTORIALS.filter(t => !want.length || want.some(w => t.name.includes(w)))) {
  const r = await makeTutorial(t.name, t.title, t.steps);
  console.log(`${r.name}: ${r.seconds}s${r.warnings.length ? `  (not found: ${r.warnings.join(' | ')})` : ''}`);
}
const { unspelled } = await import('./say.mjs');
if (unspelled().length) console.log(`Add to say.mjs for the Bangla voice: ${unspelled().join(', ')}`);
