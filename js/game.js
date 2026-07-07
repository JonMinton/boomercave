/**
 * Boomer Cave - Main Game Controller
 * Delve mode: one delver, one filled world. Descend through the caves,
 * recover the power crystals, and climb back out to the extraction
 * beacon — past whatever the magma core decides to do about it.
 *
 * Rendering is split across two stacked canvases:
 *   - terrain-canvas: WebGL shader (terrain, sky, core, lighting)
 *   - overlay-canvas: 2D context (sprites, particles, UI) — drawn here
 */

import {
    CANVAS_WIDTH, CANVAS_HEIGHT, MAX_HEALTH,
    WORLD_SIZES, DEFAULT_WORLD, CORE_FRAC,
    CAVE_STYLES, DEFAULT_CAVES, MAGMA, DEFAULT_MAGMA,
    SUN, LAMP, CACHE, EXTRACT_RADIUS, COUNTDOWN_MS, CRYSTAL_COUNT,
} from './constants.js';
import { dist, clamp, randRange } from './utils.js';
import { InputManager } from './input.js';
import { Terrain } from './terrain.js';
import { Renderer } from './renderer.js';
import { Camera } from './camera.js';
import { LightSystem } from './lights.js';
import { ParticleSystem } from './particles.js';
import { WeaponSystem } from './weapons.js';
import { MagmaSystem } from './magma.js';
import { Player } from './player.js';
import { WORLD_LOOK, generateWorld, findSpawn } from './maps.js';
import {
    drawHUD, drawMainMenu, drawCountdown, drawDead, drawExtracted,
    drawChargeIndicator, drawMagmaWarning,
    spawnDamageNumber, spawnHealNumber, clearDamageNumbers,
    triggerScreenShake, getScreenShake, updateScreenShake,
} from './ui.js';
import { resumeAudio, playHit, playVictory, playPickup, playExplosion } from './audio.js';

const STATE = Object.freeze({
    MENU:      'menu',
    COUNTDOWN: 'countdown',
    PLAYING:   'playing',
    DEAD:      'dead',
    EXTRACTED: 'extracted',
});

export class Game {
    /**
     * @param {HTMLCanvasElement} terrainCanvas
     * @param {HTMLCanvasElement} overlayCanvas
     */
    constructor(terrainCanvas, overlayCanvas) {
        this.overlay = overlayCanvas;
        this.ctx = overlayCanvas.getContext('2d');

        this.renderer = new Renderer(terrainCanvas);

        this.input     = new InputManager(overlayCanvas);
        this.lights    = new LightSystem();
        this.particles = new ParticleSystem();

        this.worldKey = DEFAULT_WORLD;
        const ws = WORLD_SIZES[this.worldKey];
        this.terrain = new Terrain(ws.R, Math.round(ws.R * CORE_FRAC));
        this.camera  = new Camera(this.terrain.ringR, this.terrain.coreR);
        this.weapons = new WeaponSystem(this.terrain, this.particles, this.lights);
        this.magma   = new MagmaSystem(this.terrain, this.lights, this.particles);

        this.player = new Player(0, '#4488ff', 'You');
        this.players = [this.player];        // the weapon system expects an array
        this.weapons.players = this.players;

        // Game state
        this.state    = STATE.MENU;
        this.lastTime = 0;

        // Menu state
        this.sel = {
            world: DEFAULT_WORLD,
            caves: DEFAULT_CAVES,
            magma: DEFAULT_MAGMA,
        };
        this.menuHover = {};
        this.menuRegions = null;
        this.showChangelog = false;

        // Delve state
        this.crystals   = [];
        this.medCaches  = [];
        this.ammoCaches = [];
        this.beacon     = { x: 0, y: 0, theta: 0 };
        this.elapsed    = 0;
        this.finalTime  = 0;
        this.bestTime   = null;
        this.isNewBest  = false;
        this.countdownTimer = 0;

        this._loop = this._loop.bind(this);
    }

    start() {
        this.lastTime = performance.now();
        requestAnimationFrame(this._loop);
    }

