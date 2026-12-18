// Tutorial video maker: records a module walk-through in Chrome, then makes an English and a Bangla video with a
// voiceover (edge-tts) and subtitles burned into a black band under the picture (ffmpeg).
// Each step: { en, bn, do: async ui => {...} }. The step lasts as long as the longer of its two narrations.
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, existsSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';

const BASE = process.env.TUT_URL || 'http://localhost:3100';
const OUT = resolve('tutorials');
const WORK = resolve('.data/tutorial-work');
import { sayBn, sayEn } from './say.mjs';

const VOICE = { en: 'en-US-AvaNeural', bn: 'bn-BD-NabanitaNeural' };
const W = 1280, H = 720, BAND = 110;

const sh = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const duration = f => Number(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim());

function speak(shown, lang) {
  const text = lang === 'bn' ? sayBn(shown) : sayEn(shown);
  mkdirSync(join(WORK, 'voice'), { recursive: true });
  const f = join(WORK, 'voice', `${lang}-${createHash('sha1').update(VOICE[lang] + text).digest('hex').slice(0, 16)}.mp3`);
  const ok = () => { try { return duration(f) > 0; } catch { return false; } };
  // The online voice service drops requests now and then: retry with growing pauses.
  for (let i = 0; !existsSync(f) || !ok(); i++) {
    if (i === 8) throw new Error(`No voice for: ${text}`);
    if (i) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 3000 * i);
    // Text goes through a UTF-8 file: Windows command lines garble Bengali.
    const txt = f.replace(/\.mp3$/, '.txt'); writeFileSync(txt, text, 'utf8');
    try { sh('python', ['-X', 'utf8', '-m', 'edge_tts', '--voice', VOICE[lang], `--rate=${lang === 'en' ? '-4%' : '-6%'}`, '--file', txt, '--write-media', f]); } catch { rmSync(f, { force: true }); }
  }
  return { file: f, dur: duration(f) };
}

// A visible cursor and an orange highlight, drawn in the page (headless video has no mouse pointer).
const OVERLAY = () => {
  const add = () => {
    if (document.getElementById('__cur')) return;
    const c = document.createElement('div'); c.id = '__cur';
    c.style.cssText = 'position:fixed;z-index:2147483647;left:0;top:0;width:22px;height:22px;pointer-events:none;transform:translate(-3px,-2px);transition:left .05s linear,top .05s linear';
    c.innerHTML = '<svg width="22" height="22" viewBox="0 0 22 22"><path d="M3 2 L3 18 L7.5 14 L10.5 20.5 L13 19.3 L10 13 L16 13 Z" fill="#16100C" stroke="#fff" stroke-width="1.4"/></svg>';
    const ring = document.createElement('div'); ring.id = '__ring';
    ring.style.cssText = 'position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #FF931D;border-radius:8px;box-shadow:0 0 0 4px rgba(255,147,29,.22);display:none;transition:all .25s ease';
    document.documentElement.append(c, ring);
    addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => { c.style.transform = 'translate(-3px,-2px) scale(.85)'; }, true);
    addEventListener('mouseup', () => { c.style.transform = 'translate(-3px,-2px)'; }, true);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', add); else add();
};

function makeUi(page, warn) {
  let last = { x: W / 2, y: H / 2 };
  const find = async target => {
    const loc = typeof target === 'string' ? page.locator(target).first() : target.first();
    await loc.waitFor({ state: 'visible', timeout: 6000 });
    await loc.scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(450);   // let smooth scrolling finish before measuring
    return loc;
  };
  const moveTo = async loc => {
    const b = await loc.boundingBox();
    if (!b) return null;
    const x = b.x + Math.min(b.width / 2, 60), y = b.y + b.height / 2;
    await page.mouse.move(x, y, { steps: 18 });
    last = { x, y };
    return b;
  };
  const ring = async b => page.evaluate(([x, y, w, h]) => {
    const r = document.getElementById('__ring'); if (!r) return;
    Object.assign(r.style, { display: 'block', left: x - 6 + 'px', top: y - 6 + 'px', width: w + 12 + 'px', height: h + 12 + 'px' });
  }, [b.x, b.y, b.width, b.height]).catch(() => {});
  const ui = {
    page,
    wait: ms => page.waitForTimeout(ms),
    async go(path) { await ui.clear(); await page.goto(BASE + path, { waitUntil: 'networkidle' }).catch(() => {}); await ui.settle(); await page.mouse.move(last.x, last.y); },
    /** Wait until the page has finished loading (no loading skeleton). */
    async settle() {
      await page.waitForLoadState('networkidle').catch(() => {});
      await page.waitForFunction(() => !document.querySelector('.skel'), null, { timeout: 15000 }).catch(() => {});
      await page.waitForTimeout(300);
    },
    async clear() { await page.evaluate(() => { const r = document.getElementById('__ring'); if (r) r.style.display = 'none'; }).catch(() => {}); },
    /** Point at something and outline it. */
    async point(target) {
      try { const loc = await find(target); const b = await moveTo(loc); if (b) await ring(b); } catch { warn(`point: ${target}`); }
    },
    async click(target, opts = {}) {
      try { const loc = await find(target); const b = await moveTo(loc); if (b) await ring(b); await page.waitForTimeout(350); await ui.clear(); await loc.click(opts); await ui.settle(); }
      catch { warn(`click: ${target}`); }
    },
    async type(target, text) {
      try { const loc = await find(target); await moveTo(loc); await loc.click(); await loc.fill(''); await loc.pressSequentially(text, { delay: 55 }); } catch { warn(`type: ${target}`); }
    },
    async select(target, label) { try { const loc = await find(target); await moveTo(loc); await loc.selectOption({ label }); } catch { warn(`select: ${target}`); } },
    async scroll(dy) { await page.mouse.move(800, 420, { steps: 10 }); last = { x: 800, y: 420 }; await page.mouse.wheel(0, dy); await page.waitForTimeout(700); },
    /** Open the first document in a list page. */
    async openFirst(path) { await ui.go(path); const row = page.locator('table tbody tr').first(); await ui.click((await row.locator('a').count()) ? row.locator('a').first() : row.locator('td').first()); },
    text: (role, name) => page.getByRole(role, { name, exact: false }),
  };
  return ui;
}

