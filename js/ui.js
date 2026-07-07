/**
 * Boomer Cave - UI System
 * HUD (health, loadout, timer, crystals, depth, minimap), the main menu
 * (world size / cave style / magma activity / What's New), end-of-delve
 * overlays, damage numbers, screen shake.
 */

import {
    CANVAS_WIDTH, CANVAS_HEIGHT, MAX_HEALTH, WEAPON_LIST,
    WORLD_SIZES, CAVE_STYLES, MAGMA, CRYSTAL_COUNT,
} from './constants.js';
import { CHANGELOG } from './changelog.js';
import { clamp, lerp, normaliseAngle } from './utils.js';

// ── Damage / heal numbers (world-anchored) ──────────────────────────

let damageNumbers = [];

export function spawnDamageNumber(x, y, amount) {
    damageNumbers.push({
        x, y,
        text: `-${Math.round(amount)}`,
        rgb: [255, 80, 60],
        life: 800,
        maxLife: 800,
    });
}

export function spawnHealNumber(x, y, amount) {
    damageNumbers.push({
        x, y,
        text: `+${Math.round(amount)}`,
        rgb: [90, 230, 110],
        life: 900,
        maxLife: 900,
    });
}

function updateDamageNumbers(dt) {
    for (let i = damageNumbers.length - 1; i >= 0; i--) {
        damageNumbers[i].life -= dt;
        if (damageNumbers[i].life <= 0) damageNumbers.splice(i, 1);
    }
}

function drawDamageNumbers(ctx, cam) {
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'center';
    for (const d of damageNumbers) {
        const alpha = clamp(d.life / d.maxLife, 0, 1);
        const s = cam.worldToScreen(d.x, d.y);
        const rise = (1 - alpha) * 34;
        const [r, g, b] = d.rgb;
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
        ctx.fillText(d.text, s.x, s.y - 24 - rise);
    }
}

export function clearDamageNumbers() {
    damageNumbers = [];
}

// ── Screen Shake ────────────────────────────────────────────────────

let shakeIntensity = 0;
let shakeDuration  = 0;
let shakeTimer     = 0;

export function triggerScreenShake(intensity, duration) {
    shakeIntensity = intensity;
    shakeDuration  = duration;
    shakeTimer     = duration;
}

export function getScreenShake() {
    if (shakeTimer <= 0) return { x: 0, y: 0 };
    const frac = shakeTimer / shakeDuration;
    return {
        x: (Math.random() - 0.5) * shakeIntensity * frac * 2,
        y: (Math.random() - 0.5) * shakeIntensity * frac * 2,
    };
}

export function updateScreenShake(dt) {
    if (shakeTimer > 0) shakeTimer -= dt;
}

// ── HUD ─────────────────────────────────────────────────────────────

function formatTime(ms) {
    const totalSec = Math.floor(ms / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    const tenths = Math.floor((ms % 1000) / 100);
    return `${min}:${sec.toString().padStart(2, '0')}.${tenths}`;
}

/**
 * @param {import('./player.js').Player} player
 * @param {number} elapsed - ms this delve
 * @param {Array} crystals
 * @param {number} depth - px below the local surface
 */
export function drawHUD(ctx, player, elapsed, crystals, depth,
    cam, terrain, beacon, magma, dt) {
    updateDamageNumbers(dt);
    drawDamageNumbers(ctx, cam);

    // ── Health bar (fixed, top-left) ──
    const frac = clamp(player.health / MAX_HEALTH, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(14, 14, 184, 20);
    const r = Math.round(lerp(220, 60, frac));
    const g = Math.round(lerp(40, 200, frac));
    ctx.fillStyle = `rgb(${r},${g},40)`;
    ctx.fillRect(16, 16, 180 * frac, 16);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`HP ${Math.ceil(player.health)}`, 20, 29);

    // ── Timer (top centre) ──
    ctx.font = 'bold 20px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillText(formatTime(elapsed), CANVAS_WIDTH * 0.44, 30);

    // ── Crystals ──
    const got = crystals.filter(c => c.collected).length;
    ctx.font = 'bold 15px monospace';
    ctx.fillStyle = got === crystals.length ? '#8fe' : '#8cf';
    ctx.fillText(`◆ ${got}/${crystals.length}`, CANVAS_WIDTH * 0.44, 54);
    if (got === crystals.length) {
        ctx.font = '11px monospace';
        ctx.fillStyle = 'rgba(140,255,180,0.8)';
        ctx.fillText('return to the beacon!', CANVAS_WIDTH * 0.44, 70);
    }

    // ── Depth meter (left, under health) ──
    ctx.textAlign = 'left';
    ctx.font = '12px monospace';
    ctx.fillStyle = depth > 2 ? '#b9c' : '#7a8';
    ctx.fillText(depth > 2 ? `DEPTH ${Math.round(depth)}` : 'SURFACE', 16, 52);
    // Core proximity
    const coreDist = player.r - terrain.coreR;
    if (coreDist < 130) {
        const pulse = 0.5 + 0.5 * Math.abs(Math.sin(performance.now() * 0.006));
        ctx.fillStyle = `rgba(255,110,40,${pulse})`;
        ctx.font = 'bold 12px monospace';
        ctx.fillText(`CORE ${Math.max(0, Math.round(coreDist))}`, 16, 68);
    }

    _drawWeaponHUD(ctx, player);
    _drawMinimap(ctx, terrain, player, crystals, beacon, magma, cam);

    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.font = '11px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ESC: Menu  R: Restart', 14, CANVAS_HEIGHT - 60);
}