    _loop(timestamp) {
        const dt = Math.min(timestamp - this.lastTime, 50);
        this.lastTime = timestamp;

        this._update(dt, timestamp);
        this._draw(timestamp);

        this.input.endFrame();
        requestAnimationFrame(this._loop);
    }

    // ── Update ──────────────────────────────────────────────────────

    _update(dt, now) {
        switch (this.state) {
            case STATE.MENU:      this._updateMenu(dt, now); break;
            case STATE.COUNTDOWN: this._updateCountdown(dt, now); break;
            case STATE.PLAYING:   this._updatePlaying(dt, now); break;
            case STATE.DEAD:
            case STATE.EXTRACTED: this._updateEnd(dt, now); break;
        }
    }

    _updateMenu(dt, now) {
        if (this.menuRegions) {
            const mx = this.input.mouseX;
            const my = this.input.mouseY;
            const inside = (r) => r && mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h;
            this.menuHover = { world: null, caves: null, magma: null,
                start: false, news: false, newsClose: false };

            // While the What's New panel is open it swallows all clicks
            if (this.showChangelog) {
                if (inside(this.menuRegions.newsCloseRegion)) {
                    this.menuHover.newsClose = true;
                    if (this.input.mouseJustPressed) this.showChangelog = false;
                } else if (this.input.mouseJustPressed || this.input.wasPressed('escape')) {
                    this.showChangelog = false;
                }
                return;
            }
            if (inside(this.menuRegions.newsRegion)) {
                this.menuHover.news = true;
                if (this.input.mouseJustPressed) {
                    this.showChangelog = true;
                    return;
                }
            }

            const pick = (regions, hoverKey, selKey) => {
                for (const r of regions) {
                    if (inside(r)) {
                        this.menuHover[hoverKey] = r.key;
                        if (this.input.mouseJustPressed) {
                            this.sel[selKey] = r.key;
                            resumeAudio();
                        }
                    }
                }
            };
            pick(this.menuRegions.worldRegions, 'world', 'world');
            pick(this.menuRegions.caveRegions,  'caves', 'caves');
            pick(this.menuRegions.magmaRegions, 'magma', 'magma');

            if (inside(this.menuRegions.startRegion)) {
                this.menuHover.start = true;
                if (this.input.mouseJustPressed) {
                    resumeAudio();
                    this._startDelve();
                }
            }
        }

        if (this.input.wasPressed('enter')) {
            resumeAudio();
            this._startDelve();
        }
    }

    _updateCountdown(dt, now) {
        if (this.input.wasPressed('escape')) {
            this._returnToMenu();
            return;
        }
        this._updateAmbience(dt, now);
        this.countdownTimer -= dt;
        if (this.countdownTimer <= 0) this.state = STATE.PLAYING;
    }

    _updateAmbience(dt, now) {
        if (!this.player.dead) {
            this.camera.follow(this.player.theta, this.player.r, dt);
        }
        const shake = getScreenShake();
        this.camera.setShake(shake.x, shake.y);
        updateScreenShake(dt);
    }

