// The robots vs. people page: three trials, each the same park kept up by a
// human crew and by the robot fleet side by side, and the averages.
//
// On load it shows results run ahead of time (data/robots-vs-people.json,
// from tools/bake_robots_vs_people.mjs). "Run it live" runs all six parks in
// web workers (econ-worker.js) and draws them as they go. Prices are applied
// on the page (econ-costs.js), so editing an assumption updates everything
// without running the parks again.
import { loadLayout } from './layout.js';
import { ASSUMPTIONS, defaults, costs, average } from './econ-costs.js';
import { trialEnvs } from './econ-plan.js';
import { setupDesignSection } from './design-page.js';

const $ = (id) => document.getElementById(id);
const WF = ['humans', 'robots'];
const NAME = { humans: 'Crew', robots: 'Robots' };
const TRIALS = [1, 2, 3];
const ACRE = 43560;
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

const L = await loadLayout('data/park.json');

// ---------- assumptions ----------
const STORE = 'robots-vs-people:assumptions';
let A = defaults();
try { Object.assign(A, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { /* storage may be blocked */ }
function saveA() { try { localStorage.setItem(STORE, JSON.stringify(A)); } catch { /* fine */ } }

// ---------- runs ----------
// runs[key] = { trial, workforce, days: [snap per day], final, frame, progress, snap }
let saved = null;          // the baked set
let live = null;           // a live set, once started
let selected = 1, followLive = true;

const key = (t, w) => `${t}-${w}`;
const dataset = () => (live && live.done ? live : saved);

async function loadSaved() {
  try {
    const d = await (await fetch('data/robots-vs-people.json')).json();
    saved = { meta: d.meta, runs: {}, done: true };
    for (const r of d.runs) saved.runs[key(r.trial, r.workforce)] = { ...r, progress: 1, snap: r.final };
  } catch (err) {
    $('source').textContent = 'No saved results found. Press "Run it live" to run the comparison.';
  }
}

// ---------- the park map ----------
function fit(W, H, pad = 6) {
  const B = L.bounds;
  const s = Math.min((W - pad * 2) / (B.x1 - B.x0), (H - pad * 2) / (B.y1 - B.y0));
  const ox = (W - (B.x1 - B.x0) * s) / 2, oy = (H - (B.y1 - B.y0) * s) / 2;
  return { s, X: (x) => ox + (x - B.x0) * s, Y: (y) => oy + (B.y1 - y) * s, x: (px) => B.x0 + (px - ox) / s, y: (py) => B.y1 - (py - oy) / s };
}
function fillPolys(g, T, polygons, color) {
  g.fillStyle = color;
  for (const poly of polygons) {
    g.beginPath();
    for (const ring of poly) ring.forEach((p, i) => (i ? g.lineTo(T.X(p.x), T.Y(p.y)) : g.moveTo(T.X(p.x), T.Y(p.y))));
    g.fill('evenodd');
  }
}
function mix(a, b, t) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const A_ = p(a), B_ = p(b);
  return `rgb(${A_.map((v, i) => Math.round(v + (B_[i] - v) * t)).join(',')})`;
}

function drawLive(canvas, fr, wf) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, T = fit(W, H);
  const c = { ground: css('--m-ground'), lawn: css('--m-lawn'), worn: css('--m-worn'), woods: css('--m-woods'), path: css('--m-path'), water: css('--m-water'), ink: css('--m-ink'), person: css('--m-person'), litter: css('--m-litter'), damage: css('--damage'), who: css(wf === 'humans' ? '--humans' : '--robots'), surface: css('--surface') };
  g.fillStyle = c.ground; g.fillRect(0, 0, W, H);
  L.lawns.forEach((l, i) => fillPolys(g, T, l.polygons, mix(c.lawn, c.worn, Math.min(1, (fr ? fr.wear[i] : 30) / 80))));
  fillPolys(g, T, L.woods.polygons, c.woods);
  for (const p of L.paths) fillPolys(g, T, p.polygons, c.path);
  fillPolys(g, T, L.lake.polygons, c.water);
  fillPolys(g, T, L.other.water, c.water);
  if (!fr) return;
  // Duckweed: a green film over the lake, as thick as the cover.
  if (fr.duck > 1) { g.globalAlpha = Math.min(0.45, fr.duck / 110); fillPolys(g, T, L.lake.polygons, '#7fae3a'); g.globalAlpha = 1; }
  g.fillStyle = c.person;
  for (let i = 0; i < fr.people.length; i += 2) { g.beginPath(); g.arc(T.X(fr.people[i]), T.Y(fr.people[i + 1]), 1.8, 0, 7); g.fill(); }
  g.fillStyle = c.litter;
  for (const [x, y] of fr.litter) g.fillRect(T.X(x) - 1.8, T.Y(y) - 1.8, 3.6, 3.6);
  g.strokeStyle = c.damage; g.lineWidth = 2.5;
  for (const [x, y] of fr.fences) { const X = T.X(x), Y = T.Y(y); g.beginPath(); g.moveTo(X - 5, Y - 5); g.lineTo(X + 5, Y + 5); g.moveTo(X + 5, Y - 5); g.lineTo(X - 5, Y + 5); g.stroke(); }
  // Workers: shape by job, filled while working, hollow on a break, standing by or charging.
  const parked = [0, 0];
  for (const [k, x0, y0, st] of fr.workers) {
    let X = T.X(x0), Y = T.Y(y0);
    if (st === 3 || st === 1) { const n = parked[k === 2 ? 1 : 0]++; X += (n % 5) * 9 - 18; Y += Math.floor(n / 5) * 9 + 10; }
    g.beginPath();
    if (k === 0) g.rect(X - 5, Y - 5, 10, 10);
    else if (k === 2) { g.moveTo(X, Y - 6.5); g.lineTo(X + 6.5, Y); g.lineTo(X, Y + 6.5); g.lineTo(X - 6.5, Y); g.closePath(); }
    else g.arc(X, Y, 5.2, 0, 7);
    g.lineWidth = 2;
    if (st === 0) { g.fillStyle = c.who; g.fill(); g.strokeStyle = c.surface; g.stroke(); }
    else { g.fillStyle = c.surface; g.fill(); g.strokeStyle = c.who; g.stroke(); }
  }
  if (fr.rain !== 'none') {
    g.fillStyle = 'rgba(30, 64, 120, 0.12)'; g.fillRect(0, 0, W, H);
    g.fillStyle = c.ink; g.font = '600 13px system-ui, sans-serif'; g.fillText(fr.rain === 'heavy' ? 'Storm' : 'Shower', 10, 20);
  }
}

