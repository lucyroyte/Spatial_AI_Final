// Designing a park for whoever won the robots vs. people comparison: change
// the park itself so visitors do less damage, or so the damage that happens
// suits the winning workforce, and keep the changes that make a presentable
// park cheaper.
//
// A design is { bins, fences, tough, meadow, closed } (see DESIGN_FX in
// economy.js). Designs are evolved like the environment designer's layouts:
// each epoch makes a few variations of the current best, runs each for a
// park day with the winning workforce on the same test day, and keeps the
// best by the yardstick below. No page code, so it runs in workers and node.

export const DESIGN_LIMITS = { BINS: 24, CLOSED: 3 };
// Each candidate runs this many park days: long enough for grass to outgrow
// slow mowers and for wear to build up, which one day hides.
export const TEST_DAYS = 3;


export const emptyDesign = () => ({ bins: [], fences: [], tough: [], meadow: [], closed: [] });

// Prices of the changes. Every number is an assumption; `src` says which.
export const DESIGN_PRICES = [
  { key: 'binPrice', label: 'Litter bin, installed', unit: '$', value: 1200, src: 'Estimate for a park-grade bin' },
  { key: 'binService', label: 'Emptying a bin', unit: '$/day', value: 6, src: 'Estimate: about 10 minutes of a sanitation worker\'s time a day' },
  { key: 'fencePrice', label: 'Sturdier Ramble fence', unit: '$/ft', value: 40, src: 'Estimate for heavier post-and-rail' },
  { key: 'turfPrice', label: 'Reinforced turf', unit: '$/sq ft', value: 1.5, src: 'Estimate for turf laid on a reinforcing mesh' },
  { key: 'meadowPrice', label: 'Turning lawn into meadow', unit: '$/sq ft', value: 0.4, src: 'Estimate for seeding a native meadow mix' },
  { key: 'designLife', label: 'Life of these changes', unit: 'years', value: 10, src: 'Estimate' },
];
export const designPriceDefaults = () => Object.fromEntries(DESIGN_PRICES.map((p) => [p.key, p.value]));

const lawnArea = (space, ids) => ids.reduce((t, id) => t + (space.lawns.find((l) => l.id === id)?.area || 0), 0);

// What a design costs: up front, and per day (paid off over its life, plus emptying bins).
export function designCost(d, space, P) {
  const fenceFt = d.fences.reduce((t, i) => t + space.stretches[i].ft, 0);
  const upfront = d.bins.length * P.binPrice + fenceFt * P.fencePrice + lawnArea(space, d.tough) * P.turfPrice + lawnArea(space, d.meadow) * P.meadowPrice;
  return { upfront, perDay: upfront / (P.designLife * 365) + d.bins.length * P.binService, fenceFt };
}

// The yardstick: what a park-day in good shape costs. Upkeep and the
// design's daily cost, divided by the share of the park in good shape
// (minute by minute: the lawn area that looks good, the Ramble, the Lake).
// That share moves with every lawn, so small improvements count, where the
// daily goal only counts once 80% of all the lawn area looks good. Resting lawns that visitors wanted to see counts against it:
// the cost is also divided by how well visitors did against the plain park.
// `weight` is how much visitors count: 1 fully, 0 not at all.
export function parkDayCost(c, designPerDay = 0, basePlaces = null, weight = 1) {
  const vf = basePlaces ? Math.min(1, (c.visitors.places || 0) / Math.max(0.01, basePlaces)) : 1;
  return (c.perDay + designPerDay) / Math.max(0.05, c.good ?? c.park) / Math.max(0.2, vf) ** weight;
}