    _updatePlaying(dt, now) {
        const p = this.player;

        // ── Input ───────────────────────────────────────────────────
        let moveDir = 0;
        if (this.input.isDown('a') || this.input.isDown('arrowleft'))  moveDir -= 1;
        if (this.input.isDown('d') || this.input.isDown('arrowright')) moveDir += 1;
        const jump = this.input.isDown('w') || this.input.isDown('arrowup') || this.input.isDown(' ');
        p.applyInput(moveDir, jump);

        const aimWorld = this.camera.screenToWorld(this.input.mouseX, this.input.mouseY);
        p.aimAt(aimWorld.x, aimWorld.y);

        // ── Fire ────────────────────────────────────────────────────
        if (p.weapon.chargeable) {
            if (this.input.mouseJustPressed && p.canFire(now)) {
                p.startCharge(now);
            }
            if (p.charging && !this.input.mouseDown) {
                const charge = p.releaseCharge(now);
                const muzzle = p.getMuzzle();
                this.weapons.fire(p.weapon, muzzle.x, muzzle.y, p.aimAngle, p.index, charge);
                p.consumeAmmo();
                p.lastFireTime = now;
            }
        } else if (p.weapon.melee) {
            if (this.input.mouseDown && p.canFire(now)) {
                const muzzle = p.getMuzzle();
                const destroyed = this.weapons.fire(p.weapon, muzzle.x, muzzle.y,
                    p.aimAngle, p.index);
                p.consumeAmmo();
                p.lastFireTime = now;

                // Digging into the core shell provokes the magma
                const muzzleR = Math.sqrt(muzzle.x * muzzle.x + muzzle.y * muzzle.y);
                if (destroyed > 0 && muzzleR < this.terrain.coreR + MAGMA.BREACH_SHELL) {
                    this.magma.onCrustDamage(muzzle.x, muzzle.y);
                }

                // Push forward through freshly dug tunnels (tangential digs
                // only) — same invariants as Boomer World: leading-half
                // guard, 1px march, push ≤ meleeRange × 0.25
                if (destroyed > 0) {
                    const f = p.frame();
                    const ax = Math.cos(p.aimAngle);
                    const ay = Math.sin(p.aimAngle);
                    const localAim = Math.atan2(-(ax * f.ux + ay * f.uy), ax * f.tx + ay * f.ty);
                    const absLocal = Math.abs(localAim);
                    const nearHorizontal = absLocal < Math.PI / 6 || absLocal > Math.PI - Math.PI / 6;
                    if (nearHorizontal) {
                        const maxPush = p.weapon.meleeRange * 0.25;
                        let pushDist = 0;
                        const step = 1;
                        while (pushDist + step <= maxPush) {
                            const nx = p.x + ax * (pushDist + step);
                            const ny = p.y + ay * (pushDist + step);
                            const fx = nx + ax * (p.halfW / 2);
                            const fy = ny + ay * (p.halfW / 2);
                            if (this.terrain.boxCollides(fx, fy, p.halfW / 2, p.halfH - 3)) break;
                            pushDist += step;
                        }
                        if (pushDist > 0) {
                            p.x += ax * pushDist;
                            p.y += ay * pushDist;
                        }
                    }
                }
            }
        } else {
            if (this.input.mouseDown && p.canFire(now)) {
                const muzzle = p.getMuzzle();
                this.weapons.fire(p.weapon, muzzle.x, muzzle.y, p.aimAngle, p.index);
                p.consumeAmmo();
                p.lastFireTime = now;
            }
        }

        // Weapon switching: E = dig, 1 = blast charge, 2 = grenade
        const switchWeapon = (idx) => {
            if (idx !== p.weaponIndex) p.charging = false;
            p.setWeapon(idx);
        };
        if (this.input.wasPressed('e')) switchWeapon(0);
        if (this.input.wasPressed('1')) switchWeapon(1);
        if (this.input.wasPressed('2')) switchWeapon(2);
        if (this.input.wasPressed('q')) { p.charging = false; p.nextWeapon(); }

        // Grapple hook: F throws towards the cursor / releases
        if (this.input.wasPressed('f') && !p.dead) {
            if (p.grapple.state !== 'idle') {
                p.grapple.release();
            } else {
                const m = p.getMuzzle();
                p.grapple.fire(m.x, m.y, p.aimAngle);
            }
        }

        // ── Physics ─────────────────────────────────────────────────
        p.updatePhysics(dt, this.terrain);
        p.grapple.update(dt, this.terrain, p, p._prevJumpHeld);

        if (p.clinging && Math.random() < 0.35) {
            const f = p.frame();
            this.particles.emitTrail(
                p.x + f.tx * p.clingDir * p.halfW + f.ux * (Math.random() - 0.5) * 16,
                p.y + f.ty * p.clingDir * p.halfW + f.uy * (Math.random() - 0.5) * 16,
                [150, 140, 120]);
        }
        this.terrain.decayDigDamage(dt);

        // ── The delver's head-lamp ──────────────────────────────────
        this.lights.update(dt);
        this.lights.addFrame(p.x, p.y, LAMP.RADIUS, LAMP.INTENSITY, LAMP.COLOUR);

        // ── Weapons, magma ──────────────────────────────────────────
        this.weapons.update(dt, this.players);
        this.magma.update(dt);

        // Process explosions → self-damage + knockback + core breaches
        for (const exp of this.weapons.pendingExplosions) {
            const blastR = exp.blastRadius;
            if (!p.dead) {
                const d = dist(exp.x, exp.y, p.x, p.y);
                const isDirectHit = exp.directHitPlayerIdx === p.index;
                if (isDirectHit || d < blastR) {
                    const falloff = isDirectHit ? 1 : 1 - (d / blastR);
                    const dmg = exp.damage * falloff;
                    p.takeDamage(dmg);
                    p.applyKnockback(exp.x, exp.y, exp.knockback, blastR);
                    spawnDamageNumber(p.x, p.y, dmg);
                    playHit();
                    this.particles.emitHit(p.x, p.y);
                }
            }
            // Blasting the core shell provokes the magma
            const expR = Math.sqrt(exp.x * exp.x + exp.y * exp.y);
            if (expR < this.terrain.coreR + MAGMA.BREACH_SHELL + blastR * 0.5) {
                this.magma.onCrustDamage(exp.x, exp.y);
            }
            triggerScreenShake(blastR * 0.15, 200);
        }
        this.weapons.pendingExplosions.length = 0;

        // ── Crystals & caches ───────────────────────────────────────
        for (const c of this.crystals) {
            if (c.collected) continue;
            if (dist(p.x, p.y, c.x, c.y) < 26) {
                c.collected = true;
                playPickup();
                this.lights.addFlash(c.x, c.y, 200, 1.0, [120, 220, 255], 600);
                // The crystal's static glow goes with it
                const idx = this.lights.staticLights.findIndex(
                    l => Math.abs(l.x - c.x) < 1 && Math.abs(l.y - c.y) < 1);
                if (idx >= 0) this.lights.staticLights.splice(idx, 1);
            }
        }
        for (const c of this.medCaches) {
            if (c.taken || p.dead) continue;
            if (dist(p.x, p.y, c.x, c.y) < CACHE.PICKUP_RADIUS) {
                c.taken = true;
                const healed = Math.min(CACHE.MEDKIT_HEAL, MAX_HEALTH - p.health);
                p.health += healed;
                if (healed > 0) spawnHealNumber(c.x, c.y, healed);
                playPickup();
            }
        }
        for (const c of this.ammoCaches) {
            if (c.taken || p.dead) continue;
            if (dist(p.x, p.y, c.x, c.y) < CACHE.PICKUP_RADIUS) {
                c.taken = true;
                const w = this.player.ammo;
                w['grenade'] = Math.min((w['grenade'] ?? 0) + 3, 9);
                playPickup();
            }
        }

        // ── Extraction / death ──────────────────────────────────────
        this.elapsed += dt;

        const allCollected = this.crystals.every(c => c.collected);
        if (allCollected && !p.dead &&
            dist(p.x, p.y, this.beacon.x, this.beacon.y) < EXTRACT_RADIUS) {
            this.finalTime = this.elapsed;
            this._recordBestTime();
            this.state = STATE.EXTRACTED;
            playVictory();
        }

        if (p.dead && this.state === STATE.PLAYING) {
            this.state = STATE.DEAD;
            playExplosion(1);
            triggerScreenShake(10, 400);
        }

        // ── Particles / camera ──────────────────────────────────────
        this.particles.update(dt);
        this._updateAmbience(dt, now);

        // ── Restart / exit ──────────────────────────────────────────
        if (this.input.wasPressed('r')) this._startDelve();
        if (this.input.wasPressed('escape')) this._returnToMenu();
    }

