// Who does the park's upkeep: a robot fleet (the default) or a human crew,
// and the ledger that counts what the upkeep took and what visitors damaged.
//
// The model only counts physical quantities: minutes paid and worked, battery
// used, engine minutes, robots owned, damage made and repaired on each
// parcel of the park. Prices are applied afterwards (econ-costs.js), so the
// comparison page can change a wage or an electricity price without running
// the park again.
//
// A human crew does the same jobs as the robots, with the same eyes, maps and
// job board, but:
//   - works 8-hour shifts (6:00-14:00 and 14:00-22:00) instead of running on a
//     battery: paid for every minute on site, including breaks and standing by
//   - takes two 15-minute breaks and a 30-minute meal, and shelters in storms
//   - is called in by the same controller, up to CREW.MAX_ON_SHIFT at once;
//     someone called in is paid at least 4 hours (New York call-in pay)
//   - mows on a ride-on mower (faster than a robot mower, but it burns gas),
//     weeds by hand (faster than a robot), and skims duckweed by rake from a
//     rowed skiff (slower than a robot skimmer)
// These methods are mixed into Model (see model.js).

export const CREW = {
  SHIFT: 480,                                   // minutes; the 16-hour park day is two shifts
  MAX_ON_SHIFT: 10,                             // workers on site at once
  MIN_PAY: 240,                                 // minutes of call-in pay
  NO_CALL_IN_LAST: 60,                          // nobody is called in for the last hour of a shift
  BREAKS: [[120, 15], [240, 30], [360, 15]],    // [minutes after clocking in, length]
  SPEED: { mower: 60, steward: 30, skimmer: 10 },   // ft per minute; robots: mower 30, steward 30, skimmer 14
  WEEDING: 2,                                   // × the robot steward's weeding rate
  SKIMMING: 0.5,                                // × the robot skimmer's duckweed rate
  NAMES: { mower: 'groundskeeper', steward: 'park worker', skimmer: 'skiff worker' },
  PREFIX: { mower: 'G', steward: 'W', skimmer: 'F' },
};

// Parcels of the park, for the spatial ledger: each lawn, the Ramble, the
// Lake, and the paths together.
const parcelOf = (r) => (!r ? 'paths' : r.kind === 'path' ? 'paths' : r.id);
const WORKING = new Set(['traveling', 'mowing', 'reseeding', 'repairing', 'collecting', 'weeding', 'eating', 'patrolling']);
const DAMAGE = ['trash', 'poop', 'hole', 'fence', 'turf'];

