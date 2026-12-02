// The environment designer's half of the simulation, with no page code, so
// it runs in the page and in the web workers (designer-worker.js).
//
// An environment is the part of the park a designer can change:
//   signs   which of the candidate signposts stand (affordances: a visitor who
//           reads one learns where nearby places are)
//   closed  lawns closed for restoration (obstacles to walkers, but no wear)
//   budget  the total budget in $k; signposts cost $2k each, the rest buys robots
// plus the test conditions every candidate in a round shares: visitors,
// weather and the random seed.
//
// Each environment is scored by running it: part for the visitors (did they
// see the places they came for, in the time they had) and part for the park
// (how much of the time the lawns, woods and lake were presentable), less
// something for the money spent. The goal (env.goal) sets the split and how
// much money counts; the default is half and half, 0.04 points per $1k.
import { RULES } from './model.js';
import { mulberry32 } from './geometry.js';

export const DESIGN = {
  MAX_CLOSED: 13,         // lawns closed at once: up to half of the 26
  BUDGET: [40, 400],      // $k
  SPEND_WEIGHT: 0.04,     // score points per $1k spent, at a cost weight of 1
  RAIN: ['dry', 'shower', 'storm'],
  // How often a variation is a park-wide move instead of one to three small
  // changes, for each setting of "how wild".
  WILD: { gentle: 0, bold: 0.25, wild: 0.6 },
};

// The goal an environment is scored against:
//   visitors  the visitors' share of the score, 0 to 1 (the park gets the rest)
//   cost      how much money counts: 1 is 0.04 points per $1k spent
export const DEFAULT_GOAL = { visitors: 0.5, cost: 1 };

// Ready-made goals and tests. Each one pulls the search toward a different
// kind of park, so evolving from the same example park under each gives a
// series of parks that look and behave differently.
export const PRESETS = [
  { id: 'balanced', label: 'Balanced', goal: { visitors: 0.5, cost: 1 }, test: { visitors: 30, rain: 'dry' },
    why: 'Visitors and upkeep count the same, and money counts a little.' },
  { id: 'visitors', label: 'Visitors first', goal: { visitors: 0.9, cost: 0.25 }, test: { visitors: 30, rain: 'dry' },
    why: 'Only the visitors\' day really counts: places seen and leaving on time.' },
  { id: 'upkeep', label: 'The robots\' park', goal: { visitors: 0.1, cost: 0.25 }, test: { visitors: 30, rain: 'dry' },
    why: 'Only a presentable park counts, however few places visitors reach.' },
  { id: 'shoestring', label: 'Shoestring', goal: { visitors: 0.5, cost: 4 }, test: { visitors: 30, rain: 'dry' },
    why: 'Every $1k spent costs four times as much score.' },
  { id: 'lavish', label: 'Money no object', goal: { visitors: 0.5, cost: 0 }, test: { visitors: 30, rain: 'dry' },
    why: 'Spending is free, so the only question is what money can buy.' },
  { id: 'crowd', label: 'Crowded day', goal: { visitors: 0.5, cost: 1 }, test: { visitors: 80, rain: 'dry' },
    why: '80 visitors instead of 30: more wear, more litter, more broken fences.' },
  { id: 'storm', label: 'Storm day', goal: { visitors: 0.5, cost: 1 }, test: { visitors: 30, rain: 'storm' },
    why: 'A storm at 8:00 floods low lawns and paths.' },
];

// The example scene's arrangement, as an environment.
export function baseEnv(model, test = {}) {
  return {
    signs: model.allSignposts.map(() => true),
    closed: [],
    budget: (RULES.BUDGET + model.allSignposts.length * RULES.SIGN_PRICE) / 1000,
    visitors: test.visitors ?? 30, rain: test.rain ?? 'dry', seed: test.seed ?? 1,
    goal: { ...DEFAULT_GOAL, ...test.goal },
  };
}

