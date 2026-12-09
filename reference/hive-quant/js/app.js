// HIVE Quant app: procurement, management and projects panels behind per-person PIN sign-in.
import * as D from './store.js';
import { boqPdf, summaryPdf, boqXlsx, download, fileBase } from './exports.js';

const { esc, money, qty, fmtDate, fmtTime, today, uid, clone } = D;
D.load();
const S = () => D.S;

/* ---------- UI state ---------- */
const UI = { role: null, project: null, ptab: 'boq', q: '', cat: '', sort: { k: 'code', d: 1 }, admin: 'analysis', staffId: null, draft: null, open: {}, desc: {}, unitDel: null, undo: [], logN: 100, logQ: '', logWho: '' };
try { UI.staffId = sessionStorage.getItem('hq-user'); } catch (e) { /* storage blocked */ }

/* ---------- Access ---------- */
const PANEL = { proc: 'Procurement', admin: 'Management', user: 'Projects' };
const ROLES = { dev: ['proc', 'admin', 'user'], owner: ['proc', 'admin', 'user'], proc: ['proc'], mgmt: ['admin', 'user'] };
const ACCESS = { dev: 'Developer · full access', owner: 'Owner · full access', proc: 'Procurement', mgmt: 'Management & Projects' };
const me = () => D.people().find(x => x.id === UI.staffId);
const can = r => !!me() && (ROLES[me().access] || []).includes(r);
const isBoss = () => !!me() && (me().access === 'dev' || me().access === 'owner');
const landing = () => (can('user') ? 'user' : (ROLES[me().access] || [])[0]);
if (me()) UI.role = landing(); else UI.staffId = null;

/* ---------- Icons ---------- */
const I = {
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  unlock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>',
  print: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/></svg>',
  sheet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>',
  down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/></svg>'
};

/* ---------- Small helpers ---------- */
const card = (label, value, dark, sub) => `<div class="card${dark ? ' dark' : ''}"><span>${esc(label)}</span><b>${esc(value)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
const tk = n => '৳ ' + Math.round(+n || 0).toLocaleString('en-IN');
const pct = n => `${n > 0 ? '+' : ''}${n.toFixed(1)}%`;
const opt = (v, label, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(label)}</option>`;
const placeholder = (label, sel) => `<option value="" disabled${sel ? '' : ' selected'}>${esc(label)}</option>`;
const unitOptions = (list, sel, ph) => {
  const types = [...new Set(list.map(u => u.type))];
  return (ph ? placeholder(ph, sel) : '') + types.map(t => `<optgroup label="${esc(t)}">${list.filter(u => u.type === t).map(u => opt(u.id, `${u.sym} · ${u.name}`, u.id === sel)).join('')}</optgroup>`).join('');
};
const matOptions = sel => placeholder('Choose material', sel) + S().categories.map(c => { const ms = S().materials.filter(m => m.catId === c.id); return ms.length ? `<optgroup label="${esc(c.name)}">${ms.map(m => opt(m.id, `${m.code} · ${m.name}`, m.id === sel)).join('')}</optgroup>` : ''; }).join('');
const statusTag = p => p.status === 'locked' ? `<span class="tag locked">${I.lock.replace('<svg', '<svg width="12" height="12"')} Locked</span>` : '<span class="tag draft"><span class="dot"></span>Draft</span>';
const save = () => { if (!D.save()) toast('Could not save. Browser storage is full or blocked.'); };

const ov = document.getElementById('ov'), dlg = document.getElementById('dlg'), app = document.getElementById('app');
function keepFocus(fn) {
  const a = document.activeElement, id = a && a.id; let ss = null;
  try { ss = a.selectionStart; } catch (e) { /* not a text field */ }
  const sc = dlg.scrollTop; fn(); dlg.scrollTop = sc;
  if (id) { const el = document.getElementById(id); if (el && el !== a) { el.focus(); try { if (ss != null) el.setSelectionRange(ss, ss); } catch (e) { /* number input */ } } }
}
function modal(html, o = {}) {
  dlg.className = 'dlg' + (o.size ? ' ' + o.size : '');
  const wasOpen = !ov.hidden; keepFocus(() => { dlg.innerHTML = html; }); ov.hidden = false;
  if (!wasOpen) { dlg.scrollTop = 0; const f = o.focus && document.getElementById(o.focus); if (f) f.focus(); }
}
function closeModal() { ov.hidden = true; dlg.innerHTML = ''; UI.draft = null; UI.unitDel = null; }
let tt; function toast(t) { const e = document.getElementById('toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3600); }
function confirmBox(title, text, act, label, data = '') {
  modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row end" style="margin-top:20px"><button class="btn ghost" data-act="close">Cancel</button><button class="btn pri${/^(Delete|Remove|Reset)/.test(label) ? ' dan' : ''}" data-act="${act}" ${data}>${esc(label)}</button></div>`);
}

/* =====================================================================
   PROJECTS PANEL
   ===================================================================== */
function vProjects() {
  const ps = [...S().projects].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.no.localeCompare(a.no)));
  const calc = ps.map(p => D.projectCalc(p));
  const val = f => ps.reduce((a, p, i) => a + (f(p) ? calc[i].grand : 0), 0), n = f => ps.filter(f).length;
  const isL = p => p.status === 'locked', total = val(() => 1), plural = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  return `<section class="head"><h1>Projects</h1><button class="btn pri" data-act="newProject">+ New project</button></section>
  <div class="cards">${card('In progress', tk(val(p => !isL(p))), 0, plural(n(p => !isL(p)), 'draft'))}${card('Issued to clients', tk(val(isL)), 0, plural(n(isL), 'locked project'))}${card('Average project value', tk(ps.length ? total / ps.length : 0), 0, 'Including VAT')}${card('Portfolio value', tk(total), 1, plural(ps.length, 'project'))}</div>
  <div class="sheet scroll"><table><thead><tr><th>Reference</th><th>Project</th><th>Client</th><th>Date</th><th>Status</th><th class="n">Grand total (BDT)</th></tr></thead><tbody>
  ${ps.map((p, i) => `<tr class="click" data-act="openProject" data-id="${p.id}"><td class="code">${esc(p.no)}</td><td><b style="font-weight:500">${esc(p.name)}</b></td><td>${esc(p.client)}</td><td>${fmtDate(p.date)}</td><td>${statusTag(p)}</td><td class="n"><b style="font-weight:600">${money(calc[i].grand)}</b></td></tr>`).join('') || '<tr><td colspan="6" class="empty">No projects yet. Create one with “New project”.</td></tr>'}
  </tbody></table></div>`;
}
function mNewProject() {
  modal(`<h2>New project</h2><p>Rates follow material prices on the project date. Drafts can be repriced at any time.</p>
  <form data-form="project"><label>Project name<input id="np-name" name="name" required placeholder="PROJECT-02"></label>
  <div class="grid2"><label>Client<input name="client" required placeholder="Client company"></label><label>Site<input name="site" placeholder="Gulshan, Dhaka"></label></div>
  <label>Project date<input name="date" type="date" value="${today()}" required></label>
  <div class="row end"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn pri">Create project</button></div></form>`, { focus: 'np-name' });
}