    _updateEnd(dt, now) {
        this.particles.update(dt);
        this.lights.update(dt);
        this.magma.update(dt);         // the world doesn't care that you're done
        this._updateAmbience(dt, now);

        if (this.input.wasPressed('r') || this.input.wasPressed('enter')) {
            this._startDelve();
        }
        if (this.input.mouseJustPressed || this.input.wasPressed('escape')) {
            this._returnToMenu();
        }
    }

    _returnToMenu() {
        this.weapons.clear();
        this.particles.clear();
        this.magma.clear();
        this.lights.clearDynamic();
        clearDamageNumbers();
        this.state = STATE.MENU;
    }

    // ── Delve flow ──────────────────────────────────────────────────

    _bestKey() {
        return `boomercave-best-${this.sel.world}-${this.sel.caves}-${this.sel.magma}`;
    }

    _recordBestTime() {
        let best = null;
        try { best = Number(localStorage.getItem(this._bestKey())) || null; } catch (e) { /* private mode */ }
        this.isNewBest = !best || this.finalTime < best;
        this.bestTime = this.isNewBest ? this.finalTime : best;
        if (this.isNewBest) {
            try { localStorage.setItem(this._bestKey(), String(Math.round(this.finalTime))); } catch (e) { /* ignore */ }
        }
    }

