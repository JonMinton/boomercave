# Boomer Cave — Agent Handover Context

## What this is

The third Boomer game (siblings: `../boomer` flat 1v1, `../boomerworld`
hollow-ring 1v1). Boomer Cave reuses Boomer World's polar engine but the
world is a FILLED disk — crust from a molten core boundary out to the
surface, honeycombed with generated caves. Game mode is **Delve** (solo
explore/retrieve/escape), not 1v1: recover 3 crystals from the deep
caverns, return to the surface beacon, best times in localStorage.

Vanilla JS ES6 modules, no dependencies, no build step, WebGL2 required.

## How to run

```bash
python3 -m http.server 8000   # open http://localhost:8000
```

Debug handle: `window.__bcave`. Backgrounded tabs freeze rAF — drive
tests with a manual stepper (`g._update(16, t); g.input.endFrame()`).

## Architecture

| File | Role |
|---|---|
| `js/constants.js` | All tuning: world sizes (R and CORE_FRAC), cave styles, magma config, weapons (Dig / Blast Charge / Grenade), lamp, caches |
| `js/terrain.js` | Polar grid from `Terrain(ringR, coreR)` — rMin IS the core boundary; `destroyDisc`/`fillDisc`, dirty ranges, surface cache |
| `js/maps.js` | World generator: strata fill (grass→dirt→rock→basalt), worm tunnels from the surface, caverns, galleries, crystal/cache placement; `WORLD_LOOK` |
| `js/magma.js` | The core's behaviour: spontaneous seeps + damage breaches; liquid-CA flow (lowest-r AIR first — pools rise); cooling to OBSIDIAN; per-source budgets and light |
| `js/game.js` | Delve controller: states MENU/COUNTDOWN/PLAYING/DEAD/EXTRACTED, input→fire, dig push, breach hooks, crystals/caches/extraction, timer + best time |
| `js/renderer.js` | WebGL2: shader palette is `PALETTE_SIZE` (10) materials; the core (r < rMin) renders molten with churn; deep-cave darkening to ~0.985; MAT 6 (magma) is emissive |
| `js/player.js` | As Boomer World (clamber, grapple, dig invariants) minus jetpack/atmosphere; `_checkLava` samples below-feet AND a body strip (immersion in pools) |
| `js/grapple.js` | Unchanged from Boomer World apart from 620px range |
| `js/lights.js` | + `terrain` reference: `getLightMul` attenuates sunlight with depth (`DAYLIGHT_DEPTH`) to match the shader's cave darkening |
| `js/ui.js` | Delve HUD (health, timer, crystals, depth, core proximity, disk minimap with molten core), menu (3 selector rows + What's New), end overlays |
| `js/weapons.js` | Pruned: no hitscan/cluster/mines; melee dig + chargeable grenade + rocket remain |
| `js/changelog.js` | What's New entries — keep in sync with FEATURES.md |

Removed vs Boomer World: `ai.js`, `pickups.js` (crates → static caches in
game.js), `meteors.js`, `gravity.js` (constant gravity only).

## Key design decisions

- **Delve, not 1v1** — in caves, duels are blind ambushes, the bot can't
  path networks, and the good gameplay is player-vs-world. A "crystal
  race" competitive mode is a possible future layer.
- **The generator never breaches the core** — worms/galleries stop
  `BREACH_SHELL + ~26px` short of it. Opening the core is always the
  player's action (or the magma's own seep from within).
- **Magma flow is a frontier CA**: sources hold a Set of molten cell
  indices; each tick converts the lowest-r AIR neighbours first (pools
  fill inward then rise), spending a per-source budget; sealed pools
  retire the source. Molten cells cool to OBSIDIAN (resistance 2.8 —
  two dig hits) after COOL_MS + jitter. Live cells capped (MAX_LIVE_CELLS).
- **MAT.LAVA aliases MAT.MAGMA (6)** so all engine lava logic inherited
  from Boomer World applies to magma unchanged. OBSIDIAN is MAT 8;
  shader palette sized by PALETTE_SIZE.
- **Cave bores must exceed the player generously**: worms carve at
  radius 22-36 (playtest: 11-16 made horizontal crawls impassable versus
  the 20×34 body). Keep any new carving ≥ radius 22.
- **Magma immersion**: `_checkLava` must sample the feet ROW and a strip
  up the body — magma is non-solid, so players sink through pools and
  stand on the floor beneath a thin film. Below-feet sampling alone
  misses it (found in playtest).

## Inherited invariants (do not break — see ../boomerworld/CLAUDE.md)

- Dig bore/push invariants (uniform cumulative power, 40px bore,
  leading-half 1px ray-march guard, push ≤ meleeRange × 0.25).
- Movement sub-stepped ≤4px per collision check; `boxCollides` samples
  the box perimeter at 1px.
- Grapple: taut-rope projection skipped when it would embed the body;
  SWING_AIR_FRICTION 0.998 while anchored.

## Known quirks / open items

- Bright "light wells" appear where surface shafts cut columns' surface
  low — reads as skylight down the shaft; intentional, and useful for
  finding exits.
- Crystals/caches settle on cavern floors at generation; a later seep
  can bury or moat them (dig/wait for obsidian — the tools always
  suffice). Not currently guarded against.
- No fall damage: descents are free, ascents are the challenge (grapple,
  clamber, dig). Falling into the core region (r < rMin − 40) is death.
- Reachability is soft-guaranteed (worms start at the surface; deep
  caverns get an escape worm; dig is the universal fallback).
- Fixed 1200×700 canvas, as in the siblings.
