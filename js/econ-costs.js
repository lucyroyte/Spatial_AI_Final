// Prices for what the park's upkeep used, so the comparison page can turn a
// run's quantities (economy.js) into dollars, energy and carbon, and redo the
// sums when someone changes an assumption, without running the park again.
//
// Every number here is an assumption. Where one comes from a published
// figure, `src` says where; the rest are stated estimates for a class model.

export const ASSUMPTIONS = [
  // ---------- people ----------
  { key: 'wage', group: 'Human crew', label: 'Park worker wage', unit: '$/hour', value: 22.22,
    src: 'NYC Parks, City Park Worker (seasonal) job notice, 2026: $22.22/hour', url: 'https://www.nycgovparks.org/sub_opportunities/employment/pdf/2026/january/CPW-Seasonal-Citywide-2026-QR-revised-2-6-2026__69866ad800786.pdf' },
  { key: 'benefits', group: 'Human crew', label: 'Benefits on top of wages', unit: '% of wage', value: 62,
    src: 'BLS Employer Costs for Employee Compensation, March 2025: in state and local government, wages are 61.6% of compensation and benefits 38.4%, so benefits add about 62% to a wage', url: 'https://www.bls.gov/news.release/archives/ecec_06132025.htm' },
  { key: 'supWage', group: 'Human crew', label: 'Crew supervisor wage (1 on duty, 16 h a day)', unit: '$/hour', value: 30,
    src: 'Estimate' },
  { key: 'mowerPrice', group: 'Human crew', label: 'Ride-on (zero-turn) mower, per groundskeeper', unit: '$', value: 15000,
    src: 'Estimate for a commercial 60-inch zero-turn mower' },
  { key: 'mowerLife', group: 'Human crew', label: 'Ride-on mower life', unit: 'years', value: 7, src: 'Estimate' },
  { key: 'gph', group: 'Human crew', label: 'Ride-on mower fuel use while running', unit: 'gal/hour', value: 1.5,
    src: 'Commercial mowers use about 1 to 2 gallons of gas an hour (Bob Vila, best commercial zero-turn mowers)', url: 'https://www.bobvila.com/articles/best-commercial-zero-turn-mowers/' },
  { key: 'gas', group: 'Human crew', label: 'Gasoline price', unit: '$/gal', value: 3.17,
    src: 'EIA New York retail regular gasoline, November 2025, $3.17/gal (via YCharts)', url: 'https://ycharts.com/indicators/new_york_retail_price_of_gasoline_monthly' },
  { key: 'gasCO2', group: 'Human crew', label: 'CO2 from burning gasoline', unit: 'kg/gal', value: 8.887,
    src: 'US EPA: 8,887 grams of CO2 per gallon of gasoline', url: 'https://www.epa.gov/greenvehicles/greenhouse-gas-emissions-typical-passenger-vehicle' },
  { key: 'skiffPrice', group: 'Human crew', label: 'Skiff, rakes and nets, per skiff worker (lasts 10 years)', unit: '$', value: 4000, src: 'Estimate' },
  { key: 'toolsPrice', group: 'Human crew', label: 'Hand tools and gear, per park worker', unit: '$/year', value: 500, src: 'Estimate' },

  // ---------- robots ----------
  { key: 'pMower', group: 'Robot fleet', label: 'Mower robot price', unit: '$', value: 18000,
    src: 'The park model\'s price (RULES.PRICE). For scale, Husqvarna\'s commercial CEORA robotic mower lists around £31,000 in the UK', url: 'https://www.husqvarna.com/uk/robotic-lawn-mowers/ceora-546epos-rz43l-cs4/' },
  { key: 'pSteward', group: 'Robot fleet', label: 'Steward robot price', unit: '$', value: 12000, src: 'The park model\'s price (RULES.PRICE)' },
  { key: 'pSkimmer', group: 'Robot fleet', label: 'Skimmer robot price', unit: '$', value: 15000,
    src: 'The park model\'s price (RULES.PRICE). For scale, RanMarine\'s WasteShark water-cleaning drone starts at €23,500', url: 'https://www.ranmarine.io/our-products/' },
  { key: 'robotLife', group: 'Robot fleet', label: 'Robot life', unit: 'years', value: 5, src: 'Estimate' },
  { key: 'maint', group: 'Robot fleet', label: 'Maintenance and repairs each year', unit: '% of price', value: 10, src: 'Estimate, also used for the ride-on mower' },
  { key: 'techWage', group: 'Robot fleet', label: 'Fleet technician wage (1 on duty, 16 h a day)', unit: '$/hour', value: 35,
    src: 'Estimate: someone has to watch the monitor, unjam robots and swap parts. Benefits are added at the same rate as the crew' },
  { key: 'kwhMower', group: 'Robot fleet', label: 'Mower robot battery', unit: 'kWh', value: 2, src: 'Estimate' },
  { key: 'kwhSteward', group: 'Robot fleet', label: 'Steward robot battery', unit: 'kWh', value: 1.5, src: 'Estimate' },
  { key: 'kwhSkimmer', group: 'Robot fleet', label: 'Skimmer robot battery', unit: 'kWh', value: 2, src: 'Estimate' },
  { key: 'chargeEff', group: 'Robot fleet', label: 'Charger efficiency', unit: '%', value: 90, src: 'Estimate' },
  { key: 'kwhPrice', group: 'Robot fleet', label: 'Electricity price', unit: '$/kWh', value: 0.22,
    src: 'Estimate between Con Edison\'s 2025 supply price (about 11.7¢) and the full residential rate (about 36¢)', url: 'https://www.coned.com/-/media/files/coned/documents/business-partners/escos-news/con-edison-trailing-12-month-average-supply-prices.pdf' },
  { key: 'gridCO2', group: 'Robot fleet', label: 'CO2 from New York City electricity', unit: 'kg/kWh', value: 0.442,
    src: 'US EPA eGRID2023, NYCW subregion: about 975 lb of CO2 per MWh', url: 'https://www.epa.gov/egrid/summary-data' },

  // ---------- damage ----------
  { key: 'dTrash', group: 'Cost of the damage visitors do', label: 'Picking up one piece of litter', unit: '$', value: 3, src: 'Estimate' },
  { key: 'dPoop', group: 'Cost of the damage visitors do', label: 'Dog poop left behind', unit: '$', value: 3, src: 'Estimate' },
  { key: 'dHole', group: 'Cost of the damage visitors do', label: 'Filling a hole a dog dug', unit: '$', value: 25, src: 'Estimate' },
  { key: 'dFence', group: 'Cost of the damage visitors do', label: 'Mending a broken fence section', unit: '$', value: 150, src: 'Estimate' },
  { key: 'dTurf', group: 'Cost of the damage visitors do', label: 'Reseeding fully worn lawn', unit: '$/sq ft', value: 0.12, src: 'Estimate for overseeding worn turf' },
];

