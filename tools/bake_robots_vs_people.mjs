// Runs the robots vs. people comparison ahead of time, so the page has
// results to show the moment it opens: three trials (three different weeks of
// weather and visitors), each run once with a human crew and once with the
// robot fleet. Writes data/robots-vs-people.json.
//
//   node tools/bake_robots_vs_people.mjs [days=7] [visitors=30]
//
// Each run takes a couple of minutes; they run in parallel worker threads.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (p) => import(pathToFileURL(path.join(root, p)).href);

if (isMainThread) {
  const days = Number(process.argv[2] || 7), visitors = Number(process.argv[3] || 30);
  const { trialEnvs } = await imp('js/econ-plan.js');
  const jobs = trialEnvs({ days, visitors });
  const pool = Math.max(1, Math.min(jobs.length, os.cpus().length));
  console.log(`${jobs.length} runs of ${days} days, ${pool} at a time`);
  const results = [];
  let next = 0;
  await new Promise((done, fail) => {
    let running = 0;
    const start = () => {
      if (next >= jobs.length) { if (!running) done(); return; }
      const job = jobs[next++];
      running++;
      const t0 = Date.now();
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: job });
      w.on('message', (r) => { results.push({ ...job, ...r }); console.log(`trial ${job.trial} ${job.env.workforce}: ${((Date.now() - t0) / 1000).toFixed(0)} s`); });
      w.on('error', fail);
      w.on('exit', () => { running--; start(); });
    };
    for (let i = 0; i < pool; i++) start();
  });
  results.sort((a, b) => a.trial - b.trial || a.env.workforce.localeCompare(b.env.workforce));
  const out = {
    meta: { days, visitors, budget: jobs[0].env.robotBudget, crewMax: jobs[0].env.crewMax, made: new Date().toISOString().slice(0, 10) },
    runs: results.map((r) => ({ trial: r.trial, seed: r.env.seed, workforce: r.env.workforce, days: r.days, final: r.final, frame: r.frame })),
  };
  const file = path.join(root, 'data/robots-vs-people.json');
  fs.writeFileSync(file, JSON.stringify(out));
  console.log(`wrote ${file} (${(fs.statSync(file).size / 1024).toFixed(0)} KB)`);
} else {
  const { buildLayout } = await imp('js/layout.js');
  const { Model } = await imp('js/model.js');
  const { frame } = await imp('js/econ-frame.js');
  const { withSigns } = await imp('js/econ-plan.js');
  const L = buildLayout(JSON.parse(fs.readFileSync(path.join(root, 'data/park.json'), 'utf8')));
  const m = new Model(L);
  m.reset(withSigns(workerData.env, m));
  for (let i = 0; i < workerData.steps; i++) m.advance();
  parentPort.postMessage({ days: m.econ.days, final: m.econSnapshot(), frame: frame(m) });
}