function vProject(p) {
  const c = D.projectCalc(p), locked = p.status === 'locked';
  const frozenDraft = !locked && p.sections.some(s => s.lines.some(l => l.frozen));
  const items = c.sections.reduce((a, s) => a + s.lines.length, 0);
  const tabs = [['boq', 'Bill of quantities'], ['summary', 'Package summary'], ['history', 'History']];
  let body = '';
  if (UI.ptab === 'summary') body = vSummary(p, c, locked);
  else if (UI.ptab === 'history') body = vHistory(p);
  else body = vBoq(p, c, locked);
  return `<button class="btn ghost sm" data-act="backProjects" style="margin:-6px 0 12px -10px">← All projects</button>
  <section class="head"><div><div class="eyebrow">${esc(p.no)}</div><h1>${esc(p.name)}</h1>
  <div class="meta"><span>${esc(p.client)}</span>${p.site ? `<span>${esc(p.site)}</span>` : ''}<span>Dated ${fmtDate(p.date)}</span><span>Rates as of ${fmtDate(p.priceDate)}</span>${statusTag(p)}</div></div>
  <div class="row">${!locked ? `<button class="btn" data-act="reprice">${I.refresh}Update to today's prices</button>` : ''}<button class="btn" data-act="xlsx">${I.sheet}Excel</button>
  <button class="btn pri" data-act="printLock">${I.print}${locked ? 'Download PDFs' : 'Print and lock'}</button></div></section>
  ${locked ? `<div class="banner">${I.lock}<span>Locked on ${fmtTime(p.lockedAt)}. Rates are frozen. Management can unlock it if changes are required.</span></div>` : ''}
  ${frozenDraft ? `<div class="banner warn">${I.unlock}<span>Unlocked by management. Rates remain frozen from the last issue. Update to today's prices only if the client has agreed to new rates.</span></div>` : ''}
  <div class="cards">${card('Subtotal', tk(c.sub), 0, `${items} item${items === 1 ? '' : 's'} in ${c.sections.length} package${c.sections.length === 1 ? '' : 's'}`)}${card('VAT', tk(c.vat), 0, `At ${+p.vat || 0}%`)}${thirdTile(p, c, locked)}${card('Grand total', tk(c.grand), 1, 'Including VAT')}</div>
  <div class="tabs">${tabs.map(([k, l]) => `<button data-act="ptab" data-t="${k}" aria-pressed="${UI.ptab === k}">${l}</button>`).join('')}</div>${body}`;
}

function thirdTile(p, c, locked) {
  if (locked) return card('Rates frozen', fmtDate(p.lockedAt), 0, `Prices as of ${fmtDate(p.priceDate)}`);
  const now = D.projectCalc(D.applyReprice(clone(p))).grand, d = c.grand ? (now - c.grand) / c.grand * 100 : 0;
  return card("At today's prices", tk(now), 0, Math.abs(d) < 0.05 ? 'Rates are current' : `${pct(d)} against ${fmtDate(p.priceDate)} rates`);
}
function vBoq(p, c, locked) {
  const used = new Set(p.sections.map(s => s.pkgId));
  const free = S().packages.filter(k => !used.has(k.id));
  const anaOpts = S().analyses.map(a => opt(a.id, `${a.code} · ${a.title}`)).join('');
  const secs = c.sections.map((s, si) => {
    const raw = p.sections[si];
    const rows = s.lines.map((l, li) => {
      const rl = raw.lines[li], isA = !!rl.snap, open = UI.open[rl.id];
      const descCell = locked
        ? `<div class="desc-ro${UI.desc[rl.id] ? ' open' : ''}">${esc(l.desc)}</div>${(l.desc || '').length > 260 ? `<button class="btn ghost sm" data-act="descToggle" data-id="${rl.id}" style="padding-left:0">${UI.desc[rl.id] ? 'Show less' : 'Show all'}</button>` : ''}`
        : `<textarea id="d-${rl.id}" class="desc" rows="${Math.min(10, Math.max(3, Math.ceil(String(l.desc || '').length / 85)))}" data-in="ldesc" data-s="${raw.id}" data-l="${rl.id}" aria-label="Description" placeholder="Describe the work for this item">${esc(l.desc)}</textarea>`;
      const unitCell = locked || isA ? `<span>${esc(D.sym(l.unitId))}</span>` : `<select id="u-${rl.id}" class="inline" data-ch="lunit" data-s="${raw.id}" data-l="${rl.id}" aria-label="Unit">${unitOptions(S().units, l.unitId)}</select>`;
      const qtyCell = locked ? qty(l.qty) : `<input id="q-${rl.id}" class="inline num" type="number" min="0" step="any" value="${esc(rl.qty)}" data-ch="lqty" data-s="${raw.id}" data-l="${rl.id}" aria-label="Quantity">`;
      const rateCell = !locked && !isA ? `<input id="r-${rl.id}" class="inline num" type="number" min="0" step="any" value="${esc(rl.rate || 0)}" data-ch="lrate" data-s="${raw.id}" data-l="${rl.id}" aria-label="Rate">` : money(l.rate);
      const brk = isA && open ? breakdownRow(p, rl) : '';
      return `<tr><td class="c mute small" style="padding-top:14px">${l.sl}</td>
      <td style="padding-top:12px">${isA ? `<button class="btn ghost sm code" data-act="brk" data-id="${rl.id}" title="Show analysis" aria-expanded="${!!open}" style="padding:4px 8px">${esc(l.code)} ${open ? '▾' : '▸'}</button>` : (locked ? esc(l.code || '—') : `<input id="c-${rl.id}" class="inline" style="width:72px" value="${esc(rl.code || '')}" data-in="lcode" data-s="${raw.id}" data-l="${rl.id}" aria-label="Code" placeholder="Code">`)}</td>
      <td style="min-width:320px">${descCell}</td><td class="c">${unitCell}</td><td class="n">${qtyCell}</td><td class="n">${rateCell}</td><td class="n"><b style="font-weight:600">${money(l.amount)}</b></td>
      <td class="acts">${locked ? '' : `<button class="icon" data-act="delLine" data-s="${raw.id}" data-l="${rl.id}" aria-label="Remove item">${I.trash}</button>`}</td></tr>${brk}`;
    }).join('');
    return `<div class="sheet"><header><div class="sec-head"><span class="sec-no">${s.no}</span><span class="sec-name">${esc(s.name)}</span></div>
      <div class="row"><span class="mute small">Package total</span><b style="font-weight:600">৳ ${money(s.total)}</b>${locked ? '' : `<button class="icon" data-act="secUp" data-s="${raw.id}" aria-label="Move package up">${I.up}</button><button class="icon" data-act="secDown" data-s="${raw.id}" aria-label="Move package down">${I.down}</button><button class="icon" data-act="delSection" data-s="${raw.id}" aria-label="Remove package">${I.trash}</button>`}</div></header>
      <div class="scroll"><table class="boq"><thead><tr><th class="c" style="width:64px">SL no</th><th style="width:96px">Code</th><th>Description</th><th class="c" style="width:90px">Unit</th><th class="n" style="width:130px">Qty</th><th class="n" style="width:130px">Rate</th><th class="n" style="width:140px">Amount</th><th style="width:48px"></th></tr></thead>
      <tbody>${rows || `<tr><td colspan="8" class="empty">${locked ? 'No items.' : 'Add the first item below. Pick an analysis code to pull in its rate.'}</td></tr>`}</tbody></table></div>
      ${locked ? '' : `<form class="addline" data-form="addLine" data-s="${raw.id}"><label>Add item<select name="a" required>${placeholder('Choose an item')}${anaOpts}${opt('custom', 'Custom item · own rate, this project only')}</select></label><button class="btn">+ Add item</button></form>`}</div>`;
  }).join('');
  return `${secs || `<div class="sheet"><div class="empty">${locked ? 'This project has no packages.' : 'Add a package, such as Civil and interior works, to start the BOQ.'}</div></div>`}
  ${locked || !free.length ? '' : `<form class="sheet pad row" data-form="addSection" style="align-items:end"><label style="flex:1 1 280px">Add package<select name="k" required>${placeholder('Choose a package')}${free.map(k => opt(k.id, k.name)).join('')}</select></label><button class="btn">+ Add package</button></form>`}
  <div class="sheet"><div class="totals"><div><span>Total amount before VAT</span><span>৳ ${money(c.sub)}</span></div></div></div>`;
}
function breakdownRow(p, l) {
  const b = D.lineBreakdown(p, l); if (!b) return '';
  const a = l.snap, r = x => `<tr><td>${esc(x.code ? x.code + ' · ' : '')}${esc(x.name)}</td><td class="n">${qty(x.qty)}</td><td>${esc(D.sym(x.unitId))}</td><td class="n">${money(x.price)}</td><td class="n">${money(x.total)}</td></tr>`;
  return `<tr class="brk"><td colspan="8"><div class="brk-in"><div class="row between" style="margin-bottom:6px"><b style="font-weight:600">${esc(a.title)} · taking ${qty(a.basis)} ${esc(D.sym(a.unitId))}</b><span class="mute small">${l.frozen ? 'Frozen at print' : `Prices as of ${fmtDate(p.priceDate)}`}</span></div>
  <table><thead><tr><th>Material</th><th class="n">Qty</th><th>Unit</th><th class="n">Price</th><th class="n">Total</th></tr></thead><tbody>${b.mrows.map(r).join('')}</tbody></table>
  <table style="margin-top:8px"><thead><tr><th>Labor and other charges</th><th class="n">Qty</th><th>Unit</th><th class="n">Price</th><th class="n">Total</th></tr></thead><tbody>${b.lrows.map(r).join('')}
  <tr><td colspan="4" class="n"><b style="font-weight:600">Sub total</b></td><td class="n"><b style="font-weight:600">${money(b.sub)}</b></td></tr>
  <tr><td colspan="4" class="n">Rate = ${money(b.sub)} ÷ ${qty(a.basis)}</td><td class="n"><b style="font-weight:600">${money(b.rate)} / ${esc(D.sym(a.unitId))}</b></td></tr></tbody></table></div></td></tr>`;
}
function vSummary(p, c, locked) {
  const used = new Set(p.sections.map(s => s.pkgId));
  const empty = p.showEmpty ? S().packages.filter(k => !used.has(k.id)) : [];
  let i = 0;
  const rows = c.sections.map(s => `<tr><td class="c">${++i}</td><td class="sec-name">${esc(s.name)}</td><td class="n"><b style="font-weight:600">${money(s.total)}</b></td>
    <td>${locked ? esc(p.sections[s.no - 1].remarks || '') : `<input id="rm-${p.sections[s.no - 1].id}" class="inline" value="${esc(p.sections[s.no - 1].remarks || '')}" data-in="remarks" data-s="${p.sections[s.no - 1].id}" placeholder="Remarks" aria-label="Remarks for ${esc(s.name)}">`}</td></tr>`).join('')
    + empty.map(k => `<tr><td class="c mute">${++i}</td><td class="mute">${esc(k.name)}</td><td class="n mute">—</td><td></td></tr>`).join('');
  return `<div class="sheet"><header><div><div class="eyebrow">Project: ${esc(p.name)}</div><h3 style="margin-top:4px">Summary for general contracting package</h3></div>
  <div class="row">${locked ? '' : `<label class="row" style="gap:8px;font-weight:400"><input type="checkbox" style="width:18px;min-height:18px" data-ch="showEmpty" ${p.showEmpty ? 'checked' : ''}>List packages with no items</label>`}</div></header>
  <div class="scroll"><table><thead><tr><th class="c" style="width:70px">Item</th><th>Description</th><th class="n" style="width:200px">Total amount (BDT)</th><th style="width:34%">Remarks</th></tr></thead><tbody>${rows || '<tr><td colspan="4" class="empty">Add packages in the bill of quantities first.</td></tr>'}</tbody></table></div>
  <div class="totals"><div><span>Sub total amount in BDT</span><span>${money(c.sub)}</span></div>
  <div><span class="row" style="gap:8px">VAT @ ${locked ? `${+p.vat || 0}%` : `<input id="vat" class="inline num" style="width:84px" type="number" min="0" step="0.01" value="${esc(p.vat)}" data-ch="vat" aria-label="VAT percent"> %`}</span><span>${money(c.vat)}</span></div>
  <div><span>Grand total amount in BDT</span><span>${money(c.grand)}</span></div></div>
  <div class="words"><span class="mute">In words: </span>${esc(D.takaWords(c.grand))}</div></div>`;
}
function vHistory(p) {
  return `<div class="sheet scroll"><table><thead><tr><th>When</th><th>What happened</th><th>By</th></tr></thead><tbody>${[...p.history].reverse().map(h => `<tr><td style="white-space:nowrap">${fmtTime(h.at)}</td><td>${esc(h.what)}</td><td>${esc(h.by || '')}</td></tr>`).join('')}</tbody></table></div>`;
}

/* =====================================================================
   PROCUREMENT PANEL
   ===================================================================== */
const curEntry = (m, t = today()) => { const h = D.sortHist(m), live = h.filter(e => e.date <= t), cur = live.length ? live[live.length - 1] : h[0], i = h.indexOf(cur); return { h, cur, prev: i > 0 ? h[i - 1] : null, fut: h.find(e => e.date > t) }; };
const sortTh = (k, label, cls = '') => {
  const on = UI.sort.k === k;
  return `<th class="${cls}" aria-sort="${on ? (UI.sort.d > 0 ? 'ascending' : 'descending') : 'none'}"><button class="sort${on ? ' on' : ''}" data-act="sort" data-k="${k}">${label}<span class="arr" aria-hidden="true">${on ? (UI.sort.d > 0 ? '↑' : '↓') : '↕'}</span></button></th>`;
};
function vProc() {
  const t = today(), q = UI.q.trim().toLowerCase();
  const rows = S().materials.filter(m => (!UI.cat || m.catId === UI.cat) && (!q || (m.name + ' ' + m.code).toLowerCase().includes(q))).map(m => {
    const e = curEntry(m, t);
    return { m, e, code: m.code, name: m.name.toLowerCase(), cat: ((D.cat(m.catId) || {}).name || '').toLowerCase(), unit: D.sym(m.unitId), price: e.cur.price, change: e.prev && e.prev.price ? (e.cur.price - e.prev.price) / e.prev.price * 100 : null, date: e.cur.date, by: e.cur.by || '' };
  });
  const { k, d } = UI.sort;
  // Empty values (no change yet, no name) always sort last.
  rows.sort((a, b) => { const x = a[k], y = b[k]; if (x == null || x === '' || y == null || y === '') return (x == null || x === '') - (y == null || y === '') || a.code.localeCompare(b.code); return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y), 'en', { numeric: true })) * d || a.code.localeCompare(b.code); });
  return `<section class="head"><h1>Material Price List</h1>
  <button class="btn pri" data-act="newMaterial">+ Add material</button></section>
  <div class="bar"><input id="q" type="search" placeholder="Search by name or code" value="${esc(UI.q)}" data-in="search" aria-label="Search materials">
  <select id="catf" data-ch="catf" aria-label="Category filter"><option value="">All categories</option>${S().categories.map(c => opt(c.id, `${c.name} (${c.prefix})`, c.id === UI.cat)).join('')}</select></div>
  <div class="sheet scroll"><table><thead><tr>${sortTh('code', 'Code')}${sortTh('name', 'Material')}${sortTh('cat', 'Category')}${sortTh('unit', 'Unit')}${sortTh('price', 'Current price (BDT)', 'n')}${sortTh('change', 'Last change', 'n')}${sortTh('date', 'Effective from')}${sortTh('by', 'Changed by')}<th></th></tr></thead><tbody>
  ${rows.map(({ m, e, change }) => `<tr><td class="code">${esc(m.code)}</td><td><b style="font-weight:500">${esc(m.name)}</b>${e.fut ? `<div class="note">Scheduled: ৳ ${money(e.fut.price)} from ${fmtDate(e.fut.date)}</div>` : ''}</td>
    <td class="small">${esc((D.cat(m.catId) || {}).name || '—')}</td><td>${esc(D.sym(m.unitId))}</td><td class="n"><b style="font-weight:600">${money(e.cur.price)}</b></td>
    <td class="n">${change == null ? '<span class="mute small">Opening price</span>' : `<span class="${change > 0 ? 'up' : change < 0 ? 'down' : 'mute'}">${change > 0 ? '▲ ' : change < 0 ? '▼ ' : ''}${pct(change)}</span>`}</td>
    <td style="white-space:nowrap">${fmtDate(e.cur.date)}</td><td class="small">${esc(e.cur.by || '—')}</td>
    <td class="acts"><button class="btn sm" data-act="editMaterial" data-id="${m.id}">Edit</button><button class="btn sm ghost" data-act="hist" data-id="${m.id}">History</button></td></tr>`).join('') || '<tr><td colspan="9" class="empty">No materials match this search.</td></tr>'}
  </tbody></table></div>`;
}
function mMaterial(id) {
  const m = id ? D.mat(id) : null, used = m ? materialUse(m.id) : [];
  const units = m && used.length ? D.unitsLike(m.unitId) : S().units;
  const firstCat = m ? m.catId : UI.cat;
  const t = today(), cur = m ? D.priceOn(m.id, t) : '';
  modal(`<h2>${m ? `Edit ${esc(m.code)}` : 'Add material'}</h2><p>${m ? 'The material code is permanent. A new price is recorded in the history under your name.' : 'A code is assigned from the category prefix on saving.'}</p>
  <form data-form="material" ${m ? `data-id="${m.id}"` : ''}><label>Material name<input id="m-name" name="name" required value="${esc(m ? m.name : '')}" placeholder="Gypsum board (Elephant Brand)"></label>
  <div class="grid2"><label>Category<select name="catId" data-ch="matCat" required>${placeholder('Choose category', firstCat)}${S().categories.map(c => opt(c.id, `${c.name} (${c.prefix})`, c.id === firstCat)).join('')}</select></label>
  <label>Unit<select name="unitId" required>${unitOptions(units, m ? m.unitId : '', 'Choose unit')}</select></label></div>
  ${m ? '' : `<p class="note" id="codePreview">${firstCat ? `Code will be <b>${esc(D.nextMaterialCode(firstCat))}</b>` : 'Choose a category to see the code.'}</p>`}
  <div class="grid2"><label>${m ? 'Price' : 'Opening price'} (BDT)<input name="price" type="number" min="0" step="0.01" required value="${esc(cur)}"></label><label>Effective from<input name="date" type="date" min="${t}" value="${t}" required></label></div>
  ${m ? '<p class="note">Draft projects dated on or after the effective date take the new price. Issued projects keep their frozen rates.</p>' : ''}
  <p class="err" id="m-err"></p>
  <div class="row between">${m ? `<button type="button" class="btn ghost dan" data-act="delMaterial" data-id="${m.id}">Delete</button>` : '<span></span>'}<div class="row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn pri">${m ? 'Save changes' : 'Add material'}</button></div></div></form>`, { focus: 'm-name' });
}
function materialUse(id) {
  const out = S().analyses.filter(a => a.materials.some(l => l.matId === id)).map(a => `analysis ${a.code}`);
  S().projects.forEach(p => { if (p.status !== 'locked' && p.sections.some(s => s.lines.some(l => !l.frozen && l.snap && l.snap.materials.some(x => x.matId === id)))) out.push(`draft ${p.no}`); });
  return out;
}
function mHist(id) {
  const m = D.mat(id), h = D.sortHist(m).reverse();
  modal(`<h2>Price history</h2><p>${esc(m.code)} · ${esc(m.name)} · per ${esc(D.sym(m.unitId))}</p>
  <div class="sheet scroll" style="margin-top:16px"><table><thead><tr><th class="n">Price (BDT)</th><th class="n">Change</th><th>Effective from</th><th>Changed by</th></tr></thead><tbody>
  ${h.map((e, i) => { const pv = h[i + 1], ch = pv && pv.price ? (e.price - pv.price) / pv.price * 100 : null; return `<tr><td class="n"><b style="font-weight:600">${money(e.price)}</b></td><td class="n">${ch == null ? '<span class="mute">Opening price</span>' : `<span class="${ch > 0 ? 'up' : ch < 0 ? 'down' : 'mute'}">${pct(ch)}</span>`}</td><td>${fmtDate(e.date)}${e.date > today() ? ' <span class="tag draft">Scheduled</span>' : ''}</td><td>${esc(e.by || '—')}</td></tr>`; }).join('')}
  </tbody></table></div><div class="row end" style="margin-top:18px"><button class="btn" data-act="close">Close</button></div>`, { size: 'mid' });
}

/* =====================================================================
   MANAGEMENT PANEL
   ===================================================================== */
const ADMIN_TABS = [['analysis', 'Analysis'], ['projects', 'Projects'], ['matcats', 'Material categories'], ['packages', 'Packages'], ['units', 'Units'], ['team', 'Team & access'], ['log', 'Activity log'], ['settings', 'Settings']];
function vAdmin() {
  const counts = { analysis: S().analyses.length, projects: S().projects.length, matcats: S().categories.length, packages: S().packages.length, units: S().units.length, team: D.people().length, log: S().log.length, settings: '' };
  const tabs = ADMIN_TABS.filter(([k]) => k !== 'team' || isBoss());
  if (!tabs.some(([k]) => k === UI.admin)) UI.admin = 'analysis';
  const view = { analysis: aAnalysis, projects: aProjects, matcats: aCats, packages: aPackages, units: aUnits, team: aTeam, log: aLog, settings: aSettings }[UI.admin];
  return `<nav class="tabs" aria-label="Management sections">${tabs.map(([k, l]) => `<button data-act="atab" data-t="${k}" aria-pressed="${UI.admin === k}">${l}${counts[k] !== '' ? `<small>${counts[k]}</small>` : ''}</button>`).join('')}</nav>${view()}`;
}
function aAnalysis() {
  const t = today();
  return `<section class="head"><h1>Analysis</h1><button class="btn pri" data-act="newAnalysis">+ New analysis</button></section>
  <div class="sheet scroll"><table><thead><tr><th>Code</th><th>Analysis</th><th>Taking</th><th class="n">Materials</th><th class="n">Labor and other</th><th class="n">Sub total</th><th class="n">Rate today</th><th></th></tr></thead><tbody>
  ${S().analyses.map(a => { const c = D.analysisCost(a, t); return `<tr class="click" data-act="editAnalysis" data-id="${a.id}"><td class="code">${esc(a.code)}</td><td><b style="font-weight:500">${esc(a.title)}</b></td><td style="white-space:nowrap">${qty(a.basis)} ${esc(D.sym(a.unitId))}</td><td class="n">${money(c.mat)}</td><td class="n">${money(c.lab)}</td><td class="n">${money(c.sub)}</td><td class="n"><b style="font-weight:600">${money(c.rate)}</b> <span class="mute">/ ${esc(D.sym(a.unitId))}</span></td><td class="acts"><button class="btn sm" data-act="editAnalysis" data-id="${a.id}">Edit</button><button class="btn sm ghost" data-act="dupAnalysis" data-id="${a.id}">Duplicate</button></td></tr>`; }).join('') || '<tr><td colspan="8" class="empty">Create your first analysis, such as Partition P1.</td></tr>'}
  </tbody></table></div><p class="note">Changes apply to items added from now on. Existing project items keep their analysis until the project is repriced.</p>`;
}
function mAnalysis() {
  const d = UI.draft, c = D.analysisCost(d, today()), u = D.sym(d.unitId);
  const mr = d.materials.map((l, i) => {
    return `<tr><td class="mute small">${i + 1}</td><td style="min-width:240px"><select id="am-m${i}" data-ch="dm" data-i="${i}" data-k="matId" aria-label="Material">${matOptions(l.matId)}</select></td>
    <td style="width:110px"><input id="am-q${i}" type="number" step="any" min="0" value="${esc(l.qty)}" data-in="dmn" data-i="${i}" data-k="qty" aria-label="Quantity"></td>
    <td style="width:80px">${l.matId ? esc(D.sym(l.unitId)) : '<span class="mute">—</span>'}</td>
    <td class="n" style="width:110px">${money(c.mrows[i].price)}</td><td class="n" style="width:120px"><b style="font-weight:600">${money(c.mrows[i].total)}</b></td>
    <td style="width:40px"><button type="button" class="icon" data-act="dmDel" data-i="${i}" aria-label="Remove material">${I.trash}</button></td></tr>`;
  }).join('');
  const lr = d.labor.map((l, i) => `<tr><td class="mute small">${i + 1}</td><td><input id="al-n${i}" value="${esc(l.name)}" data-in="dl" data-i="${i}" data-k="name" aria-label="Description" placeholder="Labor charges"></td>
    <td><input id="al-q${i}" type="number" step="any" min="0" value="${esc(l.qty)}" data-in="dln" data-i="${i}" data-k="qty" aria-label="Quantity"></td>
    <td><select id="al-u${i}" data-ch="dlu" data-i="${i}" aria-label="Unit">${unitOptions(S().units, l.unitId)}</select></td>
    <td><input id="al-p${i}" type="number" step="any" min="0" value="${esc(l.price)}" data-in="dln" data-i="${i}" data-k="price" aria-label="Price"></td>
    <td class="n"><b style="font-weight:600">${money(c.lrows[i].total)}</b></td><td><button type="button" class="icon" data-act="dlDel" data-i="${i}" aria-label="Remove line">${I.trash}</button></td></tr>`).join('');
  modal(`<h2>${d.id ? `Edit analysis ${esc(d.code)}` : 'New analysis'}</h2><p>Material prices come from the price list. Labor and other charges are entered here.</p>
  <form data-form="analysis">
  <div class="grid3"><label>Code<input id="a-code" value="${esc(d.code)}" data-in="dt" data-k="code" required placeholder="P1"></label><label>Title<input id="a-title" value="${esc(d.title)}" data-in="dt" data-k="title" required placeholder="Partition P1"></label>
  <div class="grid2"><label>Taking<input id="a-basis" type="number" min="0.0001" step="any" value="${esc(d.basis)}" data-in="dtn" data-k="basis" required></label><label>Unit<select id="a-unit" data-ch="dtu">${unitOptions(S().units, d.unitId)}</select></label></div></div>
  <label>Default description for the BOQ<textarea id="a-desc" rows="4" data-in="dt" data-k="desc" placeholder="Full specification. Estimators can edit it for each project.">${esc(d.desc)}</textarea></label>
  <div class="sheet" style="margin:0"><header><h3>Materials for ${qty(d.basis)} ${esc(u)}</h3><button type="button" class="btn sm" data-act="dmAdd">+ Add material</button></header>
  <div class="scroll"><table class="ed-table"><thead><tr><th>#</th><th>Material</th><th>Qty</th><th>Unit</th><th class="n">Price</th><th class="n">Total</th><th></th></tr></thead><tbody>${mr || '<tr><td colspan="7" class="empty">No materials yet.</td></tr>'}</tbody></table></div></div>
  <div class="sheet" style="margin:0"><header><h3>Labor and other charges</h3><button type="button" class="btn sm" data-act="dlAdd">+ Add line</button></header>
  <div class="scroll"><table class="ed-table"><thead><tr><th>#</th><th>Description</th><th style="width:110px">Qty</th><th style="width:120px">Unit</th><th style="width:110px">Price</th><th class="n" style="width:120px">Total</th><th style="width:40px"></th></tr></thead><tbody>${lr || '<tr><td colspan="7" class="empty">No labor lines yet.</td></tr>'}</tbody></table></div></div>
  <div class="ed-sum"><span>Materials <b>${money(c.mat)}</b></span><span>Labor and other <b>${money(c.lab)}</b></span><span>Sub total <b>${money(c.sub)}</b></span><span class="big">Total = ${money(c.sub)} ÷ ${qty(d.basis)} = <b>৳ ${money(c.rate)} / ${esc(u)}</b></span></div>
  <p class="err" id="a-err"></p>
  <div class="row between">${d.id ? '<button type="button" class="btn ghost dan" data-act="delAnalysis">Delete analysis</button>' : '<span></span>'}<div class="row"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn pri">Save analysis</button></div></div></form>`, { size: 'wide', focus: 'a-code' });
}

