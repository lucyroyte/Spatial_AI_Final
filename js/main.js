// UI wiring: toolbar actions, click selection, attribute panel, status display.
import { Model, RULES } from './model.js';
import { View } from './view.js';
import { loadLayout } from './layout.js';
import { drawRobotMap, ROBOT_COLORS, batteryColor, drawParkBase } from './monitor.js';
import { OVERLAYS, LANDMARK_COLORS } from './knowledge.js';
import { setupDesigner } from './designer-ui.js';
import { setupTour } from './tour.js';
import { renderThumbs } from './thumbs.js';
import { trialEnvs, withSigns } from './econ-plan.js';
import { costs, defaults } from './econ-costs.js';

const $ = (id) => document.getElementById(id);
let layout;
try { layout = await loadLayout('data/park.json'); } catch (err) {
  $('loading').textContent = `Could not load the park data: ${err.message}`;
  throw err;
}
const model = new Model(layout);
const view = new View($('scene'), model);
let selection = null; // { kind, id }
let playing = null, speed = 1;

const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
const inches = (v) => `${fmt(v)}″`;
const pt = (p) => `(${fmt(p.x)}, ${fmt(p.y)}) ft`;
const regionName = (id) => model.byId[id]?.name || (id && id.startsWith('B') ? `Boat ${id}` : id || '—');