// ---------- formatting ----------
const money = (v) => (Math.abs(v) >= 1e5 ? `$${Math.round(v / 1000)}k` : Math.abs(v) >= 1e4 ? `$${(v / 1000).toFixed(1)}k` : `$${Math.round(v).toLocaleString()}`);
const num = (v, d = 0) => (v == null || !isFinite(v) ? '–' : v.toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }));
const pct = (v) => `${Math.round(v * 100)}%`;
const mins = (v) => (v == null ? '–' : v >= 90 ? `${(v / 60).toFixed(1)} h` : `${Math.round(v)} min`);

// ---------- live side-by-side ----------
function renderTabs() {
  const ds = live || saved;
  $('trial-tabs').innerHTML = TRIALS.map((t) => `<button role="tab" data-trial="${t}" aria-selected="${t === selected}">Trial ${t}</button>`).join('');
  const r = ds && (ds.runs[key(selected, 'robots')] || ds.runs[key(selected, 'humans')]);
  const rain = r?.final?.rain || r?.snap?.rain || r?.days?.[0]?.rain;
  const day = r?.frame?.day;
  $('week').innerHTML = rain ? rain.slice(0, (ds.meta?.days ?? 7)).map((w, i) => `<span class="${live && !r.final && day === i + 1 ? 'now' : ''}" title="Day ${i + 1}">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]} ${w === 'dry' ? '☀' : w === 'shower' ? '🌦' : '⛈'}</span>`).join('') : '';
}
$('trial-tabs').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-trial]'); if (!b) return;
  selected = Number(b.dataset.trial); followLive = false; renderTabs(); drawSides();
});