export const defaults = () => Object.fromEntries(ASSUMPTIONS.map((a) => [a.key, a.value]));

const KINDS = ['mower', 'steward', 'skimmer'];
const PARK_HOURS = 16;          // 6:00 to 22:00
const DAY_MIN = 960;
const KWH_PER_GAL = 33.7;       // EPA's energy content of a gallon of gasoline, for comparing energy

// Dollar value of a damage tally { trash, poop, hole, fence, turf }.
export function damageValue(d, A) {
  return d.trash * A.dTrash + d.poop * A.dPoop + d.hole * A.dHole + d.fence * A.dFence + d.turf * A.dTurf;
}

// One run's snapshot (economy.js econSnapshot) to costs, energy and results.
export function costs(s, A) {
  const days = s.t / DAY_MIN, load = 1 + A.benefits / 100, out = { days, workforce: s.workforce };
  const sum = (o) => KINDS.reduce((t, k) => t + (o[k] || 0), 0);
  if (s.workforce === 'humans') {
    const paidH = (sum(s.paidMin) + sum(s.callInMin)) / 60;
    const gallons = (s.engineMin / 60) * A.gph;
    const yearShare = days / 365;
    out.lines = {
      'Crew wages and benefits': paidH * A.wage * load,
      'Crew supervisor': days * PARK_HOURS * A.supWage * load,
      'Mowers, skiffs and tools': (s.peak.mower * A.mowerPrice * (1 / A.mowerLife + A.maint / 100) + s.peak.skimmer * A.skiffPrice / 10 + s.peak.steward * A.toolsPrice) * yearShare,
      'Gasoline': gallons * A.gas,
    };
    out.kwh = gallons * KWH_PER_GAL;
    out.co2 = gallons * A.gasCO2;
    out.fuelNote = `${gallons.toFixed(1)} gal of gas`;
    out.paidHours = paidH;
    out.workHours = sum(s.workMin) / 60;
    out.idleHours = (sum(s.standbyMin) + sum(s.breakMin) + sum(s.callInMin)) / 60;
    out.headcount = sum(s.peak);
  } else {
    const price = { mower: A.pMower, steward: A.pSteward, skimmer: A.pSkimmer };
    const cap = { mower: A.kwhMower, steward: A.kwhSteward, skimmer: A.kwhSkimmer };
    const kwh = KINDS.reduce((t, k) => t + (s.usedPct[k] / 100) * cap[k], 0) / (A.chargeEff / 100);
    const robotDays = KINDS.reduce((t, k) => t + (s.ownedMin[k] / DAY_MIN) * price[k], 0);
    out.lines = {
      'Robots (paid off over their life)': robotDays / (365 * A.robotLife),
      'Robot maintenance': robotDays * (A.maint / 100) / 365,
      'Fleet technician': days * PARK_HOURS * A.techWage * load,
      'Electricity': kwh * A.kwhPrice,
    };
    out.kwh = kwh;
    out.co2 = kwh * A.gridCO2;
    out.fuelNote = `${kwh.toFixed(1)} kWh of electricity`;
    out.paidHours = 0;
    out.workHours = sum(s.workMin) / 60;
    out.idleHours = (sum(s.ownedMin) - sum(s.workMin)) / 60;
    out.headcount = sum(s.robotsOwned || s.peak);
    out.purchase = KINDS.reduce((t, k) => t + (s.robotsOwned?.[k] || 0) * price[k], 0);
  }
  out.total = Object.values(out.lines).reduce((a, b) => a + b, 0);
  out.perDay = out.total / days;
  // The park: how presentable, and the damage done and undone.
  const h = s.history.length ? s.history : [];
  const avg = (k) => (h.length ? h.reduce((t, d) => t + d[k], 0) / h.length : 0);
  out.presentable = { lawns: avg('lawns'), woods: avg('woods'), lake: avg('lake') };
  out.park = (out.presentable.lawns + out.presentable.woods + out.presentable.lake) / 3;
  // A smoother measure than the daily goal: the share of the park in good
  // shape, minute by minute (lawns by area). Falls back to the goal shares.
  const G = s.good;
  out.goodParts = G && G.n ? { lawns: G.lawns / G.n, woods: G.woods / G.n, lake: G.lake / G.n } : { ...out.presentable };
  out.good = (out.goodParts.lawns + out.goodParts.woods + out.goodParts.lake) / 3;
  let made = 0, fixed = 0, left = 0;
  out.parcels = Object.values(s.parcels || {}).map((p) => {
    const o = s.outstanding[p.id];
    const r = { id: p.id, name: p.name, area: p.area, made: damageValue(p.made, A), fixed: damageValue(p.fixed, A), left: damageValue(o, A), workMin: p.workMin };
    made += r.made; fixed += r.fixed; left += r.left;
    return r;
  });
  const workAll = out.parcels.reduce((t, p) => t + p.workMin, 0) || 1;
  for (const p of out.parcels) p.upkeep = out.total * p.workMin / workAll;
  out.damage = { made, fixed, left };
  out.litterWait = s.waits.litter[1] ? s.waits.litter[0] / s.waits.litter[1] : null;
  out.fenceWait = s.waits.fence[1] ? s.waits.fence[0] / s.waits.fence[1] : null;
  out.utilization = out.workHours / Math.max(1e-9, out.workHours + out.idleHours);
  out.visitors = s.visitors;
  out.costPerFix = fixed ? out.total / fixed : null;   // $ of upkeep per $ of damage repaired
  return out;
}

