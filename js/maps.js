/**
 * Boomer Cave - World Generator
 * One filled disk per delve: strata from soft topsoil down to hard basalt
 * around the magma core, riddled with carved caves —
 *   - worm tunnels: wandering shafts from the surface downwards (every
 *     worm starts at daylight, so its whole path is surface-connected)
 *   - caverns: large open chambers at depth (crystal + cache sites)
 *   - galleries: winding near-horizontal passages linking regions
 * The generator never carves into the core shell — the player has to do
 * that themselves, and live with what comes out.
 *
 * Returns entity placements: objective crystals (deep), supply caches,
 * and the surface entrance nearest the extraction beacon.
 */

import {
    MAT, HEIGHT_VARIATION, CRYSTAL_COUNT, CACHE, MAGMA,
} from './constants.js';
import { generateHeightmap, randRange, randInt, randChoice, polarToWorld } from './utils.js';

const TWO_PI = Math.PI * 2;

// The world's single look (Boomer Cave has one biome; variety comes from
// the generated cave layout).
export const WORLD_LOOK = {
    skyDay:   [0.60, 0.74, 0.86],
    skyNight: [0.05, 0.05, 0.12],
    ambient:  0.20,
    cardTop: '#6b8cae',
    cardBottom: '#2e2436',
};

// ── Carving helpers ─────────────────────────────────────────────────

/**
 * Carve a worm tunnel: a wandering shaft of AIR discs.
 * @param {number} theta - start angle
 * @param {number} r - start radius
 * @param {number} biasInward - 1 = head for the depths, -1 = head up
 * @returns {Array<{x:number,y:number,r:number}>} sampled path points
 */
function carveWorm(terrain, theta, r, biasInward, maxSteps, coreR) {
    // Heading in the LOCAL frame: 0 = tangential (+theta), PI/2 = outward.
    let heading = biasInward > 0
        ? -Math.PI / 2 + randRange(-0.5, 0.5)   // roughly straight down
        : Math.PI / 2 + randRange(-0.6, 0.6);
    let th = theta, rr = r;
    // Bore comfortably wider than the delver (20×34): horizontal crawls
    // need ≥40px of clearance, and wiggle room makes traversal read fair
    let radius = randRange(24, 32);
    const path = [];

    for (let s = 0; s < maxSteps; s++) {
        const p = polarToWorld(th, rr);
        terrain.fillDisc(p.x, p.y, radius, MAT.AIR);
        if (s % 6 === 0) path.push({ x: p.x, y: p.y, r: rr });

        // Wander, with a gentle pull back towards the bias direction
        heading += randRange(-0.35, 0.35);
        const target = biasInward > 0 ? -Math.PI / 2 : Math.PI / 2;
        heading += (target - heading) * 0.06;

        const step = 6;
        th += (Math.cos(heading) * step) / Math.max(rr, 1);
        rr += Math.sin(heading) * step;
        radius = Math.max(22, Math.min(36, radius + randRange(-1.4, 1.4)));

        // Never carve into the core shell — that's the player's sin to commit
        if (rr < coreR + MAGMA.BREACH_SHELL + 26) break;
        if (rr > terrain.rMax - 30) break;
    }
    return path;
}

/** Carve an open chamber: overlapping discs along a short arc. */
function carveCavern(terrain, theta, r, arcHalf, radialHalf) {
    const blobs = Math.max(3, Math.round(arcHalf / 22));
    for (let i = -blobs; i <= blobs; i++) {
        const t = i / blobs;
        const th = theta + (t * arcHalf) / Math.max(r, 1);
        const rr = r + Math.sin(t * Math.PI) * randRange(-6, 6);
        const dR = radialHalf * Math.sqrt(Math.max(0, 1 - t * t)) + 4;
        const p = polarToWorld(th, rr);
        terrain.fillDisc(p.x, p.y, dR, MAT.AIR);
    }
}

