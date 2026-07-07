/**
 * Boomer Cave - Game Constants & Configuration
 * All tuneable values live here for easy balancing.
 *
 * The world is a FILLED disk (unlike Boomer World's hollow ring): terrain
 * runs from the magma core boundary out to the surface, riddled with cave
 * networks. Positions are world Cartesian coordinates centred on the
 * planet's centre; gravity points towards (0,0). Terrain is stored in a
 * polar (theta, r) grid — see terrain.js.
 *
 * Game mode is Delve: descend, recover the power crystals, climb back out
 * to the extraction beacon. The magma core seeps — spontaneously, and in
 * answer to damage against its crust.
 */

// ── Canvas / Viewport ───────────────────────────────────────────────
export const CANVAS_WIDTH  = 1200;
export const CANVAS_HEIGHT = 700;

// Screen anchor: the world point at (camera angle, anchor radius) maps here.
export const ANCHOR_SCREEN_X = CANVAS_WIDTH / 2;
export const ANCHOR_SCREEN_Y = 420;

// ── World geometry ──────────────────────────────────────────────────
// R is the nominal surface radius; CORE_FRAC of it is molten core.
// Terrain fills [core radius, R + TERRAIN_HEADROOM].
export const WORLD_SIZES = Object.freeze({
    SMALL:  { key: 'SMALL',  label: 'Small',  R: 640,  blurb: 'a quick delve' },
    MEDIUM: { key: 'MEDIUM', label: 'Medium', R: 850,  blurb: 'balanced' },
    LARGE:  { key: 'LARGE',  label: 'Large',  R: 1100, blurb: 'a deep expedition' },
});
export const DEFAULT_WORLD = 'MEDIUM';

export const CORE_FRAC        = 0.24; // fraction of R that is molten core
export const TERRAIN_HEADROOM = 110;  // buildable space above the surface
export const HEIGHT_VARIATION = 55;   // surface heightmap amplitude (px)

// Angular resolution: target arc length per terrain texel (px)
export const ARC_PER_TEXEL = 1.6;
export const MAX_THETA_STEPS = 8192;

// ── Cave generation ─────────────────────────────────────────────────
export const CAVE_STYLES = Object.freeze({
    SPARSE:    { key: 'SPARSE',    label: 'Sparse',    blurb: 'long dark crawls',
                 worms: 0.7, caverns: 0.6, galleries: 0.6 },
    WINDING:   { key: 'WINDING',   label: 'Winding',   blurb: 'balanced',
                 worms: 1.0, caverns: 1.0, galleries: 1.0 },
    LABYRINTH: { key: 'LABYRINTH', label: 'Labyrinth', blurb: 'honeycombed',
                 worms: 1.5, caverns: 1.4, galleries: 1.5 },
});
export const DEFAULT_CAVES = 'WINDING';

export const CRYSTAL_COUNT = 3;    // objective crystals per delve

// ── Solar lighting (surface only — depth swallows it) ───────────────
export const SUN = Object.freeze({
    AMBIENT:       0.20,
    WARM_TINT:     [1.0, 0.95, 0.85],
    COOL_TINT:     [0.70, 0.75, 0.90],
    ORBIT_PERIOD:  240000,
    DEFAULT_ANGLE: -Math.PI / 3,
});

export const MAX_SHADER_LIGHTS = 16;

// How quickly sunlight dies with depth below the surface (px) — used to
// tint sprites; the terrain shader has its own matching depth shading.
export const DAYLIGHT_DEPTH = 90;

// The head-lamp every delver carries.
export const LAMP = Object.freeze({
    RADIUS:    170,
    INTENSITY: 0.85,
    COLOUR:    [255, 225, 170],
});

// ── Physics ─────────────────────────────────────────────────────────
export const GRAVITY          = 0.35;
export const TERMINAL_VELOCITY = 12;
export const FRICTION         = 0.85;
export const AIR_FRICTION     = 0.98;

// ── Player ──────────────────────────────────────────────────────────
export const PLAYER_WIDTH   = 20;
export const PLAYER_HEIGHT  = 34;
export const PLAYER_SPEED   = 2.8;
export const JUMP_SPEED     = 7.5;
export const MAX_HEALTH     = 100;
export const DAMAGE_FLASH_DURATION = 150;  // ms

// ── Clamber (wall-cling + wall-jump) — as in Boomer World ───────────
export const CLAMBER = Object.freeze({
    GRIP_TIME:   450,
    SLIDE_SPEED: 1.2,
    JUMP_PUSH:   3.5,
});

// ── Grapple hook (F key) — the cave's primary traversal tool ────────
export const GRAPPLE = Object.freeze({
    MAX_RANGE:  620,    // longer than Boomer World's: shafts are deep
    HOOK_SPEED: 26,
    REEL_SPEED: 2.4,
    MIN_LEN:    40,
    SWING_AIR_FRICTION: 0.998,
});

// ── Material types (terrain) ────────────────────────────────────────
export const MAT = Object.freeze({
    AIR:      0,
    DIRT:     1,
    ROCK:     2,
    GRASS:    3,
    SAND:     4,   // pockets of loose ground underground
    BASALT:   5,   // deep crust — hard
    MAGMA:    6,   // molten; damages; emissive (the core's material)
    LAVA:     6,   // alias — engine code inherited from Boomer World says LAVA
    SNOW:     7,   // unused surface flavour (kept for palette parity)
    OBSIDIAN: 8,   // cooled magma — hard but re-diggable
});