function aProjects() {
  const ps = [...S().projects].sort((a, b) => (a.status === b.status ? b.no.localeCompare(a.no) : a.status === 'locked' ? -1 : 1));
  return `<section class="head"><h1>Projects</h1></section>
  <div class="sheet scroll"><table><thead><tr><th>Reference</th><th>Project</th><th>Client</th><th>Status</th><th>Locked</th><th class="n">Grand total (BDT)</th><th></th></tr></thead><tbody>
  ${ps.map(p => `<tr><td class="code">${esc(p.no)}</td><td>${esc(p.name)}</td><td>${esc(p.client)}</td><td>${statusTag(p)}</td><td class="small">${p.lockedAt ? fmtTime(p.lockedAt) : '—'}</td><td class="n">${money(D.projectCalc(p).grand)}</td>
  <td class="acts">${p.status === 'locked' ? `<button class="btn sm pri" data-act="unlock" data-id="${p.id}">${I.unlock}Unlock</button>` : ''}<button class="btn sm ghost" data-act="adminOpen" data-id="${p.id}">Open</button><button class="icon" data-act="delProject" data-id="${p.id}" aria-label="Delete project">${I.trash}</button></td></tr>`).join('') || '<tr><td colspan="7" class="empty">No projects yet.</td></tr>'}
  </tbody></table></div>`;
}
function aCats() {
  return `<section class="head"><h1>Material categories</h1><button class="btn pri" data-act="newCat">+ Add category</button></section>
  <div class="sheet scroll"><table><thead><tr><th>Prefix</th><th>Category</th><th>Next code</th><th class="n">Materials</th><th></th></tr></thead><tbody>
  ${S().categories.map(c => { const n = S().materials.filter(m => m.catId === c.id).length; return `<tr><td class="code">${esc(c.prefix)}</td><td>${esc(c.name)}</td><td class="mute">${esc(D.nextMaterialCode(c.id))}</td><td class="n">${n}</td><td class="acts"><button class="btn sm ghost" data-act="editCat" data-id="${c.id}">Edit</button><button class="icon" data-act="delCat" data-id="${c.id}" aria-label="Delete category">${I.trash}</button></td></tr>`; }).join('')}
  </tbody></table></div>`;
}
function mCat(id) {
  const c = id ? D.cat(id) : null, locked = c && S().materials.some(m => m.catId === c.id);
  modal(`<h2>${c ? 'Edit category' : 'Add category'}</h2><form data-form="cat" ${c ? `data-id="${c.id}"` : ''}>
  <label>Category name<input id="cat-n" name="name" required value="${esc(c ? c.name : '')}" placeholder="Glass and glazing"></label>
  <label>Code prefix (2 to 4 letters)<input name="prefix" required pattern="[A-Za-z]{2,4}" maxlength="4" value="${esc(c ? c.prefix : '')}" ${locked ? 'readonly' : ''} placeholder="GLS" style="text-transform:uppercase"></label>
  ${locked ? '<p class="note">The prefix is fixed because materials already use it in their codes.</p>' : ''}
  <div class="row end"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn pri">Save</button></div></form>`, { focus: 'cat-n' });
}
function aPackages() {
  const usage = id => S().projects.filter(p => p.sections.some(s => s.pkgId === id)).length;
  return `<section class="head"><h1>Packages</h1><button class="btn pri" data-act="newPkg">+ Add package</button></section>
  <div class="sheet scroll"><table><thead><tr><th class="c">#</th><th>Package</th><th class="n">Used in projects</th><th></th></tr></thead><tbody>
  ${S().packages.map((k, i) => `<tr><td class="c mute">${i + 1}</td><td class="sec-name">${esc(k.name)}</td><td class="n">${usage(k.id)}</td><td class="acts"><button class="icon" data-act="pkgUp" data-id="${k.id}" aria-label="Move up">${I.up}</button><button class="icon" data-act="pkgDown" data-id="${k.id}" aria-label="Move down">${I.down}</button><button class="btn sm ghost" data-act="editPkg" data-id="${k.id}">Rename</button><button class="icon" data-act="delPkg" data-id="${k.id}" aria-label="Delete package">${I.trash}</button></td></tr>`).join('')}
  </tbody></table></div>`;
}
function mPkg(id) {
  const k = id ? D.pkg(id) : null;
  modal(`<h2>${k ? 'Rename package' : 'Add package'}</h2><form data-form="pkg" ${k ? `data-id="${k.id}"` : ''}><label>Package name<input id="pk-n" name="name" required value="${esc(k ? k.name : '')}" placeholder="LOOSE FURNITURE"></label>
  <div class="row end"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn pri">Save</button></div></form>`, { focus: 'pk-n' });
}