function drawSides() {
  const ds = live || saved;
  for (const wf of WF) {
    const el = $(`side-${wf}`), r = ds?.runs[key(selected, wf)];
    drawLive(el.querySelector('canvas'), r?.frame, wf);
    const fr = r?.frame;
    el.querySelector('.clock').textContent = !fr ? (live ? 'waiting to start…' : '') : r.final && !live ? `end of day ${fr.day - 1}` : `Day ${fr.day} · ${fr.clock}${r.final ? ' · done' : ''}`;
    const s = r?.snap;
    if (!s) { el.querySelector('.tally').innerHTML = ''; continue; }
    const c = costs(s, A);
    const working = fr ? fr.workers.filter((w) => w[3] === 0).length : 0;
    const total = fr ? fr.workers.length : 0;
    el.querySelector('.tally').innerHTML = [
      ['Cost so far', money(c.total)],
      ['Energy', `${num(c.kwh)} kWh`],
      ['CO₂', `${num(c.co2)} kg`],
      [wf === 'humans' ? 'On site, working' : 'Robots, working', `${total}, ${working}`],
      ['Litter on the ground', fr ? fr.litter.length : '–'],
      ['Broken fences', fr ? fr.fences.length : '–'],
      ['Litter waited, on average', mins(c.litterWait)],
      (() => {
        // A finished run has just rolled over to a new day: show the last full day.
        const d = r.final && fr.shares.lawns + fr.shares.woods + fr.shares.lake === 0 ? r.final.history[r.final.history.length - 1] : fr.shares;
        return [r.final ? 'Presentable, last day' : 'Presentable today', d ? `lawns ${pct(d.lawns)}, woods ${pct(d.woods)}, lake ${pct(d.lake)}` : '–'];
      })(),
    ].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  }
}

// ---------- results ----------
function computed(ds) {
  const per = {}, avg = {};
  for (const wf of WF) {
    per[wf] = TRIALS.map((t) => ds.runs[key(t, wf)]).filter((r) => r && r.final).map((r) => ({ trial: r.trial, rain: r.final.rain, c: costs(r.final, A), days: r.days }));
    avg[wf] = per[wf].length ? average(per[wf].map((x) => x.c)) : null;
  }
  return { per, avg };
}

function verdict(h, r, lowerBetter, fmt, unitWord) {
  if (h == null || r == null || !isFinite(h) || !isFinite(r)) return '';
  if (Math.abs(h - r) < 1e-9) return 'The same';
  const better = (lowerBetter ? r < h : r > h) ? 'robots' : 'humans';
  const a = better === 'robots' ? r : h, b = better === 'robots' ? h : r;
  const rel = b ? Math.abs(a - b) / Math.abs(b) : 0;
  const word = unitWord ? fmt(Math.abs(a - b)) + ' ' + unitWord : `${Math.round(rel * 100)}% ${lowerBetter ? 'less' : 'more'}`;
  return `<span class="better who ${better}">${better === 'robots' ? 'Robots' : 'Crew'}</span>: ${word}`;
}