function toast(msg, ok = false) {
  if (!msg) return;
  const el = document.createElement('div');
  el.className = `toast${ok ? ' ok' : ''}`;
  el.textContent = msg;
  $('toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; }, 2800);
  setTimeout(() => el.remove(), 3300);
  while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
}

function selected() { return selection ? model.get(selection.id) : null; }

// Click selects. Double-click (or the panel's Zoom in, or Z) on someone or
// something that moves flies the camera down to it and follows it; clearing
// the selection flies back to where you were.
const FLY_DIST = { person: 30, dog: 24, boat: 44, mower: 38, steward: 34, skimmer: 40 };
function zoomIn() {
  if (!selection || !FLY_DIST[selection.kind]) return;
  view.flyTo(selection.id, FLY_DIST[selection.kind]);
  renderInspector();
}
function select(ref) {
  selection = ref && model.get(ref.id) ? ref : null;
  if (!selection) view.flyBack();
  else if (view.follow && view.follow.id !== selection.id) view.follow = null;
  renderInspector();
  updateButtons();
}

// ---------- attribute panel ----------
// The toolbar's actions for a selected thing, repeated in its panel.
const CONTEXT_ACTIONS = {
  person: [['addDog', 'Add dog'], ['changeActivity', 'Change activity'], ['goBoating', 'Go boating'], ['dropLitter', 'Drop litter'], ['removePerson', 'Remove']],
  fence: [['breakFence', 'Break fence']],
  lawn: [['mowLawn', 'Mow'], ['reseedLawn', 'Reseed'], ['toggleLawn', 'Open/close']],
};

// Only rebuilt when the selection changes, so a click isn't lost to a re-render.
let actionsFor = null;
function renderActions(e) {
  const key = e ? e.kind : null;
  if (key === actionsFor) return;
  actionsFor = key;
  const acts = e && CONTEXT_ACTIONS[e.kind];
  $('insp-actions').hidden = !acts;
  $('insp-actions').innerHTML = acts ? acts.map(([a, t]) => `<button data-act="${a}">${t}</button>`).join('') : '';
}

function renderInspector() {
  const open = new Set([...document.querySelectorAll('#insp-body details[open] > summary')].map((x) => x.textContent));
  renderInspectorInner();
  for (const d of document.querySelectorAll('#insp-body details')) if (open.has(d.querySelector('summary')?.textContent)) d.open = true;
}
function renderInspectorInner() {
  const e = selected();
  renderActions(e);
  $('insp-close').hidden = !e;
  $('inspector').classList.toggle('empty', !e);
  if (!e) {
    view.setTrack(null); view.setDistance(null);
    $('insp-kind').textContent = 'Nothing selected';
    $('insp-body').innerHTML = '<p class="muted"><b>Click</b> a person, dog, boat, robot, lawn, fence or litter to see it here. <b>Double-click</b> someone who moves to zoom in and follow; <b>Esc</b> zooms back out.</p>';
    return;
  }
  if (e.kind === 'person' && e.plan) { renderPerson(e); return; }
  view.setTrack(null);
  renderCard(e);
}

// Every other kind of thing gets the same sectioned panel as a visitor:
// where it is, what it is doing, and its state, with details folded away.
const ftx = (v) => `${Math.round(v).toLocaleString()} ft`;
const ROBOT_NAMES = { mower: 'Mower robot', steward: 'Steward robot', skimmer: 'Skimmer robot' };
function whereRows(p, loc) {
  const L = model.layout, c = L.cellAt(p);
  const rows = [];
  if (loc !== undefined) rows.push(['Place', loc]);
  rows.push(['Coordinates', `${fmt(p.x, 0)}, ${fmt(p.y, 0)} ft`]);
  if (c >= 0) rows.push(['Grid cell', `col ${c % L.cols}, row ${Math.floor(c / L.cols)}`]);
  return rows;
}
const pct = (v) => ({ bar: Math.max(0, Math.min(100, v)) });
function robotTarget(r) {
  const m = model;
  if (r.state === 'returning') { const h = m.home(r); return { label: 'Base', p: h }; }
  if (r.kind === 'mower' && r.targetLawn) { const l = m.byId[r.targetLawn]; return { label: l.name, p: l.anchor }; }
  if (r.kind === 'steward' && r.target) {
    if (r.target.type === 'fence') { const f = m.fences.find((x) => x.id === r.target.id); return f && { label: `Fence ${f.id}`, p: { x: (f.a.x + f.b.x) / 2, y: (f.a.y + f.b.y) / 2 } }; }
    if (r.target.type === 'woods') { const q = r.route.length ? r.route[r.route.length - 1] : r; return { label: 'Weeds in the Ramble', p: q }; }
    const l = m.litter.find((x) => x.id === r.target.id); return l && { label: `Litter ${l.id}`, p: l };
  }
  if (r.kind === 'skimmer' && r.target) {
    if (r.target.type === 'litter') { const l = m.litter.find((x) => x.id === r.target.id); return l && { label: `Floating litter ${l.id}`, p: l }; }
    const c = m.layout.grid.cells[r.target.id];
    return { label: `Duckweed ${c.id} (${fmt(m.duckweed[r.target.id], 0)}%)`, p: c };
  }
  return null;
}
function knowSection(e) {
  if (!e.mind) return null;
  const k = (e.mind.known / model.kcells) * 100;
  return { h: 'What they know', rows: [['Park seen', `${fmt(k, 1)}%`], { bar: k, cls: 'b-know' }, ['Landmarks', e.mind.landmarks.length], ['Others met', e.mind.others.size]] };
}
function cardFor(e) {
  const k = e.kind, S = [], flags = [];
  let title = e.name || e.id, badge = null, dist = null;
  const water = (v) => [['Standing water', inches(v)]];
  if (k === 'mower' || k === 'steward' || k === 'skimmer') {
    title = `${ROBOT_NAMES[k]} ${e.id}`;
    badge = e.state + (e.recalled && e.state !== 'docked' ? ' · parking' : '');
    S.push({ h: 'Where', rows: whereRows(e, k === 'skimmer' ? 'The Lake' : regionName(e.location)) });
    const t = robotTarget(e);
    const job = [['Doing', model.taskText(e)]];
    if (k === 'steward') job.push(['Role', { general: 'fences, litter, weeds', fence: 'fence fixer', litter: 'litter picker', weeds: 'weeder' }[e.role]]);
    S.push({ h: 'Job', rows: job });
    const straight0 = t && t.p ? Math.hypot(t.p.x - e.x, t.p.y - e.y) : 0;
    if (t && t.p && straight0 > 6) {
      const straight = Math.hypot(t.p.x - e.x, t.p.y - e.y);
      let route = null;
      if (e.route && e.route.length) { route = 0; let a = e; for (const b of e.route) { route += Math.hypot(b.x - a.x, b.y - a.y); a = b; } }
      dist = { from: e, to: t.p, route: e.route || [] };
      const rows = [[['ln dash'], 'Straight line', ftx(straight)]];
      if (route != null && route > straight * 1.02) rows.push([['ln solid'], 'Its route', ftx(route)]);
      S.push({ h: `To ${t.label}`, rows });
    }
    S.push({ h: 'Battery', rows: [['Charge', `${fmt(e.battery, 0)}%`], { bar: e.battery, cls: e.battery < 25 ? 'b-low' : 'b-ok' }, ['Driven', ftx(e.distance)]] });
    const kn = knowSection(e); if (kn) S.push(kn);
    if (e.price) S.push({ h: 'Details', fold: true, rows: [['Price', `$${e.price / 1000}k`]] });
    if (e.note) flags.push([e.note]);
  } else if (k === 'person') {
    const ps = e.personality, often = (v) => (v > 0.5 ? 'often' : v > 0.15 ? 'sometimes' : 'rarely');
    title = `Person ${e.id}`; badge = e.activity;
    S.push({ h: 'Where', rows: whereRows(e, regionName(e.location)) });
    S.push({ h: 'Habits', fold: true, rows: [['Litters', often(ps.litterbug)], ['Breaks fences', often(ps.fenceHopper)], ['Feeds the ducks', ps.duckFeeder ? 'yes' : 'no'], ['Reports problems', ps.reporter ? 'yes' : 'no'], ['Dog', e.dogId || 'none']] });
  } else if (k === 'dog') {
    const o = model.person(e.ownerId);
    title = `Dog ${e.id}`;
    S.push({ h: 'Where', rows: whereRows(e, regionName(e.location)) });
    if (o) { dist = { from: e, to: o, route: [] }; S.push({ h: `Owner ${e.ownerId}`, rows: [[['ln dash'], 'Distance', `${fmt(Math.hypot(o.x - e.x, o.y - e.y))} ft`], ['Leash', 'stays within 6 ft']] }); }
    S.push({ h: 'Habits', fold: true, rows: [['Digs holes', e.personality.digger ? 'yes' : 'no']] });
  } else if (k === 'boat') {
    title = `Boat ${e.id}`; badge = e.state === 'returning' ? 'returning' : 'rowing';
    S.push({ h: 'Where', rows: whereRows(e, 'The Lake') });
    S.push({ h: 'Moving', rows: [['Heading', `${fmt(((90 - (e.heading * 180) / Math.PI) % 360 + 360) % 360, 0)}°`], ['Speed', `${fmt(e.speed)} ft/step`], ['Rowers', e.rowers.join(', ') || 'none']] });
  } else if (k === 'lawn') {
    badge = e.status;
    const people = model.peopleIn(e.id).length, dogs = model.dogsIn(e.id).length, cap = model.lawnCapacity(e);
    S.push({ h: 'Where', rows: [...whereRows(e.anchor), ['Area', `${Math.round(e.area).toLocaleString()} sq ft`], ['Elevation', Number.isFinite(e.elevationFt) ? `${Math.round(e.elevationFt)} ft` : e.elevation]] });
    S.push({ h: 'Condition', rows: [['Grass height', inches(e.grassHeight)], { bar: (e.grassHeight / RULES.NEEDS_MOWING) * 70, cls: e.grassHeight > RULES.NEEDS_MOWING ? 'b-low' : 'b-ok' }, ['Wear', `${fmt(e.wear)}%`], { bar: e.wear, cls: e.wear > RULES.NEEDS_RESEEDING ? 'b-low' : 'b-warn' }, ...water(e.standingWater)] });
    S.push({ h: 'Use', rows: [['People', `${people} of ${cap}`], { bar: cap ? (people / cap) * 100 : 0, cls: 'b-know' }, ['Dogs', dogs]] });
    if (e.status === 'reseeding' && !e.pendingReseed) flags.push([`Reseeding: ${e.reseedTimer} min left`]);
    if (e.grassHeight > RULES.NEEDS_MOWING) flags.push(['Needs mowing']);
    if (e.wear > RULES.NEEDS_RESEEDING) flags.push(['Needs reseeding', true]);
    if (e.overflow) flags.push(['Flooded by lake overflow', true]);
    else if (e.standingWater > RULES.PERSON_MAX_WATER) flags.push(['Over 3″ of water: closed to people', true]);
    const mower = model.mowers.find((m) => m.targetLawn === e.id);
    if (mower) flags.push([`${mower.id} ${mower.state}${mower.note ? ` · ${mower.note}` : ''}`]);
  } else if (k === 'path') {
    S.push({ h: 'Where', rows: [['Width', `${e.width} ft`], ['Elevation', Number.isFinite(e.elevationFt) ? `${Math.round(e.elevationFt)} ft` : e.elevation], ['Borders', [...model.layout.adj[e.id]].map(regionName).join(', ')]] });
    S.push({ h: 'Condition', rows: water(e.standingWater) });
    if (e.overflow) flags.push(['Flooded by lake overflow', true]);
    else if (e.standingWater > RULES.PERSON_MAX_WATER) flags.push(['Over 3″ of water: closed to people', true]);
  } else if (k === 'woods') {
    const broken = model.fences.filter((f) => f.status === 'broken').length;
    S.push({ h: 'Condition', rows: [['Weed cover', `${fmt(e.weedCover)}%`], { bar: e.weedCover, cls: e.weedCover > 50 ? 'b-low' : 'b-warn' }, ['Broken fences', `${broken} of ${model.fences.length}`]] });
    S.push({ h: 'Inside now', rows: [['People', model.peopleIn('woods').length], ['Robots', model.stewards.filter((s) => s.location === 'woods').length], ['Area', `${Math.round(e.area).toLocaleString()} sq ft`]] });
  } else if (k === 'lake') {
    const lvl = e.waterLevel;
    S.push({ h: 'Water', rows: [['Level', `${lvl >= 0 ? '+' : ''}${inches(lvl)} vs rim`], ['Duckweed', `${fmt(model.duckweedCover())}%`], { bar: model.duckweedCover(), cls: model.duckweedCover() > 35 ? 'b-low' : 'b-warn' }] });
    S.push({ h: 'On the water', rows: [['Boats', model.boats.length], ['Floating litter', model.litter.filter((l) => l.location === 'lake').length], ['Area', `${Math.round(e.area).toLocaleString()} sq ft`]] });
    if (model.lakeOverflowing()) flags.push(['Overflowing: boats cannot launch', true]);
  } else if (k === 'fence') {
    title = `Fence ${e.id}`; badge = e.status;
    const mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
    S.push({ h: 'Where', rows: [...whereRows(mid), ['Length', `${fmt(Math.hypot(e.b.x - e.a.x, e.b.y - e.a.y))} ft`]] });
    const st = model.stewards.find((x) => x.target?.type === 'fence' && x.target.id === e.id);
    if (st) flags.push([`${st.id} ${st.state}${st.note ? ` · ${st.note}` : ''}`]);
  } else if (k === 'gate') {
    S.push({ h: 'Where', rows: [...whereRows(e.position), ['Used by', 'steward robots only']] });
  } else if (k === 'landing') {
    S.push({ h: 'Where', rows: [...whereRows(e.position), ['Connects', `${regionName(e.pathId)} ↔ The Lake`]] });
    if (model.lakeOverflowing()) flags.push(['Lake overflowing: no launches', true]);
  } else if (k === 'litter') {
    title = `${e.type === 'hole' ? 'Hole' : e.type === 'poop' ? 'Dog poop' : 'Litter'} ${e.id}`;
    S.push({ h: 'Where', rows: whereRows(e, regionName(e.location)) });
    S.push({ h: 'What', rows: [['Type', e.type === 'hole' ? 'hole dug by a dog' : e.type === 'poop' ? 'dog poop' : 'trash']] });
  } else if (k === 'center') {
    const here = model.robots().filter((r) => r.state === 'docked' || r.state === 'charging');
    S.push({ h: 'Where', rows: [...whereRows(e.position), ['Skimmer dock', `${fmt(e.dock.x, 0)}, ${fmt(e.dock.y, 0)} ft`]] });
    S.push({ h: 'Fleet', rows: [['Robots', model.robots().length], ['Spent', `$${model.fleetCost() / 1000}k of $${model.budget / 1000}k`], { bar: (model.fleetCost() / model.budget) * 100, cls: 'b-warn' }, ['Here now', here.length ? here.map((r) => r.id).join(', ') : 'none'], ['Charging', `${RULES.BATTERY.charge}% per minute`]] });
    flags.push(['Click the building or press M for the monitor']);
  }
  return { title, badge, sections: S, flags, dist };
}
function renderCard(e) {
  const c = cardFor(e);
  const esc = (s) => String(s).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  view.setDistance(c.dist);
  $('inspector').classList.add('person');
  $('insp-kind').innerHTML = `${esc(c.title)}${c.badge ? ` <i class="act gen">${esc(c.badge)}</i>` : ''}`;
  const following = view.follow?.id === e.id, knowing = view.knowledge.mode === 'agent';
  const btns = [];
  if (FLY_DIST[e.kind]) btns.push(`<button data-zoom="${following ? 'out' : 'in'}">${following ? 'Zoom out' : 'Follow'}</button>`);
  if (e.mind) btns.push(`<button data-know class="${knowing ? 'on' : ''}">${knowing ? 'Hide their map' : 'Their map'}</button>`);
  const row = (r) => {
    if (!Array.isArray(r)) return `<div class="pbar ${r.cls || ''}"><i style="width:${Math.max(0, Math.min(100, r.bar))}%"></i></div>`;
    if (Array.isArray(r[0])) return `<div class="pv-row"><span><i class="${r[0][0]}"></i>${esc(r[1])}</span><b>${esc(r[2])}</b></div>`;
    return `<div class="pv-row"><span>${esc(r[0])}</span><b>${esc(r[1])}</b></div>`;
  };
  $('insp-body').innerHTML =
    (btns.length ? `<div class="pv-btns${btns.length === 1 ? ' one' : ''}">${btns.join('')}</div>` : '') +
    (c.flags.length ? `<div class="pv-flags">${c.flags.map(([t, bad]) => `<span class="flag${bad ? ' bad' : ''}">${esc(t)}</span>`).join('')}</div>` : '') +
    c.sections.map((sec) => sec.fold
      ? `<details class="pv"><summary>${esc(sec.h)}</summary>${sec.rows.map(row).join('')}</details>`
      : `<section class="pv"><h4>${esc(sec.h)}</h4>${sec.rows.map(row).join('')}</section>`).join('');
}

function renderLog() {
  $('log').innerHTML = model.log.slice(0, 30).map((l) => `<li><b>${l.t}</b>${l.text.replace(/[&<>]/g, '')}</li>`).join('');
}

function renderStatus() {
  const rain = model.weather.rainIntensity, lvl = model.lake.waterLevel;
  $('st-rain').textContent = rain;
  $('st-lake').textContent = `${lvl >= 0 ? '+' : '−'}${fmt(Math.abs(lvl))}″ ${lvl > 0 ? 'over rim' : 'below rim'}`;
  $('st-lake').classList.toggle('alert', lvl > 0);
  const bar = $('st-lake-bar');
  bar.style.width = `${Math.max(0, Math.min(100, ((lvl + 10) / 24) * 100))}%`;
  bar.classList.toggle('over', lvl > 0);
  $('st-step').textContent = $('tb-clock').textContent = `Day ${model.day.number} · ${model.clock()}`;
  $('st-duck').textContent = `${fmt(model.duckweedCover(), 0)}%`;
  $('st-weed').textContent = `${fmt(model.woods.weedCover, 0)}%`;
  for (const b of document.querySelectorAll('[data-action="setRain"]')) b.classList.toggle('on', b.dataset.rain === model.weather.rainIntensity);
  renderGoal();
  renderVisitors();
}

function renderGoal() {
  const share = model.dayShares(), now = model.day.now, d = now.detail;
  const lawnsBad = model.lawns.filter((l) => l.grassHeight > RULES.NEEDS_MOWING || l.wear > RULES.NEEDS_RESEEDING || l.standingWater > RULES.PERSON_MAX_WATER).length;
  const why = {
    lawns: `${Math.round(now.lawnShare * 100)}% of lawn area tidy (need 80%)${lawnsBad ? ` · ${lawnsBad} need mowing, reseeding or are flooded` : ''}`,
    woods: `weeds ${fmt(model.woods.weedCover, 0)}% (≤50) · ${d.broken} broken fences (≤3) · ${d.woodsMess} litter (≤3)`,
    lake: `duckweed ${fmt(model.duckweedCover(), 0)}% (≤35) · ${d.lakeMess} floating litter (≤3)`,
  };
  const names = { lawns: 'Lawns', woods: 'Woods', lake: 'Lake' };
  $('goal').innerHTML = ['lawns', 'woods', 'lake'].map((k) => {
    const v = Math.round(share[k] * 100);
    return `<div class="goal-row"><span>${names[k]}</span><span class="bar"><i class="${v < 60 ? 'low' : ''}" style="width:${v}%"></i><b></b></span><span class="now ${now[k] ? 'ok' : 'bad'}">${v}%</span><span class="why">${now[k] ? 'presentable now' : 'not presentable'}: ${why[k]}</span></div>`;
  }).join('');
  const kinds = ['mower', 'steward', 'skimmer'].map((k) => {
    const all = model.robots().filter((r) => r.kind === k), out = all.filter((r) => model.deployed(r) || r.state === 'returning').length;
    return `${out}/${all.length} ${k}s`;
  });
  $('fleet').textContent = `$${model.fleetCost() / 1000}k of $${model.budget / 1000}k`;
  $('controller').textContent = `${model.autoRobots ? '' : 'Off. '}${kinds.join(' · ')} out. ${model.controllerNote}`;
  $('history').textContent = model.history.length ? `Past days: ${model.history.slice(-5).map((h) => `day ${h.day} ${h.met ? 'met' : 'missed'}`).join(', ')}` : '';
  $('btn-auto').textContent = `Auto: ${model.autoRobots ? 'on' : 'off'}`;
  $('btn-auto').classList.toggle('on', model.autoRobots);
}

function renderVisitors() {
  const v = model.visitorStats(), pc = (x) => `${Math.round(x * 100)}%`;
  $('visitors').innerHTML = `<div>${v.inPark} in the park: ${v.exploring} exploring, ${v.heading} heading to a place, ${v.returning} going back</div>` +
    `<div>They know ${pc(v.known)} of the park each, on average. Robots share a map of ${pc(v.fleetKnown)}; ${v.reported} problems reported.</div>` +
    (v.left ? `<div>${v.left} have left: ${pc(v.places)} of their places seen, ${pc(v.allSeen)} saw them all, ${pc(v.onTime)} on time · ${Math.round(v.minutes)} min, ${Math.round(v.distance).toLocaleString()} ft walked</div>` : '<div class="muted">No one has finished a visit yet.</div>');
}

let treesBeforeOverlay = null;
let lastPerception = null;
function setOverlay(mode) {
  view.knowledge.setMode(mode);
  // Maps read better from above without the tree canopy.
  if (mode !== 'off' && treesBeforeOverlay === null) { treesBeforeOverlay = view.trees.visible; view.setTreesVisible(false); }
  if (mode === 'off' && treesBeforeOverlay !== null) { view.setTreesVisible(treesBeforeOverlay); treesBeforeOverlay = null; }
  $('btn-trees').classList.toggle('on', view.trees.visible);
  const perceiving = mode !== 'off';
  $('stage-explore').classList.toggle('on', !perceiving);
  $('stage-perceive').classList.toggle('on', perceiving);
  $('stage-explore').setAttribute('aria-pressed', String(!perceiving));
  $('stage-perceive').setAttribute('aria-pressed', String(perceiving));
  $('perceive-controls').hidden = true; // replaced by the panel on the left
  $('perceive-card').hidden = !perceiving;
  for (const b of document.querySelectorAll('#perceive-card [data-overlay]')) b.classList.toggle('on', b.dataset.overlay === mode);
  if (perceiving) lastPerception = mode;
  $('overlay').value = mode;
  $('overlay-key').innerHTML = {
    agent: `<div class="mk"><h5>On their map</h5><ul>
      <li><i style="background:#1c222c"></i>Not seen yet</li><li><i style="background:#dc3c3c"></i>Blocked</li>
      <li><i style="background:#3c82eb"></i>Water</li><li><i style="background:#ffe65a"></i>In view now</li></ul>
      <h5>Pins: what they remember</h5><ul class="one">${Object.entries({ start: 'Where they came in', place: 'A place to visit', hindrance: 'In the way', issue: 'Needs fixing', affordance: 'Helps (signpost, gap)', patrol: 'Patrol point' }).map(([k, t]) => `<li><i class="pin" style="background:${LANDMARK_COLORS[k]}"></i>${t}</li>`).join('')}</ul>
      <p><b>×</b> Another agent, where they last saw them</p></div>`,
    fleet: 'Dark: no robot has seen it yet. Robots merge maps when they charge.',
    paths: 'Every step any visitor or robot has walked. Darker red: more steps.',
    landmarks: 'Where agents saved landmarks: places, hindrances, issues and signposts. Darker: more agents.',
    shared: 'How many of the visitors in the park know each spot. Darker blue: most of them.',
    off: '',
  }[mode] || '';
  $('pc-key').innerHTML = mode === 'agent' ? $('overlay-key').innerHTML : '';
  if (mode === 'agent' && !(selected() && selected().mind)) toast('Select a person or robot to see what it knows.');
  renderInspector();
}

function updateButtons() {
  const e = selected();
  for (const b of document.querySelectorAll('[data-needs]')) b.disabled = !e || e.kind !== b.dataset.needs;
  // Say what the grey buttons are waiting for, or whom they act on now.
  const ask = { person: 'Click a person on the map to:', lawn: 'Click a lawn on the map to:', fence: 'Click a fence in the Ramble to:' };
  for (const l of document.querySelectorAll('.needs-label')) {
    const on = e && e.kind === l.dataset.for;
    l.classList.toggle('ready', !!on);
    l.textContent = on ? `For ${e.name || e.id}:` : ask[l.dataset.for];
  }
}

// ---------- actions ----------
function advance() {
  for (let i = speed; i > 0; i--) model.advance();
  for (const a of model.alerts) toast(a);
  if (selection && !model.get(selection.id)) select(null);
  renderLog();
}

function run(action, btn) {
  const e = selected();
  let res = { ok: true };
  switch (action) {
    case 'addPerson': res = model.addPerson(); break;
    case 'removePerson': res = model.removePerson(e); select(null); break;
    case 'addDog': res = model.addDog(e); break;
    case 'changeActivity': res = model.changeActivity(e); break;
    case 'goBoating': res = model.goBoating(e); break;
    case 'dropLitter': res = model.dropLitter(e); break;
    case 'breakFence': res = model.breakFence(e); break;
    case 'mowLawn': res = model.mowLawn(e); break;
    case 'reseedLawn': res = model.reseedLawn(e); break;
    case 'toggleLawn': res = model.toggleLawn(e); break;
    case 'addMower': res = model.addRobotAction('mower'); break;
    case 'addSteward': res = model.addRobotAction('steward'); break;
    case 'addSkimmer': res = model.addRobotAction('skimmer'); break;
    case 'addVisitors': res = model.addVisitors(25); break;
    case 'rain': res = model.cycleRain(); break;
    case 'setRain': {
      let n = 0;
      while (model.weather.rainIntensity !== btn.dataset.rain && n++ < 3) res = model.cycleRain();
      break;
    }
    case 'advance': advance(); break;
    case 'play':
      if (playing) { clearInterval(playing); playing = null; }
      else playing = setInterval(advance, 140);
      $('btn-play').textContent = playing ? '❚❚ Pause' : '▶ Play';
      $('btn-play').classList.toggle('on', !!playing);
      break;
    case 'speed':
      speed = Number(btn?.dataset.speed) || 1;
      for (const b of document.querySelectorAll('[data-action="speed"]')) b.classList.toggle('on', b === btn);
      if (speed > 1 && !playing) run('play');
      break;
    case 'auto': res = model.toggleAuto(); break;
    case 'monitor': setMonitor($('monitor').hidden); break;
    case 'evolve': designer.open(true, 'manual'); break;
    case 'rvp': setRvp(true); break;
    case 'about': setAbout($('about').hidden); break;
    case 'trees': view.setTreesVisible(!view.trees.visible); $('btn-trees').classList.toggle('on', view.trees.visible); break;
    case 'reset': model.reset(); $('budget').value = model.budget / 1000; select(null); toast('Example scene restored.', true); break;
  }
  if (res && !res.ok) toast(res.msg);
  else if (res && res.msg) toast(res.msg, true);
  if (res && res.entity && ['addPerson', 'addMower', 'addSteward', 'addSkimmer'].includes(action)) select({ kind: res.entity.kind, id: res.entity.id });
  if (action === 'reset') setOverlay(view.knowledge.mode);
  renderLog();
  renderInspector();
}

document.querySelectorAll('#toolbar [data-action], #timebar [data-action], #left-rail [data-action], #viewbar [data-action]').forEach((b) => b.addEventListener('click', () => run(b.dataset.action, b)));
$('insp-close').addEventListener('click', () => select(null));
$('insp-body').addEventListener('click', (ev) => {
  if (ev.target.closest('[data-know]')) setOverlay(view.knowledge.mode === 'agent' ? 'off' : 'agent');
  const z = ev.target.closest('[data-zoom]');
  if (z && z.dataset.zoom === 'in') zoomIn();
  else if (z) { view.flyBack(); renderInspector(); }
});
$('insp-actions').addEventListener('click', (ev) => { const b = ev.target.closest('[data-act]'); if (b) run(b.dataset.act); });

// ---------- about and the environment designer ----------
// On arrival only "what this is"; the ? button opens "how to use it",
// with what this is one step back.
let aboutWelcome = false;
function setAbout(open, welcome = false) {
  aboutWelcome = welcome;
  $('about').hidden = !open;
  $('about').classList.toggle('welcome', welcome);
  $('btn-about').classList.toggle('on', open);
  // On arrival: just the question; the ? button opens the whole thing.
  if (open) aboutStep(1);
}
$('about-close').addEventListener('click', () => setAbout(false));
// "Show me": the how-to, step by step, on the real screen.
const tourCards = [...document.querySelectorAll('#about-step-2 .about-grid > section')].map((sec, k) => {
  const go = document.createElement('button');
  go.className = 'tour-go'; go.textContent = 'Show me where ›';
  go.addEventListener('click', () => { setAbout(false); tour.start(k); });
  sec.appendChild(go);
  return { title: sec.querySelector('h3').textContent, html: sec.querySelector('p').innerHTML };
});
const tour = setupTour({ cards: tourCards, onOpen() { if ($('designer') && !$('designer').hidden) $('designer-close').click(); if (!$('rvp').hidden) setRvp(false); } });
$('about-tour').addEventListener('click', () => { setAbout(false); tour.start(0); });
// From the welcome page, Start exploring walks through the buttons one step at a time.
$('about-start').addEventListener('click', () => { const first = aboutWelcome; setAbout(false); if (first) tour.start(0); });
// Two steps: what this is, then how to use it.
function aboutStep(n) {
  $('about-step-1').hidden = n !== 1; $('about-step-2').hidden = n !== 2;
  const label1 = document.querySelector('#about-step-1 .step-label'), label2 = document.querySelector('#about-step-2 .step-label');
  label1.textContent = aboutWelcome ? 'What this is' : 'Step 1 of 2 · What this is';
  label2.textContent = 'Step 2 of 2 · How to use it';
  $('about-back').hidden = n !== 2; $('about-tour').hidden = n !== 2;
  $('about-next').hidden = n !== 1;
  $('about-start').hidden = n !== 2;
  $('about').scrollTop = 0;
}
// On arrival, Next goes straight into the step-by-step tour on the real screen.
$('about-next').addEventListener('click', () => { if (aboutWelcome) { setAbout(false); tour.start(0); } else aboutStep(2); });
$('about-back').addEventListener('click', () => aboutStep(1));
// Everyone starts with what this is; close it to start.
setAbout(true, true);
const designer = setupDesigner({
  model, toast,
  preview(p) { view.setInsets(84, p ? Math.min(700, innerWidth - 520) + 100 : 84); view.setEnvPreview(p); if (!p) view.flyBack(); },
  openInPark(env, label) {
    model.reset(env);
    $('budget').value = model.budget / 1000;
    select(null);
    setOverlay(view.knowledge.mode);
    renderLog();
    if (!playing) run('play');
    toast(`${label} is now running in the park. Reset returns to the example scene.`, true);
  },
});
$('overlay').innerHTML = Object.entries(OVERLAYS).map(([k, t]) => `<option value="${k}">${t}</option>`).join('');
$('stage-explore').addEventListener('click', () => setOverlay('off'));
$('stage-perceive').addEventListener('click', () => setOverlay(lastPerception || (selected()?.mind ? 'agent' : 'shared')));
$('scene-preset').addEventListener('change', (ev) => {
  if (ev.target.value !== 'overview') setOverlay('off');
  view.setScenePreset(ev.target.value);
});
$('overlay').addEventListener('change', (ev) => setOverlay(ev.target.value));
for (const b of document.querySelectorAll('#perceive-card [data-overlay]')) b.addEventListener('click', () => setOverlay(b.dataset.overlay));

// ---------- robot center monitor ----------
let monitorT = null;
function setMonitor(open) {
  if (!open && centerTrip) { centerTrip = false; view.flyBack(); }
  $('monitor').hidden = !open;
  view.showTrails = open;
  if (view.centerCta) view.centerCta.visible = !open;
  $('btn-monitor').classList.toggle('on', open);
  if (open) renderMonitor();
}
function renderMonitor() {
  const sel = selected();
  monitorT = drawRobotMap($('mon-map').getContext('2d'), model, 480, 450, { selectedId: sel && sel.id, pad: 10 });
  const robots = model.robots();
  const count = (k) => robots.filter((r) => r.kind === k).length;
  const charging = robots.filter((r) => r.state === 'charging' || r.state === 'docked').length;
  $('mon-summary').textContent = `${model.clock()} · ${count('mower')} mowers, ${count('steward')} stewards, ${count('skimmer')} skimmers · ${charging} at the center · fleet $${model.fleetCost() / 1000}k of $${model.budget / 1000}k`;
  const roles = { general: 'steward', fence: 'fence fixer', litter: 'litter picker', weeds: 'weeder' };
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  $('mon-table').tBodies[0].innerHTML = robots.map((r) => `<tr data-id="${r.id}" class="${sel && sel.id === r.id ? 'sel' : ''}">
    <td class="rid"><i style="background:${ROBOT_COLORS[r.kind]}"></i>${r.id}<small>${r.kind === 'steward' ? roles[r.role] : r.kind} · ${regionName(r.location)}</small></td>
    <td>${esc(model.taskText(r))}<br><small class="muted">${Math.round(r.distance).toLocaleString()} ft driven</small></td>
    <td><div class="batt"><i style="width:${r.battery}%;background:${batteryColor(r.battery)}"></i></div><span>${Math.round(r.battery)}%</span></td></tr>`).join('');
}
function followRobot(id) {
  const r = model.get(id);
  if (!r) return;
  select({ kind: r.kind, id: r.id });
  view.focus(r.x, r.y, 320);
  renderMonitor();
}
$('monitor-close').addEventListener('click', () => setMonitor(false));
$('mon-table').addEventListener('click', (ev) => { const tr = ev.target.closest('tr[data-id]'); if (tr) followRobot(tr.dataset.id); });
$('mon-map').addEventListener('click', (ev) => {
  if (!monitorT) return;
  const c = ev.currentTarget, rect = c.getBoundingClientRect();
  const x = ((ev.clientX - rect.left) / rect.width) * c.width, y = ((ev.clientY - rect.top) / rect.height) * c.height;
  let best = null, bd = 14;
  for (const r of model.robots()) { const d = Math.hypot(monitorT.X(r.x) - x, monitorT.Y(r.y) - y); if (d < bd) { bd = d; best = r; } }
  if (best) followRobot(best.id);
});
$('budget').addEventListener('change', (ev) => {
  const v = Math.max(0, Number(ev.target.value) || 0) * 1000;
  model.setBudget(v);
  if (v < model.fleetCost()) toast(`The fleet already costs $${model.fleetCost() / 1000}k; no more robots will be bought until it's under budget.`);
  renderStatus();
});

// Click to select (ignore drags used for orbiting).
let down = null;
const canvas = view.renderer.domElement;
canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY }; });
canvas.addEventListener('pointerup', (ev) => {
  if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 5) return;
  const ref = view.pick(ev.clientX, ev.clientY);
  select(ref);
  if (ref && ref.monitor) openCenter();
});
canvas.addEventListener('dblclick', (ev) => {
  const ref = view.pick(ev.clientX, ev.clientY);
  if (!ref || !FLY_DIST[ref.kind]) return;
  select(ref);
  zoomIn();
});
window.addEventListener('keydown', (ev) => {
  if (ev.target.matches('input, select, button, summary') && ev.key !== 'Escape') return;
  if (ev.key === 'f' && selected()) { const e = selected(); const p = e.anchor || e.position || e; view.focus(p.x, p.y); }
  if (ev.key === ' ') { ev.preventDefault(); run('play'); }
  if (ev.key === 'Escape') {
    if (!$('rvp').hidden) setRvp(false);
    else if (!$('designer').hidden) designer.open(false);
    else if (!$('about').hidden) setAbout(false);
    else if (!$('monitor').hidden) setMonitor(false);
    else select(null);
  }
  if (ev.key === 'm') run('monitor');
  if (ev.key === 'z') zoomIn();
  if (ev.key === 'k' && selected()?.mind) setOverlay(view.knowledge.mode === 'agent' ? 'off' : 'agent');
});