/** Carve a winding near-horizontal gallery. */
function carveGallery(terrain, theta, r, arcLen, coreR) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    let rr = r;
    let radius = randRange(23, 29);
    for (let s = 0; s < arcLen; s += 5) {
        const th = theta + dir * (s / Math.max(rr, 1));
        rr += randRange(-2.4, 2.4) + Math.sin(s * 0.02) * 1.5;
        rr = Math.max(coreR + MAGMA.BREACH_SHELL + 30, Math.min(terrain.rMax - 40, rr));
        radius = Math.max(21, Math.min(32, radius + randRange(-1.2, 1.2)));
        const p = polarToWorld(th, rr);
        terrain.fillDisc(p.x, p.y, radius, MAT.AIR);
    }
}

/** From a point in air, walk inward to the floor; place 12px above it. */
function settleOnFloor(terrain, x, y) {
    let r = Math.sqrt(x * x + y * y) || 1;
    const th = Math.atan2(y, x);
    for (let d = 0; d < 220; d++) {
        const p = polarToWorld(th, r - d);
        if (terrain.isSolidWorld(p.x, p.y)) {
            return polarToWorld(th, r - d + 13);
        }
        if (r - d < terrain.rMin + 6) break;
    }
    return { x, y };   // no floor found — leave it floating
}

// ── The generator ───────────────────────────────────────────────────

/**
 * Generate a delve world.
 * @param {import('./terrain.js').Terrain} terrain
 * @param {import('./lights.js').LightSystem} lights
 * @param {{worms:number, caverns:number, galleries:number}} style
 * @returns {{crystals:Array, medCaches:Array, ammoCaches:Array, entrances:number[]}}
 */
