// Evolves a park design for each workforce (see js/park-design.js), then
// tests the best design over the three trial weeks of the robots vs. people
// comparison. Writes data/park-design.json, which the page shows.
//
//   node tools/bake_park_design.mjs [epochs=10] [kids=3] [humans|robots|both] [visitor weight=1]
//
// With a visitor weight of 0 (visitors' experience doesn't count against a
// design), it writes data/park-design-novisitors.json instead.
//
// Run tools/bake_robots_vs_people.mjs first: the comparison's saved results
// are the "before" for each workforce.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(root, p)).href);

if (!isMainThread) {
  // A worker thread: runs parks on request.
  const { buildLayout } = await imp('js/layout.js');
  const { Model } = await imp('js/model.js');
  const { withSigns } = await imp('js/econ-plan.js');
  const m = new Model(buildLayout(JSON.parse(fs.readFileSync(path.join(root, 'data/park.json'), 'utf8'))));
  parentPort.on('message', ({ id, env, steps }) => {
    m.reset(withSigns(env, m));
    for (let i = 0; i < steps; i++) m.advance();
    parentPort.postMessage({ id, snap: m.econSnapshot() });
  });
} else {
  const epochs = Number(process.argv[2] || 10), kids = Number(process.argv[3] || 3);
  const { costs, defaults } = await imp('js/econ-costs.js');
  const { trialEnvs, PLAN } = await imp('js/econ-plan.js');
  const D = await imp('js/park-design.js');
  const { mulberry32 } = await imp('js/geometry.js');
  const { buildLayout } = await imp('js/layout.js');
  const { Model } = await imp('js/model.js');
  const space = new Model(buildLayout(JSON.parse(fs.readFileSync(path.join(root, 'data/park.json'), 'utf8')))).designSpace();
  const saved = JSON.parse(fs.readFileSync(path.join(root, 'data/robots-vs-people.json'), 'utf8'));
  const A = defaults(), P = D.designPriceDefaults();

  // A pool of worker threads.
  const pool = [], idle = [], queue = [], waiting = new Map();
  let nextId = 1;
  for (let i = 0; i < os.cpus().length; i++) {
    const w = new Worker(fileURLToPath(import.meta.url));
    w.on('message', ({ id, snap }) => { waiting.get(id)(snap); waiting.delete(id); idle.push(w); pump(); });
    pool.push(w); idle.push(w);
  }
  function pump() { while (idle.length && queue.length) { const w = idle.pop(), j = queue.shift(); waiting.set(j.id, j.resolve); w.postMessage({ id: j.id, env: j.env, steps: j.steps }); } }
  const run = (env, steps) => new Promise((resolve) => { queue.push({ id: nextId++, env, steps, resolve }); pump(); });

  const base = trialEnvs({ days: D.TEST_DAYS, visitors: saved.meta.visitors, budget: saved.meta.budget, crewMax: saved.meta.crewMax })[0].env;
  async function evolve(wf) {
    const rand = mulberry32(wf === 'robots' ? 7 : 11);
    const plain = await run(D.designEnv(base, D.emptyDesign(), wf), PLAN.DAY * D.TEST_DAYS);
    const basePlaces = plain.visitors.places;
    const score = (snap, d) => D.parkDayCost(costs(snap, A), D.designCost(d, space, P).perDay, basePlaces, weight);
    let cur = { design: D.emptyDesign(), snap: plain, score: score(plain, D.emptyDesign()), change: 'the park as it is' };
    const lineage = [{ epoch: 0, scores: [cur.score], best: cur.score, change: cur.change }];
    for (let e = 1; e <= epochs; e++) {
      const cand = Array.from({ length: kids }, () => D.mutateDesign(cur.design, space, rand));
      const snaps = await Promise.all(cand.map((c) => run(D.designEnv(base, c.design, wf), PLAN.DAY * D.TEST_DAYS)));
      const scored = cand.map((c, i) => ({ design: c.design, change: c.change, snap: snaps[i], score: score(snaps[i], c.design) }));
      const best = scored.sort((a, b) => a.score - b.score)[0];
      const kept = best.score < cur.score;
      lineage.push({ epoch: e, scores: [cur.score, ...scored.map((s) => s.score)], best: Math.min(cur.score, best.score), change: kept ? best.change : 'kept the parent' });
      if (kept) cur = best;
      console.log(`${wf} epoch ${e}: ${Math.round(cur.score)} ${kept ? `(${best.change})` : ''}`);
    }
    // The best design over the three trial weeks.
    const weeks = trialEnvs({ days: saved.meta.days, visitors: saved.meta.visitors, budget: saved.meta.budget, crewMax: saved.meta.crewMax }).filter((j) => j.env.workforce === wf);
    const finals = await Promise.all(weeks.map((j) => run({ ...j.env, design: cur.design, closed: cur.design.closed }, j.steps)));
    return { lineage, design: cur.design, test: { plain, best: cur.snap }, basePlaces, weeks: finals };
  }
  const t0 = Date.now();
  // Pass a workforce as the third argument to redo only that one.
  const only = process.argv[4] && process.argv[4] !== 'both' ? process.argv[4] : null;
  const weight = Number(process.argv[5] ?? 1);
  const outName = weight === 0 ? 'data/park-design-novisitors.json' : 'data/park-design.json';
  const prev = only ? JSON.parse(fs.readFileSync(path.join(root, outName), 'utf8')) : null;
  const [humans, robots] = await Promise.all(['humans', 'robots'].map((wf) => (only && wf !== only ? prev[wf] : evolve(wf))));
  for (const w of pool) w.terminate();
  const out = { meta: { epochs, kids, weight, made: new Date().toISOString().slice(0, 10), days: saved.meta.days }, space: { spots: space.spots, stretches: space.stretches, stretch: space.stretch }, humans, robots };
  const file = path.join(root, outName);
  fs.writeFileSync(file, JSON.stringify(out));
  console.log(`wrote ${file} (${(fs.statSync(file).size / 1024).toFixed(0)} KB) in ${((Date.now() - t0) / 60000).toFixed(1)} min`);
}