    _startDelve() {
        // Build the world for the selected size
        this.worldKey = this.sel.world;
        const ws = WORLD_SIZES[this.worldKey];
        this.terrain = new Terrain(ws.R, Math.round(ws.R * CORE_FRAC));
        this.camera  = new Camera(this.terrain.ringR, this.terrain.coreR);
        this.weapons.terrain = this.terrain;
        this.lights.terrain  = this.terrain;
        this.magma.terrain   = this.terrain;
        this.renderer.attachTerrain(this.terrain);

        this.lights.sunAngle = SUN.DEFAULT_ANGLE;

        const style = CAVE_STYLES[this.sel.caves];
        const gen = generateWorld(this.terrain, this.lights, style);
        this.crystals   = gen.crystals;
        this.medCaches  = gen.medCaches;
        this.ammoCaches = gen.ammoCaches;

        // Beacon + spawn at the first surface entrance
        const beaconTheta = gen.entrances.length ? gen.entrances[0] : randRange(-Math.PI, Math.PI);
        const s = findSpawn(this.terrain, beaconTheta, this.player.halfH);
        this.beacon = { x: s.x, y: s.y, theta: s.theta };
        this.player.reset(s.x, s.y);

        this.magma.clear();
        this.magma.setActivity(this.sel.magma);

        this.weapons.clear();
        this.particles.clear();
        clearDamageNumbers();

        this.camera.snapTo(this.player.theta, this.player.r);

        this.elapsed = 0;
        this.isNewBest = false;
        try { this.bestTime = Number(localStorage.getItem(this._bestKey())) || null; } catch (e) { this.bestTime = null; }

        this.state = STATE.COUNTDOWN;
        this.countdownTimer = COUNTDOWN_MS;
    }

    // ── Drawing ─────────────────────────────────────────────────────

    _draw(now) {
        const ctx = this.ctx;

        if (this.state === STATE.MENU) {
            this.menuRegions = drawMainMenu(ctx, this.sel, this.menuHover, this.showChangelog);
            return;
        }

        // Terrain + sky + core + lighting (WebGL)
        this.renderer.render(this.camera, this.lights, WORLD_LOOK, now);

        ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

        // Extraction beacon
        this._drawBeacon(ctx, now);

        // Crystals & caches
        this._drawCrystals(ctx, now);
        this._drawCaches(ctx, now);

        // Grapple rope (behind its owner)
        if (!this.player.dead) this.player.grapple.draw(ctx, this.camera, this.player);

        // The delver
        if (!this.player.dead) {
            const mul = this.lights.getLightMul(this.player.x, this.player.y, now);
            this.player.draw(ctx, this.camera, now, mul);
        }

        // Projectiles & particles
        this.weapons.draw(ctx, this.camera);
        this.particles.draw(ctx, this.camera);

        if (!this.player.dead) drawChargeIndicator(ctx, this.player, this.camera, now);

        // HUD
        const depth = Math.max(0,
            this.terrain.surfaceRAt(this.player.theta) - this.player.r);
        drawHUD(ctx, this.player, this.elapsed, this.crystals, depth,
            this.camera, this.terrain, this.beacon, this.magma, 16);

        drawMagmaWarning(ctx, this.magma, this.player, now);

        // State overlays
        if (this.state === STATE.COUNTDOWN) {
            drawCountdown(ctx, 'DELVE!');
        } else if (this.state === STATE.DEAD) {
            drawDead(ctx, this.elapsed, this.crystals);
        } else if (this.state === STATE.EXTRACTED) {
            drawExtracted(ctx, this.finalTime, this.bestTime, this.isNewBest);
        }
    }