function aUnits() {
  const types = D.unitTypes();
  return `<section class="head"><h1>Units</h1><button class="btn pri" data-act="newUnit">+ Add unit</button></section>
  ${types.map(t => `<div class="sheet"><header><h3>${esc(t)}</h3><span class="note">${t === 'Package' ? 'Standalone units. They never convert.' : `Base: ${esc((S().units.find(u => u.type === t && D.isBase(u)) || {}).sym || '—')}`}</span></header><div class="scroll"><table><thead><tr><th>Unit</th><th>Name</th><th>Defined as</th><th class="n">In use</th><th></th></tr></thead><tbody>
  ${S().units.filter(u => u.type === t).map(u => { const n = D.unitUsage(u.id).length; return `<tr><td class="code">${esc(u.sym)}</td><td>${esc(u.name)}</td><td>${D.isBase(u) ? '<span class="tag base">Base unit</span>' : esc(D.unitDef(u))}</td><td class="n">${n || '<span class="mute">—</span>'}</td><td class="acts"><button class="btn sm ghost" data-act="editUnit" data-id="${u.id}">Edit</button><button class="icon" data-act="delUnit" data-id="${u.id}" aria-label="Delete ${esc(u.sym)}">${I.trash}</button></td></tr>`; }).join('')}
  </tbody></table></div></div>`).join('')}`;
}
function mUnit(id) {
  const u = id ? D.unit(id) : null;
  const mode = u ? (u.type === 'Package' ? 'pack' : D.isBase(u) ? 'base' : 'rel') : 'rel';
  const refs = S().units.filter(x => x.type !== 'Package' && (!u || (x.type === u.type && x.id !== u.id && !dependsOn(x.id, u.id))));
  modal(`<h2>${u ? `Edit unit ${esc(u.sym)}` : 'Add unit'}</h2><form data-form="unit" ${u ? `data-id="${u.id}"` : ''}>
  <div class="grid2"><label>Symbol<input id="un-s" name="sym" required value="${esc(u ? u.sym : '')}" placeholder="cm"></label><label>Name<input name="name" required value="${esc(u ? u.name : '')}" placeholder="Centimetre"></label></div>
  ${u ? '' : `<label>How is it measured?<select name="mode" data-ch="unitMode"><option value="rel">Compare with a unit I already have</option><option value="base">Start a new measurement type</option><option value="pack">Standalone, no conversion (bag, roll, lot)</option></select></label>`}
  <div id="um-rel" ${mode === 'rel' ? '' : 'hidden'}><label>Comparison</label><div class="row" style="margin-top:6px;flex-wrap:nowrap"><span style="white-space:nowrap">1 <b class="code" id="um-sym">${esc(u ? u.sym : 'new unit')}</b> =</span>
  <input name="refQty" type="number" min="0" step="any" value="${esc(u && u.refQty != null ? +u.refQty.toPrecision(10) : '')}" style="max-width:150px" aria-label="Amount">
  <select name="ref" aria-label="Compared unit" style="max-width:220px">${unitOptions(refs, u ? u.ref : 'u_mm')}</select></div>
  <p class="note" style="margin-top:6px">Example: 1 cm = 10 mm. The new unit joins the same type as the unit you compare it with.</p></div>
  <div id="um-base" ${mode === 'base' && !u ? '' : 'hidden'}><label>Type name<input name="type" placeholder="Time"></label><p class="note" style="margin-top:6px">This unit becomes the base of the new type, such as hour for time.</p></div>
  ${u && mode === 'base' ? `<p class="note">${esc(u.sym)} is the base unit for ${esc(u.type.toLowerCase())}. Every other ${esc(u.type.toLowerCase())} unit is measured against it.</p>` : ''}
  <p class="err" id="un-err"></p>
  <div class="row end"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn pri">Save unit</button></div></form>`, { focus: 'un-s' });
}
function dependsOn(a, b) { let u = D.unit(a), n = 0; while (u && u.ref && n++ < 50) { if (u.ref === b) return true; u = D.unit(u.ref); } return false; }
function recomputeFactors(type) {
  for (let pass = 0; pass < 20; pass++) S().units.filter(u => u.type === type && u.ref).forEach(u => { const r = D.unit(u.ref); if (r && r.factor) u.factor = u.refQty * r.factor; });
}
function mDelUnit(id) {
  const u = D.unit(id), used = D.unitUsage(id);
  if (used.length) {
    modal(`<h2>${esc(u.sym)} is in use</h2><p>Change these records to another unit first, then delete ${esc(u.sym)}.</p><ul class="list">${used.slice(0, 20).map(x => `<li>${esc(x)}</li>`).join('')}${used.length > 20 ? `<li>and ${used.length - 20} more</li>` : ''}</ul><div class="row end" style="margin-top:18px"><button class="btn" data-act="close">OK</button></div>`);
    return;
  }
  const same = S().units.filter(x => x.type === u.type && x.id !== id);
  const deps = S().units.filter(x => x.ref === id);
  const base = D.isBase(u) && same.length > 0;
  UI.unitDel = { id, base: base ? same[0].id : null, refs: Object.fromEntries(deps.map(d => [d.id, null])) };
  renderUnitDel();
}
function renderUnitDel() {
  const st = UI.unitDel, u = D.unit(st.id), same = S().units.filter(x => x.type === u.type && x.id !== u.id), deps = S().units.filter(x => x.ref === u.id);
  // Preview factors after the change.
  const scale = st.base ? D.unit(st.base).factor : 1;
  const f = x => (x.factor || 0) / scale;
  const choices = d => same.filter(x => x.id !== d.id && !dependsOn(x.id, d.id));
  deps.forEach(d => { if (!st.refs[d.id] || !choices(d).some(x => x.id === st.refs[d.id])) st.refs[d.id] = st.base && st.base !== d.id ? st.base : (choices(d)[0] || {}).id; });
  const depRows = deps.filter(d => d.id !== st.base).map(d => {
    const r = D.unit(st.refs[d.id]); const val = r ? f(d) / f(r) : 0;
    return `<tr><td class="code">${esc(d.sym)}</td><td class="mute">${esc(D.unitDef(d))}</td><td><select id="ud-${d.id}" data-ch="udRef" data-id="${d.id}" aria-label="New comparison for ${esc(d.sym)}">${unitOptions(choices(d), st.refs[d.id])}</select></td><td style="white-space:nowrap">1 ${esc(d.sym)} = ${r ? qty(+val.toPrecision(8)) + ' ' + esc(r.sym) : '—'}</td></tr>`;
  }).join('');
  modal(`<h2>Delete ${esc(u.sym)}?</h2>
  ${st.base ? `<p>${esc(u.sym)} is the base unit for ${esc(u.type.toLowerCase())}. Pick the new base first.</p><label style="margin-top:14px">New base unit<select id="ud-base" data-ch="udBase">${unitOptions(same, st.base)}</select></label>` : ''}
  ${depRows ? `<div class="banner warn" style="margin-top:16px">${I.unlock}<span>These units are defined using ${esc(u.sym)}. Choose what to compare them with instead. Their size stays the same.</span></div>
  <div class="sheet scroll" style="margin:0"><table><thead><tr><th>Unit</th><th>Now</th><th>Compare with</th><th>Becomes</th></tr></thead><tbody>${depRows}</tbody></table></div>` : (st.base ? '' : '<p>No other unit depends on it.</p>')}
  <div class="row end" style="margin-top:18px"><button class="btn ghost" data-act="close">Cancel</button><button class="btn pri dan" data-act="doDelUnit" style="color:var(--bg)">Delete ${esc(u.sym)}</button></div>`, { size: 'mid' });
}
function doDelUnit() {
  const st = UI.unitDel, u = D.unit(st.id);
  if (st.base) {
    const nb = D.unit(st.base), scale = nb.factor;
    S().units.filter(x => x.type === u.type).forEach(x => { x.factor = x.factor / scale; });
    nb.ref = null; nb.refQty = null;
  }
  S().units.filter(x => x.ref === u.id && x.id !== st.base).forEach(d => { const r = D.unit(st.refs[d.id]); d.ref = r.id; d.refQty = d.factor / r.factor; });
  S().units = S().units.filter(x => x.id !== u.id);
  // Re-express units that pointed at the new base's old chain stay valid: factors are absolute.
  S().units.filter(x => x.type === u.type && x.ref).forEach(x => { const r = D.unit(x.ref); x.refQty = x.factor / r.factor; });
  save(); closeModal(); render(); toast(`Deleted ${u.sym}`);
}