function renderResults() {
  const ds = dataset();
  if (!ds) return;
  const { per, avg } = computed(ds);
  const h = avg.humans, r = avg.robots;
  if (!h || !r) return;
  const days = Math.round(h.days);
  $('res-note').textContent = `${ds === saved ? `Saved results from ${ds.meta.made}` : 'Your live run'}: ${days === 7 ? 'one simulated week' : `${days} simulated day${days > 1 ? 's' : ''}`} per run, ${ds.meta.visitors} visitors in the park at a time, a $${ds.meta.budget}k robot budget and up to ${ds.meta.crewMax} crew on site.`;
  const T = [
    ['Upkeep cost', (x) => x.total, money, true, `for ${days === 7 ? 'the week' : `${days} day${days > 1 ? 's' : ''}`}, ${''}`],
    ['Cost per day', (x) => x.perDay, money, true],
    ['Energy used', (x) => x.kwh, (v) => `${num(v)} kWh`, true],
    ['CO₂ emitted', (x) => x.co2, (v) => `${num(v)} kg`, true],
    ['Litter waits to be picked up', (x) => x.litterWait, mins, true, null, 'min'],
    ['Broken fences wait to be mended', (x) => x.fenceWait, mins, true, null, 'min'],
    ['Park presentable (lawns, woods, lake)', (x) => x.park, pct, false, null, 'pts'],
    ['Lawns presentable', (x) => x.presentable.lawns, pct, false, null, 'pts'],
    ['Damage repaired', (x) => x.damage.fixed, money, false],
    ['Damage left at the end', (x) => x.damage.left, money, true],
    ['Time spent working', (x) => x.utilization, pct, false, null, 'pts', (x) => (x.workforce === 'humans' ? `of ${num(x.paidHours)} paid hours` : `of ${num(x.workHours + x.idleHours)} robot hours`)],
    ['Upkeep $ per $ of damage repaired', (x) => x.costPerFix, (v) => `$${num(v, 2)}`, true],
  ];
  $('tiles').innerHTML = T.map(([label, f, fmt, lower, , unit, sub]) => {
    const hv = f(h), rv = f(r);
    let v;
    if (unit === 'pts') { const d = Math.abs(hv - rv) * 100; v = d < 0.5 ? 'About the same' : verdict(hv, rv, lower, (x) => `${Math.round(x * 100)}`, 'points higher'); }
    else if (unit === 'min') { v = verdict(hv, rv, lower, (x) => `${Math.round(x)} min`, 'shorter'); }
    else v = verdict(hv, rv, lower, fmt);
    return `<div class="tile"><div class="t-label">${label}</div>
      <div class="t-row"><span class="who humans">Crew</span><b>${fmt(hv)}</b></div>
      ${sub ? `<div class="t-row"><span class="muted">${sub(h)}</span></div>` : ''}
      <div class="t-row"><span class="who robots">Robots</span><b>${fmt(rv)}</b></div>
      ${sub ? `<div class="t-row"><span class="muted">${sub(r)}</span></div>` : ''}
      <div class="t-verdict">${v}</div></div>`;
  }).join('');

  // Breakdown.
  const max = Math.max(...Object.values(h.lines), ...Object.values(r.lines));
  $('breakdown').innerHTML = WF.map((wf) => {
    const a = avg[wf];
    return `<div class="bd-group"><b class="who ${wf}">${wf === 'humans' ? 'Human crew' : 'Robot fleet'}</b><b>${money(a.total)}</b></div>` +
      Object.entries(a.lines).map(([k, v]) => `<div class="bd-line ${wf}"><span>${k}</span><i class="b" style="width:${(100 * v) / max}%"></i><span class="v">${money(v)}</span></div>`).join('');
  }).join('');
  const amort = r.lines['Robots (paid off over their life)'];
  const saving = h.perDay - (r.perDay - amort / r.days);
  const buy = r.purchase;
  let pay = '';
  if (buy > 0 && saving > 0) {
    const weeks = buy / saving / 7;
    pay = `Buying the robots costs <b>${money(buy)}</b> up front. Without that, running them costs <b>${money(saving)} a day less</b> than paying the crew, so they pay for themselves in about <b>${weeks < 10 ? num(weeks, 1) : num(weeks)} weeks</b> of the park's busiest days.`;
  } else if (buy > 0) pay = `Buying the robots costs ${money(buy)} up front, and running them costs more than the crew, so they never pay for themselves at these prices.`;
  if (pay && r.park < h.park - 0.01) pay += ` But the park was presentable ${Math.round((h.park - r.park) * 100)} points less of the time with the robots, mostly the lawns.`;
  $('payback').innerHTML = pay;

  renderDaily(per);
  renderTrials(per);
  renderParcels(per, avg);
  designSection?.render();
}

