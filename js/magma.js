/**
 * Boomer Cave - The Magma Core
 * The centre of every world is molten, and it wants out.
 *
 * Two ways it gets out:
 *   1. Spontaneous seeps (rate set by the menu's Magma Activity): a weak
 *      point on the core shell gives way and magma pushes up into
 *      whatever cave space sits above it.
 *   2. Breaches: damage the crust inside the BREACH_SHELL (explosions or
 *      digging too greedily) and the core answers through the wound —
 *      harder, with a bigger budget.
 *
 * Flow model: each active source maintains a frontier of molten cells.
 * Every tick the coolest-lying AIR neighbours (lowest r first — magma
 * pools inward under gravity, rising as the pool fills) are converted to
 * MAT.MAGMA, until the source's budget is spent. Molten cells set into
 * OBSIDIAN after COOL_MS — hard, but diggable: a cooled seep is new
 * terrain to re-dig, and sometimes a bridge.
 */

import { MAT, MAGMA } from './constants.js';
import { randRange, polarToWorld, thetaOf, radiusOf } from './utils.js';
import { playExplosion } from './audio.js';

export class MagmaSystem {
    /**
     * @param {import('./terrain.js').Terrain} terrain
     * @param {import('./lights.js').LightSystem} lights
     * @param {import('./particles.js').ParticleSystem} particles
     */
    constructor(terrain, lights, particles) {
        this.terrain   = terrain;
        this.lights    = lights;
        this.particles = particles;

        this.activity = MAGMA.ACTIVITY.CALM;
        this.spontaneousTimer = 0;
        this.tickTimer = 0;

        /** @type {Array<{cells:Set<number>, budget:number, light:object, mouthX:number, mouthY:number}>} */
        this.sources = [];
        /** Molten (uncooled) cells: cellIdx → cool deadline (ms clock). */
        this.molten = new Map();
        this.clock = 0;
    }

    setActivity(key) {
        this.activity = MAGMA.ACTIVITY[key] || MAGMA.ACTIVITY.CALM;
        this.spontaneousTimer = this._nextInterval();
    }

    _nextInterval() {
        if (!this.activity.interval) return Infinity;
        return this.activity.interval * randRange(0.6, 1.4);
    }

    clear() {
        for (const s of this.sources) this._removeLight(s);
        this.sources.length = 0;
        this.molten.clear();
        this.clock = 0;
        this.tickTimer = 0;
        this.spontaneousTimer = this._nextInterval();
    }

    /** Is a seep currently flowing? (for HUD warnings) */
    get active() {
        return this.sources.length > 0;
    }

    // ── Triggers ─────────────────────────────────────────────────────

    /**
     * Crust damage near the core. Call for any explosion or dig whose
     * position lies within BREACH_SHELL of the core boundary.
     * @returns {boolean} whether the core answered
     */
    onCrustDamage(x, y) {
        if (Math.random() > MAGMA.BREACH_CHANCE) return false;
        this._openSource(x, y, MAGMA.BREACH_BUDGET);
        return true;
    }

    /** Spontaneous seep: find a cave space near the core shell and leak. */
    _spontaneousSeep() {
        const t = this.terrain;
        // Scan random columns for air near the shell
        for (let attempt = 0; attempt < 60; attempt++) {
            const ci = Math.floor(Math.random() * t.thetaSteps);
            for (let ri = 2; ri < MAGMA.BREACH_SHELL + 130; ri += 3) {
                if (t.getCell(ci, ri) === MAT.AIR) {
                    const th = t.thetaOfCol(ci);
                    const p = polarToWorld(th, t.rOfRow(ri));
                    this._openSource(p.x, p.y, MAGMA.SOURCE_BUDGET);
                    return true;
                }
            }
        }
        return false;   // solid crust everywhere it looked — the core waits
    }

    _openSource(x, y, budgetRange) {
        const t = this.terrain;
        const ci = t.colOf(thetaOf(x, y));
        const ri = Math.max(0, t.rowOf(radiusOf(x, y)));

        // Seed molten cells at the mouth
        const seed = new Set();
        for (let dc = -2; dc <= 2; dc++) {
            for (let dr = -2; dr <= 2; dr++) {
                const rr = ri + dr;
                if (rr < 0 || rr >= t.rSteps) continue;
                const cc = t.wrapCol(ci + dc);
                if (t.getCell(cc, rr) === MAT.AIR || t.getCell(cc, rr) === MAT.MAGMA) {
                    this._melt(cc, rr, seed);
                }
            }
        }
        if (seed.size === 0) this._melt(ci, Math.max(0, ri), seed);

        const light = { x, y, radius: 150, intensity: 0.9, colour: [255, 120, 40], flicker: 0.3 };
        this.lights.staticLights.push(light);

        this.sources.push({
            cells: seed,
            budget: Math.round(randRange(budgetRange[0], budgetRange[1])),
            light,
            mouthX: x,
            mouthY: y,
        });
        playExplosion(0.35);
    }

