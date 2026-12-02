// Evolves one park for each of the environment designer's goals (PRESETS in
// js/designer.js), all from the example park, the way "Evolve automatically"
// does: each epoch makes two variations of the current park (wild: most are
// park-wide moves), runs them and the current park on the goal's test, and
// keeps whichever of the three scores best. Writes data/interesting-parks.json,
// which the designer's "Interesting parks" tab shows and runs again.
//
//   node tools/bake_environments.mjs [epochs=15] [hours=8] [wildness=wild]
//
// About 14 s per 8-hour run on one core (about 10 minutes on 4 cores); all cores are used.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(root, p)).href);
const { buildLayout } = await imp('js/layout.js');
const { Model } = await imp('js/model.js');
const D = await imp('js/designer.js');
// The same park the page loads: park.json plus the sights visitors come for.
const parkData = JSON.parse(fs.readFileSync(path.join(root, 'data/park.json'), 'utf8'));
parkData.sights = JSON.parse(fs.readFileSync(path.join(root, 'data/sights.json'), 'utf8')).sights;
const model = new Model(buildLayout(parkData));

if (!isMainThread) {
  parentPort.on('message', ({ id, env, steps }) => parentPort.postMessage({ id, score: D.evaluate(model, env, steps).score }));
} else {
  const epochs = Number(process.argv[2] || 15), steps = 60 * Number(process.argv[3] || 8);
  const wild = process.argv[4] || 'wild', bold = D.DESIGN.WILD[wild];
  const space = D.designSpace(model);
  const lawnName = Object.fromEntries(space.lawns.map((l) => [l.id, l.name]));

  const idle = [], queue = [], waiting = new Map();
  let nextId = 1;
  const pool = Array.from({ length: os.cpus().length }, () => {
    const w = new Worker(fileURLToPath(import.meta.url));
    w.on('message', ({ id, score }) => { waiting.get(id)(score); waiting.delete(id); idle.push(w); pump(); });
    idle.push(w); return w;
  });
  function pump() { while (idle.length && queue.length) { const w = idle.pop(), j = queue.shift(); waiting.set(j.id, j.resolve); w.postMessage({ id: j.id, env: j.env, steps }); } }
  const run = (env) => new Promise((resolve) => { queue.push({ id: nextId++, env, resolve }); pump(); });

  // What the evolved park did, next to the example park on the same test.
  function summary(env) {
    const signs = env.signs.filter(Boolean).length;
    const closed = env.closed.length ? `${env.closed.length} lawn${env.closed.length > 1 ? 's' : ''} closed` : 'every lawn open';
    const land = Object.values(env.land || {});
    const cnt = (k) => land.filter((v) => v === k).length;
    const lt = [[cnt('pond'), 'pond'], [cnt('grove'), 'new wood'], [cnt('meadow'), 'meadow']].filter(([k]) => k).map(([k, w]) => n(k, w)).join(', ');
    return `${lt ? `${lt} · ` : ''}${signs} of 32 signposts · ${closed} · $${env.budget}k budget`;
  }
  const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
  function why(p, ex, best) {
    const s = best.score, e = ex.score;
    const diff = (a, b) => (a === b ? 'the same' : `${a > b ? '+' : ''}${a - b} point${Math.abs(a - b) === 1 ? '' : 's'}`);
    const closed = best.env.closed.map((id) => lawnName[id]);
    const bits = [];
    const signs = best.env.signs.filter(Boolean).length;
    if (signs <= 16) bits.push(`it took down ${32 - signs} of the 32 signposts`);
    else if (signs < 32) bits.push(`it kept ${signs} of the 32 signposts`);
    const landOf = (k) => Object.entries(best.env.land || {}).filter(([, v]) => v === k).map(([id]) => lawnName[id]);
    const list = (xs) => (xs.length > 3 ? `${xs.length} lawns, among them ${xs.slice(0, 3).join(', ')}` : xs.join(', '));
    for (const [k, w] of [['pond', 'into ponds'], ['grove', 'into woods'], ['meadow', 'into meadow']]) { const xs = landOf(k); if (xs.length) bits.push(`it turned ${list(xs)} ${xs.length === 1 && k === 'pond' ? 'into a pond' : w}`); }
    if (closed.length) bits.push(`it closed ${closed.length > 4 ? `${closed.length} lawns, among them ${closed.slice(0, 3).join(', ')}` : closed.join(', ')}`);
    if (best.env.budget !== ex.env.budget) bits.push(`it ${best.env.budget > ex.env.budget ? 'raised' : 'cut'} the budget from $${ex.env.budget}k to $${best.env.budget}k`);
    const did = bits.length ? `To get there ${bits.join('; ')}.` : 'No variation beat the example park.';
    return `${p.why} ${did} Visitors ${s.visitors} (${diff(s.visitors, e.visitors)} on the example park), park ${s.park} (${diff(s.park, e.park)}), spent $${s.spent}k${s.land ? `, $${s.land}k of it on land` : ''} (example $${e.spent}k), lawns presentable ${s.lawns}% of the time (example ${e.lawns}%); ${n(s.robots.mower, 'mower')}, ${n(s.robots.steward, 'steward')}, ${n(s.robots.skimmer, 'skimmer')}.`;
  }

  const t0 = Date.now();
  const parks = await Promise.all(D.PRESETS.map(async (p, pi) => {
    const rand = D.seeded(1000 + pi);
    const test = { visitors: p.test.visitors, rain: p.test.rain, goal: p.goal, seed: 1 };
    const ex = { env: D.baseEnv(model, test), change: 'the example park' };
    ex.score = await run(ex.env);
    let cur = ex;
    const lineage = [], scores = [];
    for (let k = 1; k <= epochs; k++) {
      const kids = [0, 1].map(() => { const m = D.mutate(cur.env, space, rand, bold); return { env: m.env, change: m.change }; });
      await Promise.all(kids.map(async (c) => { c.score = await run(c.env); }));
      const best = [cur, ...kids].sort((a, b) => b.score.total - a.score.total)[0];
      if (best !== cur) { lineage.push(`Epoch ${k}: ${best.change} → ${best.score.total}`); cur = best; }
      scores.push(cur.score.total);
    }
    console.log(`${p.label}: ${ex.score.total} → ${cur.score.total} (${lineage.length} kept) ${((Date.now() - t0) / 1000) | 0}s`);
    return {
      id: p.id, label: p.label, goal: p.goal, test: p.test, steps,
      env: cur.env, summary: summary(cur.env), why: why(p, ex, cur),
      score: cur.score, example: ex.score, lineage, scores,
    };
  }));
  const out = { made: new Date().toISOString().slice(0, 10), epochs, steps, wildness: wild, parks };
  fs.writeFileSync(path.join(root, 'data/interesting-parks.json'), JSON.stringify(out));
  console.log('wrote data/interesting-parks.json');
  for (const w of pool) w.terminate();
}