// The running cost of each trial, day by day.
function renderDaily(per) {
  const W = 520, H = 260, m = { l: 54, r: 70, t: 10, b: 28 };
  const series = [];
  for (const wf of WF) {
    for (const p of per[wf]) series.push({ wf, trial: p.trial, pts: [[0, 0], ...p.days.map((d) => [d.t / 960, costs(d, A).total])] });
  }
  const D = Math.max(1, ...series.map((s) => s.pts[s.pts.length - 1][0]));
  const avgPts = (wf) => {
    const ss = series.filter((s) => s.wf === wf);
    return ss[0].pts.map((_, i) => [ss[0].pts[i][0], ss.reduce((t, s) => t + (s.pts[i]?.[1] ?? 0), 0) / ss.length]);
  };
  const avgs = WF.map((wf) => ({ wf, pts: avgPts(wf) }));
  const Y = Math.max(...series.flatMap((s) => s.pts.map((p) => p[1]))) * 1.05 || 1;
  const x = (v) => m.l + (v / D) * (W - m.l - m.r), y = (v) => H - m.b - (v / Y) * (H - m.t - m.b);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * Y);
  const path = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('');
  const col = (wf) => `var(--${wf})`;
  let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Running cost by day for each trial">`;
  for (const t of ticks) svg += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 6}" y="${y(t) + 4}" text-anchor="end">${money(t)}</text>`;
  for (let d = 0; d <= D; d++) svg += `<text x="${x(d)}" y="${H - 8}" text-anchor="middle">${d === 0 ? 'start' : `day ${d}`}</text>`;
  for (const s of series) svg += `<path d="${path(s.pts)}" fill="none" stroke="${col(s.wf)}" stroke-width="1.2" opacity="0.45"/>`;
  for (const a of avgs) {
    const last = a.pts[a.pts.length - 1];
    svg += `<path d="${path(a.pts)}" fill="none" stroke="${col(a.wf)}" stroke-width="2.5"/><circle cx="${x(last[0])}" cy="${y(last[1])}" r="4" fill="${col(a.wf)}" stroke="var(--surface)" stroke-width="2"/>`;
    svg += `<text class="lbl" x="${x(last[0]) + 8}" y="${y(last[1]) + 4}">${NAME[a.wf]} ${money(last[1])}</text>`;
  }
  svg += `<line id="dx" class="axis" y1="${m.t}" y2="${H - m.b}" x1="0" x2="0" visibility="hidden"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent" id="dhit"/></svg>`;
  $('daily').innerHTML = svg;
  const hit = $('dhit'), line = $('dx'), tip = $('tip');
  hit.addEventListener('mousemove', (ev) => {
    const box = hit.ownerSVGElement.getBoundingClientRect(), sx = ((ev.clientX - box.left) / box.width) * W;
    const d = Math.max(0, Math.min(D, Math.round(((sx - m.l) / (W - m.l - m.r)) * D)));
    line.setAttribute('x1', x(d)); line.setAttribute('x2', x(d)); line.setAttribute('visibility', 'visible');
    const rows = avgs.map((a) => `<div><span class="who ${a.wf}">${NAME[a.wf]}</span> ${money(a.pts[d]?.[1] ?? 0)} <span class="muted">(${series.filter((s) => s.wf === a.wf).map((s) => money(s.pts[d]?.[1] ?? 0)).join(', ')})</span></div>`).join('');
    tip.innerHTML = `<b>${d === 0 ? 'Start' : `End of day ${d}`}</b>${rows}`;
    tip.hidden = false; tip.style.left = `${ev.clientX + 14}px`; tip.style.top = `${ev.clientY + 10}px`;
  });
  hit.addEventListener('mouseleave', () => { tip.hidden = true; line.setAttribute('visibility', 'hidden'); });
}