// The average of several runs' results, for the numbers that average.
export function average(list) {
  const n = list.length, m = (f) => list.reduce((t, x) => t + (f(x) ?? 0), 0) / n;
  const lines = {};
  for (const k of Object.keys(list[0].lines)) lines[k] = m((x) => x.lines[k]);
  const parcels = list[0].parcels.map((p, i) => ({ ...p, made: m((x) => x.parcels[i].made), fixed: m((x) => x.parcels[i].fixed), left: m((x) => x.parcels[i].left), workMin: m((x) => x.parcels[i].workMin), upkeep: m((x) => x.parcels[i].upkeep) }));
  return {
    days: m((x) => x.days), workforce: list[0].workforce, lines, parcels,
    total: m((x) => x.total), perDay: m((x) => x.perDay), kwh: m((x) => x.kwh), co2: m((x) => x.co2),
    paidHours: m((x) => x.paidHours), workHours: m((x) => x.workHours), idleHours: m((x) => x.idleHours), headcount: m((x) => x.headcount),
    purchase: m((x) => x.purchase || 0),
    presentable: { lawns: m((x) => x.presentable.lawns), woods: m((x) => x.presentable.woods), lake: m((x) => x.presentable.lake) },
    park: m((x) => x.park), good: m((x) => x.good),
    goodParts: { lawns: m((x) => x.goodParts.lawns), woods: m((x) => x.goodParts.woods), lake: m((x) => x.goodParts.lake) },
    damage: { made: m((x) => x.damage.made), fixed: m((x) => x.damage.fixed), left: m((x) => x.damage.left) },
    litterWait: m((x) => x.litterWait), fenceWait: m((x) => x.fenceWait), utilization: m((x) => x.utilization),
    visitors: { left: m((x) => x.visitors.left), places: m((x) => x.visitors.places) },
    costPerFix: m((x) => x.costPerFix),
  };
}