// One to two changes to a design. Returns the new design and what changed.
export function mutateDesign(d, space, rand) {
  const e = { bins: [...d.bins], fences: [...d.fences], tough: [...d.tough], meadow: [...d.meadow], closed: [...d.closed] };
  const notes = [];
  const pick = (n) => Math.floor(rand() * n);
  const lawn = () => space.lawns[pick(space.lawns.length)];
  // Lawn changes go to one to three lawns at once.
  const lawns = () => { const out = []; const k = 1 + pick(3); for (let i = 0; i < k; i++) { const l = lawn(); if (!out.includes(l)) out.push(l); } return out; };
  const toggle = (arr, v) => { const i = arr.indexOf(v); if (i >= 0) { arr.splice(i, 1); return false; } arr.push(v); return true; };
  // Now and then, a bold move across the whole park, so the search can reach
  // designs that one lawn at a time would never find.
  if (rand() < 0.25) {
    const b = rand(), half = () => space.lawns.filter(() => rand() < 0.5);
    if (b < 0.4) {
      const ls = half();
      e.meadow = [...new Set([...e.meadow, ...ls.map((l) => l.id)])]; e.tough = e.tough.filter((id) => !e.meadow.includes(id));
      notes.push(`let meadows grow on ${ls.length} more lawns`);
    } else if (b < 0.6) {
      const ls = half();
      e.tough = [...new Set([...e.tough, ...ls.map((l) => l.id)])]; e.meadow = e.meadow.filter((id) => !e.tough.includes(id));
      notes.push(`laid reinforced turf on ${ls.length} more lawns`);
    } else if (b < 0.8) {
      const add = space.spots.map((_, i) => i).filter((i) => !e.bins.includes(i) && rand() < 0.3).slice(0, DESIGN_LIMITS.BINS - e.bins.length);
      e.bins.push(...add);
      notes.push(`added ${add.length} litter bins`);
    } else {
      e.fences = space.stretches.map((s) => s.i);
      notes.push('strengthened the whole Ramble fence');
    }
    return { design: e, change: notes.join(', ') };
  }
  const n = 1 + pick(2);
  for (let k = 0; k < n; k++) {
    const r = rand();
    if (r < 0.35) {
      const i = pick(space.spots.length);
      if (!e.bins.includes(i) && e.bins.length >= DESIGN_LIMITS.BINS) continue;
      notes.push(`${toggle(e.bins, i) ? 'added' : 'removed'} a bin at ${space.spots[i].what === 'junction' ? `junction ${i + 1}` : space.spots[i].what}`);
    } else if (r < 0.5) {
      const i = pick(space.stretches.length);
      notes.push(`${toggle(e.fences, i) ? 'strengthened' : 'went back to the old'} fence section ${i + 1}`);
    } else if (r < 0.7) {
      for (const l of lawns()) {
        e.meadow = e.meadow.filter((id) => id !== l.id);
        notes.push(`${toggle(e.tough, l.id) ? 'laid reinforced turf on' : 'took the reinforced turf off'} ${l.name}`);
      }
    } else if (r < 0.88) {
      for (const l of lawns()) {
        e.tough = e.tough.filter((id) => id !== l.id);
        notes.push(`${toggle(e.meadow, l.id) ? 'let a meadow grow on' : 'went back to mowing'} ${l.name}`);
      }
    } else {
      const l = lawn();
      if (!e.closed.includes(l.id) && e.closed.length >= DESIGN_LIMITS.CLOSED) continue;
      notes.push(`${toggle(e.closed, l.id) ? 'rested' : 'reopened'} ${l.name}`);
    }
  }
  return { design: e, change: notes.join(', ') || 'no change' };
}

// A short list of what a design does, for people.
export function describeDesign(d, space) {
  const name = (id) => space.lawns.find((l) => l.id === id)?.name || id;
  const out = [];
  if (d.bins.length) out.push(`${d.bins.length} litter bin${d.bins.length > 1 ? 's' : ''}`);
  if (d.fences.length) out.push(`sturdier fence on ${d.fences.length} of ${space.stretches.length} sections of the Ramble`);
  if (d.tough.length) out.push(`reinforced turf on ${d.tough.map(name).join(', ')}`);
  if (d.meadow.length) out.push(`meadow on ${d.meadow.map(name).join(', ')}`);
  if (d.closed.length) out.push(`${d.closed.map(name).join(', ')} rested for the week`);
  return out;
}

// The test every candidate design shares: the first TEST_DAYS days of the first trial's week.
export const designEnv = (base, design, workforce) => ({ ...base, workforce, design, closed: design.closed, seed: 1, rain: 'week' });
