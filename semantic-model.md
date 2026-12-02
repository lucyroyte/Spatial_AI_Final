# Agents in Place: Central Park

Designing a park for agents who only know what they've seen.

**Spatial AI, Columbia GSAPP. Final project.** Lucinda Royte, Jieyi Shang. Instructor: William Martin.

**Live:** https://lucyroyte.github.io/Spatial_AI_Final/

A spatial simulation of the Lake and the Ramble in Central Park, built from NYC Open Data. Visitors wear out the lawns, drop litter and break the Ramble's fences; somebody has to repair it: a fleet of robots or a human crew. Nobody in the park holds the whole map. Visitors, workers and robots only know what they have seen, so the layout is the information: where the signposts stand, which lawns are open, which lawns become ponds, woods or meadows, and how the money is split decide both whether visitors find what they came for and whether the park can be kept presentable. The designer changes the park and compares how the agents do, side by side or over epochs.

This is a model of a park, not a forecast. Outputs are seeded simulation outcomes, not measured visitor counts, crew schedules or the performance of any real robot.

## Real-world grounding and boundaries

The place is baked from NYC Open Data (`tools/bake_park.py` → `data/park.json`), for the box around the Lake and the Ramble:

| What | Source (NYC Open Data) |
|---|---|
| Central Park's boundary | Parks Properties (enfh-gkve) |
| The Lake | Planimetric Hydrography (pjs3-c3z5) |
| Grass, bare soil, tree canopy, buildings, paving | Land Cover 2017, LiDAR (he6d-2qns), read at 4 ft |
| The Ramble's trails, surfaces and widths | Parks Trails (vjbm-hsyr) |
| Park drives and paved walks | Planimetric Roadbed (i36f-5ih7), Planimetric Pavement Edge (vs44-rznx) |
| Ground height | Planimetric Elevation Points (9uxf-ng6q) |

Sights (Bow Bridge, Belvedere Castle, Bethesda Terrace and others) are placed from their latitude and longitude.

Positions are in feet on the real map. Each lawn and path gets the height of the elevation points inside it, and the ground is drawn in three dimensions from those heights, with hills drawn 3× taller so they read. Time runs in one-minute steps through a 6:00 to 22:00 park day.

Region polygons are derived from the land cover and trails, not surveyed: the Ramble is the land within reach of its trail network, with a fence segment about every 40 ft along its edge; paths are split into pieces about 150 ft long; lawns are the remaining grass, split by the paths. Signposts, the robot center, the maintenance gate and the boat landing are placed by the model, not taken from city records.

Prices for the crew and the robots come from public sources (NYC Parks job notices, BLS employer costs, EIA gasoline prices, EPA CO₂ per gallon and eGRID per MWh, Con Edison electricity rates), with commercial machines (Husqvarna, RanMarine) for scale. Robot prices are the model's own. All prices are listed, with their sources, on the Results page.

## Entities and environment

The environment is the Lake, the Ramble and their lawns and paths: regions that never overlap, joined by paths. It is physical and partially observable. It is dynamic: grass, weeds and duckweed grow, rain floods low ground and makes the lake overflow, and litter and damage build up. It is non-deterministic but seeded: arrivals, goals, personalities, litter, broken fences and weather follow a random seed, so two layouts can be tested on the same visitors and the same weather.

| Entity | What it is |
|---|---|
| Lawn | Boundary, area, elevation (low, medium, high), grass height (2 to 20 in), wear (0 to 100 %), standing water (in), status (open, closed, reseeding), land (lawn, or turned by the designer into a pond, a new wood or a meadow) |
| Path | Boundary, width (ft), elevation, standing water |
| Ramble (woods) | Boundary, area, weed cover (0 to 100 %); enclosed by fence segments (intact or broken) with one maintenance gate |
| Lake | Boundary, area, water level (in above or below the rim), a grid of cells each with its own duckweed cover |
| Boat landing | Where a path meets the lake |
| Sight | A landmark seen from a distance, with how far off it can be seen |
| Signpost | A spot at a busy junction or entrance, and the places within about 900 ft it points to (32 candidate spots) |
| Robot center | Where robots dock and charge; holds the job board |
| Weather | Rain intensity (none, light, heavy), following a weather plan (dry, a shower, a storm, a week of weather) |
| Litter | Trash, dog poop or a hole dug by a dog; where it is, and the parcel it damages |
| Boat | Position, heading, speed, 1 or 2 rowers |
| Parcel | Each lawn, the Ramble, the Lake, and the paths together: the unit of the damage and upkeep ledger |