    _removeLight(source) {
        const i = this.lights.staticLights.indexOf(source.light);
        if (i >= 0) this.lights.staticLights.splice(i, 1);
    }

    _melt(ci, ri, cellSet) {
        const t = this.terrain;
        const cc = t.wrapCol(ci);
        t.setCell(cc, ri, MAT.MAGMA);
        t.markDirty(cc, cc);
        t.recomputeSurface(cc, cc);
        const idx = ri * t.thetaSteps + cc;
        cellSet.add(idx);
        this.molten.set(idx,
            this.clock + MAGMA.COOL_MS + randRange(0, MAGMA.COOL_JITTER));
    }

    // ── Simulation ───────────────────────────────────────────────────

    update(dt) {
        this.clock += dt;

        // Spontaneous seeps
        if (this.activity.interval) {
            this.spontaneousTimer -= dt;
            if (this.spontaneousTimer <= 0) {
                this.spontaneousTimer = this._nextInterval();
                this._spontaneousSeep();
            }
        }

        this.tickTimer -= dt;
        if (this.tickTimer <= 0) {
            this.tickTimer = MAGMA.TICK_MS;
            this._flowTick();
            this._coolTick();
        }

        // Glow + spit particles at active mouths
        for (const s of this.sources) {
            if (Math.random() < 0.3) {
                this.particles.emitTrail(
                    s.mouthX + randRange(-8, 8), s.mouthY + randRange(-8, 8),
                    [255, 130 + Math.random() * 70, 40]);
            }
        }
    }

    _flowTick() {
        const t = this.terrain;
        for (let si = this.sources.length - 1; si >= 0; si--) {
            const s = this.sources[si];

            // Gather AIR neighbours of the frontier, lowest (inner) first
            const candidates = [];
            for (const idx of s.cells) {
                const ri = Math.floor(idx / t.thetaSteps);
                const ci = idx % t.thetaSteps;
                const neigh = [
                    [ci, ri - 1], [t.wrapCol(ci - 1), ri],
                    [t.wrapCol(ci + 1), ri], [ci, ri + 1],
                ];
                for (const [nc, nr] of neigh) {
                    if (nr < 0 || nr >= t.rSteps) continue;
                    if (t.getCell(nc, nr) === MAT.AIR) {
                        candidates.push({ nc, nr });
                    }
                }
            }

            if (candidates.length === 0) {
                // Pool is sealed — the source has nowhere to go
                this._retireSource(si);
                continue;
            }

            candidates.sort((a, b) => a.nr - b.nr);   // magma pools inward first
            const n = Math.min(MAGMA.FLOW_PER_TICK, candidates.length, s.budget,
                Math.max(0, MAGMA.MAX_LIVE_CELLS - this.molten.size));
            for (let i = 0; i < n; i++) {
                this._melt(candidates[i].nc, candidates[i].nr, s.cells);
            }
            s.budget -= n;

            if (s.budget <= 0 || this.molten.size >= MAGMA.MAX_LIVE_CELLS) {
                this._retireSource(si);
            }
        }
    }

    _retireSource(si) {
        this._removeLight(this.sources[si]);
        this.sources.splice(si, 1);
    }

    /** Molten cells past their deadline set into obsidian. */
    _coolTick() {
        const t = this.terrain;
        for (const [idx, deadline] of this.molten) {
            if (this.clock >= deadline) {
                const ri = Math.floor(idx / t.thetaSteps);
                const ci = idx % t.thetaSteps;
                if (t.getCell(ci, ri) === MAT.MAGMA) {
                    t.setCell(ci, ri, MAT.OBSIDIAN);
                    t.markDirty(ci, ci);
                    t.recomputeSurface(ci, ci);
                }
                this.molten.delete(idx);
                // Remove from any source frontier that still tracks it
                for (const s of this.sources) s.cells.delete(idx);
            }
        }
    }
}
