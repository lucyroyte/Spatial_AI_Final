// The environment designer panel.
//
// Manual: two variations of the current environment run side by side; keep
// one and two new variations are made from it.
// Automated: for a number of epochs, make two variations, run them and the
// current environment on the same conditions, keep the best, repeat.
// Every environment runs in a web worker, so the park keeps animating.
import { baseEnv, designSpace, mutate, randomEnv, seeded, formula, DESIGN, PRESETS, REPLAY_EVERY } from './designer.js';
import { drawParkBase } from './monitor.js';

const $ = (id) => document.getElementById(id);
const W = 320, H = 300;

export function setupDesigner({ model, openInPark, preview, toast }) {
  const L = model.layout;
  const space = designSpace(model);
  const lawnName = Object.fromEntries(space.lawns.map((l) => [l.id, l.name]));
  const rand = seeded(424242);
  const kcols = Math.ceil(L.cols / 2);

  // ---------- workers ----------
  const POOL = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1));
  const workers = [], idle = [], queue = [], waiting = new Map();
  let nextId = 1;
  function worker() {
    const w = new Worker(new URL('./designer-worker.js', import.meta.url), { type: 'module' });
    w.onmessage = (ev) => {
      const job = waiting.get(ev.data.id); waiting.delete(ev.data.id);
      idle.push(w); pump();
      if (ev.data.error) job.reject(new Error(ev.data.error)); else job.resolve(ev.data);
    };
    w.onerror = (ev) => { toast(`The designer could not run: ${ev.message || 'worker error'}`); };
    return w;
  }
  function pump() {
    while (idle.length && queue.length) {
      const w = idle.pop(), job = queue.shift();
      waiting.set(job.id, job);
      w.postMessage({ id: job.id, env: job.env, steps: job.steps });
    }
  }
  function run(env, steps) {
    if (!workers.length) for (let i = 0; i < POOL; i++) { const w = worker(); workers.push(w); idle.push(w); }
    return new Promise((resolve, reject) => { queue.push({ id: nextId++, env, steps, resolve, reject }); pump(); });
  }

  // ---------- state ----------
  // The goal: the slider runs from all visitors (left) to all park (right).
  const goal = () => ({ visitors: (100 - Number($('des-wv').value)) / 100, cost: Number($('des-wc').value) });
  const test = () => ({ steps: Number($('des-steps').value), visitors: Math.max(5, Math.min(80, Number($('des-visitors').value) || 30)), rain: $('des-rain').value, goal: goal() });
  const bold = () => DESIGN.WILD[$('des-wild').value] ?? 0;
  let current = { env: baseEnv(model), label: 'Example park', change: 'the example scene', score: null, heat: null };
  let round = 0, pair = null, busy = false, stopAuto = false;
  const tried = [];   // every environment run: { n, label, change, env, score, heat }
  const lineage = []; // the choices that led to the current environment

  // Every environment runs on the same test: the same visitors, arriving at
  // the same entrances with the same personalities, and the same weather. So
  // a difference in score comes from the layout, and scores compare across
  // rounds and epochs.
  const SEED = 1;
  const testKey = () => JSON.stringify(test());
  const withTest = (env) => { const t = test(); return { ...env, visitors: t.visitors, rain: t.rain, goal: t.goal, seed: SEED }; };
  async function evaluate(item, steps = test().steps) {
    const r = await run(withTest(item.env), steps);
    item.score = r.score; item.heat = r.heat; item.tracks = tracks(r.frames); item.test = steps === test().steps ? testKey() : null; item.seed = SEED;
    tried.push({ n: tried.length + 1, ...item, env: withTest(item.env) });
    if (tried.length > 80) { delete tried[tried.length - 81].heat; delete tried[tried.length - 81].tracks; }
    renderTried();
    return item;
  }

  // A replay's frames as one track per agent: its kind and its position in
  // each frame (null before it arrives or after it leaves).
  function tracks(frames) {
    if (!frames) return null;
    const by = new Map();
    frames.forEach((f, t) => {
      for (let i = 0; i < f.length; i += 4) {
        let tr = by.get(f[i]);
        if (!tr) { tr = { kind: f[i + 1], pts: new Array(frames.length).fill(null) }; by.set(f[i], tr); }
        tr.pts[t] = [f[i + 2], f[i + 3]];
      }
    });
    return { n: frames.length, list: [...by.values()] };
  }
  const TRACK_COLORS = ['rgba(251, 113, 133, 0.55)', 'rgba(250, 204, 21, 0.8)', 'rgba(56, 189, 248, 0.8)', 'rgba(167, 139, 250, 0.85)'];
  const DOT_COLORS = ['#fb7185', '#facc15', '#38bdf8', '#a78bfa'];
  const LAND_FILL = { pond: '#3b82c4', grove: '#166534', meadow: '#a3a14a' };
  const landText = (land = {}) => {
    const n = { pond: 0, grove: 0, meadow: 0 };
    for (const k of Object.values(land)) n[k]++;
    const out = [];
    if (n.pond) out.push(`${n.pond} pond${n.pond > 1 ? 's' : ''}`);
    if (n.grove) out.push(`${n.grove} new wood${n.grove > 1 ? 's' : ''}`);
    if (n.meadow) out.push(`${n.meadow} meadow${n.meadow > 1 ? 's' : ''}`);
    return out.length ? ` · ${out.join(', ')}` : '';
  };

  // ---------- drawing ----------
  // t: a replay frame to draw (trails so far, and where everyone is), or
  // null for the finished run (where agents walked, as a heat map).
  function drawMap(canvas, item, parent, t = null) {
    const g = canvas.getContext('2d');
    const T = drawParkBase(g, L, W, H, 8);
    const s = T.s, cell = L.cell * 2;
    if (t != null && item.tracks) {
      g.lineWidth = 1.3; g.lineJoin = 'round';
      for (const tr of item.tracks.list) {
        g.strokeStyle = TRACK_COLORS[tr.kind]; g.beginPath();
        let pen = false;
        for (let k = 0; k <= t; k++) {
          const q = tr.pts[k];
          if (!q) { pen = false; continue; }
          if (pen) g.lineTo(T.X(q[0]), T.Y(q[1])); else { g.moveTo(T.X(q[0]), T.Y(q[1])); pen = true; }
        }
        g.stroke();
      }
    } else if (item.heat) {
      let max = 0;
      for (const v of item.heat) if (v > max) max = v;
      const lm = Math.log1p(max || 1);
      for (let k = 0; k < item.heat.length; k++) {
        const v = item.heat[k];
        if (!v) continue;
        const x = L.x0 + (k % kcols) * cell, y = L.y0 + Math.floor(k / kcols) * cell;
        g.fillStyle = `rgba(251, 113, 133, ${0.15 + 0.85 * Math.log1p(v) / lm})`;
        g.fillRect(T.X(x), T.Y(y + cell), Math.max(1, cell * s), Math.max(1, cell * s));
      }
    }
    // Lawns turned into something else: ponds blue, woods dark green, meadows olive.
    for (const [id, kind] of Object.entries(item.env.land || {})) {
      const l = model.layout.byId[id];
      if (!l) continue;
      g.fillStyle = LAND_FILL[kind];
      for (const poly of l.polygons) {
        g.beginPath();
        for (const ring of poly) ring.forEach((p, i) => (i ? g.lineTo(T.X(p.x), T.Y(p.y)) : g.moveTo(T.X(p.x), T.Y(p.y))));
        g.fill('evenodd');
      }
    }
    // Closed lawns: hatched in red.
    g.strokeStyle = '#ef4444'; g.lineWidth = 1.5;
    for (const id of item.env.closed) {
      const l = model.layout.byId[id];
      for (const poly of l.polygons) {
        g.beginPath();
        for (const ring of poly) ring.forEach((p, i) => (i ? g.lineTo(T.X(p.x), T.Y(p.y)) : g.moveTo(T.X(p.x), T.Y(p.y))));
        g.fillStyle = 'rgba(239, 68, 68, 0.35)'; g.fill('evenodd'); g.stroke();
      }
    }
    // Signposts: green when standing, a faint ring where one could go.
    space.signs.forEach((sp, i) => {
      g.beginPath(); g.arc(T.X(sp.x), T.Y(sp.y), item.env.signs[i] ? 3.2 : 2.4, 0, Math.PI * 2);
      if (item.env.signs[i]) { g.fillStyle = '#4ade80'; g.fill(); g.strokeStyle = '#052e16'; g.lineWidth = 1; g.stroke(); }
      else { g.strokeStyle = 'rgba(226, 232, 240, 0.45)'; g.lineWidth = 1; g.stroke(); }
    });
    // What changed from the parent: a red cross where a signpost was taken
    // away, a green ring where one was added.
    if (parent) space.signs.forEach((sp, i) => {
      if (!!item.env.signs[i] === !!parent.signs[i]) return;
      const x = T.X(sp.x), y = T.Y(sp.y);
      g.lineWidth = 2.5;
      if (item.env.signs[i]) { g.strokeStyle = '#4ade80'; g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.stroke(); }
      else { g.strokeStyle = '#f87171'; g.beginPath(); g.moveTo(x - 6, y - 6); g.lineTo(x + 6, y + 6); g.moveTo(x + 6, y - 6); g.lineTo(x - 6, y + 6); g.stroke(); }
    });
    const c = model.center.position;
    g.strokeStyle = '#facc15'; g.lineWidth = 2; g.beginPath(); g.arc(T.X(c.x), T.Y(c.y), 5, 0, Math.PI * 2); g.stroke();
    if (t != null && item.tracks) {
      for (const tr of item.tracks.list) {
        const q = tr.pts[t]; if (!q) continue;
        g.fillStyle = DOT_COLORS[tr.kind]; g.beginPath(); g.arc(T.X(q[0]), T.Y(q[1]), tr.kind ? 3.4 : 2.6, 0, Math.PI * 2); g.fill();
        if (tr.kind) { g.strokeStyle = '#0b1220'; g.lineWidth = 1; g.stroke(); }
      }
    }
  }

  // The numbered guide at the top: which step the designer is on.
  function step(n) {
    for (const li of document.querySelectorAll('#des-guide li')) { const k = Number(li.dataset.step); li.classList.toggle('now', k === n); li.classList.toggle('done', k < n); }
  }
  // Changing the test only applies from the next round: say so on the button.
  let roundTest = null;
  function pending() {
    const p = roundTest && roundTest !== testKey();
    $('des-next').classList.toggle('pulse', !!p);
    $('des-next').textContent = p ? '↻ Run again with the new test' : 'Neither: try two more';
  }
  for (const id of ['des-steps', 'des-visitors', 'des-rain', 'des-wv', 'des-wc']) $(id).addEventListener('change', pending);

  // ---------- goal ----------
  // A preset sets the goal and the test; moving a control by hand makes it custom.
  $('des-preset').innerHTML = PRESETS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('') + '<option value="custom">Custom</option>';
  function showGoal() {
    const g = goal();
    $('des-wc-v').textContent = `${g.cost}×`;
    $('des-formula').textContent = formula(g);
    const p = PRESETS.find((q) => q.id === $('des-preset').value);
    $('des-why').textContent = p ? p.why : '';
  }
  $('des-preset').addEventListener('change', () => {
    const p = PRESETS.find((q) => q.id === $('des-preset').value);
    if (p) {
      $('des-wv').value = String(Math.round(100 - 100 * p.goal.visitors));
      $('des-wc').value = String(p.goal.cost);
      $('des-visitors').value = String(p.test.visitors);
      $('des-rain').value = p.test.rain;
    }
    showGoal(); pending();
  });
  for (const id of ['des-wv', 'des-wc', 'des-visitors', 'des-rain']) $(id).addEventListener('input', () => {
    const t = test();
    const p = PRESETS.find((q) => q.goal.visitors === t.goal.visitors && q.goal.cost === t.goal.cost && q.test.visitors === t.visitors && q.test.rain === t.rain);
    $('des-preset').value = p ? p.id : 'custom';
    showGoal();
  });
  showGoal();
  // Each step in the guide jumps to its control and points at it.
  function point(el) {
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.remove('flash-target'); void el.offsetWidth; el.classList.add('flash-target');
  }
  for (const li of document.querySelectorAll('#des-guide li')) li.addEventListener('click', () => {
    if (document.querySelector('#designer [data-tab="manual"]:not(.on)')) showTab('manual');
    const k = Number(li.dataset.step);
    const card = $(`card-${shown === 'b' ? 'b' : 'a'}`);
    if (k === 1) { point($('des-steps')); $('des-steps').focus(); }
    if (k === 2) point($('des-next'));
    if (k === 3) { point(card.querySelector('[data-show]')); }
    if (k === 4) point(card.querySelector('[data-keep]') || $('des-next'));
    if (k === 5) point(card.querySelector('.des-go'));
  });

  // ---------- replay ----------
  // The cards on screen replay together on one clock, so A and B, which run
  // the same visitors, can be watched side by side.
  const replay = { t: null, playing: false, raf: 0, last: 0 };
  const clockAt = (t) => { const m = 6 * 60 + t * REPLAY_EVERY; return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };
  const replayCards = () => [...document.querySelectorAll('#designer .des-card')].filter((c) => c.offsetParent && c._item && c._item.tracks);
  function drawReplay() {
    for (const c of replayCards()) {
      const n = c._item.tracks.n, t = replay.t == null ? null : Math.min(replay.t, n - 1);
      drawMap(c.querySelector('canvas'), c._item, parentOf(c._opts.key), t);
      const r = c.querySelector('[data-scrub]'); if (r) r.value = t ?? n - 1;
      const k = c.querySelector('.des-clock'); if (k) k.textContent = t == null ? `${clockAt(n - 1)} · all trails` : clockAt(t);
      const b = c.querySelector('[data-replay]'); if (b) b.textContent = replay.playing ? '❚❚' : '▶';
    }
  }
  function stopReplay(toEnd) {
    replay.playing = false; cancelAnimationFrame(replay.raf); clearTimeout(replay.hold);
    if (toEnd) replay.t = null;
    drawReplay();
  }
  function playReplay() {
    const cards = replayCards(); if (!cards.length) return;
    const n = Math.max(...cards.map((c) => c._item.tracks.n));
    if (replay.t == null || replay.t >= n - 1) replay.t = 0;
    replay.playing = true; replay.last = performance.now();
    const tick = (now) => {
      if (!replay.playing) return;
      // About 12 seconds for the whole run.
      replay.t = Math.min(n - 1, replay.t + ((now - replay.last) / 12000) * n); replay.last = now;
      const whole = replay.t; replay.t = Math.floor(whole); drawReplay(); replay.t = whole;
      if (whole >= n - 1) {
        // Like a GIF: show the finished run for a moment, then loop.
        replay.t = null; drawReplay();
        replay.hold = setTimeout(() => { if (replay.playing) { replay.t = 0; replay.last = performance.now(); replay.raf = requestAnimationFrame(tick); } }, 2500);
        return;
      }
      replay.raf = requestAnimationFrame(tick);
    };
    replay.raf = requestAnimationFrame(tick);
  }

  // Which card's layout is on the 3D park, and what it is compared with.
  let shown = null;
  const gallery = [];
  const itemOf = (key) => (key === 'best' ? current : key && key[0] === 'g' ? gallery[Number(key.slice(1))] : pair && pair[key]);
  const parentOf = (key) => (key === 'best' || (key && key[0] === 'g') ? baseEnv(model) : pair && pair.parent);
  function show(key, byHand = false, fly = true) {
    const it = itemOf(key);
    if (!it) return;
    shown = key;
    preview({ env: it.env, parent: parentOf(key), fly });
    for (const c of document.querySelectorAll('#designer .des-card')) c.classList.toggle('on', c.id === `card-${key}`);
    for (const b of document.querySelectorAll('#designer [data-show]')) { const on = b.dataset.show === key; b.classList.toggle('on', on); b.textContent = on ? '● On the 3D park now' : '◎ Show on the 3D park'; }
    if (byHand && !busy) step(4);
  }

  const bar = (v, cls = '') => `<span class="bar"><i class="${cls}" style="width:${Math.max(0, Math.min(100, v))}%"></i></span>`;
  function card(el, item, opts = {}) {
    const sc = item.score, signs = item.env.signs.filter(Boolean).length;
    const closed = item.env.closed.length > 3 ? `${item.env.closed.length} lawns` : item.env.closed.map((id) => lawnName[id]).join(', ') || 'none';
    const vs = opts.vs && sc && opts.vs.score ? sc.total - opts.vs.score.total : null;
    el.innerHTML = `
      <div class="des-card-head"><b>${item.label}</b>${sc ? `<span class="des-total">${sc.total.toFixed(1)}${vs != null ? `<small class="${vs >= 0 ? 'up' : 'down'}">${vs >= 0 ? '+' : ''}${vs.toFixed(1)}</small>` : ''}</span>` : '<span class="des-run">running…</span>'}</div>
      <div class="des-change">${item.change}</div>${item.why ? `<p class="des-why">${item.why}</p>` : ''}
      <button class="des-show${shown === opts.key ? ' on' : ''}" data-show="${opts.key}">${shown === opts.key ? '● On the 3D park now' : '◎ Show on the 3D park'}</button>
      <div class="des-map"><canvas width="${W}" height="${H}"></canvas></div>
      ${item.tracks ? `<div class="des-replay"><button data-replay title="Replay the test run on the map">${replay.playing ? '❚❚' : '▶'}</button><input type="range" min="0" max="${item.tracks.n - 1}" value="${replay.t ?? item.tracks.n - 1}" data-scrub aria-label="Time in the test run"><span class="des-clock">${clockAt(replay.t ?? item.tracks.n - 1)}</span></div>
      <div class="des-legend"><i style="background:${DOT_COLORS[0]}"></i>visitors <i style="background:${DOT_COLORS[1]}"></i>mowers <i style="background:${DOT_COLORS[2]}"></i>stewards <i style="background:${DOT_COLORS[3]}"></i>skimmers<br><i style="background:${LAND_FILL.pond}"></i>pond <i style="background:${LAND_FILL.grove}"></i>woods <i style="background:${LAND_FILL.meadow}"></i>meadow (was lawn)</div>` : ''}
      <div class="des-env">${signs} signposts · closed: ${closed}${landText(item.env.land)} · $${item.env.budget}k budget</div>
      ${sc ? `<div class="des-scores">
        <div><span>Visitors</span>${bar(sc.visitors)}<b>${sc.visitors}</b><small>${sc.places}% of places seen, ${sc.onTime}% on time, ${sc.left} visits</small></div>
        <div><span>Park</span>${bar(sc.park)}<b>${sc.park}</b><small>presentable: lawns ${sc.lawns}%, woods ${sc.woods}%, lake ${sc.lake}%</small></div>
        <div><span>Spent</span>${bar(sc.spent / 3.2, 'cost')}<b>$${sc.spent}k</b><small>${sc.robots.mower} mowers, ${sc.robots.steward} stewards, ${sc.robots.skimmer} skimmers, ${sc.signs} signs${sc.land ? `, $${sc.land}k on land` : ''}</small></div>
      </div>` : '<div class="des-scores muted"><div class="des-wait"><i></i></div>Running the park with this layout (about 20 s)…</div>'}
      <div class="des-actions">${opts.keep ? `<button data-keep="${opts.keep}" class="primary" ${sc ? '' : 'disabled'} title="Make two new variations from this one">✓ Keep this one</button>` : ''}<button data-open="${opts.key}" class="des-go" title="Load this layout into the park and start time">▶ Run in park</button></div>`;
    el._opts = opts;
    drawMap(el.querySelector('canvas'), item, parentOf(opts.key), replay.t);
    el.classList.toggle('on', shown === opts.key);
    el._item = item;
  }

  function renderLineage() {
    $('des-lineage').innerHTML = lineage.length
      ? lineage.map((s) => `<li>${s}</li>`).join('')
      : '<li class="muted">Nothing kept yet: the variations start from the example park.</li>';
  }
  function renderTried() {
    $('des-tried-n').textContent = tried.length;
    $('des-tried').tBodies[0].innerHTML = tried.slice().reverse().map((t) => `<tr><td>${t.n}</td><td>${t.label}</td><td>${t.change}</td><td>${t.score.total.toFixed(1)}</td><td>${t.score.visitors}</td><td>${t.score.park}</td><td>$${t.score.spent}k</td></tr>`).join('');
  }

  // ---------- manual: side by side ----------
  async function newRound() {
    if (busy) return;
    busy = true; round++;
    const a = mutate(current.env, space, rand, bold()), b = mutate(current.env, space, rand, bold());
    roundTest = testKey(); pending(); step(2);
    stopReplay(true);
    pair = {
      parent: current.env,
      a: { env: a.env, change: a.change, label: `Round ${round} · A` },
      b: { env: b.env, change: b.change, label: `Round ${round} · B` },
    };
    $('des-man-note').textContent = `Round ${round}: two variations of ${current.label.toLowerCase()}, each run for ${test().steps / 60} hours with the same ${test().visitors} visitors and ${test().rain === 'dry' ? 'dry weather' : `a ${test().rain}`}, so any difference comes from the layout.`;
    card($('card-a'), pair.a, { key: 'a' }); card($('card-b'), pair.b, { key: 'b' });
    show('a');
    try {
      await Promise.all([evaluate(pair.a), evaluate(pair.b), scoreCurrent()]);
      card($('card-a'), pair.a, { key: 'a', keep: 'a', vs: current }); card($('card-b'), pair.b, { key: 'b', keep: 'b', vs: current });
      step(3);
      playReplay();
      $('des-man-note').textContent += ` The small number is the change from the environment they came from (${current.score.total.toFixed(1)}).`;
    } catch (err) { toast(err.message); }
    busy = false;
  }
  function keep(k) {
    if (busy || !pair) return;
    const it = pair[k];
    current = { ...it, label: `${it.label} (kept)` };
    lineage.push(`${it.label}: ${it.change} → ${it.score.total.toFixed(1)}`);
    renderLineage();
    newRound();
  }

  // The current environment only needs running again when the test changes.
  async function scoreCurrent() {
    if (current.score && current.test === testKey()) return;
    await evaluate(current);
  }

  // ---------- automated: epochs ----------
  const epochs = [];
  let autoRunning = false;
  async function evolve() {
    if (autoRunning) { stopAuto = true; return; }
    if (busy) {
      // A side-by-side round is still running; start once it is done.
      $('des-progress').textContent = 'Waiting for the side-by-side round to finish…';
      while (busy) await new Promise((r) => setTimeout(r, 300));
    }
    busy = autoRunning = true; stopAuto = false;
    const n = Math.max(1, Math.min(50, Number($('des-epochs').value) || 8));
    $('des-evolve').textContent = 'Stop';
    for (let e = 1; e <= n && !stopAuto; e++) {
      const k = epochs.length + 1;
      $('des-progress').textContent = `Epoch ${e} of ${n}: running two variations…`;
      const kids = [mutate(current.env, space, rand, bold()), mutate(current.env, space, rand, bold())].map((m, i) => ({ env: m.env, change: m.change, label: `Epoch ${k} · ${'AB'[i]}` }));
      try { await Promise.all([scoreCurrent(), ...kids.map((it) => evaluate(it))]); } catch (err) { toast(err.message); break; }
      const parent = current;
      const best = [parent, ...kids].sort((x, y) => y.score.total - x.score.total)[0];
      epochs.push({ k, scores: [parent, ...kids].map((it) => it.score.total), best: best.score.total, kept: best === parent ? 'parent' : best.label, change: best === parent ? 'kept the parent' : best.change });
      if (best !== parent) { lineage.push(`${best.label}: ${best.change} → ${best.score.total.toFixed(1)}`); current = { ...best, label: `${best.label} (kept)` }; }
      renderLineage(); drawChart(); renderEpochs();
      card($('card-best'), current, { key: 'best' });
      show('best');
      stopReplay(true); playReplay();
    }
    $('des-progress').textContent = stopAuto ? 'Stopped.' : `Done: ${epochs.length} epochs, ${epochs.length * 2} variations run.`;
    $('des-evolve').textContent = 'Evolve';
    busy = autoRunning = false;
  }
  function drawChart() {
    const c = $('des-chart'), g = c.getContext('2d'), w = c.width, h = c.height, pad = 28;
    const cs = getComputedStyle(document.documentElement);
    g.clearRect(0, 0, w, h);
    if (!epochs.length) return;
    const all = epochs.flatMap((e) => e.scores);
    let lo = Math.floor(Math.min(...all) - 1), hi = Math.ceil(Math.max(...all) + 1);
    const X = (i) => pad + (epochs.length === 1 ? (w - pad * 2) / 2 : (i * (w - pad * 2)) / (epochs.length - 1));
    const Y = (v) => h - 18 - ((v - lo) / (hi - lo)) * (h - 30);
    g.strokeStyle = cs.getPropertyValue('--border'); g.lineWidth = 1;
    g.fillStyle = cs.getPropertyValue('--muted'); g.font = '11px system-ui, sans-serif';
    for (const v of [lo, (lo + hi) / 2, hi]) { g.beginPath(); g.moveTo(pad, Y(v)); g.lineTo(w - 6, Y(v)); g.stroke(); g.fillText(v.toFixed(0), 2, Y(v) + 4); }
    g.fillText('epoch', w - 40, h - 3);
    epochs.forEach((e, i) => e.scores.forEach((v, j) => { g.fillStyle = j ? 'rgba(148, 163, 184, 0.7)' : 'rgba(250, 204, 21, 0.9)'; g.beginPath(); g.arc(X(i), Y(v), 2.6, 0, 7); g.fill(); }));
    g.strokeStyle = cs.getPropertyValue('--accent'); g.lineWidth = 2.2; g.beginPath();
    epochs.forEach((e, i) => (i ? g.lineTo(X(i), Y(e.best)) : g.moveTo(X(i), Y(e.best)))); g.stroke();
  }
  function renderEpochs() {
    $('des-epochs-list').innerHTML = epochs.slice().reverse().map((e) => `<li><b>Epoch ${e.k}</b>: ${e.best.toFixed(1)} · ${e.kept === 'parent' ? 'no variation beat the parent' : e.change}</li>`).join('');
  }

  // ---------- interesting parks ----------
  // Saved by tools/bake_environments.mjs: one park evolved for each goal. Each
  // carries its own test, so it runs again here exactly as it was scored.
  let galleryLoaded = false;
  async function loadGallery() {
    if (galleryLoaded) return;
    galleryLoaded = true;
    const box = $('des-gallery-cards');
    let data;
    try { data = await (await fetch(new URL('../data/interesting-parks.json', import.meta.url))).json(); }
    catch { box.innerHTML = '<p class="muted">No saved parks yet. Run tools/bake_environments.mjs.</p>'; return; }
    box.innerHTML = '';
    data.parks.forEach((p, i) => {
      const el = document.createElement('div'); el.className = 'des-card'; el.id = `card-g${i}`; box.append(el);
      gallery[i] = { env: p.env, label: p.label, change: p.summary, why: p.why, score: null };
      card(el, gallery[i], { key: `g${i}` });
    });
    await Promise.all(data.parks.map(async (p, i) => {
      const it = gallery[i];
      try {
        const r = await run(p.env, p.steps);
        it.score = r.score; it.heat = r.heat; it.tracks = tracks(r.frames);
        card($(`card-g${i}`), it, { key: `g${i}` });
      } catch (err) { toast(err.message); }
    }));
    if (!$('des-gallery').hidden) { stopReplay(true); playReplay(); }
  }

  // ---------- wiring ----------
  function showTab(tab) {
    for (const o of document.querySelectorAll('#designer [data-tab]')) o.classList.toggle('on', o.dataset.tab === tab);
    $('des-manual').hidden = tab !== 'manual';
    $('des-auto').hidden = tab !== 'auto';
    $('des-gallery').hidden = tab !== 'gallery';
    if (tab === 'gallery') loadGallery();
    if (tab === 'auto' && current.score) { card($('card-best'), { ...current, label: `Current: ${current.label}` }, { key: 'best' }); show('best'); }
    if (tab === 'manual') { if (!round && !busy) newRound(); else if (pair) show(shown === 'b' ? 'b' : 'a'); }
    stopReplay(true); if (!busy || tab === 'auto') playReplay();
  }
  function open(on = true, tab) {
    $('designer').hidden = !on;
    document.body.classList.toggle('evolving', on);
    $('btn-design').classList.toggle('on', on);
    $('btn-design').setAttribute('aria-expanded', String(on));
    if (on) showTab(tab || document.querySelector('#designer [data-tab].on')?.dataset.tab || 'manual');
    else { shown = null; preview(null); stopReplay(true); }
  }
  $('btn-design').addEventListener('click', () => open($('designer').hidden));
  $('designer-close').addEventListener('click', () => open(false));
  for (const b of document.querySelectorAll('#designer [data-tab]')) b.addEventListener('click', () => showTab(b.dataset.tab));
  $('designer').addEventListener('click', (ev) => {
    const kb = ev.target.closest('[data-keep]'); if (kb) return keep(kb.dataset.keep);
    const ob = ev.target.closest('[data-open]');
    if (ob) {
      const k = ob.dataset.open;
      const it = itemOf(k);
      if (it) { open(false); openInPark(k[0] === 'g' ? it.env : withTest(it.env), it.label); }
      return;
    }
    const rb = ev.target.closest('[data-replay]');
    if (rb) { if (replay.playing) { replay.playing = false; cancelAnimationFrame(replay.raf); clearTimeout(replay.hold); if (replay.t != null) replay.t = Math.floor(replay.t); drawReplay(); } else playReplay(); return; }
    const sb = ev.target.closest('[data-show]'); if (sb) return show(sb.dataset.show, true);
    const cd = ev.target.closest('.des-card');
    if (cd && cd.id.startsWith('card-') && !ev.target.closest('button')) show(cd.id.slice(5), true);
  });
  $('designer').addEventListener('input', (ev) => {
    const r = ev.target.closest('[data-scrub]'); if (!r) return;
    replay.playing = false; cancelAnimationFrame(replay.raf); clearTimeout(replay.hold);
    replay.t = Number(r.value); drawReplay();
  });
  $('des-next').addEventListener('click', () => newRound());
  $('des-restart').addEventListener('click', () => {
    if (busy) return;
    const t = test();
    current = $('des-from').value === 'random'
      ? { env: randomEnv(space, t, rand), label: 'Random park', change: 'a random layout', score: null }
      : { env: baseEnv(model), label: 'Example park', change: 'the example scene', score: null };
    lineage.length = 0; renderLineage();
    newRound();
  });
  $('des-evolve').addEventListener('click', evolve);
  $('des-download').addEventListener('click', () => {
    const data = { scoring: `total = ${formula(test().goal)}`, goal: test().goal, lineage, epochs, environments: tried.map(({ heat, ...t }) => t) };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'environments.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  renderLineage();
  return { open };
}