// Destruction resistance per material (higher = harder to destroy)
export const MAT_RESISTANCE = Object.freeze({
    [MAT.AIR]:      0,
    [MAT.DIRT]:     1.0,
    [MAT.ROCK]:     2.5,
    [MAT.GRASS]:    0.8,
    [MAT.SAND]:     0.6,
    [MAT.BASALT]:   3.2,
    [MAT.MAGMA]:    0,     // not destructible but passable (damages)
    [MAT.SNOW]:     0.4,
    [MAT.OBSIDIAN]: 2.8,   // cooled magma: redig it once it sets
});

// Material colours (RGB 0-255) — uploaded to the terrain shader palette
export const MAT_COLOURS = Object.freeze({
    [MAT.AIR]:      [0, 0, 0],
    [MAT.DIRT]:     [139, 90, 43],
    [MAT.ROCK]:     [128, 128, 128],
    [MAT.GRASS]:    [60, 150, 40],
    [MAT.SAND]:     [190, 168, 115],
    [MAT.BASALT]:   [74, 74, 86],
    [MAT.MAGMA]:    [235, 92, 22],
    [MAT.SNOW]:     [235, 240, 248],
    [MAT.OBSIDIAN]: [46, 38, 58],
});
export const PALETTE_SIZE = 10;   // shader palette slots (>= highest MAT + 1)

// ── Magma core ──────────────────────────────────────────────────────
export const MAGMA = Object.freeze({
    // The shell of crust just outside the core: damage here angers it
    BREACH_SHELL:    45,
    BREACH_CHANCE:   0.4,    // per explosion/dig inside the shell
    // Spontaneous seep cadence per activity setting (ms between rolls)
    ACTIVITY: {
        DORMANT:  { key: 'DORMANT',  label: 'Dormant',  blurb: 'only wakes if provoked', interval: 0 },
        CALM:     { key: 'CALM',     label: 'Calm',     blurb: 'occasional seeps',       interval: 55000 },
        RESTLESS: { key: 'RESTLESS', label: 'Restless', blurb: 'the floor is coming',    interval: 24000 },
    },
    TICK_MS:         200,    // flow simulation cadence
    FLOW_PER_TICK:   9,      // cells converted per source per tick
    SOURCE_BUDGET:   [420, 900],  // total cells a seep emits (random in range)
    BREACH_BUDGET:   [700, 1400], // a provoked breach is angrier
    COOL_MS:         26000,  // magma cell lifetime before setting to obsidian
    COOL_JITTER:     9000,   // per-cell randomisation of the above
    DAMAGE_PER_TICK: 0.9,    // contact damage per frame (~54 hp/s: deadly, escapable)
    MAX_LIVE_CELLS:  2600,   // safety cap on simultaneously molten cells
});
export const DEFAULT_MAGMA = 'CALM';

// ── Weapon definitions (delving loadout) ────────────────────────────
export const WEAPONS = Object.freeze({
    DIGGER: {
        id:              'digger',
        name:            'Dig',
        damage:          20,
        blastRadius:     20,   // bore 40px > player 34px — see dig invariants
        terrainDestruct: 1.0,
        speed:           0,
        gravity:         0,
        cooldown:        400,
        knockback:       3,
        pellets:         1,
        spread:          0,
        bounces:         0,
        fuseTime:        0,
        trailColour:     [180, 140, 100],
        projRadius:      0,
        colour:          '#a86',
        ammo:            null,
        melee:           true,
        meleeRange:      40,
        meleeArc:        0.8,
        digPower:        1.8,
    },
    BLAST_CHARGE: {
        id:              'rocket',
        name:            'Blast Charge',
        damage:          35,
        blastRadius:     42,
        terrainDestruct: 1.0,
        speed:           9,
        gravity:         0.08,
        cooldown:        1400,
        knockback:       8,
        pellets:         1,
        spread:          0,
        bounces:         0,
        fuseTime:        0,
        trailColour:     [255, 150, 50],
        projRadius:      4,
        colour:          '#e84',
        ammo:            null,
    },
    GRENADE_LAUNCHER: {
        id:              'grenade',
        name:            'Grenade',
        damage:          56,
        blastRadius:     48,
        terrainDestruct: 0.85,
        speed:           12,
        gravity:         0.07,
        cooldown:        1100,
        knockback:       6,
        pellets:         1,
        spread:          0,
        bounces:         3,
        fuseTime:        2500,
        trailColour:     [100, 200, 100],
        projRadius:      5,
        colour:          '#6b4',
        chargeable:      true,
        minSpeed:        1.5,
        maxSpeed:        22,
        maxChargeTime:   1500,
        ammo:            6,
        ammoPickup:      3,
    },
});

export const WEAPON_LIST = [
    WEAPONS.DIGGER,
    WEAPONS.BLAST_CHARGE,
    WEAPONS.GRENADE_LAUNCHER,
];

// Muzzle flash light per weapon
export const MUZZLE_FLASH = Object.freeze({
    digger:  null,
    rocket:  { radius: 100, intensity: 0.9, colour: [255, 180, 90],  duration: 220 },
    grenade: { radius: 60,  intensity: 0.5, colour: [200, 255, 180], duration: 150 },
});

// ── Dig damage decay ───────────────────────────────────────────────
export const DIG_DAMAGE_DECAY = 0.3;  // damage units per second

// ── Particle presets ────────────────────────────────────────────────
export const MAX_PARTICLES = 300;

// ── Caches (supplies stashed in the caves by earlier expeditions) ───
export const CACHE = Object.freeze({
    MEDKIT_HEAL:  35,
    MED_COUNT:    3,     // med caches per delve
    AMMO_COUNT:   2,     // grenade caches per delve
    PICKUP_RADIUS: 24,
});

// ── Delve flow ──────────────────────────────────────────────────────
export const EXTRACT_RADIUS = 46;    // stand this close to the beacon to extract
export const COUNTDOWN_MS   = 1400;