// ---------- loop ----------
let last = performance.now(), panelTick = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  view.update(dt, selection);
  view.render();
  panelTick += dt;
  if (panelTick > 0.2) { panelTick = 0; renderStatus(); if (selection) renderInspector(); if (!$('monitor').hidden) renderMonitor(); }
  requestAnimationFrame(frame);
}
renderStatus(); renderLog(); updateButtons();
renderInspector();

$('loading').remove();
requestAnimationFrame(frame);

// Handles for tests and the console.
window.__model = model;
window.__view = view;
window.__select = select;
window.__overlay = setOverlay;

// ---------- side panels ----------
// Icon bars on both edges; each icon opens its panel beside it (one per
// side). The selection panel on the right opens by itself when something
// is selected.
const openPanel = { left: null, right: 'live' };
function showPanel(side, key) {
  openPanel[side] = openPanel[side] === key ? null : key;
  const rail = $(side === 'left' ? 'left-rail' : 'right-rail');
  for (const c of rail.querySelectorAll('[data-panel]')) c.classList.toggle('active', c.dataset.panel === openPanel[side]);
  for (const b of document.querySelectorAll(`#icons-${side} [data-open]`)) b.classList.toggle('on', b.dataset.open === openPanel[side]);
}
for (const side of ['left', 'right']) for (const b of document.querySelectorAll(`#icons-${side} [data-open]`)) b.addEventListener('click', () => showPanel(side, b.dataset.open));
openPanel.right = null; showPanel('right', 'live');
showPanel('left', 'who'); // start with the robots-or-crew question open
function railInsets() { view.setInsets(84, 84); }
window.addEventListener('resize', railInsets);
railInsets();
view.fitCamera();