function _drawWeaponHUD(ctx, player) {
    const count = WEAPON_LIST.length;
    const slotW = 150;
    const startX = 14;
    const y = CANVAS_HEIGHT - 50;

    ctx.textAlign = 'left';
    const keyLabels = ['E', '1', '2'];

    for (let i = 0; i < count; i++) {
        const w = WEAPON_LIST[i];
        const isActive = i === player.weaponIndex;
        const bx = startX + i * (slotW + 4);
        const ammoCount = player.ammo[w.id];
        const hasAmmo = ammoCount === null || ammoCount > 0;

        ctx.fillStyle = !hasAmmo ? 'rgba(0,0,0,0.5)'
            : isActive ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.3)';
        ctx.fillRect(bx, y, slotW, 36);

        if (isActive) {
            ctx.strokeStyle = hasAmmo ? w.colour : '#600';
            ctx.lineWidth = 2;
            ctx.strokeRect(bx, y, slotW, 36);
        }

        ctx.fillStyle = !hasAmmo ? '#555' : (isActive ? '#fff' : '#999');
        ctx.font = 'bold 10px monospace';
        ctx.fillText(`[${keyLabels[i]}]`, bx + 3, y + 13);
        ctx.font = '10px monospace';
        ctx.fillText(w.name, bx + 26, y + 13);

        ctx.textAlign = 'right';
        ctx.font = 'bold 10px monospace';
        if (ammoCount === null) {
            ctx.fillStyle = '#666';
            ctx.fillText('∞', bx + slotW - 3, y + 13);
        } else {
            ctx.fillStyle = ammoCount > 1 ? '#ccc' : (ammoCount === 1 ? '#f44' : '#600');
            ctx.fillText(`${ammoCount}`, bx + slotW - 3, y + 13);
        }
        ctx.textAlign = 'left';

        if (w.chargeable && hasAmmo) {
            ctx.fillStyle = 'rgba(255,200,50,0.5)';
            ctx.font = '8px monospace';
            ctx.fillText('HOLD', bx + 26, y + 32);
        }

        if (isActive && hasAmmo) {
            const now = performance.now();
            const coolFrac = clamp((now - player.lastFireTime) / w.cooldown, 0, 1);
            ctx.fillStyle = coolFrac >= 1 ? '#4f4' : '#f44';
            ctx.fillRect(bx + 3, y + 28, (slotW - 6) * coolFrac, 4);
        }
    }

    // Grapple reminder slot
    const bx = startX + count * (slotW + 4);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(bx, y, 120, 36);
    ctx.fillStyle = player.grapple.state !== 'idle' ? '#dcb' : '#888';
    ctx.font = 'bold 10px monospace';
    ctx.fillText('[F]', bx + 3, y + 13);
    ctx.font = '10px monospace';
    ctx.fillText('Grapple', bx + 26, y + 13);
    ctx.font = '8px monospace';
    ctx.fillStyle = 'rgba(200,190,160,0.55)';
    ctx.fillText(player.grapple.state === 'anchored' ? 'W: REEL' : 'THROW', bx + 26, y + 32);
}