### Agent types and their goals

| Agent | Goal and decisions | Measurable performance |
|---|---|---|
| Visitor | Arrive at an entrance with 2 to 4 places to see (named lawns, sights, the Lake, the Ramble) and a time budget of 90 to 180 min. Head for a goal it knows, or explore toward where one might be. Read signposts; ask other visitors for directions. Head back when the time left only just covers the walk out. | Share of places seen; whether it left within its time; distance walked |
| Dog | Stay within 6 ft of its owner; may dig holes or leave poop | Holes dug and poop left (damage) |
| Mower robot or groundskeeper | Mow lawns over 15 in, reseed lawns over 70 % wear. Never two on the same lawn. | Share of time the lawns are presentable; cost |
| Steward robot or park worker | Mend broken fences (only when nobody is in the Ramble), collect litter, weed the Ramble. Enters the Ramble only through the gate. | Share of time the Ramble is presentable; how long litter and broken fences wait; cost |
| Skimmer robot or skiff worker | Eat duckweed, starting with the thickest cell; collect floating litter; keep 10 ft from boats | Share of time the Lake is presentable; cost |

Robots run on batteries and head home to charge when the battery only just covers the trip. A human crew works 8-hour shifts with breaks (see below). The park's daily goal: lawns (80 % of their area in good shape), the Ramble (weeds at most 50 %, at most 3 broken fences and 3 pieces of litter) and the Lake (duckweed at most 35 %, at most 3 floating litter) each presentable for at least 60 % of the day.

The example scene starts with the people of the original spec, and visitors keep arriving at the entrances through the day. The robot budget is $150k and all 32 signposts stand. Tests in the designer and the robots vs. people runs use 30 visitors by default.

### Knowledge, memory and planning