// Clicking the robot center flies there first, then opens its monitor;
// closing the monitor flies back out.
function openCenter() {
  view.flyToCenter(() => { setMonitor(true); centerTrip = true; });
}
let centerTrip = false;
window.addEventListener('open-monitor', openCenter);

renderThumbs();

// ---------- Robots vs. People, inside the site ----------
// The comparison page runs in a frame over the park, styled to match.
function setRvp(open) {
  if (open && !$('rvp-frame').src) $('rvp-frame').src = 'economics.html?embed=1';
  $('rvp').hidden = !open;
  $('stage-rvp').classList.toggle('on', open);
  $('stage-rvp').setAttribute('aria-pressed', String(open));
  if (open) {
    designer.open(false); setMonitor(false);
    for (const id of ['stage-explore', 'stage-perceive']) $(id).classList.remove('on');
  } else setOverlay(view.knowledge.mode);
}
$('stage-rvp').addEventListener('click', () => setRvp($('rvp').hidden));
$('rvp-close').addEventListener('click', () => setRvp(false));
$('stage-explore').addEventListener('click', () => setRvp(false));
$('stage-perceive').addEventListener('click', () => setRvp(false));
$('btn-design').addEventListener('click', () => setRvp(false));

// "Watch in 3D": add a button under each side of the comparison (inside the
// frame, without changing that page) that loads the same trial here: the
// same seed, week of weather, visitors and robot budget, with a human crew
// or the robot fleet.
function addWatchButtons() {
  const doc = $('rvp-frame').contentDocument;
  if (!doc || doc.getElementById('w3d-style')) return;
  const st = doc.createElement('style'); st.id = 'w3d-style';
  st.textContent = `.w3d { margin: 8px 0 0; display: inline-flex; align-items: center; gap: 6px; font: 600 13px system-ui, sans-serif;
    padding: 7px 12px; border-radius: 9px; cursor: pointer; color: #fff; border: 0; }
    #side-humans .w3d { background: var(--humans); } #side-robots .w3d { background: var(--robots); }
    .w3d:hover { filter: brightness(1.08); }`;
  doc.head.appendChild(st);
  for (const side of ['humans', 'robots']) {
    const fig = doc.getElementById(`side-${side}`);
    if (!fig) continue;
    const b = doc.createElement('button');
    b.className = 'w3d';
    b.innerHTML = `Watch the ${side === 'humans' ? 'human crew' : 'robot fleet'} in 3D →`;
    b.title = 'Load this trial into the 3D park';
    b.addEventListener('click', () => watchTrial(doc, side));
    fig.appendChild(b);
  }
}
function watchTrial(doc, workforce) {
  const trial = Number(doc.querySelector('#trial-tabs [aria-selected="true"]')?.dataset.trial || 1);
  const num = (id, d) => { const v = Number(doc.getElementById(id)?.value); return Number.isFinite(v) && v > 0 ? v : d; };
  const job = trialEnvs({ visitors: num('vis', 30), budget: num('budget', 150), crewMax: num('crew', 10) })
    .find((j) => j.trial === trial && j.env.workforce === workforce);
  setRvp(false);
  model.reset(withSigns(job.env, model));
  $('budget').value = model.budget / 1000;
  select(null);
  setOverlay('off');
  renderLog();
  if (!playing) run('play');
  toast(`Trial ${trial} with the ${workforce === 'humans' ? 'human crew (hi-vis vests)' : 'robot fleet'} is now running in the park. Reset returns to the example.`, true);
}
$('rvp-frame').addEventListener('load', () => { try { addWatchButtons(); } catch (e) { console.warn(e); } });