/** Charge bar shown above the charging player. */
export function drawChargeIndicator(ctx, player, cam, now) {
    if (!player.charging || !player.weapon.chargeable) return;
    const charge = player.getCharge(now);
    const f = player.frame();
    const head = cam.worldToScreen(
        player.x + f.ux * (player.halfH + 26),
        player.y + f.uy * (player.halfH + 26));

    const barW = 80, barH = 10;
    const barX = head.x - barW / 2;
    const barY = head.y;

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(barX - 1, barY - 1, barW + 2, barH + 2);
    const g = Math.round(lerp(220, 50, charge));
    ctx.fillStyle = `rgb(255,${g},30)`;
    ctx.fillRect(barX, barY, barW * charge, barH);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX, barY, barW, barH);
}

/** Pulsing banner while a seep is flowing nearby. */
export function drawMagmaWarning(ctx, magma, player, now) {
    if (!magma.active) return;
    // Only warn when a source is within earshot (arc distance)
    let near = false;
    for (const s of magma.sources) {
        const dTheta = Math.abs(normaliseAngle(
            Math.atan2(s.mouthY, s.mouthX) - player.theta));
        if (dTheta * player.r < 620) { near = true; break; }
    }
    if (!near) return;
    const pulse = 0.5 + 0.5 * Math.abs(Math.sin(now * 0.009));
    ctx.fillStyle = `rgba(255,110,30,${pulse})`;
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('⚠ MAGMA SEEP ⚠', CANVAS_WIDTH / 2, 100);
}

/**
 * Minimap: the whole disk — surface silhouette over the molten core,
 * with the delver, the beacon, uncollected crystals and active seeps.
 * Caves stay dark: finding the way is the game.
 */
function _drawMinimap(ctx, terrain, player, crystals, beacon, magma, cam) {
    const cx = CANVAS_WIDTH - 84;
    const cy = 92;
    const rad = 56;
    const k = rad / terrain.rMax;

    ctx.save();

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.arc(cx, cy, rad + 10, 0, Math.PI * 2);
    ctx.fill();

    // Crust silhouette
    const samples = 120;
    ctx.fillStyle = '#584e44';
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
        const th = (i / samples) * Math.PI * 2;
        const rr = terrain.surfaceRAt(th) * k;
        const px = cx + Math.cos(th) * rr;
        const py = cy + Math.sin(th) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // The molten core
    const coreGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, terrain.coreR * k);
    coreGrad.addColorStop(0, '#ffc25e');
    coreGrad.addColorStop(1, '#a3300a');
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, terrain.coreR * k, 0, Math.PI * 2);
    ctx.fill();

    // Active seeps
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() * 0.008);
    for (const s of magma.sources) {
        ctx.fillStyle = `rgba(255,90,30,${0.5 + 0.5 * pulse})`;
        ctx.beginPath();
        ctx.arc(cx + s.mouthX * k, cy + s.mouthY * k, 2.5, 0, Math.PI * 2);
        ctx.fill();
    }

    // Crystals
    for (const c of crystals) {
        if (c.collected) continue;
        ctx.fillStyle = '#8ce6ff';
        ctx.beginPath();
        ctx.arc(cx + c.x * k, cy + c.y * k, 2, 0, Math.PI * 2);
        ctx.fill();
    }

    // Beacon
    ctx.fillStyle = '#ffb45e';
    ctx.beginPath();
    ctx.arc(cx + beacon.x * k, cy + beacon.y * k, 2.4, 0, Math.PI * 2);
    ctx.fill();

    // The delver
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx + player.x * k, cy + player.y * k, 2.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
}

// ── Menus ───────────────────────────────────────────────────────────

