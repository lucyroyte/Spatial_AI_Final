// What a park looks like at one moment, small enough to post a few times a
// second from a worker: for the live maps on the robots vs. people page.
const KIND = { mower: 0, steward: 1, skimmer: 2 };

// Worker state: 0 working, 1 idle or standing by, 2 on a break, 3 charging.
export function frame(m) {
  const workers = m.robots().map((r) => [KIND[r.kind], Math.round(r.x), Math.round(r.y),
    r.onBreak ? 2 : !r.human && (r.state === 'charging' || r.state === 'returning') ? 3 : r.state === 'idle' || r.state === 'docked' ? 1 : 0]);
  const people = [];
  for (const p of m.people) if (p.activity !== 'boating') people.push(Math.round(p.x), Math.round(p.y));
  const litter = m.litter.map((l) => [Math.round(l.x), Math.round(l.y), l.type === 'hole' ? 2 : l.type === 'poop' ? 1 : 0]);
  const fences = [];
  for (const f of m.fences) if (f.status === 'broken') fences.push([Math.round((f.a.x + f.b.x) / 2), Math.round((f.a.y + f.b.y) / 2)]);
  const now = m.day.now || m.presentable();
  return {
    t: m.time, day: m.day.number, clock: m.clock(), rain: m.weather.rainIntensity,
    workers, people, litter, fences, wear: m.lawns.map((l) => Math.round(l.wear)),
    duck: m.duckweedCover(), weeds: m.woods.weedCover, now: { lawns: now.lawns, woods: now.woods, lake: now.lake },
    shares: m.dayShares(),
  };
}