// What a designer can change, for building and describing variations.
export function designSpace(model) {
  return {
    signs: model.allSignposts.map((sp) => ({ id: sp.id, x: sp.x, y: sp.y })),
    lawns: model.lawns.map((l) => ({ id: l.id, name: l.name, area: l.area, x: l.center?.x ?? 0, y: l.center?.y ?? 0 })),
    center: model.center?.position ?? null,
  };
}

// A variation of the parent. Usually one to three changes; with chance
// `bold`, a park-wide move instead (see boldMove), so the search can reach
// parks that one signpost or lawn at a time would never find. Returns the
// child and a note on what changed.
export function mutate(env, space, rand, bold = 0) {
  const e = { ...env, signs: [...env.signs], closed: [...env.closed] };
  if (bold > 0 && rand() < bold) return boldMove(e, space, rand);
  const notes = [];
  const n = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) {
    const r = rand();
    if (r < 0.55) {
      const k = Math.floor(rand() * e.signs.length);
      e.signs[k] = !e.signs[k];
      notes.push(`${e.signs[k] ? 'added' : 'removed'} signpost ${k + 1}`);
    } else if (r < 0.8) {
      const l = space.lawns[Math.floor(rand() * space.lawns.length)];
      if (e.closed.includes(l.id)) { e.closed = e.closed.filter((id) => id !== l.id); notes.push(`opened ${l.name}`); }
      else if (e.closed.length < DESIGN.MAX_CLOSED) { e.closed.push(l.id); notes.push(`closed ${l.name}`); }
    } else {
      const d = (rand() < 0.5 ? -1 : 1) * 20;
      const b = Math.max(DESIGN.BUDGET[0], Math.min(DESIGN.BUDGET[1], e.budget + d));
      if (b !== e.budget) { notes.push(`budget ${b > e.budget ? 'up' : 'down'} to $${b}k`); e.budget = b; }
    }
  }
  return { env: e, change: notes.join(', ') || 'no change' };
}