function renderTrials(per) {
  const rows = [
    ['Upkeep cost', (c) => money(c.total)],
    ['Energy', (c) => `${num(c.kwh)} kWh`],
    ['CO₂', (c) => `${num(c.co2)} kg`],
    ['Litter wait', (c) => mins(c.litterWait)],
    ['Fence wait', (c) => mins(c.fenceWait)],
    ['Lawns presentable', (c) => pct(c.presentable.lawns)],
    ['Woods presentable', (c) => pct(c.presentable.woods)],
    ['Lake presentable', (c) => pct(c.presentable.lake)],
    ['Damage repaired', (c) => money(c.damage.fixed)],
    ['Damage left', (c) => money(c.damage.left)],
    ['Most of each job at once, added up', (c) => num(c.headcount)],
  ];
  const cols = TRIALS.flatMap((t) => WF.map((wf) => ({ t, wf, c: per[wf].find((p) => p.trial === t)?.c })));
  const weather = (t) => { const p = per.robots.find((x) => x.trial === t) || per.humans.find((x) => x.trial === t); return p?.rain ? p.rain.map((w) => (w === 'dry' ? '☀' : w === 'shower' ? '🌦' : '⛈')).join('') : ''; };
  $('trials').innerHTML = `<thead><tr><th></th>${TRIALS.map((t) => `<th colspan="2">Trial ${t} <span class="muted">${weather(t)}</span></th>`).join('')}</tr>
    <tr><th></th>${cols.map((c) => `<th><span class="who ${c.wf}">${NAME[c.wf]}</span></th>`).join('')}</tr></thead>
    <tbody>${rows.map(([k, f]) => `<tr><td>${k}</td>${cols.map((c) => `<td>${c.c ? f(c.c) : '–'}</td>`).join('')}</tr>`).join('')}</tbody>`;
}

// ---------- the spatial ledger ----------
let parcelView = null;
function renderParcels(per, avg) {
  const all = [...per.humans, ...per.robots].map((p) => p.c);
  if (!all.length || !all[0].parcels.length) return;
  const ids = all[0].parcels.map((p) => p.id);
  const byId = (list, f) => Object.fromEntries(ids.map((id, i) => [id, list.reduce((t, c) => t + f(c.parcels[i]), 0) / list.length]));
  const made = byId(all, (p) => p.made);
  const left = { humans: byId(per.humans.map((p) => p.c), (p) => p.left), robots: byId(per.robots.map((p) => p.c), (p) => p.left) };
  const area = Object.fromEntries(all[0].parcels.map((p) => [p.id, p.area]));
  const perAcre = (o) => Object.fromEntries(ids.map((id) => [id, o[id] / (area[id] / ACRE)]));
  const maxMade = Math.max(...Object.values(perAcre(made)));
  const maxLeft = Math.max(...Object.values(perAcre(left.humans)), ...Object.values(perAcre(left.robots)));
  parcelView = { made: perAcre(made), leftH: perAcre(left.humans), leftR: perAcre(left.robots), maxMade, maxLeft, rawMade: made, rawLeft: left, area };
  drawParcelMap($('map-made'), parcelView.made, maxMade);
  drawParcelMap($('map-left-humans'), parcelView.leftH, maxLeft);
  drawParcelMap($('map-left-robots'), parcelView.leftR, maxLeft);
  const g0 = css('--surface'), g1 = css('--damage');
  $('ramp').innerHTML = `<span>$0 per acre</span><i style="background:linear-gradient(90deg, ${g0}, ${g1})"></i><span>most: ${money(maxMade)} per acre (left map), ${money(maxLeft)} per acre (the two maps of what was left)</span>`;
  // The table.
  const h = avg.humans.parcels, r = avg.robots.parcels;
  const rows = ids.map((id, i) => ({ id, name: all[0].parcels[i].name, acres: area[id] / ACRE, made: made[id], madeH: h[i].made, madeR: r[i].made, fixH: h[i].fixed, fixR: r[i].fixed, leftH: h[i].left, leftR: r[i].left, upH: h[i].upkeep, upR: r[i].upkeep }))
    .sort((a, b) => b.made - a.made);
  $('parcels').innerHTML = `<thead><tr><th>Parcel</th><th>Acres</th><th>Damage done: <span class="who humans">crew</span></th><th><span class="who robots">robots</span></th><th>Repaired: <span class="who humans">crew</span></th><th><span class="who robots">robots</span></th><th>Left: <span class="who humans">crew</span></th><th><span class="who robots">robots</span></th><th>Upkeep spent: <span class="who humans">crew</span></th><th><span class="who robots">robots</span></th></tr></thead>
    <tbody>${rows.map((p) => `<tr><td>${p.name}</td><td>${num(p.acres, 2)}</td><td>${money(p.madeH)}</td><td>${money(p.madeR)}</td><td>${money(p.fixH)}</td><td>${money(p.fixR)}</td><td>${money(p.leftH)}</td><td>${money(p.leftR)}</td><td>${money(p.upH)}</td><td>${money(p.upR)}</td></tr>`).join('')}</tbody>`;
}
function drawParcelMap(canvas, vals, max) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, T = fit(W, H);
  const s0 = css('--surface'), s1 = css('--damage'), water = css('--m-water');
  g.fillStyle = css('--m-ground'); g.fillRect(0, 0, W, H);
  const col = (v) => mix(s0, s1, Math.max(0, Math.min(1, v / (max || 1))) ** 0.6);
  fillPolys(g, T, L.other.water, water);
  for (const l of L.lawns) fillPolys(g, T, l.polygons, col(vals[l.id]));
  fillPolys(g, T, L.woods.polygons, col(vals.woods));
  for (const p of L.paths) fillPolys(g, T, p.polygons, col(vals.paths));
  fillPolys(g, T, L.lake.polygons, col(vals.lake));
  // Thin outlines so the parcels read as a patchwork.
  g.strokeStyle = css('--border'); g.lineWidth = 1;
  for (const l of [...L.lawns, L.woods, L.lake]) for (const poly of l.polygons) {
    g.beginPath();
    for (const ring of poly) ring.forEach((p, i) => (i ? g.lineTo(T.X(p.x), T.Y(p.y)) : g.moveTo(T.X(p.x), T.Y(p.y))));
    g.stroke();
  }
}
for (const [id, which] of [['map-made', 'made'], ['map-left-humans', 'humans'], ['map-left-robots', 'robots']]) {
  const cv = $(id);
  cv.addEventListener('mousemove', (ev) => {
    if (!parcelView) return;
    const b = cv.getBoundingClientRect(), T = fit(cv.width, cv.height);
    const px = ((ev.clientX - b.left) / b.width) * cv.width, py = ((ev.clientY - b.top) / b.height) * cv.height;
    const reg = L.regionAt({ x: T.x(px), y: T.y(py) });
    const tip = $('tip');
    if (!reg) { tip.hidden = true; return; }
    const pid = reg.kind === 'path' ? 'paths' : reg.id, P = parcelView;
    const name = pid === 'paths' ? 'Paths (all together)' : reg.name;
    tip.innerHTML = `<b>${name}</b><div>${num(P.area[pid] / ACRE, 2)} acres</div><div>Damage done: ${money(P.rawMade[pid])}</div><div>Left: <span class="who humans">crew</span> ${money(P.rawLeft.humans[pid])}, <span class="who robots">robots</span> ${money(P.rawLeft.robots[pid])}</div>`;
    tip.hidden = false; tip.style.left = `${ev.clientX + 14}px`; tip.style.top = `${ev.clientY + 10}px`;
  });
  cv.addEventListener('mouseleave', () => { $('tip').hidden = true; });
}

