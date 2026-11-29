// "A park designed for the winner": the section of the robots vs. people page
// that picks the winning workforce, shows the park design evolved for it
// (data/park-design.json, from tools/bake_park_design.mjs) and how it did over
// the three trial weeks, and can evolve a new design live in web workers.
import { costs, average } from './econ-costs.js';
import { TEST_DAYS, DESIGN_PRICES, designPriceDefaults, designCost, parkDayCost, mutateDesign, describeDesign, emptyDesign, designEnv } from './park-design.js';
import { trialEnvs, PLAN } from './econ-plan.js';
import { mulberry32 } from './geometry.js';

const $ = (id) => document.getElementById(id);
const WF = ['humans', 'robots'];
const NAME = { humans: 'Crew', robots: 'Robots' };
const LONG = { humans: 'the human crew', robots: 'the robot fleet' };

export async function setupDesignSection(ctx) {
  const { L, money, num, pct, css, fit, fillPolys, mix } = ctx;
  // Two saved searches: one where visitors' experience counts against a
  // design, one where only upkeep cost and the park's condition count.
  const bakedBy = { 1: null, 0: null };
  const load = async (f) => { try { const r = await fetch(f); return r.ok ? await r.json() : null; } catch { return null; } };
  [bakedBy[1], bakedBy[0]] = await Promise.all([load('data/park-design.json'), load('data/park-design-novisitors.json')]);
  const weight = () => Number(document.querySelector('input[name="vweight"]:checked')?.value ?? 1);
  const bakedNow = () => bakedBy[weight()] || null;
  const baked = bakedBy[1] || bakedBy[0];
  const STORE = 'robots-vs-people:design-prices';
  let P = designPriceDefaults();
  try { Object.assign(P, JSON.parse(localStorage.getItem(STORE) || '{}')); } catch { /* storage may be blocked */ }
  const space = baked ? { ...baked.space, lawns: L.lawns.map((l) => ({ id: l.id, name: l.name, area: l.area })) } : null;
  let liveRun = null;   // { wf, lineage, design, test, weeks }

  // ---------- who won ----------
  const CRITERIA = {
    parkday: { label: 'cheapest park-day in good shape', f: (a) => parkDayCost(a, 0), fmt: (v) => `${money(v)} per park-day in good shape`, lower: true },
    cost: { label: 'lowest cost', f: (a) => a.perDay, fmt: (v) => `${money(v)} a day`, lower: true },
    co2: { label: 'lowest CO₂', f: (a) => a.co2 / a.days, fmt: (v) => `${num(v)} kg of CO₂ a day`, lower: true },
    park: { label: 'most presentable park', f: (a) => a.park, fmt: (v) => `presentable ${pct(v)} of the time`, lower: false },
  };
  function winner() {
    const ds = ctx.dataset();
    if (!ds) return null;
    const { avg } = ctx.computed(ds);
    if (!avg.humans || !avg.robots) return null;
    const c = CRITERIA[$('crit').value];
    const h = c.f(avg.humans), r = c.f(avg.robots);
    const wf = (c.lower ? r <= h : r >= h) ? 'robots' : 'humans';
    return { wf, h, r, c, avg };
  }

  // ---------- drawing the design ----------
  function drawDesign(canvas, d) {
    const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, T = fit(W, H);
    const c = { ground: css('--m-ground'), lawn: css('--m-lawn'), woods: css('--m-woods'), path: css('--m-path'), water: css('--m-water'), ink: css('--m-ink'), surface: css('--surface'), damage: css('--damage') };
    g.fillStyle = c.ground; g.fillRect(0, 0, W, H);
    for (const l of L.lawns) {
      let col = c.lawn;
      if (d.meadow.includes(l.id)) col = '#d9c36a';
      if (d.tough.includes(l.id)) col = '#4f9d5a';
      fillPolys(g, T, l.polygons, col);
      if (d.closed.includes(l.id)) { g.globalAlpha = 0.55; fillPolys(g, T, l.polygons, '#9aa3ad'); g.globalAlpha = 1; }
    }
    fillPolys(g, T, L.woods.polygons, c.woods);
    for (const p of L.paths) fillPolys(g, T, p.polygons, c.path);
    fillPolys(g, T, L.lake.polygons, c.water);
    fillPolys(g, T, L.other.water, c.water);
    // Fence: thin where it is as it was, thick where it was made sturdier.
    L.fences.forEach((f, k) => {
      const strong = d.fences.includes(space.stretch[k]);
      g.strokeStyle = strong ? c.ink : 'rgba(120, 90, 60, 0.6)'; g.lineWidth = strong ? 3 : 1;
      g.beginPath(); g.moveTo(T.X(f.a.x), T.Y(f.a.y)); g.lineTo(T.X(f.b.x), T.Y(f.b.y)); g.stroke();
    });
    // Bins.
    for (const i of d.bins) {
      const s = space.spots[i], X = T.X(s.x), Y = T.Y(s.y);
      g.fillStyle = c.ink; g.strokeStyle = c.surface; g.lineWidth = 1.5;
      g.beginPath(); g.rect(X - 4, Y - 5, 8, 10); g.fill(); g.stroke();
    }
  }

  // ---------- the section ----------
  function render() {
    const w = winner();
    if (!w) { $('winner').textContent = 'Run the comparison first.'; return; }
    const loser = w.wf === 'robots' ? 'humans' : 'robots';
    $('winner').innerHTML = `By <b>${w.c.label}</b>, the winner is <b class="who ${w.wf}">${w.wf === 'robots' ? 'the robot fleet' : 'the human crew'}</b>: ${w.c.fmt(w.wf === 'robots' ? w.r : w.h)}, against ${w.c.fmt(w.wf === 'robots' ? w.h : w.r)} for ${LONG[loser]}.`;
    const b = bakedNow();
    const src = liveRun && liveRun.wf === w.wf && liveRun.weight === weight() ? liveRun : b?.[w.wf];
    $('evolve-wf').textContent = LONG[w.wf];
    if (!src || !space) { $('design-body').hidden = true; return; }
    $('design-body').hidden = false;
    const d = src.design;
    drawDesign($('design-map'), d);
    const dc = designCost(d, space, P);
    const items = describeDesign(d, space);
    $('design-list').innerHTML = items.length
      ? items.map((s) => `<li>${s}</li>`).join('') + `<li class="muted">Costs ${money(dc.upfront)} up front, or ${money(dc.perDay)} a day paid off over ${P.designLife} years${d.bins.length ? ' plus emptying the bins' : ''}.</li>`
      : '<li>No change beat the park as it is.</li>';
    $('design-src').textContent = src === liveRun ? `Your live run: ${src.lineage.length - 1} epochs.` : `Saved: evolved over ${b.meta.epochs} epochs of ${b.meta.kids} variations each, made ${b.meta.made}, with visitors ${weight() ? 'counted' : 'not counted'}.`;
    renderChart(src.lineage);
    renderCompare(w, src, dc);
  }

  function renderCompare(w, src, dc) {
    const A = ctx.getA();
    const before = w.avg[w.wf];
    const weeks = src.weeks && src.weeks.length ? src.weeks : null;
    const after = weeks ? average(weeks.map((s) => costs(s, A))) : null;
    const t1 = costs(src.test.plain, A), t2 = costs(src.test.best, A);
    const made = (snaps, k) => snaps.reduce((t, s) => t + Object.values(s.parcels).reduce((u, p) => u + p.made[k], 0), 0) / snaps.length;
    const ds = ctx.dataset();
    const beforeSnaps = [1, 2, 3].map((t) => ds.runs[`${t}-${w.wf}`]?.final).filter(Boolean);
    const rows = [
      ['Upkeep a day', (a) => money(a.perDay), (a) => money(a.perDay)],
      ['Design a day (paid off, bins emptied)', () => money(0), () => money(dc.perDay)],
      ['Park in good shape', (a) => pct(a.good), (a) => pct(a.good)],
      ['Lawn area / woods / lake in good shape', (a) => `${pct(a.goodParts.lawns)} / ${pct(a.goodParts.woods)} / ${pct(a.goodParts.lake)}`, (a) => `${pct(a.goodParts.lawns)} / ${pct(a.goodParts.woods)} / ${pct(a.goodParts.lake)}`],
      ['Park presentable (daily goal)', (a) => pct(a.park), (a) => pct(a.park)],
      ['Places visitors saw, of those they came for', (a) => pct(a.visitors.places), (a) => pct(a.visitors.places)],
      ['Cost of a park-day in good shape', (a) => money(parkDayCost(a, 0)), (a) => money(parkDayCost(a, dc.perDay))],
    ];
    const head = `<thead><tr><th></th><th>${weeks ? 'As it is, 3 weeks' : ''}</th><th>${weeks ? 'Redesigned, 3 weeks' : ''}</th><th>As it is, test days</th><th>Redesigned, test days</th></tr></thead>`;
    let body = rows.map(([k, f0, f1]) => `<tr><td>${k}</td><td>${weeks ? f0(before) : ''}</td><td>${weeks ? f1(after) : ''}</td><td>${f0(t1)}</td><td>${f1(t2)}</td></tr>`).join('');
    if (weeks && beforeSnaps.length) {
      body += `<tr><td>Litter dropped</td><td>${num(made(beforeSnaps, 'trash'))}</td><td>${num(made(weeks, 'trash'))}</td><td>${num(made([src.test.plain], 'trash'))}</td><td>${num(made([src.test.best], 'trash'))}</td></tr>`;
      body += `<tr><td>Fences broken</td><td>${num(made(beforeSnaps, 'fence'))}</td><td>${num(made(weeks, 'fence'))}</td><td>${num(made([src.test.plain], 'fence'))}</td><td>${num(made([src.test.best], 'fence'))}</td></tr>`;
      body += `<tr><td>Litter that went in a bin</td><td>0</td><td>${num(weeks.reduce((t, s) => t + (s.binned || 0), 0) / weeks.length)}</td><td>0</td><td>${num(src.test.best.binned || 0)}</td></tr>`;
    }
    $('design-compare').innerHTML = head + `<tbody>${body}</tbody>`;
    const empty = !describeDesign(src.design, space).length;
    if (empty) {
      $('design-verdict').innerHTML = `No variation tried beat the park as it is for ${LONG[w.wf]}. The changes that made the park look better also cost visitors something: meadows and rested lawns hold fewer people, so visitors saw fewer of the places they came for, and the yardstick counts that (switch visitors to "not counted" above to see the design without that). Bins and sturdier fences cost more than the little damage they prevented. Try evolving live for more epochs, or change the prices of the changes.`;
    } else if (after) {
      const b = parkDayCost(before, 0), a = parkDayCost(after, dc.perDay);
      $('design-verdict').innerHTML = `Over the three trial weeks, a park-day in good shape kept up by ${LONG[w.wf]} costs <b>${money(a)}</b> in the redesigned park against <b>${money(b)}</b> in the park as it is: ${a < b ? `${Math.round((1 - a / b) * 100)}% less` : `${Math.round((a / b - 1) * 100)}% more, so the changes that won on the test days did not hold up over the weeks`}.`;
    } else $('design-verdict').textContent = 'This design has only been run on the test days. Press "Test it over the three weeks" to run it over the trial weeks.';
    $('design-test').hidden = !!after || empty;
  }

  // The yardstick for each epoch: every candidate (dots) and the best so far (line).
  function renderChart(lineage) {
    const W = 520, H = 220, m = { l: 60, r: 14, t: 10, b: 28 };
    const all = lineage.flatMap((e) => e.scores);
    const lo = Math.min(...all) * 0.95, hi = Math.max(...all) * 1.02;
    const n = Math.max(1, lineage.length - 1);
    const x = (i) => m.l + (i / n) * (W - m.l - m.r), y = (v) => H - m.b - ((v - lo) / (hi - lo || 1)) * (H - m.t - m.b);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Cost of a park-day in good shape by epoch">`;
    for (const f of [0, 0.5, 1]) { const v = lo + f * (hi - lo); svg += `<line class="grid" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${money(v)}</text>`; }
    lineage.forEach((e, i) => { if (i % Math.ceil(n / 10) === 0 || i === n) svg += `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${i === 0 ? 'start' : i}</text>`; });
    lineage.forEach((e, i) => e.scores.slice(1).forEach((v) => { svg += `<circle cx="${x(i)}" cy="${y(v)}" r="3" fill="var(--muted)" opacity="0.5"><title>Epoch ${i}: ${money(v)}</title></circle>`; }));
    svg += `<path d="${lineage.map((e, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(e.best).toFixed(1)}`).join('')}" fill="none" stroke="var(--accent)" stroke-width="2.5"/>`;
    const last = lineage[lineage.length - 1];
    svg += `<circle cx="${x(n)}" cy="${y(last.best)}" r="4" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/></svg>`;
    $('design-chart').innerHTML = svg;
    $('design-steps').innerHTML = lineage.filter((e) => e.epoch > 0 && e.change !== 'kept the parent').map((e) => `<li><b>Epoch ${e.epoch}</b>: ${e.change} → ${money(e.best)}</li>`).join('') || '<li class="muted">No variation has beaten the park as it is yet.</li>';
  }

  // ---------- prices ----------
  function renderPrices() {
    $('design-prices').innerHTML = DESIGN_PRICES.map((p) => `<div class="a-row${P[p.key] !== p.value ? ' changed' : ''}"><label for="dp-${p.key}">${p.label}</label><span><input id="dp-${p.key}" data-key="${p.key}" type="number" step="any" min="0" value="${P[p.key]}"><span class="u">${p.unit}</span></span><span class="s">${p.src}</span></div>`).join('');
  }
  $('design-prices').addEventListener('input', (ev) => {
    const k = ev.target.dataset.key, v = Number(ev.target.value);
    if (!k || !isFinite(v) || v < 0) return;
    P[k] = v; try { localStorage.setItem(STORE, JSON.stringify(P)); } catch { /* fine */ }
    ev.target.closest('.a-row').classList.toggle('changed', v !== DESIGN_PRICES.find((p) => p.key === k).value);
    render();
  });
  $('crit').addEventListener('change', render);
  for (const r of document.querySelectorAll('input[name="vweight"]')) r.addEventListener('change', render);

  // ---------- evolving live ----------
  let workers = [], stop = false;
  const pool = () => Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
  function runPark(env, steps) {
    return new Promise((resolve, reject) => {
      const w = workers.pop() || new Worker(new URL('./econ-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (ev) => {
        if (ev.data.type === 'error') { reject(new Error(ev.data.error)); return; }
        if (ev.data.type === 'done') { workers.push(w); resolve(ev.data.snap); }
      };
      w.postMessage({ id: 1, env, steps, live: false });
    });
  }
  const ds0 = () => ctx.dataset().meta;
  $('design-evolve').addEventListener('click', async () => {
    if ($('design-evolve').dataset.busy) { stop = true; return; }
    const w = winner(); if (!w || !space) return;
    const epochs = Math.max(1, Math.min(40, Number($('design-epochs').value) || 6)), kids = pool();
    const meta = ds0();
    const base = trialEnvs({ days: TEST_DAYS, visitors: meta.visitors, budget: meta.budget, crewMax: meta.crewMax })[0].env;
    const A = ctx.getA(), rand = mulberry32(Date.now() % 100000);
    $('design-evolve').dataset.busy = '1'; $('design-evolve').textContent = 'Stop'; stop = false;
    try {
      $('design-progress').textContent = `Running the park as it is with ${LONG[w.wf]} (a few minutes)…`;
      const plain = await runPark(designEnv(base, emptyDesign(), w.wf), PLAN.DAY * TEST_DAYS);
      const basePlaces = plain.visitors.places;
      const wt = weight();
      const score = (snap, d) => parkDayCost(costs(snap, A), designCost(d, space, P).perDay, basePlaces, wt);
      let cur = { design: emptyDesign(), snap: plain, score: score(plain, emptyDesign()) };
      liveRun = { wf: w.wf, weight: wt, lineage: [{ epoch: 0, scores: [cur.score], best: cur.score, change: 'the park as it is' }], design: cur.design, test: { plain, best: plain }, weeks: null };
      render();
      for (let e = 1; e <= epochs && !stop; e++) {
        $('design-progress').textContent = `Epoch ${e} of ${epochs}: running ${kids} variations of the design for ${TEST_DAYS} park days…`;
        const cand = Array.from({ length: kids }, () => mutateDesign(cur.design, space, rand));
        const snaps = await Promise.all(cand.map((c) => runPark(designEnv(base, c.design, w.wf), PLAN.DAY * TEST_DAYS)));
        const scored = cand.map((c, i) => ({ design: c.design, change: c.change, snap: snaps[i], score: score(snaps[i], c.design) })).sort((a, b) => a.score - b.score);
        const kept = scored[0].score < cur.score;
        liveRun.lineage.push({ epoch: e, scores: [cur.score, ...scored.map((s) => s.score)], best: Math.min(cur.score, scored[0].score), change: kept ? scored[0].change : 'kept the parent' });
        if (kept) cur = scored[0];
        liveRun.design = cur.design; liveRun.test.best = cur.snap;
        render();
      }
      $('design-progress').textContent = stop ? 'Stopped.' : 'Done. Press "Test it over the three weeks" to see if the design holds up.';
    } catch (err) { $('design-progress').textContent = `The park could not run: ${String(err.message).split('\n')[0]}`; }
    delete $('design-evolve').dataset.busy; $('design-evolve').textContent = 'Evolve a new design live';
  });
  $('design-test').addEventListener('click', async () => {
    const w = winner(); const src = liveRun && liveRun.wf === w?.wf && liveRun.weight === weight() ? liveRun : null;
    if (!src) return;
    const meta = ds0();
    const jobs = trialEnvs({ days: meta.days, visitors: meta.visitors, budget: meta.budget, crewMax: meta.crewMax }).filter((j) => j.env.workforce === src.wf);
    $('design-test').disabled = true;
    $('design-progress').textContent = `Running the design over the three trial weeks with ${LONG[src.wf]} (a few minutes)…`;
    try {
      src.weeks = await Promise.all(jobs.map((j) => runPark({ ...j.env, design: src.design, closed: src.design.closed }, j.steps)));
      $('design-progress').textContent = 'Done.';
    } catch (err) { $('design-progress').textContent = `The park could not run: ${String(err.message).split('\n')[0]}`; }
    $('design-test').disabled = false;
    render();
  });

  renderPrices();
  render();
  return { render };
}