function aTeam() {
  const last = id => { for (let i = S().log.length - 1; i >= 0; i--) if (S().log[i].byId === id) return S().log[i].at; return null; };
  const row = m => {
    const fixed = m.access === 'dev', owner = m.access === 'owner', seen = last(m.id);
    return `<tr><td class="code">${esc(m.code)}</td><td><b style="font-weight:500">${esc(m.name)}</b></td><td>${fixed || owner ? `<span class="tag base">${esc(ACCESS[m.access])}</span>` : esc(ACCESS[m.access])}</td><td class="mute">••••••</td><td class="small">${seen ? fmtTime(seen) : '<span class="mute">—</span>'}</td>
    <td class="acts">${fixed ? '<span class="mute small">Fixed</span>' : `<button class="btn sm ghost" data-act="editStaff" data-id="${m.id}">Edit</button>${owner ? '' : `<button class="icon" data-act="delStaff" data-id="${m.id}" aria-label="Remove ${esc(m.name)}">${I.trash}</button>`}`}</td></tr>`;
  };
  return `<section class="head"><h1>Team & access</h1><button class="btn pri" data-act="newStaff">+ Add member</button></section>
  <div class="sheet scroll"><table><thead><tr><th>Staff ID</th><th>Name</th><th>Access</th><th>PIN</th><th>Last active</th><th></th></tr></thead><tbody>${D.people().map(row).join('')}</tbody></table></div>
  <p class="note">Everyone signs in with their own 6-digit PIN, and every change is recorded under their name in the activity log.</p>`;
}
function mStaff(id) {
  const m = id ? S().staff.find(x => x.id === id) : null, owner = m && m.access === 'owner';
  modal(`<h2>${m ? `Edit ${esc(m.name)}` : 'Add member'}</h2><form data-form="staff" ${m ? `data-id="${m.id}"` : ''}>
  <div class="grid2"><label>Staff ID<input id="st-c" name="code" required maxlength="12" value="${esc(m ? m.code : '')}" placeholder="HQ-005" style="text-transform:uppercase"></label>
  <label>Full name<input id="st-n" name="name" required value="${esc(m ? m.name : '')}" placeholder="Full name"></label></div>
  <div class="grid2"><label>PIN (6 digits)<input name="pin" required pattern="[0-9]{6}" inputmode="numeric" maxlength="6" value="${esc(m ? m.pin : '')}" autocomplete="off"></label>
  <label>Access${owner ? `<input value="${esc(ACCESS.owner)}" disabled>` : `<select name="access" required>${placeholder('Choose access', m && m.access)}${opt('proc', ACCESS.proc, m && m.access === 'proc')}${opt('mgmt', ACCESS.mgmt, m && m.access === 'mgmt')}</select>`}</label></div>
  <p class="err" id="st-err"></p>
  <div class="row end"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn pri">Save</button></div></form>`, { focus: m ? 'st-n' : 'st-c' });
}
function aLog() {
  const q = UI.logQ.trim().toLowerCase(), all = [...S().log].reverse();
  const list = all.filter(e => (!UI.logWho || e.byId === UI.logWho) && (!q || (e.what + ' ' + e.by + ' ' + e.panel).toLowerCase().includes(q)));
  const who = [...new Map(all.filter(e => e.byId).map(e => [e.byId, e.by])).entries()];
  return `<section class="head"><h1>Activity log</h1></section>
  <div class="bar"><input id="lq" type="search" placeholder="Search activity" value="${esc(UI.logQ)}" data-in="logq" aria-label="Search activity">
  <select id="lw" data-ch="logwho" aria-label="Person filter"><option value="">Everyone</option>${who.map(([id, n]) => opt(id, n, id === UI.logWho)).join('')}</select></div>
  <div class="sheet scroll"><table><thead><tr><th>When</th><th>Who</th><th>Panel</th><th>Activity</th><th></th></tr></thead><tbody>
  ${list.slice(0, UI.logN).map(e => `<tr><td style="white-space:nowrap">${fmtTime(e.at)}</td><td><b style="font-weight:500">${esc(e.by)}</b></td><td class="small">${esc(e.panel)}</td><td>${esc(e.what)}</td><td class="acts"><button class="btn sm ghost" data-act="logView" data-id="${e.id}">View details</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">No activity yet.</td></tr>'}
  </tbody></table></div>${list.length > UI.logN ? `<div class="row" style="justify-content:center"><button class="btn" data-act="logMore">Show more (${list.length - UI.logN} older)</button></div>` : ''}`;
}
function mLog(id) {
  const e = S().log.find(x => x.id === id), person = D.people().find(x => x.id === e.byId);
  const ch = e.changes || [];
  modal(`<h2>${esc(e.what)}</h2>
  <dl class="facts"><dt>Who</dt><dd>${esc(e.by)}${person ? ` <span class="mute">· ${esc(person.code)}</span>` : ''}</dd><dt>When</dt><dd>${fmtTime(e.at)}</dd><dt>Panel</dt><dd>${esc(e.panel)}</dd></dl>
  ${ch.length ? `<div class="sheet scroll" style="margin:16px 0 0"><table><thead><tr><th>What changed</th><th>Before</th><th>After</th></tr></thead><tbody>
  ${ch.map(c => `<tr><td>${esc(c.path)}</td><td class="pre">${c.from == null ? '<span class="mute">—</span>' : esc(c.from)}</td><td class="pre">${c.to == null ? '<span class="mute">Removed</span>' : esc(c.to)}</td></tr>`).join('')}
  </tbody></table></div>${e.more ? `<p class="note">and ${e.more} more changes</p>` : ''}` : '<p class="note" style="margin-top:14px">No data was changed.</p>'}
  <div class="row end" style="margin-top:18px"><button class="btn" data-act="close">Close</button></div>`, { size: 'mid' });
}
function aSettings() {
  const s = S().settings;
  return `<section class="head"><h1>Settings</h1></section>
  <form class="sheet pad stack" data-form="settings">
  <div class="grid2"><label>Company name<input name="company" required value="${esc(s.company)}"></label><label>Email<input name="email" type="email" value="${esc(s.email)}"></label></div>
  <div class="grid2"><label>Phone<input name="phone" value="${esc(s.phone)}"></label><label>Studio address<input name="address" value="${esc(s.address)}"></label></div>
  <div class="grid2"><label>Default VAT %<input name="vat" type="number" min="0" step="0.01" value="${esc(s.vat)}"></label><label>Project reference prefix<input name="prefix" maxlength="6" value="${esc(s.prefix)}"></label></div>
  <div class="row end"><button class="btn pri">Save settings</button></div></form>
  <div class="sheet pad stack"><h3>Backup</h3><p class="note">All data is stored in this browser. Download a backup regularly; restore it to move data to another computer.</p>
  <div class="row"><button class="btn" data-act="backup">Download backup</button><label class="btn" style="font-weight:500">Restore backup<input type="file" accept=".json,application/json" data-ch="restore" hidden></label><button class="btn ghost dan" data-act="reset">Reset to starting data</button></div></div>`;
}

/* =====================================================================
   RENDER AND EVENTS
   ===================================================================== */
function vSignIn() {
  return `<div class="signin"><form class="sheet pad stack" data-form="signin"><h1>Sign in</h1><p class="mute">Enter your 6-digit PIN.</p>
  <label>PIN<input id="si" name="pin" type="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required></label>
  <p class="err" id="si-err"></p><button class="btn pri">Sign in</button></form></div>`;
}
function updateBar() {
  const bar = document.getElementById('savebar'), n = UI.undo.length;
  bar.hidden = !(UI.role === 'user' && UI.project && n);
  if (n) document.getElementById('sb-n').textContent = `${n} change${n === 1 ? '' : 's'} since last save`;
}
let lastView = '';
function render() {
  const who = me();
  document.querySelectorAll('.roles button').forEach(b => { b.hidden = !can(b.dataset.role); b.setAttribute('aria-pressed', String(b.dataset.role === UI.role)); });
  document.querySelector('.roles').hidden = !who;
  document.getElementById('user').innerHTML = who ? `<span class="who">${esc(who.name)}</span><button class="btn ghost sm dan" data-act="signOut">Sign out</button>` : '';
  updateBar();
  if (!who) { app.classList.toggle('enter', lastView !== 'signin'); lastView = 'signin'; app.innerHTML = vSignIn(); document.getElementById('si').focus(); return; }
  const p = UI.project && D.project(UI.project);
  if (UI.project && !p) UI.project = null;
  const view = [UI.role, p ? p.id : '', UI.ptab, UI.admin].join('|');
  app.classList.toggle('enter', view !== lastView); lastView = view;
  keepFocus(() => { app.innerHTML = UI.role === 'proc' ? vProc() : UI.role === 'admin' ? vAdmin() : p ? vProject(p) : vProjects(); });
}
const curP = () => D.project(UI.project);
const findLine = el => { const p = curP(), s = p.sections.find(x => x.id === el.dataset.s); return { p, s, l: s && s.lines.find(x => x.id === el.dataset.l) }; };
const editable = p => { if (p.status === 'locked') { toast('This project is locked. Management can unlock it.'); return false; } return true; };
function setRole(r) {
  if (!can(r)) return;
  UI.role = r; UI.undo = [];
  render(); window.scrollTo(0, 0);
}
const by = () => (me() || {}).name || 'Unknown';

/* ---------- Activity log: every data change is diffed and recorded under the signed-in person ---------- */
const TOP = { projects: 'Project', materials: 'Material', analyses: 'Analysis', categories: 'Category', packages: 'Package', units: 'Unit', staff: 'Team', settings: 'Settings' };
const FIELD = { qty: 'Quantity', desc: 'Description', unitId: 'Unit', catId: 'Category', pkgId: 'Package', matId: 'Material', priceDate: 'Rates date', vat: 'VAT %', showEmpty: 'Show empty packages', lockedAt: 'Locked at', basis: 'Taking', refQty: 'Compared amount', ref: 'Compared with', sym: 'Symbol', lines: 'Items', sections: 'Packages', labor: 'Labor and other', materials: 'Materials', history: 'Price history' };
const SKIP = new Set(['id', 'snap', 'frozen', 'next', 'factor', 'analysisId']);
const LABEL = {
  'act:delLine': 'Removed an item', 'act:delSection': 'Removed a package', 'act:doDelSection': 'Removed a package', 'act:secUp': 'Moved a package', 'act:secDown': 'Moved a package',
  'act:doReprice': "Updated to today's prices", 'act:doLock': 'Printed and locked', 'act:doDelMaterial': 'Deleted material', 'act:doDelAnalysis': 'Deleted analysis', 'act:doDupAnalysis': 'Duplicated analysis',
  'act:doDelProject': 'Deleted project', 'act:doDelStaff': 'Removed team member', 'act:doDelCat': 'Deleted category', 'act:pkgUp': 'Reordered packages', 'act:pkgDown': 'Reordered packages',
  'act:doDelPkg': 'Deleted package', 'act:doDelUnit': 'Deleted unit', 'act:doReset': 'Reset to starting data', 'act:undo': 'Undid a change',
  'in:ldesc': 'Edited a description', 'in:lcode': 'Edited an item code', 'in:remarks': 'Edited remarks',
  'ch:lqty': 'Changed a quantity', 'ch:lrate': 'Changed a rate', 'ch:lunit': 'Changed a unit', 'ch:vat': 'Changed VAT', 'ch:showEmpty': 'Changed summary display',
  'form:project': 'Created project', 'form:addSection': 'Added a package', 'form:addLine': 'Added an item', 'form:material': 'Added material', 'form:material:edit': 'Edited material',
  'form:staff': 'Added team member', 'form:staff:edit': 'Edited team member', 'form:analysis': 'Saved analysis', 'form:unlock:edit': 'Unlocked project',
  'form:cat': 'Added category', 'form:cat:edit': 'Edited category', 'form:pkg': 'Added package', 'form:pkg:edit': 'Renamed package', 'form:unit': 'Added unit', 'form:unit:edit': 'Edited unit', 'form:settings': 'Saved settings'
};
const itemName = x => x && typeof x === 'object' ? String(x.no || x.code || (x.pkgId && (D.pkg(x.pkgId) || {}).name) || x.sym || x.name || x.title || (x.desc || '').slice(0, 50) || x.date || x.id || 'item') : String(x);
function showVal(k, v) {
  if (v == null || v === '') return v == null ? null : '';
  if (k === 'pin') return '•••••• (changed)';
  if (k === 'unitId' || k === 'ref') return D.sym(v);
  if (k === 'catId') return (D.cat(v) || {}).name || v;
  if (k === 'pkgId') return (D.pkg(v) || {}).name || v;
  if (k === 'matId') return (D.mat(v) || {}).code || v;
  if (typeof v === 'object') return Object.entries(v).filter(([kk, x]) => !SKIP.has(kk) && x != null && typeof x !== 'object').map(([kk, x]) => showVal(kk, x)).join(' · ').slice(0, 400);
  return String(v).slice(0, 1200);
}
function diff(a, b, path, out, k) {
  if (out.length > 150) { out.more = (out.more || 0) + 1; return; }
  if (Array.isArray(a) && Array.isArray(b)) {
    const key = (x, i) => (x && typeof x === 'object' ? x.id || x.date || i : i);
    const A = new Map(a.map((x, i) => [key(x, i), x])), B = new Map(b.map((x, i) => [key(x, i), x]));
    b.forEach((x, i) => { const kx = key(x, i); if (A.has(kx)) diff(A.get(kx), x, [...path, itemName(x)], out, k); else out.push({ path: [...path, itemName(x)].join(' › '), from: null, to: showVal(k, x) || 'Added' }); });
    a.forEach((x, i) => { if (!B.has(key(x, i))) out.push({ path: [...path, itemName(x)].join(' › '), from: showVal(k, x) || itemName(x), to: null }); });
    const ka = a.map(key).filter(x => B.has(x)), kb = b.map(key).filter(x => A.has(x));
    if (ka.join() !== kb.join()) out.push({ path: path.join(' › '), from: 'Previous order', to: 'New order' });
  } else if (a && b && typeof a === 'object' && typeof b === 'object') {
    new Set([...Object.keys(a), ...Object.keys(b)]).forEach(kk => { if (!SKIP.has(kk) && !(kk === 'history' && path[0] === 'Project')) diff(a[kk], b[kk], [...path, path.length ? FIELD[kk] || kk : TOP[kk] || kk], out, kk); });
  } else if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ path: path.join(' › '), from: a === undefined ? null : showVal(k, a), to: b === undefined ? null : showVal(k, b) });
}
function logEvent(what, changes = [], more = 0) {
  const m = me(); D.addLog({ id: uid('g'), at: D.nowISO(), by: m ? m.name : 'Unknown', byId: m ? m.id : null, panel: PANEL[UI.role] || 'Sign-in', what, changes, more }); D.save();
}
const dataJSON = () => { const { log, ...d } = S(); return JSON.stringify(d); };
function track(key, el, fn) {
  if (!me()) return fn();
  const pid = UI.role === 'user' && UI.project, pb = pid && JSON.stringify(D.project(pid) || null), before = dataJSON();
  const r = fn(), after = dataJSON();
  if (after === before) return r;
  const out = []; diff(JSON.parse(before), JSON.parse(after), [], out);
  const subj = (out[0] && out[0].path.split(' › ')[1]) || '', what = (LABEL[key] || 'Changed data') + (subj ? ` · ${subj}` : ''), last = S().log[S().log.length - 1];
  // Typing makes one entry per field and person: the first "before" is kept, the "after" follows the latest keystroke.
  if (key.startsWith('in:') && last && last.key === key + (el.id || '') && last.byId === UI.staffId && Date.now() - Date.parse(last.at) < 180000) {
    out.forEach(c => { const o = last.changes.find(x => x.path === c.path); if (o) o.to = c.to; else last.changes.push(c); }); D.save();
  } else { logEvent(what, out, out.more || 0); S().log[S().log.length - 1].key = key + (el.id || ''); D.save(); }
  if (pid && key !== 'act:undo' && pb !== JSON.stringify(D.project(pid) || null)) {
    const tag = key + (el.id || ''), top = UI.undo[UI.undo.length - 1];
    if (!(key.startsWith('in:') && top && top.tag === tag)) { UI.undo.push({ tag, p: pb }); if (UI.undo.length > 100) UI.undo.shift(); }
  }
  // A locked project is issued: nothing to undo, or Undo would silently unlock it.
  if (pid && (D.project(pid) || {}).status === 'locked') UI.undo = [];
  updateBar();
  return r;
}
async function makePdfs(p, which = 'both') {
  toast('Preparing PDFs…');
  try {
    const base = fileBase(p);
    if (which !== 'summary') download(await boqPdf(p), `${base}_BOQ.pdf`);
    if (which === 'both') await new Promise(r => setTimeout(r, 600));
    if (which !== 'boq') download(await summaryPdf(p), `${base}_Summary.pdf`);
    toast(which === 'both' ? 'Two PDFs downloaded: BOQ and package summary' : 'PDF downloaded');
  } catch (e) { console.error(e); toast(e.message || 'Could not make the PDF.'); }
}
function afterPrintModal(p) {
  modal(`<h2>${I.lock.replace('<svg', '<svg width="20" height="20" style="vertical-align:-3px"')} ${esc(p.no)} is locked</h2><p>Your browser is downloading two PDFs for the client. If one didn't arrive, download it again here.</p>
  <div class="stack"><button class="btn" data-act="pdfOne" data-w="boq">${I.print}Bill of quantities PDF</button><button class="btn" data-act="pdfOne" data-w="summary">${I.print}Package summary PDF</button></div>
  <div class="row end" style="margin-top:18px"><button class="btn pri" data-act="close">Done</button></div>`);
}
const swap = (arr, i, j) => { if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
const newDraft = () => ({ id: null, code: '', title: '', basis: 100, unitId: 'u_sft', desc: '', materials: [{ matId: '', qty: 1, unitId: '' }], labor: [{ name: 'Labor charges', qty: 100, unitId: 'u_sft', price: 0 }] });

const ACT = {
  home: () => { if (!me()) return; UI.role = landing(); UI.project = null; UI.undo = []; render(); },
  signOut: () => { logEvent('Signed out'); UI.staffId = null; UI.role = null; UI.project = null; UI.undo = []; try { sessionStorage.removeItem('hq-user'); } catch (e) { /* ignore */ } closeModal(); render(); },
  undo: () => { const f = UI.undo.pop(), p = curP(); if (!f || !p) return; const old = JSON.parse(f.p); S().projects = S().projects.map(x => (x.id === old.id ? old : x)); save(); render(); toast('Last change undone'); },
  saveP: () => { const p = curP(); UI.undo = []; save(); logEvent(`Saved project · ${p.no}`); updateBar(); toast('Saved'); },
  close: closeModal,
  /* user */
  newProject: mNewProject,
  openProject: el => { UI.project = el.dataset.id; UI.ptab = 'boq'; UI.undo = []; render(); window.scrollTo(0, 0); },
  backProjects: () => { UI.project = null; UI.undo = []; render(); },
  ptab: el => { UI.ptab = el.dataset.t; render(); },
  brk: el => { UI.open[el.dataset.id] = !UI.open[el.dataset.id]; render(); },
  descToggle: el => { UI.desc[el.dataset.id] = !UI.desc[el.dataset.id]; render(); },
  delLine: el => { const { p, s, l } = findLine(el); if (!editable(p)) return; s.lines = s.lines.filter(x => x !== l); save(); render(); },
  delSection: el => { const p = curP(); if (!editable(p)) return; const s = p.sections.find(x => x.id === el.dataset.s); if (s.lines.length) confirmBox('Remove this package?', `This removes ${D.pkg(s.pkgId)?.name || 'the package'} and its ${s.lines.length} item(s) from the project.`, 'doDelSection', 'Remove', `data-s="${s.id}"`); else { p.sections = p.sections.filter(x => x !== s); save(); render(); } },
  doDelSection: el => { const p = curP(); p.sections = p.sections.filter(x => x.id !== el.dataset.s); save(); closeModal(); render(); },
  secUp: el => { const p = curP(), i = p.sections.findIndex(x => x.id === el.dataset.s); swap(p.sections, i, i - 1); save(); render(); },
  secDown: el => { const p = curP(), i = p.sections.findIndex(x => x.id === el.dataset.s); swap(p.sections, i, i + 1); save(); render(); },
  reprice: () => { const p = curP(); if (!editable(p)) return; confirmBox("Update to today's prices?", `Every analysis item takes today's analysis and material prices. Typed rates stay as they are. The rates date changes from ${fmtDate(p.priceDate)} to ${fmtDate(today())}.`, 'doReprice', 'Update prices'); },
  doReprice: () => { const p = curP(), before = D.projectCalc(p).grand; D.repriceProject(p, by()); save(); closeModal(); render(); const d = D.projectCalc(p).grand - before; toast(`Repriced. Grand total ${d >= 0 ? 'up' : 'down'} ৳ ${money(Math.abs(d))}`); },
  xlsx: () => { const p = curP(); try { download(boqXlsx(p), `${fileBase(p)}.xlsx`); logEvent(`Downloaded Excel · ${p.no}`); toast('Excel file downloaded'); } catch (e) { toast(e.message); } },
  printLock: () => {
    const p = curP(); if (p.status === 'locked') { logEvent(`Downloaded PDFs · ${p.no}`); makePdfs(p); afterPrintModal(p); return; }
    const c = D.projectCalc(p), zero = c.sections.reduce((a, s) => a + s.lines.filter(l => !(+l.qty > 0)).length, 0), noDesc = c.sections.reduce((a, s) => a + s.lines.filter(l => !String(l.desc || '').trim()).length, 0);
    if (!c.sections.some(s => s.lines.length)) { toast('Add at least one item before printing.'); return; }
    modal(`<h2>Print and lock ${esc(p.no)}?</h2><p>Two PDFs will download: the bill of quantities and the package summary. The project then locks, with rates frozen at ${fmtDate(p.priceDate)} prices. Only management can unlock it.</p>
    ${zero || noDesc ? `<div class="banner warn" style="margin-top:16px">${I.unlock}<span>${[zero ? `${zero} item(s) have no quantity` : '', noDesc ? `${noDesc} item(s) have no description` : ''].filter(Boolean).join(' and ')}. Check before printing.</span></div>` : ''}
    <div class="row end" style="margin-top:20px"><button class="btn ghost" data-act="close">Cancel</button><button class="btn pri" data-act="doLock">${I.lock}Lock and download</button></div>`);
  },
  doLock: () => { const p = curP(); D.lockProject(p, by()); save(); render(); afterPrintModal(p); makePdfs(p); },
  pdfOne: el => { logEvent(`Downloaded ${el.dataset.w === 'boq' ? 'BOQ' : 'summary'} PDF · ${curP().no}`); makePdfs(curP(), el.dataset.w); },
  /* procurement */
  newMaterial: () => mMaterial(null),
  editMaterial: el => mMaterial(el.dataset.id),
  sort: el => { const k = el.dataset.k; UI.sort = { k, d: UI.sort.k === k ? -UI.sort.d : 1 }; render(); },
  hist: el => mHist(el.dataset.id),
  delMaterial: el => { const m = D.mat(el.dataset.id), u = materialUse(m.id); if (u.length) { toast(`Can't delete. Used in ${u.join(', ')}.`); return; } confirmBox(`Delete ${m.code}?`, `${m.name} leaves the price list. Its code ${m.code} won't be reused.`, 'doDelMaterial', 'Delete', `data-id="${m.id}"`); },
  doDelMaterial: el => { S().materials = S().materials.filter(m => m.id !== el.dataset.id); save(); closeModal(); render(); toast('Material deleted'); },
  /* admin */
  atab: el => { UI.admin = el.dataset.t; render(); },
  newAnalysis: () => { UI.draft = newDraft(); mAnalysis(); },
  editAnalysis: el => { UI.draft = clone(D.analysis(el.dataset.id)); mAnalysis(); },
  dupAnalysis: el => { const a = D.analysis(el.dataset.id); confirmBox(`Duplicate ${a.title}?`, `A copy of ${a.code} is created with its own code. You can rename and change it right after.`, 'doDupAnalysis', 'Duplicate', `data-id="${a.id}"`); },
  doDupAnalysis: el => {
    const a = D.analysis(el.dataset.id), codes = new Set(S().analyses.map(x => x.code.toUpperCase()));
    let n = 2; while (codes.has(`${a.code}-${n}`.toUpperCase())) n++;
    const c = { ...clone(a), id: uid('a'), code: `${a.code}-${n}`, title: `${a.title} (copy)` };
    S().analyses.splice(S().analyses.indexOf(a) + 1, 0, c); save(); render(); toast(`Duplicated as ${c.code}`);
    UI.draft = clone(c); mAnalysis();
  },
  dmAdd: () => { if (!S().materials.length) { toast('Add materials to the price list first.'); return; } UI.draft.materials.push({ matId: '', qty: 1, unitId: '' }); mAnalysis(); },
  dmDel: el => { UI.draft.materials.splice(+el.dataset.i, 1); mAnalysis(); },
  dlAdd: () => { UI.draft.labor.push({ name: '', qty: UI.draft.basis, unitId: UI.draft.unitId, price: 0 }); mAnalysis(); },
  dlDel: el => { UI.draft.labor.splice(+el.dataset.i, 1); mAnalysis(); },
  delAnalysis: () => confirmBox(`Delete analysis ${UI.draft.code}?`, 'Projects that already use it keep their copy. New items can no longer pick it.', 'doDelAnalysis', 'Delete', `data-id="${UI.draft.id}"`),
  doDelAnalysis: el => { S().analyses = S().analyses.filter(a => a.id !== el.dataset.id); save(); closeModal(); render(); toast('Analysis deleted'); },
  unlock: el => { const p = D.project(el.dataset.id); modal(`<h2>Unlock ${esc(p.no)}?</h2><p>Users can edit it again. Rates stay frozen at the last print unless someone reprices it.</p><form data-form="unlock" data-id="${p.id}"><label>Reason (saved in the project history)<input id="ul-r" name="reason" placeholder="Client asked to add partition P2 in meeting room"></label><div class="row end"><button type="button" class="btn ghost" data-act="close">Cancel</button><button class="btn pri">${I.unlock}Unlock</button></div></form>`, { focus: 'ul-r' }); },
  adminOpen: el => { UI.role = 'user'; UI.undo = []; UI.project = el.dataset.id; UI.ptab = 'boq'; render(); window.scrollTo(0, 0); },
  delProject: el => { const p = D.project(el.dataset.id); confirmBox(`Delete ${p.no}?`, `${p.name} and all its items will be removed for good.`, 'doDelProject', 'Delete', `data-id="${p.id}"`); },
  doDelProject: el => { S().projects = S().projects.filter(p => p.id !== el.dataset.id); save(); closeModal(); render(); toast('Project deleted'); },
  newStaff: () => isBoss() && mStaff(null), editStaff: el => isBoss() && mStaff(el.dataset.id),
  delStaff: el => { const m = S().staff.find(x => x.id === el.dataset.id); if (!isBoss() || !m || m.access === 'owner') return; confirmBox(`Remove ${m.name}?`, 'Their PIN stops working straight away. Everything they did stays in the activity log under their name.', 'doDelStaff', 'Remove', `data-id="${m.id}"`); },
  doDelStaff: el => { if (!isBoss()) return; S().staff = S().staff.filter(x => x.id !== el.dataset.id || x.access === 'owner'); save(); closeModal(); render(); },
  logView: el => mLog(el.dataset.id),
  logMore: () => { UI.logN += 100; render(); },
  newCat: () => mCat(null), editCat: el => mCat(el.dataset.id),
  delCat: el => { const c = D.cat(el.dataset.id), n = S().materials.filter(m => m.catId === c.id).length; if (n) { toast(`Can't delete. ${n} material(s) use ${c.name}. Move them first.`); return; } confirmBox(`Delete ${c.name}?`, 'The category and its prefix are removed.', 'doDelCat', 'Delete', `data-id="${c.id}"`); },
  doDelCat: el => { S().categories = S().categories.filter(c => c.id !== el.dataset.id); save(); closeModal(); render(); },
  newPkg: () => mPkg(null), editPkg: el => mPkg(el.dataset.id),
  pkgUp: el => { const i = S().packages.findIndex(k => k.id === el.dataset.id); swap(S().packages, i, i - 1); save(); render(); },
  pkgDown: el => { const i = S().packages.findIndex(k => k.id === el.dataset.id); swap(S().packages, i, i + 1); save(); render(); },
  delPkg: el => { const k = D.pkg(el.dataset.id), n = S().projects.filter(p => p.sections.some(s => s.pkgId === k.id)).length; if (n) { toast(`Can't delete. ${n} project(s) use ${k.name}.`); return; } confirmBox(`Delete ${k.name}?`, 'It disappears from the package list for new projects.', 'doDelPkg', 'Delete', `data-id="${k.id}"`); },
  doDelPkg: el => { S().packages = S().packages.filter(k => k.id !== el.dataset.id); save(); closeModal(); render(); },
  newUnit: () => mUnit(null), editUnit: el => mUnit(el.dataset.id),
  delUnit: el => mDelUnit(el.dataset.id),
  doDelUnit,
  backup: () => { logEvent('Downloaded a backup'); download(new Blob([JSON.stringify(S(), null, 1)], { type: 'application/json' }), `HIVE-Quant-backup-${today()}.json`); toast('Backup downloaded'); },
  reset: () => confirmBox('Reset to starting data?', 'Every project, price change, team member and setting in this browser is replaced with the demonstration data. The activity log is kept. Download a backup first.', 'doReset', 'Reset everything'),
  doReset: () => { try { localStorage.removeItem(D.KEY); } catch (e) { /* ignore */ } D.load(); UI.project = null; UI.undo = []; if (!me()) { UI.staffId = null; UI.role = null; } closeModal(); render(); toast('Starting data restored'); }
};

