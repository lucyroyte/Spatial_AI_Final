# Semantic model: Agents in Place: Central Park

*Designing a park for agents who only know what they've seen.*

**Spatial AI (A6596-1), Columbia GSAPP, Fall 2026. Final project.** Lucinda Royte, Jieyi Shang. Instructor: William Martin.

**Live:** https://lucyroyte.github.io/Spatial_AI_Final/ · **Application spec:** [SPEC.md](SPEC.md) · **README:** [README.md](README.md)

---

## 1. The idea

Visitors wear out the lawns, drop litter and break fences, and somebody has to repair it: a **robot fleet** or a **human crew**. In this park nobody holds the whole map. Visitors, workers and robots only know what they have seen, so the **layout is the information**: where the signposts stand, which lawns are open and how the money is split decide whether visitors find what they came for and whether the park can be kept presentable. Those goals pull against each other, so a good park is searched for by simulation, not laid out by intuition.

The model has three layers:

1. **The place**: the Lake and the Ramble in Central Park, from NYC Open Data, in three dimensions and minute-by-minute time.
2. **The agents**: visitors and their dogs, and the keepers (robots or crew), each with partial knowledge, memory, goals and plans.
3. **The environment designer**: someone who changes the park (signposts, closed lawns, budget, workforce) and compares how the agents do.

---

## 2. Space and time

| Frame | What it is |
| --- | --- |
| **Map coordinates** | Positions in feet on the real map (x east, y north), projected from latitude and longitude |
| **Elevation** | Ground height from NYC elevation points; drawn in 3D with hills 3× taller. Each lawn and path is also low, medium or high ground (for flooding) |
| **Region** | The lawn, path, Ramble (woods), lake or boat an occupant is in. Regions are polygons that never overlap and are joined by paths |
| **Region grid** | A 5 ft grid of region labels over the whole scene |
| **Knowledge grid** | A 10 ft grid; each agent keeps its own copy of what it has seen |
| **Duckweed grid** | The lake surface in cells, each with its own duckweed cover |
| **Parcel** | Each lawn, the Ramble, the Lake, and the paths together; the unit of the damage and upkeep ledger |
| **Time** | One step is one minute. A park day runs 6:00–22:00 (960 steps); tests run for hours, a day or a week |

---

## 3. Entities

### The place

* **Lawn**: boundary, area, elevation (low/medium/high), grass height (2–20″), wear (0–100%), standing water (″), status (open, closed, reseeding), whether it is a sight a visitor may want
* **Path**: boundary, width (ft), elevation, standing water
* **Ramble (woods)**: boundary, area, weed cover (0–100%); enclosed by **fence segments** (intact or broken) with one **maintenance gate**
* **Lake**: boundary, area, water level (″ above or below the rim), duckweed grid and overall cover
* **Boat landing**: where a path meets the lake
* **Sight**: a landmark seen from a distance (Bow Bridge, Belvedere Castle, Bethesda Terrace…), with the distance it can be seen from
* **Signpost**: a position at a busy junction or entrance, and the places within about 900 ft it points to (32 candidate spots)
* **Robot center**: where robots dock and charge, with the skimmer dock and the shared job board
* **Weather**: rain intensity (none, light, heavy), following a weather plan (dry, a shower, a storm, or a week of weather)

### Things that come and go

* **Litter**: trash, dog poop or a hole dug by a dog; position, region, the parcel it damages
* **Boat**: position, heading, speed, 1–2 rowers

### Agents

| Agent | Moves on | Sees (cone) | Goal | Performance |
| --- | --- | --- | --- | --- |
| **Visitor** | paths, open lawns, the Ramble (through broken fences), boats | 120°, 90 ft | See 2–4 places (named lawns, sights, the Lake, the Ramble) within a time budget of 90–180 min | Share of places seen; left on time; distance walked |
| **Dog** | wherever its owner goes on land, within 6 ft | follows its owner | Stay with its owner | Holes dug, poop left |
| **Mower robot** / groundskeeper | paths and lawns | 100°, 100 ft | Lawns mown and reseeded | Lawns presentable; cost; minutes working |
| **Steward robot** / park worker | paths, lawns, the Ramble (through the gate) | 140°, 150 ft | Fences mended, litter collected, weeds kept down | Ramble presentable; how long litter and broken fences wait; cost |
| **Skimmer robot** / skiff worker | the lake | 360°, 70 ft | Duckweed and floating litter cleared | Lake presentable; cost |

Every agent also has:

* **Position** in the frames of section 2
* **Map** (its own knowledge grid): unknown, open, blocked or water for each cell it has seen
* **Landmarks**: saved points it can return to, each with a type and where it is relative to something it already knows
  * *start* (where it came in), *place* (somewhere it wants to go), *hindrance* (flooded or closed ground), *issue* (litter, a broken fence), *affordance* (a signpost, a gap in the fence, the gate), *patrol* (a robot's patrol point)
* **Plan**: its current target and the route it planned to it
* Robots: battery (%), price, state (idle, traveling, mowing, reseeding, repairing, weeding, collecting, eating, returning, charging)
* Crew: role, shift (6:00–14:00 or 14:00–22:00), state (off, working, on a break, standing by, sheltering), minutes paid, gallons of gas

### The designer's environment

* **Signposts**: which of the 32 stand ($2k each)
* **Closed lawns**: up to 5, rested from use
* **Budget**: $80k–$320k; what signposts don't use buys robots
* **Workforce**: robot fleet or human crew
* **Park design** (Results page): litter bins, sturdier fence sections, reinforced turf, meadow lawns, lawns rested for the week, each with a price
* **Test conditions**: number of visitors, weather plan, random seed

---

## 4. Relationships

* A path **borders** lawns, the Ramble or the lake, and **connects** to other paths.
* The Ramble **is enclosed by** fence segments, with one maintenance gate.
* A visitor **is in** one region; **walks with** at most one dog; **rows** a boat from a boat landing.
* A visitor **enters** the Ramble through a broken fence; a steward or park worker through the gate.
* A visitor **drops** litter; a dog **leaves** poop or **digs** a hole; a visitor **breaks** a fence and **wears** a lawn.
* A keeper **is assigned** a job (a lawn, fence, litter item, weeds or duckweed cell) by the controller from the job board.
* A signpost **points to** places; a visitor who **reads** it learns where they are.
* An agent **sees** cells in its cone, **remembers** landmarks, and **meets** other agents.
* Visitors who meet **share** a landmark (asking for directions); robots **merge** their maps into the fleet's shared map when they charge.
* Rain **raises** standing water and the lake; an overflowing lake **floods** low ground next to it.
* Damage **belongs to** the parcel where it happened.

---

## 5. Location and distance

**Two notions of location** (three, plus a relative one):

1. **Absolute**: a position in feet on the map (with elevation).
2. **Semantic**: the region the agent is in ("The Ramble", "Lawn 8", "on the Lake").
3. **Discrete**: its cell on the grid (column, row).
4. **Relative**: in an agent's own map, a landmark is stored as where it is from something it already knows ("the signpost said 300 ft NE").

**Distances, each with its own metric:**

| Distance | Metric | Used for |
| --- | --- | --- |
| **Straight line** | Euclidean feet | Vision range, signpost reach (900 ft), asking for directions (within 25 ft), a dog's leash (6 ft) |
| **Walking route** | Length in feet of an A* route through cells the agent can pass, on its own map | Planning, the walking distance to a visitor's next goal |
| **Travel time** | Minutes, with speed slowed by terrain | Whether a visitor can still make it back; whether a robot's battery covers the trip |
| **Distance from the shore** | Feet from the lake rim | Which ground the lake floods first |

For a selected visitor, the site shows the straight-line and walking distance to their next goal, and draws both on the map.

---

## 6. Agent behaviour

* **Perception (partial observability).** Each step an agent casts rays through its cone. Plantings and buildings stop a ray; the Ramble's undergrowth shortens it. Tall sights can be seen from further off.
* **Spatial memory.** What it sees is written into its map; places, hindrances, issues and affordances become landmarks it uses later.
* **Planning.** An agent plans an A* route on its own map, treating unknown ground as walkable until it sees otherwise, and replans when it meets a wall, water or a closed lawn.
* **Visitors.** Head for a known goal, or explore toward where one might be; read signposts; ask others for directions; head back when the time left only just covers the walk out, along ground and landmarks they know.
* **Keepers.** The controller assigns jobs from the job board (issues reported by robots and by visitors who report problems). A robot heads home to charge when its battery only just covers the trip; a crew member works an 8-hour shift with breaks.
* **Multi-agent.** Other agents are obstacles: an agent steps aside or waits, then squeezes past. Mowers never take the same lawn; skimmers keep 10 ft from boats.

---

## 7. The environment

| Property | In this model |
| --- | --- |
| Physical or abstract | **Physical**: a real place, from open data |
| Observability | **Partial**: no agent senses the whole park |
| Agents | **Multi-agent**: visitors, dogs, boats and keepers all take up space |
| Dynamic or static | **Dynamic**: grass, weeds and duckweed grow; rain floods and drains; litter and damage accumulate |
| Deterministic or not | **Non-deterministic**, but **seeded**: chance events (litter, broken fences, arrivals, weather) follow a random seed, so two layouts can be tested on the same visitors and weather |

**Obstacles** (cannot be entered): intact fences, closed or reseeding lawns, ground under more than 3″ of water (6″ for robots), the lake for walkers, land for skimmers, other agents.

**Hindrances** (a penalty on performance): visitors walk at 100% on paths, 80% on lawns, 60% in the Ramble and 50% in more than 1″ of standing water. Flooded and closed ground also forces detours, costing time.

**Affordances** (a bonus): signposts (learn where places are), broken fences (a shortcut into the Ramble for visitors), the maintenance gate (for stewards), the robot center (charging), litter bins in a park design (catch litter before it lands).

---

## 8. Processes (rules, in brief)

* Grass grows up to 20″; above 15″ it needs mowing; mowing sets it to 5″. Wear rises with people (a dog counts as two), faster when wet; above 70% a lawn needs reseeding and is closed for 2 hours.
* Weeds grow faster for each broken fence; weeding lowers them. A fence can only be mended when nobody is in the Ramble.
* Duckweed grows and spreads from cell to cell; boats push it aside; skimmers eat it.
* Rain collects fastest on low ground and raises the lake; an overflowing lake floods low ground beside it and stops boats launching; water drains when the rain stops, low ground last. Litter on flooded ground washes into the lake.
* The park's daily goal: lawns (80% of their area in good shape), the Ramble (weeds ≤ 50%, ≤ 3 broken fences, ≤ 3 litter) and the Lake (duckweed ≤ 35%, ≤ 3 floating litter) each presentable for at least 60% of the day.

---

## 9. Environment design

**Score** of an environment, after a test run:

> score = 50 × visitor performance (60% places seen + 40% on time) + 50 × park performance (average share of time the lawns, Ramble and Lake were presentable) − 0.04 × $k spent

**Variation:** one to three changes: add or remove a signpost, close or open a lawn, or move the budget by $20k.

* **Manual (side by side):** two variations of the current park run on the same visitors and weather. The designer watches both (their 2D maps replay the run; either can be shown on the 3D park with its changes marked), keeps one, and two new variations are made from it.
* **Automated (epochs):** for N epochs, make two variations of the current park, run them and the current park on the same test, and keep whichever of the three scores best. The score of each epoch is plotted.
* Any result can be loaded into the live park and run.

---

## 10. Who keeps the park: robots vs. people

The same park, the same week of weather and visitors, kept up once by the robot fleet and once by a human crew, for three trial weeks.

* **Crew rules.** Paid for every minute on site; anyone called in is paid at least 4 hours; two 15-minute breaks and a 30-minute meal per shift; shelter in storms; at most 10 on site. A ride-on mower is faster than a mower robot but burns gas; hand weeding is faster than a robot; a rowed skiff is slower than a skimmer robot.
* **Ledger.** The model counts quantities only (minutes paid and working, gallons, kWh, robots owned, damage made and repaired per parcel). Prices (wages and benefits, supervision, equipment, gas, robots over their life, maintenance, a technician, electricity, CO₂) are applied afterwards.
* **Performance.** Cost, energy, CO₂, how long litter and fences wait, the share of time the park is presentable, damage repaired and left, and the share of paid or owned hours spent working.
* **A park designed for the winner.** The winning workforce gets a park design (bins, fences, turf, meadows, rested lawns) evolved for the cheapest park-day in good shape.

---

## 11. Real-world data

The Lake and the Ramble are built from NYC Open Data by `tools/bake_park.py`:

| Data set | Used for |
| --- | --- |
| Parks Properties | Central Park's boundary |
| Planimetric Hydrography | The Lake |
| Land Cover 2017 | Grass, bare soil, tree canopy, buildings, paving |
| Parks Trails | The Ramble's trails, surfaces and widths |
| Planimetric Roadbed and Pavement Edge | Drives and walks |
| Planimetric Elevation Points | Ground height, in 3D, and low/medium/high ground |

Sights are placed from their latitude and longitude. Prices for the crew and robots come from public sources (NYC Parks job notices, BLS, EIA, EPA), listed on the Results page.