// ---------- assumptions panel ----------
function renderAssumptions() {
  let html = '', group = '';
  for (const a of ASSUMPTIONS) {
    if (a.group !== group) { group = a.group; html += `<div class="a-group">${group}</div>`; }
    const changed = A[a.key] !== a.value;
    html += `<div class="a-row${changed ? ' changed' : ''}"><label for="a-${a.key}">${a.label}</label><span><input id="a-${a.key}" data-key="${a.key}" type="number" step="any" min="0" value="${A[a.key]}"><span class="u">${a.unit}</span></span><span class="s">${a.url ? `<a href="${a.url}" target="_blank" rel="noopener">${a.src}</a>` : a.src}</span></div>`;
  }
  $('assumptions').innerHTML = html;
}
$('assumptions').addEventListener('input', (ev) => {
  const k = ev.target.dataset.key; if (!k) return;
  const v = Number(ev.target.value);
  if (!isFinite(v) || v < 0) return;
  A[k] = v; saveA();
  ev.target.closest('.a-row').classList.toggle('changed', v !== ASSUMPTIONS.find((a) => a.key === k).value);
  renderResults(); drawSides();
});
$('reset-a').addEventListener('click', () => { A = defaults(); saveA(); renderAssumptions(); renderResults(); drawSides(); });