document.addEventListener('click', e => {
  const r = e.target.closest('.roles button'); if (r) { setRole(r.dataset.role); return; }
  if (e.target === ov) { closeModal(); return; }
  const t = e.target.closest('[data-act]'); if (!t) return;
  if (t.tagName === 'TR' && e.target.closest('button,input,select,textarea,a')) return;
  if (t.tagName === 'A') e.preventDefault();
  const f = ACT[t.dataset.act]; if (f) track('act:' + t.dataset.act, t, () => f(t, e));
});
document.addEventListener('input', e => { const t = e.target, k = t.dataset.in; if (k) track('in:' + k, t, () => onInput(t, k)); });
function onInput(t, k) {
  if (k === 'search') { UI.q = t.value; render(); return; }
  if (k === 'logq') { UI.logQ = t.value; UI.logN = 100; render(); return; }
  if (k === 'ldesc' || k === 'lcode') { const { p, l } = findLine(t); if (p.status === 'locked') return; l[k === 'ldesc' ? 'desc' : 'code'] = t.value; save(); return; }
  if (k === 'remarks') { const s = curP().sections.find(x => x.id === t.dataset.s); s.remarks = t.value; save(); return; }
  const d = UI.draft; if (!d) return;
  if (k === 'dt') d[t.dataset.k] = t.value;
  else if (k === 'dtn') { d[t.dataset.k] = t.value; mAnalysis(); }
  else if (k === 'dmn') { d.materials[+t.dataset.i][t.dataset.k] = t.value; mAnalysis(); }
  else if (k === 'dl') d.labor[+t.dataset.i][t.dataset.k] = t.value;
  else if (k === 'dln') { d.labor[+t.dataset.i][t.dataset.k] = t.value; mAnalysis(); }
}
document.addEventListener('change', e => { const t = e.target, k = t.dataset.ch; if (k) track('ch:' + k, t, () => onChange(t, k)); });
function onChange(t, k) {
  if (k === 'catf') { UI.cat = t.value; render(); }
  else if (k === 'logwho') { UI.logWho = t.value; UI.logN = 100; render(); }
  else if (k === 'lqty' || k === 'lrate' || k === 'lunit') { const { p, l } = findLine(t); if (!editable(p)) return; if (k === 'lunit') l.unitId = t.value; else l[k === 'lqty' ? 'qty' : 'rate'] = Math.max(0, +t.value || 0); if (k === 'lrate') l.frozen = null; save(); render(); }
  else if (k === 'vat') { const p = curP(); if (!editable(p)) return; p.vat = Math.max(0, +t.value || 0); save(); render(); }
  else if (k === 'showEmpty') { const p = curP(); p.showEmpty = t.checked; save(); render(); }
  else if (k === 'matCat') { const el = document.getElementById('codePreview'); if (el && t.value) el.innerHTML = `Code will be <b>${esc(D.nextMaterialCode(t.value))}</b>`; }
  else if (k === 'dm') { const l = UI.draft.materials[+t.dataset.i], m = D.mat(t.value); l.matId = t.value; l.unitId = m ? m.unitId : ''; mAnalysis(); }
  else if (k === 'dlu') { UI.draft.labor[+t.dataset.i].unitId = t.value; mAnalysis(); }
  else if (k === 'dtu') { UI.draft.unitId = t.value; mAnalysis(); }
  else if (k === 'unitMode') { document.getElementById('um-rel').hidden = t.value !== 'rel'; document.getElementById('um-base').hidden = t.value !== 'base'; }
  else if (k === 'udBase') { UI.unitDel.base = t.value; renderUnitDel(); }
  else if (k === 'udRef') { UI.unitDel.refs[t.dataset.id] = t.value; renderUnitDel(); }
  else if (k === 'restore') {
    const f = t.files && t.files[0]; if (!f) return;
    f.text().then(txt => { const d = JSON.parse(txt); if (!d || !Array.isArray(d.materials) || !Array.isArray(d.units) || !Array.isArray(d.projects)) throw new Error('bad'); D.replaceData(d); logEvent(`Restored a backup · ${f.name}`); UI.project = null; UI.undo = []; if (!me()) { UI.staffId = null; UI.role = null; } render(); toast('Backup restored'); })
      .catch(() => toast("That file isn't a HIVE Quant backup."));
  }
}
document.addEventListener('submit', e => {
  const f = e.target, kind = f.dataset.form; if (!kind) return; e.preventDefault();
  if (kind === 'signin') { signIn(f); return; }
  track('form:' + kind + (f.dataset.id ? ':edit' : ''), f, () => onSubmit(f, kind));
});
function signIn(f) {
  const pin = new FormData(f).get('pin').trim(), m = D.people().find(x => x.pin === pin);
  if (!m) { logEvent('Failed sign-in attempt'); document.getElementById('si-err').textContent = 'That PIN is not recognised.'; f.reset(); return; }
  UI.staffId = m.id; try { sessionStorage.setItem('hq-user', m.id); } catch (e) { /* ignore */ }
  UI.role = landing(); UI.project = null; UI.undo = []; logEvent('Signed in'); render(); toast(`Welcome, ${m.name}`);
}
function onSubmit(f, kind) {
  const v = Object.fromEntries(new FormData(f)), s = S();
  switch (kind) {
    case 'project': {
      const p = { id: uid('p'), no: D.nextProjectNo(), name: v.name.trim(), client: v.client.trim(), site: v.site.trim(), date: v.date, priceDate: v.date, vat: +s.settings.vat || 0, status: 'draft', lockedAt: null, showEmpty: false, sections: [], history: [{ at: D.nowISO(), what: 'Created', by: by() }] };
      if (s.packages[0]) p.sections.push({ id: uid('s'), pkgId: s.packages[0].id, remarks: '', lines: [] });
      s.projects.push(p); save(); closeModal(); UI.project = p.id; UI.ptab = 'boq'; render(); window.scrollTo(0, 0); break;
    }
    case 'addSection': { const p = curP(); if (!editable(p)) return; p.sections.push({ id: uid('s'), pkgId: v.k, remarks: '', lines: [] }); save(); render(); break; }
    case 'addLine': {
      const p = curP(); if (!editable(p)) return; const sec = p.sections.find(x => x.id === f.dataset.s);
      const line = v.a === 'custom' ? { id: uid('l'), analysisId: null, code: '', desc: '', unitId: 'u_ls', qty: 1, rate: 0, snap: null, frozen: null } : D.newLineFromAnalysis(D.analysis(v.a));
      sec.lines.push(line); save(); render();
      const el = document.getElementById(v.a === 'custom' ? `d-${line.id}` : `q-${line.id}`); if (el) { el.focus(); el.select && el.select(); }
      break;
    }
    case 'material': {
      const pr = +v.price;
      // Prices only move forward: a backdated price would silently change drafts already priced on that day.
      if (!v.date || v.date < today()) { document.getElementById('m-err').textContent = 'The effective date cannot be earlier than today.'; return; }
      if (f.dataset.id) {
        const m = D.mat(f.dataset.id), changed = pr !== D.priceOn(m.id, v.date) || !m.history.some(h => h.date <= v.date);
        Object.assign(m, { name: v.name.trim(), catId: v.catId, unitId: v.unitId });
        if (changed) { m.history = m.history.filter(h => h.date !== v.date); m.history.push({ date: v.date, price: pr, by: by() }); }
        toast(changed ? `${m.code}: ৳ ${money(pr)} from ${fmtDate(v.date)}` : `${m.code} saved`);
      } else { const c = D.cat(v.catId); const code = D.nextMaterialCode(c.id); c.next++; s.materials.push({ id: uid('m'), code, name: v.name.trim(), catId: c.id, unitId: v.unitId, history: [{ date: v.date, price: pr, by: by() }] }); toast(`Added ${code}`); }
      save(); closeModal(); render(); break;
    }
    case 'staff': {
      if (!isBoss()) return;
      const pin = v.pin.trim(), code = v.code.trim().toUpperCase(), err = document.getElementById('st-err'), id = f.dataset.id, cur = id && s.staff.find(x => x.id === id);
      if (!/^\d{6}$/.test(pin)) { err.textContent = 'The PIN must be exactly 6 digits.'; return; }
      if (D.people().some(x => x.pin === pin && x.id !== id)) { err.textContent = 'This PIN is already taken. Choose another.'; return; }
      if (D.people().some(x => x.code.toUpperCase() === code && x.id !== id)) { err.textContent = `Staff ID ${code} is already used.`; return; }
      const access = cur && cur.access === 'owner' ? 'owner' : v.access;
      if (!ROLES[access] || access === 'dev') { err.textContent = 'Choose what this person can access.'; return; }
      if (cur) Object.assign(cur, { code, name: v.name.trim(), pin, access }); else s.staff.push({ id: uid('st'), code, name: v.name.trim(), pin, access });
      save(); closeModal(); render(); toast('Team updated'); break;
    }
    case 'analysis': {
      const d = UI.draft, err = document.getElementById('a-err'), code = d.code.trim().toUpperCase();
      if (!code || !d.title.trim()) { err.textContent = 'Add a code and a title.'; return; }
      if (s.analyses.some(a => a.code.toUpperCase() === code && a.id !== d.id)) { err.textContent = `Code ${code} is already used. Codes must be unique.`; return; }
      if (!(+d.basis > 0)) { err.textContent = 'The taking quantity must be above zero.'; return; }
      const a = { ...d, code, title: d.title.trim(), desc: d.desc, basis: +d.basis, materials: d.materials.filter(l => D.mat(l.matId)).map(l => ({ matId: l.matId, qty: +l.qty || 0, unitId: l.unitId || D.mat(l.matId).unitId })), labor: d.labor.filter(l => l.name.trim() || +l.price).map(l => ({ name: l.name.trim() || 'Charges', qty: +l.qty || 0, unitId: l.unitId, price: +l.price || 0 })) };
      if (d.id) s.analyses = s.analyses.map(x => (x.id === d.id ? a : x)); else { a.id = uid('a'); s.analyses.push(a); }
      save(); closeModal(); render(); toast(`Saved analysis ${code}`); break;
    }
    case 'unlock': { const p = D.project(f.dataset.id); D.unlockProject(p, v.reason.trim(), by()); save(); closeModal(); render(); toast(`${p.no} unlocked`); break; }
    case 'cat': {
      const pre = (v.prefix || '').trim().toUpperCase();
      if (s.categories.some(c => c.prefix === pre && c.id !== f.dataset.id)) { toast(`Prefix ${pre} is taken. Pick another.`); return; }
      if (f.dataset.id) Object.assign(D.cat(f.dataset.id), { name: v.name.trim(), prefix: pre }); else s.categories.push({ id: uid('c'), name: v.name.trim(), prefix: pre, next: 1 });
      save(); closeModal(); render(); break;
    }
    case 'pkg': { if (f.dataset.id) D.pkg(f.dataset.id).name = v.name.trim(); else s.packages.push({ id: uid('k'), name: v.name.trim() }); save(); closeModal(); render(); break; }
    case 'unit': {
      const err = document.getElementById('un-err'), symv = v.sym.trim();
      if (s.units.some(u => u.sym.toLowerCase() === symv.toLowerCase() && u.id !== f.dataset.id)) { err.textContent = `${symv} already exists.`; return; }
      const mode = f.dataset.id ? (D.unit(f.dataset.id).type === 'Package' ? 'pack' : D.isBase(D.unit(f.dataset.id)) ? 'base' : 'rel') : v.mode;
      let u = f.dataset.id ? D.unit(f.dataset.id) : { id: uid('u_') };
      if (mode === 'rel') {
        const r = D.unit(v.ref), q = +v.refQty;
        if (!r || !(q > 0)) { err.textContent = 'Enter how many of the compared unit make one of this unit.'; return; }
        if (f.dataset.id && dependsOn(r.id, u.id)) { err.textContent = `${r.sym} is defined using ${u.sym}. Pick another unit.`; return; }
        Object.assign(u, { sym: symv, name: v.name.trim(), type: r.type, ref: r.id, refQty: q, factor: q * r.factor });
      } else if (mode === 'base') {
        if (f.dataset.id) Object.assign(u, { sym: symv, name: v.name.trim() });
        else { const tn = (v.type || '').trim(); if (!tn) { err.textContent = 'Name the new type, such as Time.'; return; } if (s.units.some(x => x.type.toLowerCase() === tn.toLowerCase())) { err.textContent = `${tn} already exists. Compare with one of its units instead.`; return; } Object.assign(u, { sym: symv, name: v.name.trim(), type: tn, factor: 1, ref: null, refQty: null }); }
      } else Object.assign(u, { sym: symv, name: v.name.trim(), type: 'Package', factor: null, ref: null, refQty: null });
      if (!f.dataset.id) s.units.push(u);
      if (u.type !== 'Package') recomputeFactors(u.type);
      save(); closeModal(); render(); toast(`Saved unit ${symv}`); break;
    }
    case 'settings': { Object.assign(s.settings, { company: v.company.trim(), email: v.email.trim(), phone: v.phone.trim(), address: v.address.trim(), vat: +v.vat || 0, prefix: (v.prefix || 'HQ').trim().toUpperCase() }); save(); render(); toast('Settings saved'); break; }
  }
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !ov.hidden) closeModal(); });
render();