    /** The extraction beacon: a mast with a blinking light. */
    _drawBeacon(ctx, now) {
        const b = this.beacon;
        if (!this.camera.onScreen(b.x, b.y, 80)) return;
        const s = this.camera.worldToScreen(b.x, b.y);
        const rot = this.camera.screenRot(b.theta);

        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(rot);

        // Mast
        ctx.strokeStyle = '#9aa;';
        ctx.strokeStyle = '#99aabb';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(0, 14);
        ctx.lineTo(0, -34);
        ctx.stroke();
        // Crossbar
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-8, -22);
        ctx.lineTo(8, -22);
        ctx.stroke();

        // Blinking lamp
        const blink = (Math.sin(now * 0.004) + 1) / 2;
        ctx.fillStyle = `rgba(255,140,60,${0.35 + 0.65 * blink})`;
        ctx.beginPath();
        ctx.arc(0, -36, 4 + blink * 2, 0, Math.PI * 2);
        ctx.fill();

        // "EXTRACT" tag when all crystals are held
        if (this.crystals.every(c => c.collected)) {
            ctx.fillStyle = `rgba(120,255,160,${0.5 + 0.5 * blink})`;
            ctx.font = 'bold 10px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('EXTRACT', 0, -46);
        }

        ctx.restore();
    }

    _drawCrystals(ctx, now) {
        for (const c of this.crystals) {
            if (c.collected) continue;
            if (!this.camera.onScreen(c.x, c.y, 60)) continue;
            const s = this.camera.worldToScreen(c.x, c.y);
            const pulse = 0.75 + 0.25 * Math.sin(now * 0.003 + c.x);
            const spin = now * 0.001;

            ctx.save();
            ctx.translate(s.x, s.y);

            // Halo
            const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 22);
            grad.addColorStop(0, `rgba(140,230,255,${0.5 * pulse})`);
            grad.addColorStop(1, 'rgba(140,230,255,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(0, 0, 22, 0, Math.PI * 2);
            ctx.fill();

            // Gem: rotating diamond
            ctx.rotate(spin);
            ctx.fillStyle = `rgba(150,235,255,${0.85 + 0.15 * pulse})`;
            ctx.beginPath();
            ctx.moveTo(0, -9);
            ctx.lineTo(6, 0);
            ctx.lineTo(0, 9);
            ctx.lineTo(-6, 0);
            ctx.closePath();
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.8)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.restore();
        }
    }

    _drawCaches(ctx, now) {
        for (const c of [...this.medCaches, ...this.ammoCaches]) {
            if (c.taken) continue;
            if (!this.camera.onScreen(c.x, c.y, 50)) continue;
            const s = this.camera.worldToScreen(c.x, c.y);
            const rot = this.camera.screenRot(Math.atan2(c.y, c.x));
            const mul = this.lights.getLightMul(c.x, c.y, now);
            const dim = clamp((mul[0] + mul[1] + mul[2]) / 3 + 0.25, 0.25, 1);

            ctx.save();
            ctx.translate(s.x, s.y);
            ctx.rotate(rot);
            ctx.globalAlpha = dim;
            if (c.kind === 'medkit') {
                ctx.fillStyle = '#e8e8e2';
                ctx.fillRect(-8, -6, 16, 12);
                ctx.fillStyle = '#d03030';
                ctx.fillRect(-1.5, -4, 3, 8);
                ctx.fillRect(-5, -1.5, 10, 3);
            } else {
                ctx.fillStyle = '#8B6914';
                ctx.fillRect(-8, -6, 16, 12);
                ctx.fillStyle = '#fff';
                ctx.font = 'bold 8px monospace';
                ctx.textAlign = 'center';
                ctx.fillText('G', 0, 3);
            }
            ctx.restore();
        }
    }
}