/** What's New panel drawn over the menu; returns its close region. */
function drawChangelogPanel(ctx, hover) {
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const pw = 560;
    const ph = 150 + CHANGELOG.length * 58;
    const px = CANVAS_WIDTH / 2 - pw / 2;
    const py = Math.max(50, CANVAS_HEIGHT / 2 - ph / 2);

    ctx.fillStyle = '#181420';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#ff8c45';
    ctx.lineWidth = 2;
    ctx.strokeRect(px, py, pw, ph);

    ctx.fillStyle = '#ff8c45';
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    ctx.fillText("WHAT'S NEW", CANVAS_WIDTH / 2, py + 34);

    const tagColours = { new: '#6c4', toggle: '#4af', fix: '#fa5' };
    let ey = py + 66;
    for (const e of CHANGELOG) {
        ctx.textAlign = 'left';
        ctx.fillStyle = tagColours[e.tag] || '#888';
        ctx.font = 'bold 9px monospace';
        ctx.fillText(e.tag.toUpperCase(), px + 22, ey);
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 14px monospace';
        ctx.fillText(e.title, px + 74, ey);
        ctx.fillStyle = '#777';
        ctx.font = '10px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(e.date, px + pw - 22, ey);
        ctx.textAlign = 'left';
        ctx.fillStyle = '#aaa';
        ctx.font = '11px monospace';
        ctx.fillText(e.blurb, px + 74, ey + 17);
        ey += 58;
    }

    ctx.fillStyle = '#555';
    ctx.font = '10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('full log: FEATURES.md in the repo', CANVAS_WIDTH / 2, py + ph - 56);

    const cw = 120, chh = 32;
    const cxB = CANVAS_WIDTH / 2 - cw / 2;
    const cyB = py + ph - 46;
    ctx.fillStyle = hover.newsClose ? '#ffa76b' : '#ff8c45';
    ctx.fillRect(cxB, cyB, cw, chh);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('CLOSE', CANVAS_WIDTH / 2, cyB + 21);

    return { x: cxB, y: cyB, w: cw, h: chh };
}

/**
 * Draw the main menu; returns clickable regions.
 */
export function drawMainMenu(ctx, sel, hover, showNews = false) {
    ctx.fillStyle = '#0b0a14';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Decorative filled world with a glowing heart
    const t = performance.now();
    const rcx = CANVAS_WIDTH / 2;
    const rcy = CANVAS_HEIGHT / 2 + 60;
    ctx.fillStyle = 'rgba(255,255,255,0.045)';
    ctx.beginPath();
    ctx.arc(rcx, rcy, 290, 0, Math.PI * 2);
    ctx.fill();
    const coreGlow = ctx.createRadialGradient(rcx, rcy, 0, rcx, rcy, 120);
    const breathe = 0.10 + 0.04 * Math.sin(t * 0.001);
    coreGlow.addColorStop(0, `rgba(255,140,50,${breathe + 0.10})`);
    coreGlow.addColorStop(1, 'rgba(255,140,50,0)');
    ctx.fillStyle = coreGlow;
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Title
    ctx.fillStyle = '#ff8c45';
    ctx.font = 'bold 58px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('BOOMER CAVE', CANVAS_WIDTH / 2, 88);
    ctx.fillStyle = '#aaa';
    ctx.font = '14px monospace';
    ctx.fillText('delve for the crystals — and mind the core', CANVAS_WIDTH / 2, 116);

    // Selector rows
    const drawRow = (label, defs, selKey, hoverKey, y) => {
        ctx.fillStyle = '#ddd';
        ctx.font = 'bold 16px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(label, CANVAS_WIDTH / 2, y - 12);

        const keys = Object.keys(defs);
        const startX = CANVAS_WIDTH / 2 - (keys.length * 170) / 2;
        const regions = [];
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            const d = defs[key];
            const bx = startX + i * 170;
            const isSelected = key === sel[selKey];
            const isHovered  = hover[hoverKey] === key;

            ctx.fillStyle = isSelected ? 'rgba(255,140,69,0.3)'
                : isHovered ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.05)';
            ctx.fillRect(bx, y, 155, 46);
            if (isSelected) {
                ctx.strokeStyle = '#ff8c45';
                ctx.lineWidth = 2;
                ctx.strokeRect(bx, y, 155, 46);
            }
            ctx.fillStyle = isSelected ? '#fff' : '#aaa';
            ctx.font = 'bold 13px monospace';
            ctx.fillText(d.label, bx + 77, y + 20);
            ctx.fillStyle = '#777';
            ctx.font = '9px monospace';
            ctx.fillText(d.blurb, bx + 77, y + 36);

            regions.push({ x: bx, y, w: 155, h: 46, key });
        }
        return regions;
    };

    const worldRegions = drawRow('World Size',     WORLD_SIZES,    'world', 'world', 168);
    const caveRegions  = drawRow('Cave Style',     CAVE_STYLES,    'caves', 'caves', 268);
    const magmaRegions = drawRow('Magma Activity', MAGMA.ACTIVITY, 'magma', 'magma', 368);

    // Start button
    const startX = CANVAS_WIDTH / 2 - 100;
    const startY = 452;
    ctx.fillStyle = hover.start ? '#ffa76b' : '#ff8c45';
    ctx.fillRect(startX, startY, 200, 48);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px monospace';
    ctx.fillText('DELVE', CANVAS_WIDTH / 2, startY + 31);

    // The brief
    ctx.fillStyle = '#8a8a99';
    ctx.font = '12px monospace';
    ctx.fillText(`Recover the ${CRYSTAL_COUNT} power crystals from the deep caves, then return to the beacon.`,
        CANVAS_WIDTH / 2, 540);
    ctx.fillText('Blasting or digging near the core BREACHES it. Cooled magma sets into diggable obsidian.',
        CANVAS_WIDTH / 2, 558);

    // Controls
    ctx.fillStyle = '#666';
    ctx.font = '12px monospace';
    ctx.fillText('A/D: Move  |  W/Space: Jump (tap at walls to clamber)  |  Mouse: Aim  |  Click: Fire', CANVAS_WIDTH / 2, 612);
    ctx.fillText('E: Dig  |  F: Grapple hook (W reels in)  |  1: Blast Charge  |  2: Grenade  |  Q: Next  |  R: Restart', CANVAS_WIDTH / 2, 632);
    ctx.fillText('Your lamp is the only light down there...', CANVAS_WIDTH / 2, 662);

    // What's New button (top-right)
    const newsW = 130, newsH = 30;
    const newsX = CANVAS_WIDTH - newsW - 24;
    const newsY = 24;
    ctx.fillStyle = hover.news ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
    ctx.fillRect(newsX, newsY, newsW, newsH);
    ctx.strokeStyle = 'rgba(255,140,69,0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(newsX, newsY, newsW, newsH);
    ctx.fillStyle = hover.news ? '#fff' : '#bbb';
    ctx.font = 'bold 12px monospace';
    ctx.fillText("WHAT'S NEW", newsX + newsW / 2, newsY + 20);

    let newsCloseRegion = null;
    if (showNews) {
        newsCloseRegion = drawChangelogPanel(ctx, hover);
    }

    return {
        worldRegions,
        caveRegions,
        magmaRegions,
        startRegion: { x: startX, y: startY, w: 200, h: 48 },
        newsRegion: { x: newsX, y: newsY, w: newsW, h: newsH },
        newsCloseRegion,
    };
}

