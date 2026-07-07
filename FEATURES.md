# Boomer Cave — Feature Log

Abbreviated entries appear in-game under **What's New** on the main menu
(`js/changelog.js` — keep the two in sync). Design principles carried
over from the boomerworld programme: deepen what is distinctive, leverage
existing systems, defaults stay balanced, iterate → playtest → revise.

## The founding brief (July 2026)

Combine two things: Boomer World's worlds are thin disks, and the
grapple hook creates new ways of traversing complex internal structures.
So: **larger, filled worlds with cave networks where the grapple is a
primary traversal tool**, a magma core that seeps spontaneously and in
answer to crust damage, and cooled magma becoming re-diggable material.

## Mode decision: Delve, not 1v1 ✅

Considered and rejected 1v1 for caves: encounters in a labyrinth are
rare blind ambushes (sightlines are metres, not screenfuls), the AI's
locally-flat navigation cannot path a cave network, and everything a
filled world + grapple does well — route-finding, rope work, hazard
management — is player-versus-world. Delve mode instead: recover 3
crystals from the deep caverns, return to the extraction beacon, timed,
with per-configuration best times. A competitive "crystal race" could
layer on later without rework (the delve state machine is mode-shaped).

## Systems shipped

### Filled worlds + cave generation ✅
`Terrain(ringR, coreR)`: the grid runs from the core boundary to the
surface (Medium: 3338×756 cells, generated in ~75 ms). Strata by depth
fraction (grass → dirt → rock → basalt), sand pockets. Carving: worm
tunnels wander down from the surface (so every worm is
surface-connected), caverns open at depth, galleries wind between
regions; deep caverns get an escape worm; the generator never carves
into the core shell — opening the core is always the player's act.
- Playtest: ~17% cave volume underground; crystals landed at 26–42% of
  crust depth; **revision after playtester feedback** — bores were
  11–16 px radius against a 20×34 delver (impassable crawls); now
  22–36 px, audited 50–240 px of clearance across entrances.

### Delve flow ✅
Crystals (glowing, minimap-marked) collect on touch; med/grenade caches
stashed at mid-depth; extraction beacon with EXTRACT tag once all
crystals are held; elapsed timer + localStorage best per
size/style/activity combo; death overlay with crystals-carried count.
- Playtest: full loop verified (3 collected → extracted → best time
  persisted → death → R restarts).

### The magma core ✅
Both trigger paths from the brief: **spontaneous seeps** on a
menu-scaled cadence (Dormant / Calm / Restless), and **breach response**
to damage inside the 45 px core shell (40% per provocation, bigger
budget). Flow is a frontier CA — lowest-lying AIR converts first, so
pools fill inward and rise; sealed pools retire their source. Molten
cells set into **obsidian** after ~26 s (+jitter): resistance 2.8, two
dig hits — cooled seeps are new terrain to re-dig, per the brief.
- Playtest: seep opened and flowed 190 cells/6 s pooling at the lowest
  rows; cooling converted 205 cells to obsidian; obsidian cleared in
  exactly two cumulative dig hits; breach triggered on the 3rd
  provocation (p=0.4); three simultaneous Restless sources ran 1463
  molten cells with no frame errors over a 60 s stress run.
- **Revision after playtest**: magma pools did no damage — the
  inherited below-feet lava check misses a pool you sink into (magma is
  non-solid; you stand on its floor). `_checkLava` now samples a strip
  up the body; verified ~54 hp/s while immersed.

### Traversal kit (inherited, retuned) ✅
Grapple (620 px rope — shafts are deep), clamber, dig with all Boomer
World invariants, blast charge + grenade for terrain surgery with
self-damage. Head-lamp (170 px, warm) is the primary light source;
sunlight attenuates over 90 px of depth for sprites AND terrain;
deep-cave darkness reaches 98.5%. Surface shafts read as skylight
wells — navigational, kept.

## Deferred / future

- Crystal-race 1v1 or co-op delving (needs the multiplayer groundwork
  logged in ../boomer/TODO.md).
- Seep guarding for crystals/caches (a seep can bury an objective; the
  tools always suffice to recover it, but a fairness pass could
  relocate buried crystals).
- Gas pockets, collapses, fauna — more world-vs-player hazard variety.
- Fall damage was considered and rejected: free descent + hard ascent
  is the intended asymmetry that makes the grapple matter.