/** Subtitle cues for one step: split into sentences, timed by length across the narration. */
function cues(text, start, dur) {
  const parts = text.match(/[^.!?।]+[.!?।]?/g).map(s => s.trim()).filter(Boolean);
  const total = parts.reduce((a, p) => a + p.length, 0);
  let t = start;
  return parts.map(p => { const d = (dur * p.length) / total; const c = { from: t, to: t + d, text: p }; t += d; return c; });
}
const assTime = s => { const cs = Math.round(s * 100); const p = n => String(n).padStart(2, '0'); return `${Math.floor(cs / 360000)}:${p(Math.floor(cs / 6000) % 60)}:${p(Math.floor(cs / 100) % 60)}.${p(cs % 100)}`; };
/** ASS subtitles drawn at the video's real size: white text centred in the black band. */
const ass = (list, size) => `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H + BAND}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Band,Nirmala UI,${size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,2,70,70,${Math.round((BAND - size * 2.3) / 2)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${list.map(c => `Dialogue: 0,${assTime(c.from)},${assTime(c.to)},Band,,0,0,0,,{\\an5\\pos(${W / 2},${H + BAND / 2})}${c.text.replace(/[{}]/g, '').replace(/\n/g, ' ')}`).join('\n')}
`;

export async function makeTutorial(name, title, steps, { user = 'admin', password = process.env.TUT_PASSWORD, start = '/' } = {}) {
  if (!password) throw new Error('Set TUT_PASSWORD to the sign-in password of the recording database.');
  const warnings = [];
  const voices = steps.map(s => ({ en: speak(s.en, 'en'), bn: speak(s.bn, 'bn') }));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  // Sign in once, outside the recording.
  const login = await browser.newContext({ viewport: { width: W, height: H } });
  const lp = await login.newPage();
  await lp.goto(`${BASE}/login`);
  await lp.fill('input[name=username]', user);
  await lp.fill('input[name=password]', password);
  await Promise.all([lp.waitForURL(u => !u.pathname.startsWith('/login'), { timeout: 20000 }), lp.click('form button.pri')]);
  const state = await login.storageState();
  await login.close();

  const dir = join(WORK, 'raw', name); rmSync(dir, { recursive: true, force: true });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, storageState: state, recordVideo: { dir, size: { width: W, height: H } },
    geolocation: { latitude: 23.7806, longitude: 90.4163, accuracy: 15 }, permissions: ['geolocation'] });
  await ctx.addInitScript(OVERLAY);
  const page = await ctx.newPage();
  const t0 = Date.now();
  const ui = makeUi(page, w => warnings.push(w));
  await page.goto(BASE + start, { waitUntil: 'networkidle' });
  await page.mouse.move(W / 2, H / 2);
  const lead = (Date.now() - t0) / 1000;           // the first moment that shows the page, trimmed off later
  const timeline = [];
  for (const [i, s] of steps.entries()) {
    const at = (Date.now() - t0) / 1000 - lead;
    const need = Math.max(voices[i].en.dur, voices[i].bn.dur) + 0.7;
    if (s.do) await s.do(ui);
    const spent = (Date.now() - t0) / 1000 - lead - at;
    if (spent < need) await page.waitForTimeout((need - spent) * 1000);
    timeline.push({ at, len: Math.max(need, spent) });
  }
  await page.waitForTimeout(800);
  const video = await page.video().path();
  await ctx.close(); await browser.close();
  const length = timeline.reduce((a, t) => Math.max(a, t.at + t.len), 0) + 0.8;

  for (const lang of ['en', 'bn']) {
    const folder = join(OUT, lang === 'en' ? 'english' : 'bangla'); mkdirSync(folder, { recursive: true });
    const sub = join(WORK, `${name}-${lang}.ass`);
    const all = timeline.flatMap((t, i) => cues(steps[i][lang], t.at, voices[i][lang].dur));
    writeFileSync(sub, ass(all, lang === 'bn' ? 30 : 29), 'utf8');
    const ins = voices.flatMap(v => ['-i', v[lang].file]);
    const mix = voices.map((_, i) => `[${i + 1}:a]adelay=${Math.round(timeline[i].at * 1000)}:all=1[a${i}]`).join(';') +
      `;${voices.map((_, i) => `[a${i}]`).join('')}amix=inputs=${voices.length}:normalize=0,apad[aout]`;
    const subPath = sub.replace(/\\/g, '/').replace(':', '\\:');
    const vf = `[0:v]trim=start=${lead.toFixed(3)},setpts=PTS-STARTPTS,fps=30,pad=${W}:${H + BAND}:0:0:black,ass='${subPath}'[v]`;
    const out = join(folder, `${name}.mp4`), tmp = out + '.tmp.mp4';
    sh('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, ...ins, '-filter_complex', `${vf};${mix}`, '-map', '[v]', '-map', '[aout]', '-t', length.toFixed(2),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '22', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', '-metadata', `title=${title}`, tmp]);
    renameSync(tmp, out);
  }
  return { name, seconds: Math.round(length), warnings };
}