// ---------- area cameras ----------
// Six fixed cameras on the places where things happen, each with a line on
// who is there and what needs doing.
const camAreas = () => {
  const L = model.layout, sight = (n) => (L.sights || []).find((s) => s.name === n);
  const lawn = (n) => model.lawns.find((l) => l.name === n);
  const areas = [
    { name: 'Cedar Hill', lawn: lawn('Cedar Hill') },
    { name: 'The Lake', at: model.lake.anchor || L.lake.anchor, dist: 320, lake: true },
    { name: 'The Ramble', at: L.woods.anchor || { x: 120, y: 250 }, dist: 220, woods: true },
    { name: 'Robot Center', at: view.buildingPos, dist: 130 },
    { name: 'Boathouse Lawn', lawn: lawn('Boathouse Lawn'), dist: 170 },
    { name: 'Bethesda Terrace', at: sight('Bethesda Terrace') },
  ];
  return areas.map((a) => ({ ...a, at: a.at || a.lawn?.anchor })).filter((a) => a.at);
};
let camCells = [];
const near = (list, p, r) => list.filter((e) => Math.hypot(e.x - p.x, e.y - p.y) < r);
function camStatus(a) {
  const R = a.woods ? 260 : 170;
  const ppl = near(model.people, a.at, R).length;
  const bots = near(model.robots(), a.at, R);
  const mess = near(model.litter, a.at, R).length;
  const bits = [];
  if (ppl) bits.push(`${ppl} visitor${ppl === 1 ? '' : 's'}`);
  for (const r of bots.slice(0, 2)) bits.push(`${r.id} ${r.state}`);
  if (mess) bits.push(`${mess} litter`);
  let level = mess > 3 ? 'bad' : mess > 0 ? 'warn' : 'ok', label = mess > 3 ? 'Messy' : mess > 0 ? 'Litter' : 'Clean';
  const l = a.lawn && model.lawns.find((x) => x.id === a.lawn.id);
  if (a.lawn && !l) bits.push(`now ${{ pond: 'a pond', grove: 'woods' }[model.land?.[a.lawn.id]] || 'changed'}`);
  if (l) {
    if (l.status !== 'open') { level = 'warn'; label = l.status === 'flooded' ? 'Flooded' : 'Closed'; }
    else if (l.grassHeight > 12) { level = level === 'bad' ? 'bad' : 'warn'; label = 'Needs mowing'; }
    bits.push(`grass ${l.grassHeight.toFixed(0)}″`);
  }
  if (a.lake) {
    const dw = Math.round(model.duckweedCover()), sk = model.robots().filter((r) => r.kind === 'skimmer');
    bits.length = 0;
    bits.push(`duckweed ${dw}%`, `${sk.length} skimmer${sk.length === 1 ? '' : 's'}`);
    const boats = model.boats.length; if (boats) bits.push(`${boats} boat${boats === 1 ? '' : 's'}`);
    level = dw > 35 ? 'warn' : 'ok'; label = dw > 35 ? 'Duckweed' : 'Clear';
  }
  if (a.woods) { const b = model.fences.filter((f) => f.status === 'broken').length; if (b) { level = 'warn'; label = `${b} broken fence${b === 1 ? '' : 's'}`; } }
  return { text: bits.join(' · ') || 'quiet', level, label };
}
function renderCams() {
  camCells.forEach(({ a, foot }) => {
    const st = camStatus(a);
    foot.innerHTML = `<b>${a.name}</b><span>${st.text}</span><i class="pill ${st.level}">${st.label}</i>`;
  });
  const lit = model.litter.length, broken = model.fences.filter((f) => f.status === 'broken').length;
  const longGrass = model.lawns.filter((l) => l.grassHeight > 12).length, closed = model.lawns.filter((l) => l.status !== 'open').length;
  const busy = model.robots().filter((r) => !['idle', 'docked', 'charging'].includes(r.state)).length;
  $('cams-stats').innerHTML = [
    ['Time', `Day ${model.day.number} · ${model.clock()}`], ['Visitors', model.people.length], ['Robots working', `${busy} of ${model.robots().length}`],
    ['Litter on the ground', lit], ['Broken fences', broken], ['Lawns needing a mow', longGrass], ['Lawns closed or flooded', closed], ['Duckweed', `${Math.round(model.duckweedCover())}%`],
  ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  const todo = [];
  if (broken) todo.push(`${broken} broken fence${broken === 1 ? '' : 's'} in the Ramble`);
  if (lit) todo.push(`${lit} piece${lit === 1 ? '' : 's'} of litter, poop or holes`);
  for (const l of model.lawns.filter((x) => x.grassHeight > 12).slice(0, 4)) todo.push(`Mow ${l.name} (${l.grassHeight.toFixed(0)}″)`);
  if (model.duckweedCover() > 35) todo.push('Skim duckweed on the Lake');
  $('cams-todo').innerHTML = todo.length ? todo.map((t) => `<li>${t}</li>`).join('') : '<li class="done">Nothing to fix. Robots are on top of it.</li>';
}
// Where each camera stands and what it looks at, on a small map of the park.
// Matches view.setAreaCams: each camera sits south-west of its area, looking
// north-east at it.
let camHover = -1;
function drawCamMap() {
  const c = $('cams-map'); if (!c || !camCells.length) return;
  // Drawn at the size it is shown, so the numbers stay readable.
  const k0 = Math.max(1, devicePixelRatio || 1), cw = c.clientWidth || 260;
  c.width = Math.round(cw * k0); c.height = Math.round(cw * 0.88 * k0);
  const g = c.getContext('2d'), W = c.width, H = c.height, s = k0;
  const T = drawParkBase(g, model.layout, W, H, 6 * s);
  camCells.forEach(({ a }, i) => {
    const d = a.dist || 150, k = d / Math.hypot(0.42, 0.62, 0.66);
    const cx = a.at.x - 0.42 * k, cy = a.at.y - 0.66 * k;            // the camera, on the ground plan
    const X = T.X(a.at.x), Y = T.Y(a.at.y), CX = T.X(cx), CY = T.Y(cy);
    const ang = Math.atan2(Y - CY, X - CX), len = Math.max(Math.hypot(X - CX, Y - CY) * 1.6, 34 * s), half = 0.38;
    const on = i === camHover;
    // The field of view, as a wedge from the camera.
    g.beginPath(); g.moveTo(CX, CY);
    g.arc(CX, CY, len, ang - half, ang + half); g.closePath();
    g.fillStyle = on ? 'rgba(159, 224, 176, 0.55)' : 'rgba(159, 224, 176, 0.22)'; g.fill();
    g.strokeStyle = on ? '#9fe0b0' : 'rgba(159, 224, 176, 0.6)'; g.lineWidth = (on ? 1.8 : 1) * s; g.stroke();
    // The camera itself, numbered.
    g.beginPath(); g.arc(CX, CY, (on ? 11 : 9) * s, 0, Math.PI * 2);
    g.fillStyle = on ? '#9fe0b0' : '#1f3d2e'; g.fill();
    g.strokeStyle = '#f4f1e6'; g.lineWidth = 1.5 * s; g.stroke();
    g.fillStyle = on ? '#1f3d2e' : '#fff'; g.font = `700 ${9.5 * s}px "DM Sans", system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(i + 1).padStart(2, '0'), CX, CY + 0.5 * s);
    // The hovered one names its area.
    if (on) {
      g.font = `600 ${11 * s}px "DM Sans", system-ui, sans-serif`;
      const tw = g.measureText(a.name).width + 12 * s, lx = Math.min(W - tw - 4 * s, Math.max(4 * s, X - tw / 2)), ly = Math.max(4 * s, Y - 26 * s);
      g.fillStyle = '#f4f1e6'; g.beginPath(); g.roundRect(lx, ly, tw, 18 * s, 9 * s); g.fill();
      g.fillStyle = '#1f3d2e'; g.textAlign = 'left'; g.fillText(a.name, lx + 6 * s, ly + 9.5 * s);
    }
  });
}
function setCams(open) {
  $('cams').hidden = !open;
  $('btn-cams').classList.toggle('on', open);
  if (!open) { view.setAreaCams(null); camCells = []; return; }
  setRvp(false); designer.open(false); setMonitor(false);
  const grid = $('cams-grid');
  grid.innerHTML = '';
  camCells = camAreas().map((a, i) => {
    const el = document.createElement('div');
    el.className = 'cam';
    el.innerHTML = `<i class="tag">CAM ${String(i + 1).padStart(2, '0')}</i><div class="view"></div><footer></footer>`;
    el.addEventListener('click', () => { setCams(false); view.focus(a.at.x, a.at.y, 320); });
    el.addEventListener('mouseenter', () => { camHover = i; drawCamMap(); });
    el.addEventListener('mouseleave', () => { camHover = -1; drawCamMap(); });
    grid.appendChild(el);
    return { a, el, view: el.querySelector('.view'), foot: el.querySelector('footer') };
  });
  view.setAreaCams(camCells.map(({ a, view: v }) => ({ x: a.at.x, y: a.at.y, dist: a.dist, el: v })));
  renderCams();
  drawCamMap();
}
$('btn-cams').addEventListener('click', () => setCams($('cams').hidden));
$('cams-close').addEventListener('click', () => setCams(false));
window.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && !$('cams').hidden) setCams(false); });
setInterval(() => { if (!$('cams').hidden) renderCams(); }, 500);

// ---------- who keeps the park ----------
// The robots vs. people question, in the park itself: the same week of
// weather and visitors (trial 1), kept up by the robot fleet or a human
// crew, with what it has cost so far.
let whoChosen = null;
function keepBy(workforce) {
  const job = trialEnvs({ budget: Number($('budget').value) || 150 }).find((j) => j.trial === 1 && j.env.workforce === workforce);
  model.reset(withSigns(job.env, model));
  whoChosen = workforce;
  $('budget').value = model.budget / 1000;
  select(null); renderLog();
  for (const b of document.querySelectorAll('[data-who]')) b.classList.toggle('on', b.dataset.who === workforce);
  $('who-note').textContent = workforce === 'humans'
    ? 'Crew in hi-vis vests, 8-hour shifts. Same week as the robots.'
    : 'Mowers, stewards and skimmers. Same week as the crew.';
  if (!playing) run('play');
  renderLive();
}
for (const b of document.querySelectorAll('[data-who]')) b.addEventListener('click', () => keepBy(b.dataset.who));
const A = defaults();
const money = (v) => (v >= 1000 ? `$${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : `$${Math.round(v)}`);
function renderLive() {
  let c = null;
  try { c = costs(model.econSnapshot(true), A); } catch (e) { /* no ledger yet */ }
  const who = model.workforce === 'humans' ? 'human crew' : 'robot fleet';
  $('live-who').textContent = `· ${who}`;
  $('lv-cost').textContent = c && Number.isFinite(c.total) ? money(c.total) : '$0';
  $('lv-co2').textContent = c && Number.isFinite(c.co2) ? `${Math.round(c.co2)} kg` : '0 kg';
  // Lawn area in good shape right now: mown, not worn out, not flooded, no litter.
  $('lv-lawns').textContent = `${Math.round(model.presentable().lawnShare * 100)}%`;
  $('lv-litter').textContent = model.litter.length;
  $('live-card').style.setProperty('--tone', model.workforce === 'humans' ? '#1f5fd1' : '#d4561c');
  // Robot-only controls step aside while a human crew keeps the park.
  const crew = model.workforce === 'humans';
  document.body.classList.toggle('crew', crew);
  if (crew) {
    const on = model.robots().filter((r) => r.human && !['docked', 'off'].includes(r.state)).length;
    $('crew-count').innerHTML = `<i class="dot"></i><b>${on}</b><span>crew on site</span>`;
  }
  for (const b of document.querySelectorAll('[data-who]')) b.classList.toggle('on', whoChosen ? b.dataset.who === model.workforce : false);
}
setInterval(renderLive, 400);
renderLive();

// View switch above the park (replaces the dropdown).
for (const b of document.querySelectorAll('#viewbar [data-view]')) b.addEventListener('click', () => {
  if (!$('cams').hidden) setCams(false);
  const sel = $('scene-preset'); sel.value = b.dataset.view; sel.dispatchEvent(new Event('change'));
});
function markView() {
  const camsOn = !$('cams').hidden;
  for (const b of document.querySelectorAll('#viewbar [data-view]')) b.classList.toggle('on', !camsOn && b.dataset.view === $('scene-preset').value);
}
$('scene-preset').addEventListener('change', markView);
$('btn-cams').addEventListener('click', () => setTimeout(markView));
$('cams-close').addEventListener('click', () => setTimeout(markView));

// "What they've seen" lives in the view switch; the top-bar Perceive tab is gone.
$('btn-seen').addEventListener('click', () => {
  if (!$('cams').hidden) setCams(false);
  if (view.knowledge.mode !== 'off') { setOverlay('off'); markSeen(); return; }
  const sel = $('scene-preset');
  if (sel.value !== 'overview') { sel.value = 'overview'; sel.dispatchEvent(new Event('change')); }
  setOverlay(lastPerception || (selected()?.mind ? 'agent' : 'shared'));
  markSeen();
});
function markSeen() {
  const on = view.knowledge.mode !== 'off';
  $('btn-seen').classList.toggle('on', on);
  if (on) for (const b of document.querySelectorAll('#viewbar [data-view]')) b.classList.remove('on');
  else markView();
}
for (const b of document.querySelectorAll('#viewbar [data-view]')) b.addEventListener('click', () => { if (view.knowledge.mode !== 'off') setOverlay('off'); setTimeout(markSeen); });
for (const b of document.querySelectorAll('#perceive-card [data-overlay]')) b.addEventListener('click', () => setTimeout(markSeen));

// ---------- a visitor, in sections ----------
// Two kinds of position (the named place they're in, and coordinates on the
// park grid) and two kinds of distance to their next goal (a straight line,
// and the shortest walk along paths), both also drawn on the map.
const distCache = new Map();
function goalPoint(key) {
  const pl = model.place(key), L = model.layout;
  if (!pl) return null;
  if (pl.kind === 'sight') return pl.at || pl;
  if (pl.kind === 'lawn') { const l = L.lawns.find((x) => x.id === pl.regionId); return l?.anchor || null; }
  if (pl.kind === 'woods') return L.woods.anchor || null;
  return null;
}
function distances(e) {
  const pl = e.plan, todo = pl.goals.filter((g) => !pl.done.includes(g));
  const key = (pl.target && todo.includes(pl.target) ? pl.target : todo.find((g) => goalPoint(g))) || null;
  const to = key && goalPoint(key);
  if (!to) return null;
  const L = model.layout, ck = `${e.id}:${L.cellAt(e)}:${key}`;
  if (!distCache.has(ck)) {
    const rt = model.route({ x: e.x, y: e.y, kind: 'person', id: e.id }, to, { mind: e.mind, maxExpand: 120000 });
    let walk = null;
    if (rt) { walk = 0; let a = e; for (const b of rt) { walk += Math.hypot(b.x - a.x, b.y - a.y); a = b; } }
    distCache.clear();
    distCache.set(ck, { rt, walk });
  }
  const { rt, walk } = distCache.get(ck);
  return { key, label: model.place(key)?.label || key, to, straight: Math.hypot(to.x - e.x, to.y - e.y), walk, rt, knows: e.mind.byKey.has(key) };
}
function renderPerson(e) {
  const pl = e.plan, L = model.layout, ft = (v) => `${Math.round(v).toLocaleString()} ft`;
  const used = model.time - pl.startT, ps = e.personality;
  const often = (v) => (v > 0.5 ? 'often' : v > 0.15 ? 'sometimes' : 'rarely');
  const c = L.cellAt(e), col = c % L.cols, row = Math.floor(c / L.cols);
  const d = distances(e);
  view.setDistance(d && { from: e, to: d.to, route: d.rt });
  view.setTrack(e.track || []);
  const still = e.activity === 'sitting' || e.activity === 'standing';
  const status0 = { exploring: 'Exploring to find places', heading: `Heading to ${e.mind.byKey.get(pl.target)?.label || 'a place'}`, returning: `Going back to ${e.mind.byKey.get('start')?.label || 'the start'}` }[pl.status];
  const status = still ? `${e.activity === 'sitting' ? 'Sitting' : 'Standing'} for a while` : status0;
  $('inspector').classList.add('person');
  $('insp-kind').innerHTML = `Visitor ${e.id} <i class="act ${e.activity}">${e.activity}</i>`;
  const following = view.follow?.id === e.id, knowing = view.knowledge.mode === 'agent';
  $('insp-body').innerHTML = `
    <div class="pv-btns">
      <button data-zoom="${following ? 'out' : 'in'}">${following ? 'Zoom out' : 'Follow'}</button>
      <button data-know class="${knowing ? 'on' : ''}">${knowing ? 'Hide their map' : 'Their map'}</button>
    </div>
    <section class="pv"><h4>Where</h4>
      <div class="pv-row"><span>Place</span><b>${regionName(e.location)}</b></div>
      <div class="pv-row"><span>Coordinates</span><b>${fmt(e.x, 0)}, ${fmt(e.y, 0)} ft</b></div>
      <div class="pv-row"><span>Grid cell</span><b>col ${col}, row ${row}</b></div>
      <div class="pv-row"><span><i class="ln trail"></i>Where they've been</span><b>${ft(pl.distance)} in ${used} min</b></div>
    </section>
    ${d ? `<section class="pv"><h4>To ${d.label}</h4>
      <div class="pv-row"><span><i class="ln dash"></i>Straight line</span><b>${ft(d.straight)}</b></div>
      <div class="pv-row"><span><i class="ln solid"></i>Walking route (their map)</span><b>${d.walk != null ? ft(d.walk) : 'no way through'}</b></div>
      <p class="pv-note">${d.knows ? 'They know where it is.' : "They don't know where it is yet."}${d.walk ? ` Walking takes ${(d.walk / Math.max(1, d.straight)).toFixed(1)}× the straight-line distance.` : ''}</p>
    </section>` : ''}
    <section class="pv"><h4>Goals</h4>
      <div class="chips">${pl.goals.map((g) => `<span class="chip${pl.done.includes(g) ? ' done' : ''}">${pl.done.includes(g) ? '✓' : '○'} ${model.place(g)?.label || g}</span>`).join('')}</div>
      <div class="pv-row"><span>Now</span><b>${status}</b></div>
      <div class="pv-row"><span>Time</span><b>${used} of ${pl.budget} min</b></div>
      <div class="bar"><i style="width:${Math.min(100, (used / pl.budget) * 100)}%"></i></div>
    </section>
    <section class="pv"><h4>What they know</h4>
      <div class="pv-row"><span>Park seen</span><b>${fmt((e.mind.known / model.kcells) * 100, 1)}%</b></div>
      <div class="bar know"><i style="width:${Math.min(100, (e.mind.known / model.kcells) * 100)}%"></i></div>
      <div class="pv-row"><span>Landmarks</span><b>${e.mind.landmarks.length}</b></div>
      <div class="pv-row"><span>Others met</span><b>${e.mind.others.size}</b></div>
    </section>
    <details class="pv"><summary>Habits</summary>
      <div class="pv-row"><span>Litters</span><b>${often(ps.litterbug)}</b></div>
      <div class="pv-row"><span>Breaks fences</span><b>${often(ps.fenceHopper)}</b></div>
      <div class="pv-row"><span>Feeds the ducks</span><b>${ps.duckFeeder ? 'yes' : 'no'}</b></div>
      <div class="pv-row"><span>Reports problems</span><b>${ps.reporter ? 'yes' : 'no'}</b></div>
      <div class="pv-row"><span>Dog</span><b>${e.dogId || 'none'}</b></div>
    </details>`;
}
