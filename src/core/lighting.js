import { RARITY_META } from './config.js';

/**
 * Dynamic 2D Lighting & Atmospheric Dusk Renderer
 * Renders an offscreen shadow/lightmask canvas with:
 * - Atmospheric post-apocalyptic dusk darkness
 * - Player directional tactical flashlight cone + personal aura
 * - Flickering campfires, cyan terminals, extraction portals, muzzle flashes, boss auras & rare loot glow
 * - Soft additive colored bloom pass
 */
export class LightingSystem {
  constructor() {
    this.lightCanvas = document.createElement('canvas');
    this.lightCtx = this.lightCanvas.getContext('2d');
    this.scale = 0.5;
  }

  _ensureSize(viewW, viewH) {
    const w = Math.max(1, Math.floor(viewW * this.scale));
    const h = Math.max(1, Math.floor(viewH * this.scale));
    if (this.lightCanvas.width !== w || this.lightCanvas.height !== h) {
      this.lightCanvas.width = w;
      this.lightCanvas.height = h;
    }
  }

  _punchRadial(lctx, sx, sy, radius, intensity = 1) {
    const x = sx * this.scale;
    const y = sy * this.scale;
    const r = radius * this.scale;
    const grad = lctx.createRadialGradient(x, y, r * 0.08, x, y, r);
    grad.addColorStop(0, `rgba(255,255,255,${intensity})`);
    grad.addColorStop(0.55, `rgba(255,255,255,${intensity * 0.55})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    lctx.fillStyle = grad;
    lctx.beginPath();
    lctx.arc(x, y, r, 0, Math.PI * 2);
    lctx.fill();
  }

  render(ctx, run, camX, camY, viewW, viewH) {
    this._ensureSize(viewW, viewH);
    const lctx = this.lightCtx;
    const lw = this.lightCanvas.width;
    const lh = this.lightCanvas.height;
    const time = run.elapsed;
    const player = run.player;
    const s = this.scale;

    // 1. Fill ambient post-apocalyptic dusk darkness
    lctx.globalCompositeOperation = 'source-over';
    lctx.clearRect(0, 0, lw, lh);
    lctx.fillStyle = 'rgba(13, 11, 18, 0.50)';
    lctx.fillRect(0, 0, lw, lh);

    // 2. Carve illumination holes using destination-out
    lctx.globalCompositeOperation = 'destination-out';

    const px = player.x - camX;
    const py = player.y - camY;

    // Player personal lantern halo
    this._punchRadial(lctx, px, py, 165, 0.92);

    // Player directional tactical flashlight cone (ray-casted against building walls!)
    lctx.save();
    const coneLen = 360 * s;
    const coneGrad = lctx.createRadialGradient(px * s, py * s, 8 * s, px * s, py * s, coneLen);
    coneGrad.addColorStop(0, 'rgba(255,255,255,0.98)');
    coneGrad.addColorStop(0.68, 'rgba(255,255,255,0.65)');
    coneGrad.addColorStop(1, 'rgba(255,255,255,0)');
    lctx.fillStyle = coneGrad;
    lctx.beginPath();
    if (run.flashlightPoly && run.flashlightPoly.length >= 3) {
      lctx.moveTo((run.flashlightPoly[0].x - camX) * s, (run.flashlightPoly[0].y - camY) * s);
      for (let i = 1; i < run.flashlightPoly.length; i++) {
        lctx.lineTo((run.flashlightPoly[i].x - camX) * s, (run.flashlightPoly[i].y - camY) * s);
      }
      lctx.closePath();
    } else {
      lctx.translate(px * s, py * s);
      lctx.rotate(player.aimAngle);
      lctx.moveTo(0, 0);
      lctx.arc(0, 0, coneLen, -0.44, 0.44);
      lctx.closePath();
    }
    lctx.fill();
    lctx.restore();

    // Collect colored additive glows to render after shadow composite
    const blooms = [];

    // Muzzle flash dynamic light
    if (player.muzzleFlashTimer > 0) {
      const mx = px + Math.cos(player.aimAngle) * 26;
      const my = py + Math.sin(player.aimAngle) * 26;
      this._punchRadial(lctx, mx, my, 150, 0.95);
      blooms.push({ x: mx, y: my, r: 95, color: 'rgba(254, 240, 138, 0.28)' });
    }

    // Campfire / Barrel fire point lights
    for (const prop of run.world.props) {
      if (prop.kind !== 'campfire') continue;
      const fx = prop.x + 10 - camX;
      const fy = prop.y + 10 - camY;
      if (fx < -220 || fx > viewW + 220 || fy < -220 || fy > viewH + 220) continue;
      const flicker = Math.sin(time * 13 + prop.x) * 10 + Math.cos(time * 21 + prop.y) * 6;
      this._punchRadial(lctx, fx, fy, 190 + flicker, 0.95);
      blooms.push({ x: fx, y: fy, r: 120 + flicker * 0.6, color: 'rgba(251, 146, 60, 0.24)' });
    }

    // Lore Terminals & Unopened Containers subtle light
    for (const it of run.world.interactables) {
      if (it.opened) continue;
      const ix = it.x + it.w / 2 - camX;
      const iy = it.y + it.h / 2 - camY;
      if (ix < -120 || ix > viewW + 120 || iy < -120 || iy > viewH + 120) continue;
      if (it.kind === 'lore_terminal') {
        this._punchRadial(lctx, ix, iy, 105, 0.85);
        blooms.push({ x: ix, y: iy, r: 72, color: 'rgba(34, 211, 238, 0.22)' });
      } else if (it.kind === 'merchant') {
        this._punchRadial(lctx, ix, iy, 170, 0.95);
        blooms.push({ x: ix, y: iy, r: 110, color: 'rgba(74, 222, 128, 0.24)' });
      }
    }

    // Building Doorways & Compound Gates entry lanterns (makes entrances unmistakable!)
    if (run.world.doors) {
      for (const d of run.world.doors) {
        const dx = d.x + d.w / 2 - camX;
        const dy = d.y + d.h / 2 - camY;
        if (dx < -110 || dx > viewW + 110 || dy < -110 || dy > viewH + 110) continue;
        this._punchRadial(lctx, dx, dy, 88, 0.7);
        blooms.push({
          x: dx,
          y: dy,
          r: 52,
          color: d.kind === 'compound_gate' ? 'rgba(250, 204, 21, 0.14)' : 'rgba(45, 212, 191, 0.16)',
        });
      }
    }

    // Toxic puddles eerie glow
    for (const d of run.world.decals) {
      if (d.kind !== 'toxic_puddle') continue;
      const dx = d.x - camX;
      const dy = d.y - camY;
      if (dx < -90 || dx > viewW + 90 || dy < -90 || dy > viewH + 90) continue;
      this._punchRadial(lctx, dx, dy, 80, 0.55);
      blooms.push({ x: dx, y: dy, r: 58, color: 'rgba(132, 204, 22, 0.14)' });
    }

    // Extraction Portals strong volumetric light
    for (const portal of run.portals) {
      const ex = portal.x - camX;
      const ey = portal.y - camY;
      if (ex < -240 || ex > viewW + 240 || ey < -240 || ey > viewH + 240) continue;
      const pulse = Math.sin(time * 6) * 18;
      this._punchRadial(lctx, ex, ey, 220 + pulse, 1.0);
      blooms.push({
        x: ex,
        y: ey,
        r: 145 + pulse,
        color: portal.fromMapBoss ? 'rgba(244, 63, 94, 0.26)' : 'rgba(45, 212, 191, 0.26)',
      });
    }

    // Boss, Miniboss & Emissive Monster dynamic glows
    for (const m of run.monsters) {
      if (m.dead || m.burrowed) continue;
      const mx = m.x - camX;
      const my = m.y - camY - (m.z || 0);
      if (mx < -180 || mx > viewW + 180 || my < -180 || my > viewH + 180) continue;
      if (m.tier === 'miniboss' || m.tier === 'mapBoss') {
        const rad = m.tier === 'mapBoss' ? 190 : 125;
        this._punchRadial(lctx, mx, my, rad, 0.82);
        blooms.push({
          x: mx,
          y: my,
          r: rad * 0.72,
          color: m.tier === 'mapBoss' ? 'rgba(244, 63, 94, 0.22)' : 'rgba(245, 158, 11, 0.17)',
        });
      } else if (
        m.id === 'volt_wisp' ||
        m.id === 'mirror_phantom' ||
        m.id === 'cinder_ghoul' ||
        m.id === 'spore_bloater' ||
        m.id === 'rift_reaper' ||
        m.shielded
      ) {
        const col =
          m.id === 'volt_wisp' || m.shielded
            ? 'rgba(56, 189, 248, 0.16)'
            : m.id === 'mirror_phantom' || m.id === 'rift_reaper'
            ? 'rgba(217, 70, 239, 0.17)'
            : m.id === 'spore_bloater'
            ? 'rgba(163, 230, 53, 0.16)'
            : 'rgba(251, 146, 60, 0.16)';
        this._punchRadial(lctx, mx, my, 82, 0.65);
        blooms.push({ x: mx, y: my, r: 58, color: col });
      }
    }

    // Soft full-room interior illumination ONLY when the player is actually INSIDE the building!
    for (const b of run.world.buildings) {
      if (!b.playerInside || b.roofAlpha >= 0.85) continue;
      const bcx = b.x + b.w / 2 - camX;
      const bcy = b.y + b.h / 2 - camY;
      const rad = Math.max(b.w, b.h) * 0.68;
      if (bcx < -rad || bcx > viewW + rad || bcy < -rad || bcy > viewH + rad) continue;
      this._punchRadial(lctx, bcx, bcy, rad, (1 - b.roofAlpha) * 0.72);
    }

    // Active boss meteor hazard ground glows
    if (run.hazards) {
      for (const h of run.hazards) {
        const hx = h.x - camX;
        const hy = h.y - camY;
        if (hx < -120 || hx > viewW + 120 || hy < -120 || hy > viewH + 120) continue;
        this._punchRadial(lctx, hx, hy, h.radius * 1.6, 0.85);
        blooms.push({ x: hx, y: hy, r: h.radius * 1.3, color: 'rgba(249, 115, 22, 0.25)' });
      }
    }

    // Glowing projectile dynamic micro-lights (makes firefights pop!)
    for (const p of run.projectiles) {
      const bx = p.x - camX;
      const by = p.y - camY - (p.z || 0);
      if (bx < -40 || bx > viewW + 40 || by < -40 || by > viewH + 40) continue;
      this._punchRadial(lctx, bx, by, 44, 0.55);
      blooms.push({
        x: bx,
        y: by,
        r: 26,
        color: p.owner === 'player' ? 'rgba(254, 240, 138, 0.18)' : 'rgba(251, 146, 60, 0.18)',
      });
    }

    // Rare loot glows
    for (const drop of run.lootDrops) {
      const meta = RARITY_META[drop.tier];
      if (!meta || !meta.beam) continue;
      const lx = drop.x - camX;
      const ly = drop.y - camY;
      if (lx < -100 || lx > viewW + 100 || ly < -100 || ly > viewH + 100) continue;
      this._punchRadial(lctx, lx, ly, 90, 0.75);
      blooms.push({ x: lx, y: ly, r: 58, color: meta.bg });
    }

    // 3. Composite shadow mask onto main canvas
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.lightCanvas, 0, 0, viewW, viewH);

    // 4. Additive warm/colored light bloom pass
    ctx.globalCompositeOperation = 'lighter';

    // Subtle ray-casted flashlight dust beam tint (clipped cleanly by building walls!)
    ctx.save();
    const beamGrad = ctx.createRadialGradient(px, py, 10, px, py, 355);
    beamGrad.addColorStop(0, 'rgba(255, 244, 214, 0.16)');
    beamGrad.addColorStop(0.6, 'rgba(255, 232, 180, 0.065)');
    beamGrad.addColorStop(1, 'rgba(255, 232, 180, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    if (run.flashlightPoly && run.flashlightPoly.length >= 3) {
      ctx.moveTo(run.flashlightPoly[0].x - camX, run.flashlightPoly[0].y - camY);
      for (let i = 1; i < run.flashlightPoly.length; i++) {
        ctx.lineTo(run.flashlightPoly[i].x - camX, run.flashlightPoly[i].y - camY);
      }
      ctx.closePath();
    } else {
      ctx.translate(px, py);
      ctx.rotate(player.aimAngle);
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 355, -0.42, 0.42);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();

    for (const b of blooms) {
      const g = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r);
      g.addColorStop(0, b.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
    ctx.imageSmoothingEnabled = false;
  }
}