// ── Overlays ────────────────────────────────────────────────────────

export function drawCountdown(ctx, text) {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 72px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(text, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2);
}

export function drawDead(ctx, elapsed, crystals) {
    ctx.fillStyle = 'rgba(20,0,0,0.65)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    const got = crystals.filter(c => c.collected).length;
    ctx.fillStyle = '#ff6045';
    ctx.font = 'bold 52px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('LOST TO THE DEEP', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 40);

    ctx.fillStyle = '#ccc';
    ctx.font = '18px monospace';
    ctx.fillText(`${got}/${crystals.length} crystals · ${formatTime(elapsed)}`,
        CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 8);
    ctx.fillStyle = '#999';
    ctx.font = '15px monospace';
    ctx.fillText('R: delve again  |  ESC: menu', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 52);
}

export function drawExtracted(ctx, timeMs, bestMs, isNewBest) {
    ctx.fillStyle = 'rgba(0,10,10,0.65)';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    ctx.fillStyle = '#7dffb0';
    ctx.font = 'bold 52px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('EXTRACTED!', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 60);

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 30px monospace';
    ctx.fillText(formatTime(timeMs), CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 - 8);

    if (isNewBest) {
        ctx.fillStyle = '#ffd75e';
        ctx.font = 'bold 18px monospace';
        ctx.fillText('★ NEW BEST ★', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 26);
    } else if (bestMs) {
        ctx.fillStyle = '#aaa';
        ctx.font = '15px monospace';
        ctx.fillText(`best: ${formatTime(bestMs)}`, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 26);
    }

    ctx.fillStyle = '#999';
    ctx.font = '15px monospace';
    ctx.fillText('R: delve again  |  ESC: menu', CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 66);
}