export const EconomyBehaviors = {
  idPrefix(kind) {
    if (this.workforce === 'humans') return CREW.PREFIX[kind];
    return kind === 'mower' ? 'M' : kind === 'steward' ? 'S' : 'K';
  },
  // Can the controller add one more of this kind?
  canAdd(kind, price, budget) {
    if (this.workforce !== 'humans') return this.fleetCost() + price <= budget;
    const left = CREW.SHIFT - (this.day.steps % CREW.SHIFT);
    return this.robots().length < (this.env?.crewMax ?? CREW.MAX_ON_SHIFT) && left > CREW.NO_CALL_IN_LAST;
  },
  hire(r) {
    r.human = true; r.price = 0; r.hiredAt = this.time; r.onBreak = false;
    if (this.econ) this.econ.hires[r.kind]++;
  },

  // ---------- shifts, instead of batteries ----------
  stepShift(r) {
    const on = this.time - r.hiredAt;
    let brk = false;
    for (const [at, len] of CREW.BREAKS) if (on >= at && on < at + len) brk = true;
    const storm = this.weather.rainIntensity === 'heavy';
    r.onBreak = brk || storm;
    r.breakWhy = brk ? 'on break' : storm ? 'sheltering from the storm' : '';
    // Told to stand by: walk back to the center and wait there (still paid).
    if (r.recalled && r.state !== 'returning' && r.state !== 'docked') {
      this.releaseTask(r);
      r.state = 'returning';
      r.route = this.routeHome(r) || [];
    }
  },
  clockOut(r) {
    const E = this.econ, paid = this.time - r.hiredAt;
    if (paid < CREW.MIN_PAY) E.callInMin[r.kind] += CREW.MIN_PAY - paid;
    this.releaseTask(r);
    this.fleet.mind.mergeFrom(r.mind);
    const list = r.kind === 'mower' ? this.mowers : r.kind === 'steward' ? this.stewards : this.skimmers;
    list.splice(list.indexOf(r), 1);
  },
  // The scheduled crew at the start of each shift, like the robots' starting fleet.
  startShift() {
    const c = this.center;
    const ps = this.paths.slice().sort((a, b) => Math.hypot(a.anchor.x - c.position.x, a.anchor.y - c.position.y) - Math.hypot(b.anchor.x - c.position.x, b.anchor.y - c.position.y));
    this.buyRobot('mower', this.randomPointIn(ps[1]), true);
    this.buyRobot('steward', this.randomPointIn(ps[3]), true);
    this.buyRobot('skimmer', { ...c.dock }, true);
    this.note(`Shift change: a ${CREW.NAMES.mower}, a ${CREW.NAMES.steward} and a ${CREW.NAMES.skimmer} clocked in.`);
  },

  // ---------- a week of weather ----------
  // Each day's weather comes from its own random stream, so the robot and
  // crew runs with the same seed get the same week.
  weekWeather(seed, days = 7) {
    let s = (seed * 2654435761) >>> 0;
    const rnd = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const out = [];
    for (let d = 0; d < days; d++) { const x = rnd(); out.push(x < 0.55 ? 'dry' : x < 0.85 ? 'shower' : 'storm'); }
    return out;
  },
  todaysRain() {
    const r = this.env?.rain;
    if (r !== 'week') return r;
    return this.weekRain[(this.day.number - 1) % this.weekRain.length];
  },

  // ---------- the ledger ----------
  econReset() {
    const kinds = () => ({ mower: 0, steward: 0, skimmer: 0 });
    const parcels = {};
    const add = (id, name, area) => { parcels[id] = { id, name, area, made: Object.fromEntries(DAMAGE.map((k) => [k, 0])), fixed: Object.fromEntries(DAMAGE.map((k) => [k, 0])), workMin: 0 }; };
    for (const l of this.lawns) add(l.id, l.name, l.area);
    add('woods', this.woods.name || 'the Ramble', this.woods.area);
    add('lake', this.lake.name || 'the Lake', this.lake.area);
    add('paths', 'Paths', this.paths.reduce((s, p) => s + (p.area || p.cells.length * this.layout.cell ** 2), 0));
    this.econ = {
      workforce: this.workforce,
      paidMin: kinds(), workMin: kinds(), breakMin: kinds(), standbyMin: kinds(), callInMin: kinds(), hires: kinds(),
      ownedMin: kinds(), usedPct: kinds(), chargeMin: kinds(), engineMin: 0, peak: kinds(),
      waits: { litter: [0, 0], fence: [0, 0] },   // [total minutes, count]
      parcels, days: [],
    };
    for (const r of this.robots()) if (r.human) this.econ.hires[r.kind]++;
    this._lit = new Map(this.litter.map((l) => [l.id, { t: 0, type: l.type, p: parcelOf(this.byId[l.location]) }]));
    for (const v of this._lit.values()) parcels[v.p].made[v.type]++;
    this._fence = this.fences.map((f) => (f.status === 'broken' ? 0 : -1));
    for (const t of this._fence) if (t === 0) parcels.woods.made.fence++;
    this._wear = this.lawns.map((l) => l.wear);
    this.lawns.forEach((l) => { parcels[l.id].made.turf += (l.wear / 100) * l.area; });   // wear from before the run
    for (const r of this.robots()) r._bat = r.battery;
  },

  stepEconomy() {
    const E = this.econ, P = E.parcels, t = this.time;
    // Workers and robots: what each minute went on, and where.
    const count = { mower: 0, steward: 0, skimmer: 0 };
    for (const r of this.robots()) {
      count[r.kind]++;
      const k = r.kind, working = WORKING.has(r.state) && !r.onBreak;
      if (r.human) {
        E.paidMin[k]++;
        if (r.onBreak) E.breakMin[k]++;
        else if (working) E.workMin[k]++;
        else E.standbyMin[k]++;
        if (k === 'mower' && !r.onBreak && (working || r.state === 'returning')) E.engineMin++;
      } else {
        E.ownedMin[k]++;
        if (working) E.workMin[k]++;
        if (r.state === 'charging' || r.state === 'docked') E.chargeMin[k]++;
        if (r.battery < r._bat) E.usedPct[k] += r._bat - r.battery;
        r._bat = r.battery;
      }
      if (working) P[k === 'skimmer' ? 'lake' : parcelOf(this.byId[r.location])].workMin++;
    }
    for (const k in count) E.peak[k] = Math.max(E.peak[k], count[k]);
    // Damage made and repaired: litter, dog poop and holes, fences, worn turf.
    const now = new Set();
    for (const l of this.litter) {
      now.add(l.id);
      if (!this._lit.has(l.id)) { const v = { t, type: l.type, p: parcelOf(this.byId[l.location]) }; this._lit.set(l.id, v); P[v.p].made[v.type]++; }
    }
    for (const [id, v] of this._lit) {
      if (now.has(id)) continue;
      P[v.p].fixed[v.type]++; E.waits.litter[0] += t - v.t; E.waits.litter[1]++;
      this._lit.delete(id);
    }
    this.fences.forEach((f, i) => {
      const was = this._fence[i];
      if (f.status === 'broken' && was < 0) { this._fence[i] = t; P.woods.made.fence++; }
      else if (f.status !== 'broken' && was >= 0) { P.woods.fixed.fence++; E.waits.fence[0] += t - was; E.waits.fence[1]++; this._fence[i] = -1; }
    });
    this.lawns.forEach((l, i) => {
      const d = l.wear - this._wear[i];
      if (d > 0) P[l.id].made.turf += (d / 100) * l.area;    // square feet of fully worn turf
      else if (d < 0) P[l.id].fixed.turf += (-d / 100) * l.area;
      this._wear[i] = l.wear;
    });
    // Shift changes and the end of each day.
    const ds = this.day.steps;
    if (this.workforce === 'humans' && ds % CREW.SHIFT === 0) {
      for (const r of this.robots()) this.clockOut(r);
      this.startShift();
    }
    if (ds === 0) E.days.push(this.econSnapshot(true));
  },

  // Damage still waiting for repair, by parcel.
  outstanding() {
    const out = {};
    for (const id in this.econ.parcels) out[id] = Object.fromEntries(DAMAGE.map((k) => [k, 0]));
    for (const v of this._lit.values()) out[v.p][v.type]++;
    for (const t of this._fence) if (t >= 0) out.woods.fence++;
    this.lawns.forEach((l) => { out[l.id].turf = (l.wear / 100) * l.area; });
    return out;
  },

  // Everything the comparison page needs, as plain numbers.
  // `light` leaves out the per-parcel ledger (for the end-of-day snapshots).
  econSnapshot(light = false) {
    const E = this.econ, v = this.visitorStats();
    const clone = (o) => JSON.parse(JSON.stringify(o));
    return {
      t: this.time, day: this.day.number, workforce: this.workforce,
      paidMin: clone(E.paidMin), workMin: clone(E.workMin), breakMin: clone(E.breakMin), standbyMin: clone(E.standbyMin),
      callInMin: clone(E.callInMin), hires: clone(E.hires), ownedMin: clone(E.ownedMin), usedPct: clone(E.usedPct),
      chargeMin: clone(E.chargeMin), engineMin: E.engineMin, peak: clone(E.peak),
      robotsOwned: this.workforce === 'robots' ? { mower: this.mowers.length, steward: this.stewards.length, skimmer: this.skimmers.length } : null,
      waits: clone(E.waits), parcels: light ? null : clone(E.parcels), outstanding: light ? null : this.outstanding(),
      history: this.history.map((h) => ({ ...h })),
      visitors: { left: v.left, places: v.places, onTime: v.onTime, minutes: v.minutes },
      rain: this.env?.rain === 'week' ? this.weekRain.slice() : null,
    };
  },
};