// ---------- running live ----------
let workers = [];
function stopLive() { for (const w of workers) w.terminate(); workers = []; $('run').disabled = false; $('stop').hidden = true; }
$('stop').addEventListener('click', () => { stopLive(); $('source').textContent = 'Stopped. The results below are the saved ones.'; live = null; renderTabs(); drawSides(); renderResults(); });
$('run').addEventListener('click', () => {
  const days = Number($('len').value), visitors = Math.max(5, Math.min(80, Number($('vis').value) || 30));
  const budget = Math.max(40, Math.min(600, Number($('budget').value) || 150)), crewMax = Math.max(3, Math.min(20, Number($('crew').value) || 10));
  const jobs = trialEnvs({ days, visitors, budget, crewMax });
  live = { meta: { days, visitors, budget, crewMax }, runs: {}, done: false };
  for (const j of jobs) live.runs[key(j.trial, j.env.workforce)] = { trial: j.trial, workforce: j.env.workforce, days: [], final: null, frame: null, progress: 0, snap: null };
  selected = 1; followLive = true;
  const pool = Math.max(2, Math.min(jobs.length, (navigator.hardwareConcurrency || 4) - 1));
  $('run').disabled = true; $('stop').hidden = false;
  $('source').textContent = `Running six parks, ${pool} at a time, on your computer. The saved results stay below until they finish.`;
  let next = 0;
  const startOn = (w) => {
    if (next >= jobs.length) { w.terminate(); workers = workers.filter((x) => x !== w); return; }
    const j = jobs[next++];
    w.onmessage = (ev) => {
      const r = live.runs[key(j.trial, j.env.workforce)], d = ev.data;
      if (d.type === 'error') { $('source').textContent = `A park could not run: ${d.error.split('\n')[0]}`; stopLive(); return; }
      if (d.type === 'day') r.days.push(d.snap);
      if (d.type === 'frame') { r.frame = d.frame; r.progress = d.progress; if (d.snap) r.snap = d.snap; }
      if (d.type === 'done') {
        r.final = d.snap; r.snap = d.snap; r.frame = d.frame; r.progress = 1;
        if (Object.values(live.runs).every((x) => x.final)) {
          live.done = true; stopLive();
          $('source').textContent = 'Done. The results below are from your live run.';
          renderResults();
        }
        startOn(w);
      }
      schedule();
    };
    w.postMessage({ id: next, env: j.env, steps: j.steps, live: true });
  };
  for (let i = 0; i < pool; i++) { const w = new Worker(new URL('./econ-worker.js', import.meta.url), { type: 'module' }); workers.push(w); startOn(w); }
  renderTabs(); drawSides(); renderProgress();
});
let pending = false;
function schedule() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => {
    pending = false;
    if (followLive && live && !live.done) {
      const t = TRIALS.find((t) => WF.some((wf) => { const r = live.runs[key(t, wf)]; return r.frame && !r.final; }));
      if (t && t !== selected) { selected = t; }
    }
    renderTabs(); drawSides(); renderProgress();
  });
}
function renderProgress() {
  if (!live) { $('progress').innerHTML = ''; return; }
  $('progress').innerHTML = TRIALS.map((t) => WF.map((wf) => {
    const r = live.runs[key(t, wf)];
    return `<div class="prog ${wf}">Trial ${t}, ${wf === 'humans' ? 'crew' : 'robots'}: ${r.final ? 'done' : r.frame ? `day ${r.frame.day} ${r.frame.clock}` : 'waiting'}<div class="bar"><i style="width:${Math.round(r.progress * 100)}%"></i></div></div>`;
  }).join('')).join('');
}

// ---------- start ----------
await loadSaved();
if (saved) {
  const m = saved.meta;
  $('source').textContent = `Showing saved results (${m.days === 7 ? 'one simulated week' : `${m.days} days`} per run, made ${m.made}). The maps show each park at the end of its run. Press "Run it live" to watch them run on your computer.`;
}
let designSection = null;
renderAssumptions(); renderTabs(); drawSides(); renderResults();
designSection = await setupDesignSection({ L, money, num, pct, css, fit, fillPolys, mix, getA: () => A, dataset, computed });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { drawSides(); renderResults(); });