export function generateWorld(terrain, lights, style) {
    terrain.clear();
    lights.clearAll();
    lights.ambient = WORLD_LOOK.ambient;

    const { thetaSteps, rSteps, ringR, rMin } = terrain;
    const coreR = rMin;                    // the grid starts at the core boundary
    const crust = ringR - coreR;           // total rock depth
    const scale = ringR / 850;             // density scales with world size

    // ── 1. Fill the disk in strata ──
    const heights = generateHeightmap(
        thetaSteps, 5, 260 / terrain.arcPerCol, 0.45, true);

    for (let ci = 0; ci < thetaSteps; ci++) {
        const surfR = ringR + heights[ci] * HEIGHT_VARIATION;
        const surfRi = Math.min(rSteps - 1, Math.floor(surfR - rMin));
        for (let ri = 0; ri <= surfRi; ri++) {
            const f = ri / crust;          // 0 at the core shell, ~1 at surface
            let mat;
            if (surfRi - ri < 3)      mat = MAT.GRASS;
            else if (f > 0.68)        mat = MAT.DIRT;
            else if (f > 0.30)        mat = MAT.ROCK;
            else                      mat = MAT.BASALT;
            terrain.setCell(ci, ri, mat);
        }
    }
    terrain.recomputeSurfaceAll();

    // Loose sand pockets in the dirt band
    for (let i = 0; i < Math.round(8 * scale); i++) {
        const th = randRange(0, TWO_PI);
        const r = coreR + crust * randRange(0.70, 0.92);
        const p = polarToWorld(th, r);
        terrain.fillDisc(p.x, p.y, randInt(10, 22), MAT.SAND);
    }

    // ── 2. Caverns (before worms, so worms can pierce them) ──
    const caverns = [];
    const cavernCount = Math.round(9 * style.caverns * scale);
    for (let i = 0; i < cavernCount; i++) {
        const th = randRange(0, TWO_PI);
        const f = randRange(0.16, 0.72);
        const r = coreR + crust * f;
        const arcHalf = randRange(60, 130);
        const radialHalf = randRange(34, 62);
        carveCavern(terrain, th, r, arcHalf, radialHalf);
        caverns.push({ theta: th, r, f, arcHalf });
    }

    // ── 3. Worm tunnels from the surface ──
    const entrances = [];
    const wormCount = Math.round(10 * style.worms * scale);
    for (let i = 0; i < wormCount; i++) {
        const th = (i / wormCount) * TWO_PI + randRange(-0.2, 0.2);
        const surfR = terrain.surfaceRAt(th);
        carveWorm(terrain, th, surfR + 4, 1, randInt(80, 170), coreR);
        entrances.push(th);
    }

    // ── 4. Galleries linking regions ──
    const galleryCount = Math.round(4 * style.galleries * scale);
    for (let i = 0; i < galleryCount; i++) {
        const th = randRange(0, TWO_PI);
        const r = coreR + crust * randChoice([0.28, 0.45, 0.62]);
        carveGallery(terrain, th, r, randRange(320, 720), coreR);
    }

    // ── 5. Every deep cavern gets an escape worm heading up ──
    for (const c of caverns) {
        if (c.f < 0.55) {
            const p = polarToWorld(c.theta, c.r);
            carveWorm(terrain, c.theta, c.r, -1, randInt(90, 160), coreR);
        }
    }

    terrain.recomputeSurfaceAll();

    // ── 6. Objective crystals in the deepest caverns ──
    const deep = caverns.filter(c => c.f < 0.48)
        .sort((a, b) => a.f - b.f);
    // Guarantee enough deep sites even on unlucky rolls
    while (deep.length < CRYSTAL_COUNT) {
        const th = randRange(0, TWO_PI);
        const f = randRange(0.16, 0.4);
        const r = coreR + crust * f;
        carveCavern(terrain, th, r, randRange(55, 90), randRange(28, 44));
        carveWorm(terrain, th, r, -1, randInt(90, 160), coreR);
        deep.push({ theta: th, r, f, arcHalf: 70 });
    }
    // Spread selections around the ring: sort chosen sites by angle spacing
    deep.sort((a, b) => a.theta - b.theta);
    const stride = Math.max(1, Math.floor(deep.length / CRYSTAL_COUNT));
    const crystals = [];
    for (let i = 0; i < CRYSTAL_COUNT; i++) {
        const c = deep[(i * stride) % deep.length];
        const centre = polarToWorld(c.theta, c.r);
        const pos = settleOnFloor(terrain, centre.x, centre.y);
        crystals.push({ x: pos.x, y: pos.y, collected: false });
        // Crystals glow — a beacon for delvers who get close
        lights.addStatic(pos.x, pos.y, 120, 0.7, [120, 220, 255], 0.2);
    }

    // ── 7. Supply caches at mid-depth ──
    const mid = caverns.filter(c => c.f >= 0.4 && c.f <= 0.75);
    const placeCache = (kind) => {
        const site = mid.length ? randChoice(mid) : randChoice(caverns);
        const jitter = randRange(-site.arcHalf * 0.5, site.arcHalf * 0.5);
        const centre = polarToWorld(site.theta + jitter / Math.max(site.r, 1), site.r);
        const pos = settleOnFloor(terrain, centre.x, centre.y);
        return { x: pos.x, y: pos.y, kind, taken: false };
    };
    const medCaches  = [];
    const ammoCaches = [];
    for (let i = 0; i < CACHE.MED_COUNT; i++)  medCaches.push(placeCache('medkit'));
    for (let i = 0; i < CACHE.AMMO_COUNT; i++) ammoCaches.push(placeCache('ammo'));

    terrain.recomputeSurfaceAll();
    terrain.dirtyAll = true;

    return { crystals, medCaches, ammoCaches, entrances };
}

/**
 * Find a safe spawn on the surface at (or near) the given angle.
 * @returns {{x:number, y:number, theta:number, r:number}}
 */
export function findSpawn(terrain, theta, playerHalfH) {
    let th = theta;
    for (let attempt = 0; attempt < 40; attempt++) {
        const surfR = terrain.surfaceRAt(th);
        if (surfR > terrain.rMin + 60) {
            const r = surfR + playerHalfH + 2;
            const p = polarToWorld(th, r);
            return { x: p.x, y: p.y, theta: th, r };
        }
        th = theta + (attempt + 1) * 0.05 * (attempt % 2 === 0 ? 1 : -1);
    }
    const p = polarToWorld(theta, terrain.ringR + playerHalfH + 40);
    return { x: p.x, y: p.y, theta, r: terrain.ringR + playerHalfH + 40 };
}