- **Scanning (partial observability).** Each step an agent casts rays through its cone of vision: visitors 120° and 90 ft, stewards 140° and 150 ft, mowers 100° and 100 ft, skimmers 360° and 70 ft. Plantings and buildings stop a ray, and the Ramble's undergrowth shortens it. Tall sights can be seen from further off.
- **Private map.** Each agent keeps its own 10 ft grid of what it has seen: unknown, open, blocked or water. It starts empty.
- **Spatial memory (landmarks).** An agent saves points it can return to, each stored relative to something it already knows ("the signpost said 300 ft NE"): *start* (where it came in), *place* (somewhere it wants to go), *hindrance* (flooded or closed ground), *issue* (litter, a broken fence), *affordance* (a signpost, a gap in the fence, the gate) and *patrol* (a robot's patrol point). Landmarks decide later routes and choices.
- **Shared knowledge.** Visitors who meet may ask for directions and copy a landmark. Reading a signpost teaches a visitor where the places it points to are. Robots merge their maps into the fleet's shared map when they charge, and report issues to the job board.
- **Planning ahead.** An agent plans an A* route on its own map, treating unknown ground as walkable until it sees otherwise, and replans when it meets a wall, water or a closed lawn.
- **Other agents.** Other agents take up space: an agent steps aside or waits, then squeezes past.

## Location and distance

Every occupant has a location in more than one frame:

1. **Map position:** feet on the real map (x east, y north), with ground height.
2. **Region:** the lawn, path, Ramble, Lake or boat it is in ("The Ramble", "Lawn 8").
3. **Grid cell:** its column and row on the 5 ft region grid (and the 10 ft knowledge grid).
4. **Relative:** in an agent's own map, a landmark is stored as where it is from something it already knows.

Distances, each with its own metric:

| Distance | Metric | Used for |
|---|---|---|
| Straight line | Euclidean feet | Vision range, signpost reach (900 ft), asking for directions (within 25 ft), a dog's leash (6 ft) |
| Walking route | Length in feet of an A* route through cells the agent can pass, on its own map | Planning; the walking distance to a visitor's next goal |
| Travel time | Minutes, with speed slowed by terrain | Whether a visitor can still make it back; whether a robot's battery covers the trip |
| Distance from the shore | Feet from the lake rim | Which ground the lake floods first |

For a selected visitor, the site shows its place, coordinates and grid cell, and the straight-line and walking distance to its next goal, both drawn on the map.

## Obstacles, hindrances and affordances

- **Obstacles** (cannot be entered): intact fences, closed or reseeding lawns, ponds the designer made from lawns, ground under more than 3 in of water (6 in for robots), new woods for mowers, the lake for walkers, land for skimmers, other agents.
- **Hindrances** (a penalty on performance): visitors walk at 100 % on paths, 80 % on lawns, 60 % in the Ramble or a new wood, and 50 % in more than 1 in of standing water. The Ramble's undergrowth and new woods also cut how far an agent can see. Flooded and closed ground forces detours and costs time.
- **Affordances** (a bonus): signposts (learn where places are), broken fences (a shortcut into the Ramble for visitors), the maintenance gate (for stewards), the robot center (charging), litter bins in a park design (catch litter before it lands).

## Processes

- Grass grows up to 20 in; above 15 in a lawn needs mowing; mowing sets it to 5 in. Wear rises with the people on a lawn (a dog counts as two), twice as fast when wet and three times when flooded. Above 70 % wear a lawn needs reseeding and is closed for 2 hours.
- Weeds in the Ramble grow faster for each broken fence; weeding lowers them.
- Duckweed grows and spreads from cell to cell; boats push it aside, leaving a trail of open water; skimmers eat it.
- Rain collects fastest on low ground and raises the lake. An overflowing lake floods low ground next to it and stops boats launching. When the rain stops, water drains, low ground last. Litter on flooded ground washes into the lake.

## Primary function: generate and evolve environments

An environment is what the designer controls:

- Signposts: which of the 32 stand ($2k each).
- Closed lawns: up to 13 (half the park's), rested from use.
- Land: each lawn can stay a lawn or become a pond (water; impassable, unmowed; its place is reached at its edge), a new wood (walking at 60 %, blocks sight like the Ramble's undergrowth, closed to mowers, unmowed) or a meadow (unmowed, half the capacity). Priced per sq ft (pond $0.50, wood $0.20, meadow $0.05); at least 8 lawns or meadows stay.
- Budget: $40k to $400k; what the signposts and land changes don't use buys robots.
- Test conditions shared by every candidate: number of visitors, weather plan, random seed.
- Goal: the visitors' share of the score (the park gets the rest) and how much money counts.

A gentle variation makes one to three changes to its parent: change what one lawn is, add or remove a signpost, close or open a lawn, or move the budget by $20k. A bold one (1 in 4 by default, most when set to wild) is a park-wide move instead. Half of them move land: ponds on the lawns nearest the lake, woods on those farthest from the robot center, meadow on the biggest, ponds or woods on the smallest, a random set, or all back to lawn. Otherwise: take down most signposts or put them all up, close a random set of lawns, the lawns farthest from or nearest the robot center or the biggest ones, reopen every lawn, or set the budget anywhere in its range. Every environment is scored by running it:

    score = 100 × w × visitor performance (60 % places seen + 40 % on time)
          + 100 × (1 − w) × park performance (average share of time the lawns, Ramble and Lake were presentable)
          − 0.04 × c × $k spent

with w = 0.5 and c = 1 by default. Presets set w, c and the test together: Easiest to keep up (w 0.25: the same visitors and dogs, a park that is easier to keep presentable), Balanced, Visitors first (w 0.9), The robots' park (w 0.1), Shoestring (c 4), Money no object (c 0), Crowded day (80 visitors) and Storm day.

- **Side by side (manual).** Two variations of the current park run on the same visitors and weather. Their 2D maps replay the test run together, and either can be shown on the 3D park with its changes marked. The designer keeps one (or tries two more), and two new variations are made from it. Each choice is kept in the lineage.
- **Automatically (epochs).** For a given number of epochs, make two variations of the current park, run them and the current park on the same test, and keep whichever of the three scores best. The score of each epoch is plotted.
- **Interesting parks.** One park evolved from the example park under each preset, saved with its test and run again in the page so its replay shows how the agents behave in it, with a note on why it is interesting.
- Any result can be loaded into the live park and run. Every environment tried can be downloaded as JSON.

The same seed and test conditions are used for every candidate, so a difference in score comes from the layout. Scores compare within one test, not across tests.

## Who keeps the park: robots vs. people

The same park, the same week of weather and visitors, kept up once by the robot fleet and once by a human crew, for three trial weeks (three seeds).

- **Crew.** Three roles replace the three robots one for one: a groundskeeper on a ride-on mower (60 ft/min, faster than a mower robot, but it burns gas), a park worker (30 ft/min, weeds twice as fast as a robot) and a skiff worker in a rowed skiff (10 ft/min, half as fast at clearing duckweed). Shifts run 6:00 to 14:00 and 14:00 to 22:00, at most 10 on site. Paid for every minute on site; anyone called in is paid at least 4 hours (New York call-in pay); two 15-minute breaks and a 30-minute meal; shelter in storms. Same eyes, maps, landmarks, job board and controller as the robots.
- **Ledger.** The simulation counts quantities only: minutes paid and working, gallons, kWh, robots owned, damage made and repaired on each parcel. Prices are applied afterwards, so a wage or a rate can change without running the park again.
- **Performance.** Cost (total and per day), energy, CO₂, how long litter and broken fences wait, the share of time the park is presentable, damage repaired and left, and the share of paid or owned hours spent working.
- **A park designed for the winner.** The winning workforce (by default, the cheapest park-day in good shape: cost a day ÷ the share of the park in good shape) gets a park design evolved for it: litter bins, sturdier fence sections, reinforced turf, meadow lawns, lawns rested for the week, each with a price.

## Reproduction

The site is static files: vanilla JavaScript, three.js from a CDN through an import map, no build step. From this directory:

```sh
python3 -m http.server          # then open http://localhost:8000
python3 tools/bake_park.py      # rebuild data/park.json from NYC Open Data
node tools/bake_robots_vs_people.mjs 7 30   # the saved robots vs. people weeks
node tools/bake_park_design.mjs             # the park designed for the winner
node tools/bake_environments.mjs 15 8 wild  # the interesting parks, one per goal
```

Every environment is run in a web worker on its seed, so the same environment, test conditions and seed give the same score.

## Assignment mapping

| Final requirement | Implemented evidence |
|---|---|
| Baseline simulation of a semantic spatial idea | The example park: the Lake and the Ramble, with visitors, dogs, boats and the robot fleet, from this model |
| Two notions of location, each agent located in each | Map position in feet; region; grid cell; and, in each agent's own map, positions relative to its landmarks. Shown for a selected agent |
| Two notions of distance, each with its own metric | Straight-line feet; walking distance along A* routes on the agent's own map (both drawn for a selected visitor); travel time in minutes |
| At least two kinds of spatial agent | Visitors (and dogs), mower, steward and skimmer robots, and the human crew |
| Limited knowledge, scanning | Cones of vision blocked by plantings and buildings; each agent's private map |
| Spatial memory | Landmarks (start, place, hindrance, issue, affordance, patrol), saved relative to what an agent knows and used for later routes |
| Goals and performance for each type | Visitors: places seen, on time. Keepers: lawns, Ramble and Lake presentable, waits, cost |
| Planning ahead with limited knowledge | A* on the private map with unknown ground assumed walkable; replanning; heading back when time or battery only just covers the trip |
| Environment characteristics | Physical; partially observable; multi-agent; dynamic; non-deterministic and seeded |
| Obstacles | Fences, closed lawns, deep water, other agents |
| Hindrances and affordances | Slower on lawns, in the Ramble and in standing water; signposts, gaps in the fence, the gate |
| Primary: generate multiple environment options (manual) | Evolve, side by side: two variations, keep one, two more from it, with lineage |
| Primary: generate multiple environment options (automated) | Evolve, automatically: a number of epochs, best of three kept each epoch, scores plotted |
| Secondary: real-world data, three dimensions + time | NYC Open Data for the place; elevation drawn in 3D; a minute-by-minute park day |
| Deliverable semantic model | This Markdown file. The URL, diagrams, videos and series of environments are in the presentation |