// A park-wide move: many signposts, many lawns or the whole budget at once.
function boldMove(e, space, rand) {
  const r = rand();
  const c = space.center;
  const dist = (l) => (c ? Math.hypot(l.x - c.x, l.y - c.y) : 0);
  const some = () => 3 + Math.floor(rand() * (DESIGN.MAX_CLOSED - 2));
  const say = (change) => ({ env: e, change: `park-wide: ${change}` });
  if (r < 0.14) {
    e.signs = e.signs.map(() => rand() < 0.2);
    return say(`took down most signposts (${e.signs.filter(Boolean).length} left)`);
  }
  if (r < 0.24) { e.signs = e.signs.map(() => true); return say('put up every signpost'); }
  if (r < 0.36) {
    e.signs = e.signs.map(() => rand() < 0.5);
    return say(`moved the signposts around (${e.signs.filter(Boolean).length} stand)`);
  }
  if (r < 0.5) {
    const k = some();
    const pool = space.lawns.map((l) => [rand(), l.id]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
    e.closed = pool.slice(0, k);
    return say(`closed ${k} lawns at random`);
  }
  if (r < 0.62) {
    // The lawns far from the robot center are the slowest to keep up.
    const k = some();
    e.closed = [...space.lawns].sort((a, b) => dist(b) - dist(a)).slice(0, k).map((l) => l.id);
    return say(`closed the ${k} lawns farthest from the robot center`);
  }
  if (r < 0.7) {
    const k = some();
    e.closed = [...space.lawns].sort((a, b) => dist(a) - dist(b)).slice(0, k).map((l) => l.id);
    return say(`closed the ${k} lawns nearest the robot center`);
  }
  if (r < 0.8) {
    // The biggest lawns take longest to mow.
    const k = 2 + Math.floor(rand() * 5);
    e.closed = [...space.lawns].sort((a, b) => b.area - a.area).slice(0, k).map((l) => l.id);
    return say(`closed the ${k} biggest lawns`);
  }
  if (r < 0.86 && e.closed.length) { const n = e.closed.length; e.closed = []; return say(`reopened every lawn (${n} ${n === 1 ? 'was' : 'were'} closed)`); }
  const [lo, hi] = DESIGN.BUDGET;
  let b = e.budget;
  while (b === e.budget) b = lo + Math.round((rand() * (hi - lo)) / 20) * 20;
  const was = e.budget; e.budget = b;
  return say(`budget ${b > was ? 'up' : 'down'} from $${was}k to $${b}k`);
}

// A fresh random environment, for starting over.
export function randomEnv(space, test, rand) {
  const e = baseEnv({ allSignposts: space.signs }, test);
  e.signs = e.signs.map(() => rand() < 0.5);
  e.budget = DESIGN.BUDGET[0] + Math.round((rand() * (DESIGN.BUDGET[1] - DESIGN.BUDGET[0])) / 20) * 20;
  const k = Math.floor(rand() * 3);
  for (let i = 0; i < k; i++) { const l = space.lawns[Math.floor(rand() * space.lawns.length)]; if (!e.closed.includes(l.id)) e.closed.push(l.id); }
  return e;
}

// The score's total under a goal, from its parts (0 to 1 each, and $k).
export function total(visitors, park, spent, goal = DEFAULT_GOAL) {
  const g = { ...DEFAULT_GOAL, ...goal };
  return 100 * (g.visitors * visitors + (1 - g.visitors) * park) - DESIGN.SPEND_WEIGHT * g.cost * spent;
}
export const formula = (goal = DEFAULT_GOAL) => {
  const g = { ...DEFAULT_GOAL, ...goal };
  return `${Math.round(100 * g.visitors)} × visitors + ${Math.round(100 * (1 - g.visitors))} × park − ${+(DESIGN.SPEND_WEIGHT * g.cost).toFixed(3)} × $k spent`;
};

export function score(model, goal = DEFAULT_GOAL) {
  // A run of exactly one park day ends as the day rolls over; score that day.
  const done = model.day.steps === 0 && model.history.length ? model.history[model.history.length - 1] : null;
  const v = model.visitorStats(), d = done || model.dayShares();
  const visitors = v.left ? 0.6 * v.places + 0.4 * v.onTime : 0;
  const park = (d.lawns + d.woods + d.lake) / 3;
  const spent = (model.fleetCost() + model.signCost()) / 1000;
  return {
    total: Math.round(total(visitors, park, spent, goal) * 10) / 10,
    visitors: Math.round(visitors * 100), park: Math.round(park * 100), spent,
    places: Math.round(v.places * 100), onTime: Math.round(v.onTime * 100), left: v.left,
    minutes: Math.round(v.minutes), distance: Math.round(v.distance),
    lawns: Math.round(d.lawns * 100), woods: Math.round(d.woods * 100), lake: Math.round(d.lake * 100),
    robots: { mower: model.mowers.length, steward: model.stewards.length, skimmer: model.skimmers.length },
    signs: model.signposts.length,
  };
}

// Run one environment for `steps` minutes and score it. The heat map is
// where agents walked, on the agents' 10 ft knowledge grid.
//
// It also records a replay: every REPLAY_EVERY minutes, where each visitor
// and robot is, as [id, kind, x, y] per agent (kind 0 visitor, 1 mower,
// 2 steward, 3 skimmer). Small enough to send back with the score.
export const REPLAY_EVERY = 2;
const KIND = { mower: 1, steward: 2, skimmer: 3 };
export function evaluate(model, env, steps) {
  model.reset(env);
  const ids = new Map(), frames = [];
  const idOf = (id) => { if (!ids.has(id)) ids.set(id, ids.size); return ids.get(id); };
  const snap = () => {
    const out = [];
    for (const p of model.people) out.push(idOf(p.id), 0, p.x, p.y);
    for (const r of model.robots()) out.push(idOf(r.id), KIND[r.kind], r.x, r.y);
    frames.push(Float32Array.from(out));
  };
  snap();
  for (let i = 0; i < steps; i++) { model.advance(); if ((i + 1) % REPLAY_EVERY === 0) snap(); }
  return { score: score(model, env.goal), heat: Float32Array.from(model.heat), frames };
}

export const seeded = mulberry32;
