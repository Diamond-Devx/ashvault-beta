import { RARITY_META } from './config.js';
import { getTerrainTile, getPlayerSprite, getMonsterSprite, getPropSprite } from './pixelArt.js';

/**
 * 2.5D Pixel-Art Wasteland Renderer with:
 * - True Y-sorted depth rendering & soft height-responsive elliptical shadows
 * - Deeply extruded 2.5D buildings, weathered concrete facades & thick roofs
 * - Expressive animated Player (scarf physics, dodge roll, afterimages, emotes)
 * - Expressive animated Monsters (25 species, squash/stretch, z-height, dizzy stars, sleep Zzz, laser sights, burrows)
 */

function drawSoftShadow(ctx, cx, cy, rx, ry, z = 0) {
  const heightScale = Math.max(0.42, 1 - z / 150);
  const alpha = Math.max(0.16, 0.46 * heightScale);
  ctx.save();
  // Contact core shadow
  ctx.fillStyle = `rgba(0, 0, 0, ${alpha.toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * heightScale, ry * heightScale, 0, 0, Math.PI * 2);
  ctx.fill();
  // Directional cast shadow (sun top-left -> bottom-right)
  ctx.fillStyle = `rgba(0, 0, 0, ${(alpha * 0.45).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(cx + 5 + z * 0.14, cy + 3 + z * 0.08, rx * 0.95 * heightScale, ry * 0.85 * heightScale, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawWastelandGround(ctx, world, camX, camY, viewW, viewH, worldW, worldH, time) {
  const tile = world.tileSize || 32;
  ctx.imageSmoothingEnabled = false;

  ctx.fillStyle = '#14110e';
  ctx.fillRect(0, 0, viewW, viewH);

  const startCol = Math.max(0, Math.floor(camX / tile));
  const startRow = Math.max(0, Math.floor(camY / tile));
  const endCol = Math.min(world.cols - 1, Math.ceil((camX + viewW) / tile));
  const endRow = Math.min(world.rows - 1, Math.ceil((camY + viewH) / tile));

  const hRoadSet = new Set(world.roads.hRows);
  const vRoadSet = new Set(world.roads.vCols);
  const ring = world.roads.ring;

  for (let r = startRow; r <= endRow; r++) {
    const wy = r * tile;
    const sy = Math.floor(wy - camY);
    const isMainH = hRoadSet.has(r);
    for (let c = startCol; c <= endCol; c++) {
      const wx = c * tile;
      const sx = Math.floor(wx - camX);
      const isMainV = vRoadSet.has(c);

      let isRingH = false;
      let isRingV = false;
      if (ring) {
        isRingH =
          ((r >= ring.top && r < ring.top + ring.width) || (r >= ring.bot && r < ring.bot + ring.width)) &&
          c >= ring.left &&
          c <= ring.right + ring.width - 1;
        isRingV =
          ((c >= ring.left && c < ring.left + ring.width) || (c >= ring.right && c < ring.right + ring.width)) &&
          r >= ring.top &&
          r <= ring.bot + ring.width - 1;
      }

      const isHRoad = isMainH || isRingH;
      const isVRoad = isMainV || isRingV;
      const hash = ((c * 73856093) ^ (r * 19349663)) >>> 0;

      let kind = 'dirt';
      if (isHRoad && isVRoad) kind = 'road_cross';
      else if (isHRoad) kind = 'road_h';
      else if (isVRoad) kind = 'road_v';

      const img = getTerrainTile(kind, hash % 6);
      ctx.drawImage(img, sx, sy);

      // Subtle living wasteland detail: gently swaying dry grass tips on variant 2 dirt tiles
      if (kind === 'dirt' && hash % 6 === 2) {
        const sway = Math.round(Math.sin(time * 2.6 + c * 0.7 + r * 0.5));
        ctx.fillStyle =
          world.biome === 'crimson'
            ? '#991b1b'
            : world.biome === 'frost_ash'
            ? '#94a3b8'
            : world.biome === 'foundry'
            ? '#c2410c'
            : '#7c914e';
        ctx.fillRect(sx + 12 + sway, sy + 10, 2, 2);
        ctx.fillRect(sx + 16 + sway, sy + 8, 2, 2);
      }
    }
  }

  // Distinct Zone Biome Atmospheric Ground Tint (Phase 2 Maps)
  if (world.biome && world.biome !== 'classic') {
    const biomeTint = {
      crimson: 'rgba(95, 16, 24, 0.22)',
      frost_ash: 'rgba(130, 165, 195, 0.16)',
      foundry: 'rgba(120, 44, 12, 0.20)',
    }[world.biome];
    if (biomeTint) {
      ctx.fillStyle = biomeTint;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  // Vault 04 Insertion Pad Plaza with raised concrete bevel & hazard stripes
  const padX = Math.floor(worldW / 2 - 112 - camX);
  const padY = Math.floor(worldH / 2 - 104 - camY);
  if (padX + 240 > 0 && padX < viewW && padY + 230 > 0 && padY < viewH) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
    ctx.fillRect(padX + 8, padY + 10, 224, 208);

    for (let py = 0; py < 208; py += 32) {
      for (let px = 0; px < 224; px += 32) {
        const img = getTerrainTile('floor_bunker', (px + py) % 6);
        ctx.drawImage(img, padX + px, padY + py);
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(padX, padY, 224, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(padX, padY + 205, 224, 4);
    ctx.fillStyle = '#ca8a04';
    for (let sx = padX + 8; sx < padX + 216; sx += 16) {
      ctx.fillRect(sx, padY + 4, 8, 4);
      ctx.fillRect(sx, padY + 199, 8, 4);
    }
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 2;
    ctx.strokeRect(padX, padY, 224, 208);

    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = '#fef08a';
    ctx.textAlign = 'center';
    const padLabel =
      world.zoneId === 'challenge'
        ? 'CITADEL DROP-POD RING'
        : world.zoneId === 'endless'
        ? 'OUTPOST ZERO // EXPANSE'
        : world.zoneId === 'foundry'
        ? 'FOUNDRY RAIL-LIFT PAD'
        : 'VAULT-04 INSERTION PAD';
    ctx.fillText(padLabel, padX + 112, padY + 192);
  }

  // Building cast ground shadows & interior floors
  for (const b of world.buildings) {
    if (b.x + b.w < camX - 48 || b.x > camX + viewW + 48 || b.y + b.h < camY - 48 || b.y > camY + viewH + 48) {
      continue;
    }
    const bx = Math.floor(b.x - camX);
    const by = Math.floor(b.y - camY);

    // Deep 2.5D directional building cast shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.46)';
    ctx.fillRect(bx + 16, by + 18, b.w, b.h);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.fillRect(bx + 22, by + 24, b.w, b.h);

    // Interior floor tiles
    for (let fy = 0; fy < b.h; fy += tile) {
      for (let fx = 0; fx < b.w; fx += tile) {
        const img = getTerrainTile(b.floorKind || 'floor_concrete', ((fx + fy) >> 5) % 6);
        const dw = Math.min(tile, b.w - fx);
        const dh = Math.min(tile, b.h - fy);
        ctx.drawImage(img, 0, 0, dw, dh, bx + fx, by + fy, dw, dh);
      }
    }

    // Interior perimeter ambient occlusion
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.lineWidth = 10;
    ctx.strokeRect(bx + 22, by + 22, b.w - 44, b.h - 44);
  }

  // Ground decals (layered craters, bubbling toxic puddles, combat splatters)
  for (const d of world.decals) {
    const sx = Math.floor(d.x - camX);
    const sy = Math.floor(d.y - camY);
    if (sx < -60 || sx > viewW + 60 || sy < -60 || sy > viewH + 60) continue;

    if (d.kind === 'crater') {
      // Raised sunlit rim + deep recessed pit
      ctx.fillStyle = '#473d33';
      ctx.beginPath();
      ctx.ellipse(sx, sy, d.r + 3, d.r * 0.7 + 2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#171310';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 1, d.r, d.r * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#241e19';
      ctx.beginPath();
      ctx.ellipse(sx + 2, sy + 3, d.r * 0.72, d.r * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#090807';
      ctx.beginPath();
      ctx.ellipse(sx - 2, sy, d.r * 0.34, d.r * 0.22, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (d.kind === 'toxic_puddle') {
      ctx.fillStyle = '#132413';
      ctx.beginPath();
      ctx.ellipse(sx, sy, d.r, d.r * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#365314';
      ctx.beginPath();
      ctx.ellipse(sx, sy, d.r * 0.8, d.r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      const b1 = (time * 2.4 + d.x * 0.1) % 1;
      const b2 = (time * 1.9 + d.y * 0.1 + 0.5) % 1;
      ctx.fillStyle = '#a3e635';
      ctx.fillRect(sx - 8 + Math.floor(b1 * 6), sy - 3 - Math.floor(b1 * 4), b1 > 0.7 ? 4 : 3, b1 > 0.7 ? 4 : 3);
      ctx.fillStyle = '#d9f99d';
      ctx.fillRect(sx + 5, sy + 1 - Math.floor(b2 * 3), 2, 2);
    } else if (d.kind === 'splat') {
      ctx.fillStyle = d.color || 'rgba(127, 29, 29, 0.55)';
      ctx.fillRect(sx - 6, sy - 4, 12, 8);
      ctx.fillRect(sx - 10, sy - 2, 4, 4);
      ctx.fillRect(sx + 6, sy, 4, 4);
    }
  }

  // World perimeter pixel hazard fence
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 4;
  ctx.strokeRect(Math.floor(-camX), Math.floor(-camY), worldW, worldH);
}

/**
 * Deep 2.5D Extruded Building Walls with concrete block texture, sunlit parapet,
 * weathered rust streaks, recessed windows & soft ground AO.
 */
export function drawBuildingWall(ctx, obs, camX, camY) {
  if (obs.kind !== 'building_wall' && obs.kind !== 'ruin_wall' && obs.kind !== 'interior_wall') return;
  const x = Math.floor(obs.x - camX);
  const y = Math.floor(obs.y - camY);
  const w = obs.w;
  const h = obs.h;
  const elev = obs.kind === 'interior_wall' ? 10 : obs.kind === 'ruin_wall' ? 12 : 17;

  // Ground ambient occlusion + directional cast shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
  ctx.fillRect(x + 7, y + 8, w, h);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
  ctx.fillRect(x, y + h, w, 5);

  // Shaded vertical front concrete facade (two-tone vertical depth gradient)
  ctx.fillStyle = '#2d2824';
  ctx.fillRect(x, y - elev + 8, w, h + elev - 8);
  ctx.fillStyle = '#211d1a';
  ctx.fillRect(x, y + h - 8, w, 8);

  // Concrete block mortar lines & weathered detail on facade
  ctx.fillStyle = '#181412';
  if (w >= h) {
    for (let bx = x + 18; bx < x + w - 4; bx += 18) {
      ctx.fillRect(bx, y - elev + 10, 2, h + elev - 12);
    }
    // Horizontal concrete seam
    ctx.fillRect(x + 2, y - Math.floor(elev * 0.25), w - 4, 2);

    // Recessed armored window slits with glass highlight on long exterior walls
    if (w >= 90 && obs.kind === 'building_wall') {
      for (let wx = x + 26; wx < x + w - 34; wx += 48) {
        ctx.fillStyle = '#14110f';
        ctx.fillRect(wx - 2, y - elev + 11, 20, 11);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(wx, y - elev + 13, 16, 8);
        ctx.fillStyle = '#475569';
        ctx.fillRect(wx + 2, y - elev + 14, 6, 3);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(wx + 3, y - elev + 14, 2, 1);
      }
    }
  } else {
    for (let by = y - elev + 16; by < y + h - 4; by += 16) {
      ctx.fillRect(x + 2, by, w - 4, 2);
    }
  }

  // Sunlit top parapet cap (lifted upward by elev) with crisp double bevel
  ctx.fillStyle = '#5e554c';
  ctx.fillRect(x, y - elev, w, Math.min(11, h));
  ctx.fillStyle = '#877b6f';
  ctx.fillRect(x, y - elev, w, 3);
  ctx.fillStyle = '#3d3630';
  ctx.fillRect(x, y - elev + Math.min(11, h) - 2, w, 2);

  // Crisp pixel dark outline
  ctx.strokeStyle = '#0e0c0a';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y - elev + 1, w - 2, h + elev - 2);
}

export function drawDoorways(ctx, doors, camX, camY, viewW, viewH, time, layer = 'ground') {
  if (!doors) return;
  const pulse = 0.68 + Math.sin(time * 5) * 0.24;

  for (const d of doors) {
    if (d.x + d.w < camX - 48 || d.x > camX + viewW + 48 || d.y + d.h < camY - 48 || d.y > camY + viewH + 48) {
      continue;
    }
    const x = Math.floor(d.x - camX);
    const y = Math.floor(d.y - camY);
    const isGate = d.kind === 'compound_gate';
    const horiz = d.side === 'north' || d.side === 'south';

    if (layer === 'ground') {
      ctx.fillStyle = '#47423c';
      if (horiz) {
        ctx.fillRect(x, y - 6, d.w, d.h + 12);
        ctx.fillStyle = isGate ? '#eab308' : '#2dd4bf';
        for (let sx = x + 6; sx < x + d.w - 6; sx += 14) {
          ctx.fillRect(sx, y + Math.floor(d.h / 2) - 2, 8, 4);
        }
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(x - 3, y - 4, 6, d.h + 8);
        ctx.fillRect(x + d.w - 3, y - 4, 6, d.h + 8);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(x + 2, d.side === 'south' ? y - 16 : y + d.h, 5, 18);
      } else {
        ctx.fillRect(x - 6, y, d.w + 12, d.h);
        ctx.fillStyle = isGate ? '#eab308' : '#2dd4bf';
        for (let sy = y + 6; sy < y + d.h - 6; sy += 14) {
          ctx.fillRect(x + Math.floor(d.w / 2) - 2, sy, 4, 8);
        }
        ctx.fillStyle = '#1c1917';
        ctx.fillRect(x - 4, y - 3, d.w + 8, 6);
        ctx.fillRect(x - 4, y + d.h - 3, d.w + 8, 6);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(d.side === 'east' ? x - 16 : x + d.w, y + 2, 18, 5);
      }
    } else if (layer === 'overhead') {
      const cx = Math.floor(x + d.w / 2);
      const cy = Math.floor(y + d.h / 2);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = '#0c0a09';
      ctx.fillRect(cx - 18, cy - 10, 36, 14);
      ctx.strokeStyle = isGate ? '#facc15' : '#2dd4bf';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cx - 18, cy - 10, 36, 14);
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = isGate ? '#fef08a' : '#99f6e4';
      const arrow = d.side === 'north' ? '▼' : d.side === 'south' ? '▲' : d.side === 'west' ? '▶' : '◀';
      ctx.fillText(isGate ? 'GATE' : `${arrow} IN`, cx, cy);
      ctx.restore();
    }
  }
}

export function drawPlayerOverheadBar(ctx, player, camX, camY) {
  const x = Math.floor(player.x - camX);
  const y = Math.floor(player.y - camY - (player.z || 0)) - 34;
  const w = 44;
  const h = 6;
  const bx = Math.floor(x - w / 2);

  // Crisp Overhead Reload Progress Bar above HP bar when reloading!
  if (player.weaponType === 'ranged' && player.reloadTimer > 0) {
    const prog = Math.max(0, Math.min(1, 1 - player.reloadTimer / Math.max(0.1, player.reloadDuration)));
    const ry = y - 12;
    ctx.fillStyle = 'rgba(10, 8, 7, 0.92)';
    ctx.fillRect(bx - 2, ry - 2, w + 4, 8);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(bx, ry, w, 4);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(bx, ry, Math.ceil(w * prog), 4);
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0c0a09';
    ctx.fillText('RELOAD', x + 1, ry - 3);
    ctx.fillStyle = '#bae6fd';
    ctx.fillText('RELOAD', x, ry - 4);
  }

  ctx.fillStyle = 'rgba(10, 8, 7, 0.9)';
  ctx.fillRect(bx - 2, y - 2, w + 4, player.weaponType === 'ranged' && player.maxAmmo > 0 ? h + 11 : h + 7);

  const hpRatio = Math.max(0, Math.min(1, player.hp / Math.max(1, player.stats.maxHp)));
  ctx.fillStyle = '#27211c';
  ctx.fillRect(bx, y, w, h);
  ctx.fillStyle = hpRatio > 0.55 ? '#4ade80' : hpRatio > 0.28 ? '#facc15' : '#ef4444';
  ctx.fillRect(bx, y, Math.ceil(w * hpRatio), h);

  const staRatio = Math.max(0, Math.min(1, player.stamina / Math.max(1, player.stats.maxStamina)));
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(bx, y + h + 1, w, 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(bx, y + h + 1, Math.ceil(w * staRatio), 2);

  // Thin Ammo bar right under Stamina when holding a gun!
  if (player.weaponType === 'ranged' && player.maxAmmo > 0) {
    const ammoRatio = player.reloadTimer > 0 ? 0 : Math.max(0, Math.min(1, player.ammo / player.maxAmmo));
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(bx, y + h + 4, w, 3);
    ctx.fillStyle = ammoRatio <= 0.25 ? '#f97316' : '#fde047';
    ctx.fillRect(bx, y + h + 4, Math.ceil(w * ammoRatio), 3);
  }
}

export function drawWorldProp(ctx, prop, camX, camY, time) {
  const x = Math.floor(prop.x - camX);
  const y = Math.floor(prop.y - camY);

  if (prop.kind === 'campfire') {
    const flick = Math.floor(time * 11 + prop.x) % 3;
    drawSoftShadow(ctx, x + 10, y + 15, 13, 6, 0);
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(x + 2, y + 5, 16, 13);
    ctx.fillStyle = '#57534e';
    ctx.fillRect(x + 4, y + 7, 12, 9);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(x + 5, y + 3 - flick, 10, 9 + flick);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(x + 6, y + 4 - flick, 8, 7 + flick);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(x + 8, y + 6 - (flick > 0 ? 2 : 0), 4, 4);
    const sparkY = Math.floor((time * 28 + prop.x) % 28);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(x + 8 + Math.round(Math.sin(time * 6 + prop.x) * 3), y - sparkY, 2, 2);
    return;
  }

  // Grounded 2.5D elliptical cast shadow
  drawSoftShadow(ctx, x + prop.w * 0.5, y + prop.h * 0.84, prop.w * 0.52, Math.max(6, prop.h * 0.28), 0);

  const sprite = getPropSprite(prop.kind, false, prop.color || null);
  if (sprite) {
    // Subtle wind sway for dead trees!
    if (prop.kind === 'dead_tree') {
      const sway = Math.sin(time * 1.8 + prop.x * 0.05) * 0.035;
      ctx.save();
      ctx.translate(x + prop.w / 2, y + prop.h);
      ctx.rotate(sway);
      ctx.drawImage(sprite, -prop.w / 2, -prop.h, prop.w, prop.h);
      ctx.restore();
    } else {
      ctx.drawImage(sprite, x, y, prop.w, prop.h);
    }
  }
}

export function drawInteractable(ctx, item, camX, camY, time) {
  const x = Math.floor(item.x - camX);
  const y = Math.floor(item.y - camY);

  if (item.kind === 'merchant') {
    drawSoftShadow(ctx, x + 21, y + 32, 22, 9, 0);
    // Sheltered wasteland trade stall + awning + hooded peddler
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(x, y + 14, 42, 20);
    ctx.fillStyle = '#57534e';
    ctx.fillRect(x + 2, y + 16, 38, 16);
    // Striped emerald/gold merchant canopy
    for (let s = 0; s < 6; s++) {
      ctx.fillStyle = s % 2 === 0 ? '#15803d' : '#d97706';
      ctx.fillRect(x - 2 + s * 7, y + 2, 7, 12);
    }
    ctx.strokeStyle = '#0c0a09';
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 2, y + 2, 46, 12);
    // Hooded merchant figure behind counter
    const bob = Math.round(Math.sin(time * 4) * 1.2);
    ctx.fillStyle = '#14532d';
    ctx.fillRect(x + 14, y + 12 + bob, 14, 10);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(x + 17, y + 15 + bob, 3, 2);
    ctx.fillRect(x + 22, y + 15 + bob, 3, 2);
    // Floating $ signifier
    const floatY = Math.round(Math.sin(time * 5) * 2.5);
    ctx.fillStyle = '#0c0a09';
    ctx.fillRect(x + 6, y - 16 + floatY, 30, 12);
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 6, y - 16 + floatY, 30, 12);
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = '#4ade80';
    ctx.textAlign = 'center';
    ctx.fillText('$ SHOP', x + 21, y - 7 + floatY);
    return;
  }

  drawSoftShadow(ctx, x + item.w * 0.5, y + item.h * 0.88, item.w * 0.52, item.h * 0.28, 0);

  const sprite = getPropSprite(item.kind, item.opened);
  if (sprite) {
    ctx.drawImage(sprite, x, y, item.w, item.h);
  }

  if (!item.opened) {
    const bob = Math.round(Math.sin(time * 6 + item.x) * 2.5);
    const col =
      item.kind === 'lore_terminal'
        ? '#22d3ee'
        : item.kind === 'military_locker'
        ? '#a3e635'
        : item.kind === 'med_cabinet'
        ? '#f87171'
        : '#fbbf24';
    ctx.fillStyle = '#0c0a09';
    ctx.fillRect(x + Math.floor(item.w / 2) - 4, y - 11 + bob, 8, 8);
    ctx.fillStyle = col;
    ctx.fillRect(x + Math.floor(item.w / 2) - 2, y - 9 + bob, 4, 4);
  }
}

/**
 * Elevated 2.5D Weathered Pixel Roofs with thick fascia rim, overhang shadow,
 * rooftop HVAC units & comms antennas.
 */
export function drawBuildingRoofs(ctx, buildings, camX, camY, viewW, viewH, flashlightPoly = null) {
  const elev = 16;
  const hasFlashlightCut = Array.isArray(flashlightPoly) && flashlightPoly.length >= 3;

  for (const b of buildings) {
    if (b.roofAlpha <= 0.02) continue;
    if (b.x + b.w < camX - 32 || b.x > camX + viewW + 32 || b.y + b.h < camY - 32 || b.y > camY + viewH + 32) {
      continue;
    }

    const x = Math.floor(b.x - camX);
    const y = Math.floor(b.y - camY - elev);

    ctx.save();
    ctx.globalAlpha = b.roofAlpha;

    // When player is OUTSIDE the building, slice out ONLY the exact ray-casted flashlight cone
    // so the player sees inside the building strictly along the light beam shining through doorways!
    if (!b.playerInside && hasFlashlightCut) {
      ctx.beginPath();
      ctx.rect(x - 6, y - 6, b.w + 12, b.h + elev + 18);
      ctx.moveTo(flashlightPoly[0].x - camX, flashlightPoly[0].y - camY);
      for (let i = 1; i < flashlightPoly.length; i++) {
        ctx.lineTo(flashlightPoly[i].x - camX, flashlightPoly[i].y - camY);
      }
      ctx.closePath();
      ctx.clip('evenodd');
    }

    // Deep roof overhang shadow on wall below
    ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
    ctx.fillRect(x + 4, y + b.h, b.w - 4, 10);

    // Front roof fascia thickness edge (adds real 3D slab height!)
    ctx.fillStyle = '#1f1b18';
    ctx.fillRect(x + 2, y + b.h - 4, b.w - 4, 8);

    // Solid opaque corrugated metal roof slab (no x-ray peeking through skylights from outside!)
    const skylights = b.skylights || [];
    ctx.fillStyle = b.roofColor;
    ctx.fillRect(x + 2, y + 2, b.w - 4, b.h - 6);

    // Top sunlight rim & bottom shaded edge for crisp 3D bevel
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fillRect(x + 4, y + 4, b.w - 8, 5);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(x + 4, y + b.h - 12, b.w - 8, 6);

    // Corrugated metal pixel ribs
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    for (let rx = x + 10; rx < x + b.w - 8; rx += 12) {
      ctx.fillRect(rx, y + 9, 4, b.h - 22);
    }

    // Weathering sheet patches
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(x + 18, y + 18, 44, 24);
    ctx.fillRect(x + b.w - 66, y + b.h - 48, 44, 24);

    // Opaque dusty boarded skylight panels (visual detail only — does not reveal interior)
    for (const sk of skylights) {
      const sx = x + sk.ox;
      const sy = y + sk.oy;
      ctx.fillStyle = '#252b31';
      ctx.fillRect(sx, sy, sk.w, sk.h);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.fillRect(sx + 4, sy + 3, Math.floor(sk.w * 0.35), 3);
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 3;
      ctx.strokeRect(sx, sy, sk.w, sk.h);
      ctx.fillStyle = '#292524';
      ctx.fillRect(sx + Math.floor(sk.w / 2) - 1, sy, 2, sk.h);
    }

    // Colored trim border
    ctx.strokeStyle = b.roofTrim;
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 4, y + 4, b.w - 8, b.h - 10);

    // Rooftop HVAC unit with cast shadow (skip if tiny shack to keep skylight clean)
    if (b.w >= 260) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.fillRect(x + 26, y + 26, 28, 24);
      ctx.fillStyle = '#332e2a';
      ctx.fillRect(x + 22, y + 22, 28, 22);
      ctx.fillStyle = '#78716c';
      ctx.fillRect(x + 22, y + 22, 28, 3);
      ctx.fillStyle = '#57534e';
      ctx.fillRect(x + 25, y + 27, 22, 4);
      ctx.fillRect(x + 25, y + 34, 22, 4);
    }

    // Rooftop antenna / pipe vent
    ctx.fillStyle = 'rgba(0, 0, 0, 0.4)';
    ctx.fillRect(x + b.w - 42, y + 26, 16, 14);
    ctx.fillStyle = '#44403c';
    ctx.fillRect(x + b.w - 46, y + 22, 16, 14);
    ctx.fillStyle = '#a8a29e';
    ctx.fillRect(x + b.w - 40, y + 12, 3, 14);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(x + b.w - 40, y + 10, 3, 3);

    // Stenciled rooftop landmark plate (positioned near top edge so center skylights stay clear!)
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.fillText(b.name.toUpperCase(), x + b.w / 2 + 1, y + 22);
    ctx.fillStyle = '#fef3c7';
    ctx.fillText(b.name.toUpperCase(), x + b.w / 2, y + 21);

    ctx.restore();
  }
}

/**
 * Tactical Indoor Hostile Thermal / Radar Vision:
 * Reveals clear glowing hostile silhouettes & pulsing motion pings for monsters
 * lurking inside covered buildings BEFORE the player steps through the doorway!
 */
export function drawIndoorMonsterHints(ctx, run, camX, camY, viewW, viewH, time) {
  const player = run.player;
  const buildings = run.world.buildings;
  if (!buildings || buildings.length === 0) return;

  const hostileCounts = new Map();

  for (const m of run.monsters) {
    if (m.dead || m.burrowed) continue;
    const dist = Math.hypot(m.x - player.x, m.y - player.y);
    if (dist > 540) continue;

    // Check if monster is inside a building whose roof still obscures it
    let hostBuilding = null;
    for (const b of buildings) {
      if (b.roofAlpha <= 0.16) continue;
      if (m.x >= b.x + 8 && m.x <= b.x + b.w - 8 && m.y >= b.y + 8 && m.y <= b.y + b.h - 8) {
        hostBuilding = b;
        break;
      }
    }
    if (!hostBuilding) continue;

    hostileCounts.set(hostBuilding.id, (hostileCounts.get(hostBuilding.id) || 0) + 1);

    const sx = Math.floor(m.x - camX);
    const sy = Math.floor(m.y - camY - (m.z || 0));
    if (sx < -60 || sx > viewW + 60 || sy < -60 || sy > viewH + 60) continue;

    const prox = Math.max(0.4, Math.min(1, 1 - (dist - 240) / 360));
    const vis = prox * Math.min(1, hostBuilding.roofAlpha * 1.15);
    const pulse = 0.72 + Math.sin(time * 7 + m.seed) * 0.28;
    const col =
      m.tier === 'mapBoss'
        ? '#f43f5e'
        : m.tier === 'miniboss'
        ? '#f59e0b'
        : m.tier === 'elite'
        ? '#fb7185'
        : '#ef4444';

    ctx.save();
    ctx.translate(sx, sy);

    // Pulsing thermal radar footprint ring
    ctx.globalAlpha = 0.72 * vis * pulse;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, m.radius * 0.35, m.radius + 3 + (1 - pulse) * 5, (m.radius + 3) * 0.6, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Translucent crisp ghost sprite so you can recognize WHICH monster species is inside!
    const formOverride = m.shelled ? 'mimic_shell' : m.puffed ? 'bloater_puff' : null;
    const sprite = getMonsterSprite(m, false, m.animFrame || 0, formOverride);
    ctx.globalAlpha = 0.56 * vis;
    ctx.save();
    if (m.facingX < 0) ctx.scale(-1, 1);
    ctx.drawImage(sprite, -Math.floor(sprite.width / 2), -Math.floor(sprite.height / 2));
    ctx.restore();

    // Glowing thermal core / eyes pinpointing exact hostile location
    ctx.globalAlpha = 0.9 * vis;
    ctx.fillStyle = col;
    ctx.fillRect(-5, -4, 3, 3);
    ctx.fillRect(2, -4, 3, 3);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(-4, -3, 1, 1);
    ctx.fillRect(3, -3, 1, 1);

    ctx.restore();
  }

  // Draw crisp rooftop "⚠ X INSIDE" tactical threat badge when player nears an occupied building
  for (const b of buildings) {
    if (b.roofAlpha <= 0.25) continue;
    const cnt = hostileCounts.get(b.id) || 0;
    if (cnt <= 0) continue;
    const bx = Math.floor(b.x + b.w / 2 - camX);
    const by = Math.floor(b.y - 16 - camY) + 36;
    if (bx < -100 || bx > viewW + 100 || by < -40 || by > viewH + 40) continue;
    ctx.save();
    ctx.globalAlpha = Math.min(0.92, b.roofAlpha);
    ctx.fillStyle = 'rgba(15, 8, 8, 0.84)';
    ctx.fillRect(bx - 48, by - 10, 96, 14);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(bx - 48, by - 10, 96, 14);
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fca5a5';
    ctx.fillText(`⚠ ${cnt} HOSTILE${cnt > 1 ? 'S' : ''}`, bx, by);
    ctx.restore();
  }
}

/**
 * Draws Boss Meteor / Artillery ground warning zones with filling inner countdown timer
 */
export function drawGroundHazards(ctx, hazards, camX, camY, time) {
  if (!hazards || hazards.length === 0) return;
  for (const h of hazards) {
    const sx = Math.floor(h.x - camX);
    const sy = Math.floor(h.y - camY);
    const prog = Math.max(0, Math.min(1, 1 - h.timer / Math.max(0.1, h.duration)));
    const ry = h.radius * 0.68;

    ctx.save();
    // Translucent danger fill
    ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, h.radius, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Expanding inner countdown fill showing exact moment of impact!
    ctx.fillStyle = h.color || '#f97316';
    ctx.globalAlpha = 0.22 + prog * 0.35;
    ctx.beginPath();
    ctx.ellipse(sx, sy, h.radius * prog, ry * prog, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer dashed rim
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = prog > 0.78 ? '#fef08a' : h.color || '#ef4444';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.ellipse(sx, sy, h.radius, ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Incoming falling meteor streak right before impact!
    if (prog > 0.55) {
      const dropY = (1 - prog) * 320;
      ctx.setLineDash([]);
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(sx + dropY * 0.2, sy - dropY - 24);
      ctx.lineTo(sx + dropY * 0.1, sy - dropY);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx + Math.floor(dropY * 0.1) - 4, sy - Math.floor(dropY) - 4, 8, 8);
    }
    ctx.restore();
  }
}

export function drawPlayer(ctx, player, camX, camY, time) {
  const x = Math.floor(player.x - camX);
  const y = Math.floor(player.y - camY);
  const z = player.z || 0;
  const flipX = Math.cos(player.aimAngle) < 0;

  // 1. Dodge Roll translucent afterimage ghosts
  if (player.afterimages && player.afterimages.length > 0) {
    for (const ghost of player.afterimages) {
      const gx = Math.floor(ghost.x - camX);
      const gy = Math.floor(ghost.y - camY - (ghost.z || 0));
      const sp = getPlayerSprite('#38bdf8', '#0ea5e9', ghost.frame || 4, false);
      ctx.save();
      ctx.globalAlpha = (ghost.life / ghost.maxLife) * 0.42;
      ctx.translate(gx, gy);
      if (ghost.spin) ctx.rotate(ghost.spin);
      if (ghost.flipX) ctx.scale(-1, 1);
      ctx.drawImage(sp, -Math.floor(sp.width / 2), -Math.floor(sp.height / 2) - 2);
      ctx.restore();
    }
  }

  ctx.save();
  ctx.translate(x, y);

  // 2. Soft height-responsive 2.5D ground shadow
  drawSoftShadow(ctx, 0, 12, 13, 5.5, z);

  // 3. Flowing wasteland scarf physics tail behind shoulders!
  if (player.scarfNodes && player.scarfNodes.length >= 3 && player.dodgeTimer <= 0) {
    ctx.save();
    ctx.strokeStyle = '#0b0908';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(player.scarfNodes[0].x - player.x, player.scarfNodes[0].y - player.y);
    ctx.lineTo(player.scarfNodes[1].x - player.x, player.scarfNodes[1].y - player.y);
    ctx.lineTo(player.scarfNodes[2].x - player.x, player.scarfNodes[2].y - player.y);
    ctx.stroke();

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // 4. Player Sprite with natural squash/stretch, tilt, dodge spin & z-elevation
  const sprite = getPlayerSprite(
    player.helmetTierColor,
    player.armorTierColor,
    player.animFrame || 0,
    player.hitFlashTimer > 0
  );

  const emoteSpin =
    player.emoteTimer > 0 && player.emoteType === 'spin_taunt'
      ? (1 - player.emoteTimer / 0.72) * Math.PI * 2
      : 0;

  ctx.save();
  ctx.translate(0, -z);
  if (player.dodgeSpin) {
    ctx.rotate(player.dodgeSpin);
  } else {
    // Pivot squash/stretch around feet for grounded organic motion!
    ctx.translate(0, 14);
    ctx.rotate((player.tilt || 0) + emoteSpin * 0.15);
    ctx.scale((flipX ? -1 : 1) * (player.scaleX || 1), player.scaleY || 1);
    ctx.translate(0, -14);
  }
  if (player.dodgeSpin && flipX) ctx.scale(-1, 1);
  ctx.drawImage(sprite, -Math.floor(sprite.width / 2), -Math.floor(sprite.height / 2) - 2);
  ctx.restore();

  // 5. Weapon Sprite with recoil kickback, alternating melee slash & twirl emote!
  if (player.dodgeTimer <= 0) {
    ctx.save();
    ctx.translate(0, 2 - z);
    const twirlAngle =
      player.emoteTimer > 0 && player.emoteType === 'twirl'
        ? (1 - player.emoteTimer / 0.72) * Math.PI * 4
        : 0;
    const fidgetAngle =
      player.idleFidget === 'check_weapon' ? Math.sin(time * 7) * 0.25 : 0;
    const reloadTilt =
      player.weaponType === 'ranged' && player.reloadTimer > 0
        ? (flipX ? -0.62 : 0.62) + Math.sin(time * 24) * 0.1
        : 0;
    ctx.rotate(player.aimAngle + twirlAngle + fidgetAngle + reloadTilt);

    if (player.weaponType === 'ranged') {
      const kick = -(player.recoil || 0);
      if (player.weaponClass === 'bow') {
        // Curved Tactical Bow + drawn bowstring + notched arrow!
        ctx.strokeStyle = '#0c0a09';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(8 + kick * 0.4, 0, 14, -1.15, 1.15);
        ctx.stroke();
        ctx.strokeStyle = player.weaponColor || '#a16207';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(8 + kick * 0.4, 0, 14, -1.12, 1.12);
        ctx.stroke();
        // Bowstring
        ctx.strokeStyle = '#e7e5e4';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(13 + kick * 0.4, -12);
        ctx.lineTo(7 + kick, 0);
        ctx.lineTo(13 + kick * 0.4, 12);
        ctx.stroke();
        // Notched arrow ready when off cooldown
        if (player.attackCooldown <= 0.25) {
          ctx.fillStyle = '#d6d3d1';
          ctx.fillRect(7 + kick, -1, 18, 2);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(23 + kick, -2, 4, 4);
        }
      } else if (player.weaponClass === 'mg') {
        // Heavy Machine Gun with box drum magazine & long barrel!
        ctx.fillStyle = '#0c0a09';
        ctx.fillRect(3 + kick, -5, 29, 10);
        ctx.fillStyle = '#334155';
        ctx.fillRect(4 + kick, -4, 27, 8);
        ctx.fillStyle = player.weaponColor || '#d97706';
        ctx.fillRect(10 + kick, -3, 19, 4);
        // Underslung ammo drum box
        ctx.fillStyle = '#0c0a09';
        ctx.fillRect(11 + kick, 3, 9, 7);
        ctx.fillStyle = '#4d7c0f';
        ctx.fillRect(12 + kick, 4, 7, 5);
        ctx.fillStyle = '#fde047';
        ctx.fillRect(14 + kick, 2, 3, 2);
        if (player.muzzleFlashTimer > 0) {
          ctx.fillStyle = '#f97316';
          ctx.fillRect(31 + kick, -9, 15, 18);
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(32 + kick, -6, 11, 12);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(33 + kick, -3, 6, 6);
        }
      } else {
        ctx.fillStyle = '#0c0a09';
        ctx.fillRect(5 + kick, -4, 21, 8);
        ctx.fillStyle = '#334155';
        ctx.fillRect(6 + kick, -3, 19, 6);
        ctx.fillStyle = player.weaponColor || '#94a3b8';
        ctx.fillRect(10 + kick, -2, 14, 3);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(12 + kick, -2, 6, 1);
        if (player.muzzleFlashTimer > 0) {
          ctx.fillStyle = '#fb923c';
          ctx.fillRect(24 + kick, -7, 12, 14);
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(25 + kick, -5, 9, 10);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(26 + kick, -2, 5, 4);
        }
      }
    } else if (player.weaponClass === 'spear') {
      // Long Spear with forward piercing thrust animation!
      const thrust = player.swingTimer > 0 ? Math.sin((player.swingTimer / 0.19) * Math.PI) * 26 : 0;
      ctx.fillStyle = '#0c0a09';
      ctx.fillRect(-4 + thrust, -3, 44, 6);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-3 + thrust, -2, 30, 4);
      ctx.fillStyle = player.weaponColor || '#cbd5e1';
      ctx.fillRect(26 + thrust, -3, 13, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(31 + thrust, -1, 9, 2);
    } else {
      const sDir = player.swingDir || 1;
      const swingOff =
        player.swingTimer > 0
          ? (Math.sin((player.swingTimer / 0.19) * Math.PI) * 1.45 - 0.75) * sDir
          : -0.35 * sDir;
      ctx.rotate(swingOff);
      ctx.fillStyle = '#0c0a09';
      ctx.fillRect(5, -3, 27, 7);
      ctx.fillStyle = '#57534e';
      ctx.fillRect(6, -2, 8, 4);
      ctx.fillStyle = player.weaponColor || '#d6d3d1';
      ctx.fillRect(13, -2, 18, 5);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(15, -2, 14, 2);
    }
    ctx.restore();
  }

  // 6. Crisp Melee Trail: Linear Piercing Thrust for Spear OR Crescent Slash for Cleaver/Pipe!
  if (player.swingTimer > 0 && player.weaponType === 'melee') {
    const t = player.swingTimer / 0.19;
    const rad = player.lastSwingRange || 62;
    ctx.save();
    ctx.translate(0, -z);
    ctx.globalAlpha = Math.min(1, t * 1.2);
    if (player.weaponClass === 'spear') {
      ctx.rotate(player.aimAngle);
      ctx.strokeStyle = player.weaponColor || '#38bdf8';
      ctx.lineWidth = 6 * t;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(rad, 0);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5 * t;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(rad + 4, 0);
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
      ctx.lineWidth = 7 * t;
      ctx.beginPath();
      ctx.arc(0, 0, rad, player.aimAngle - 0.85, player.aimAngle + 0.85);
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5 * t;
      ctx.beginPath();
      ctx.arc(0, 0, rad - 3, player.aimAngle - 0.72, player.aimAngle + 0.72);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 7. Fun Emote indicator icon when player presses [G]
  if (player.emoteTimer > 0) {
    const label = player.emoteType === 'twirl' ? '★' : player.emoteType === 'hop_salute' ? 'o7' : '♪';
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0c0a09';
    ctx.fillText(label, 1, -24 - z - Math.round((0.72 - player.emoteTimer) * 14));
    ctx.fillStyle = '#fef08a';
    ctx.fillText(label, 0, -25 - z - Math.round((0.72 - player.emoteTimer) * 14));
  }

  // 8. Active Food/Drink buff pixel corners
  if (player.buffs.length > 0) {
    const p = Math.round(Math.sin(time * 6) * 1.5);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(-16, -20 - z + p, 4, 2);
    ctx.fillRect(12, -20 - z - p, 4, 2);
    ctx.fillRect(-16, 14 - z - p, 4, 2);
    ctx.fillRect(12, 14 - z + p, 4, 2);
  }

  ctx.restore();
}

export function drawMonster(ctx, m, camX, camY, time) {
  const x = Math.floor(m.x - camX);
  const y = Math.floor(m.y - camY);
  const r = m.radius;
  const z = m.z || 0;

  // 1. Afterimage ghosts (for Glitch Blinks, Pounces, Boss Charges!)
  if (m.afterimages && m.afterimages.length > 0) {
    for (const g of m.afterimages) {
      const gx = Math.floor(g.x - camX);
      const gy = Math.floor(g.y - camY - (g.z || 0));
      const sp = getMonsterSprite(m, false, g.frame || 0);
      ctx.save();
      ctx.globalAlpha = (g.life / g.maxLife) * 0.42;
      ctx.translate(gx, gy);
      if (g.facingX < 0) ctx.scale(-1, 1);
      ctx.drawImage(sp, -Math.floor(sp.width / 2), -Math.floor(sp.height / 2));
      ctx.restore();
    }
  }

  // 2. Leap landing target warning circle on ground (for Blight Hopper & Boss Leap Slam!)
  if (m.quirkState === 'leap_air' || m.quirkState === 'leap_windup') {
    const tx = Math.floor(m.quirkTargetX - camX);
    const ty = Math.floor(m.quirkTargetY - camY);
    const ringR = m.tier === 'miniboss' || m.tier === 'mapBoss' ? r + 64 : r + 32;
    ctx.save();
    ctx.fillStyle = 'rgba(239, 68, 68, 0.18)';
    ctx.beginPath();
    ctx.ellipse(tx, ty, ringR, ringR * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f87171';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Burrowed underground dirt-mound rendering (Slag Burrower!)
  if (m.burrowed) {
    const rumble = Math.round(Math.sin(time * 38 + m.seed) * 2);
    ctx.save();
    ctx.translate(x + rumble, y);
    ctx.fillStyle = '#3b2414';
    ctx.beginPath();
    ctx.ellipse(0, 3, r + 4, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-10, -4, 8, 6);
    ctx.fillRect(2, -6, 9, 7);
    ctx.fillRect(-4, -1, 10, 5);
    if (m.quirkState === 'burrow_erupt_warn') {
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 2, r + 24, (r + 24) * 0.68, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.translate(x, y);

  // 4. Boss / Miniboss ground aura ring (2.5D perspective ellipse + Phase 3 Overdrive lightning!)
  if (m.overdrive) {
    const pulse = 7 + Math.sin(time * 14) * 5;
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.45, r + pulse, (r + pulse) * 0.58, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -z, r + 10, time * 9, time * 9 + 1.4);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -z, r + 10, time * 9 + Math.PI, time * 9 + Math.PI + 1.4);
    ctx.stroke();
  } else if (m.tier === 'mapBoss' || m.enraged) {
    const pulse = 5 + Math.sin(time * 7) * 4;
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.85)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.45, r + pulse, (r + pulse) * 0.58, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (m.tier === 'miniboss') {
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.45, r + 6, (r + 6) * 0.58, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 5. Boss Attack Telegraphs
  if (m.telegraphTimer > 0) {
    if (m.pendingSpecial === 'charge' || m.pendingSpecial === 'combo_charge' || m.pendingSpecial === 'charge_chain') {
      ctx.save();
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(m.telegraphAngle) * 260, Math.sin(m.telegraphAngle) * 260);
      ctx.stroke();
      ctx.restore();
    } else if (m.pendingSpecial !== 'leap_slam') {
      const tr = m.telegraphRadius || r + 26;
      ctx.fillStyle = m.pendingSpecial === 'summon_adds' ? 'rgba(168, 85, 247, 0.25)' : 'rgba(239, 68, 68, 0.26)';
      ctx.beginPath();
      ctx.ellipse(0, 2, tr, tr * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = m.pendingSpecial === 'summon_adds' ? '#c084fc' : '#ef4444';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  // 6. Targeting Laser Sight (Wasteland Marksman snipe lock-on & Drone radar scan!)
  if (m.laserActive) {
    const beamLen = m.alerted ? 330 : 125;
    const beamCol = m.alerted ? 'rgba(239, 68, 68, 0.75)' : 'rgba(56, 189, 248, 0.35)';
    ctx.save();
    ctx.strokeStyle = beamCol;
    ctx.lineWidth = m.alerted ? 2 : 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -z - 2);
    ctx.lineTo(Math.cos(m.aimAngle) * beamLen, Math.sin(m.aimAngle) * beamLen - z);
    ctx.stroke();
    ctx.restore();
  }

  // 7. Grounded 2.5D Soft Elliptical Shadow (shrinks dynamically with z-height!)
  drawSoftShadow(ctx, 0, r * 0.55, r * 0.92, Math.max(5, r * 0.42), z);

  // 8. Whirlwind spin motion blur ring (Buzzsaw Scav!)
  if (m.quirkState === 'whirlwind_spin') {
    ctx.save();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.78)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, -z, r + 10, time * 18, time * 18 + Math.PI * 1.45);
    ctx.stroke();
    ctx.restore();
  }

  // 9. Select animated sprite frame (or special shell / puff form!)
  const formOverride = m.shelled ? 'mimic_shell' : m.puffed ? 'bloater_puff' : null;
  const sprite = getMonsterSprite(m, m.hitFlashTimer > 0, m.animFrame || 0, formOverride);
  const footPivotY = Math.floor(sprite.height * 0.42);

  // 10. Draw Monster Sprite with grounded squash/stretch, tilt, spin, flip & z elevation!
  ctx.save();
  ctx.translate(0, -z);
  if (m.spinAngle) {
    ctx.rotate(m.spinAngle);
    ctx.scale(m.scaleX || 1, m.scaleY || 1);
  } else {
    ctx.translate(0, footPivotY);
    ctx.rotate(m.tilt || 0);
    ctx.scale((m.facingX < 0 ? -1 : 1) * (m.scaleX || 1), m.scaleY || 1);
    ctx.translate(0, -footPivotY);
  }
  ctx.drawImage(sprite, -Math.floor(sprite.width / 2), -Math.floor(sprite.height / 2));
  ctx.restore();

  // 11. Riot Shield glowing directional barrier (Riot Bulwark!)
  if (m.shielded) {
    ctx.save();
    ctx.translate(0, -z);
    const sx = m.facingX >= 0 ? r + 4 : -r - 4;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, r + 6, m.facingX >= 0 ? -0.9 : Math.PI - 0.9, m.facingX >= 0 ? 0.9 : Math.PI + 0.9);
    ctx.stroke();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.fillRect(sx - 3, -12, 6, 24);
    ctx.restore();
  }

  // 12. Quirky Overhead Status Indicators (Sleeping Zzz / Dizzy Orbiting Stars / Alert !)
  const topY = -Math.floor(sprite.height / 2) - z;
  if (m.dizzyTimer > 0) {
    for (let s = 0; s < 3; s++) {
      const ang = time * 8 + (s * Math.PI * 2) / 3;
      const sx = Math.cos(ang) * 12;
      const sy = topY - 10 + Math.sin(ang) * 4;
      ctx.fillStyle = '#0c0a09';
      ctx.fillRect(Math.floor(sx) - 3, Math.floor(sy) - 3, 6, 6);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(Math.floor(sx) - 2, Math.floor(sy) - 2, 4, 4);
    }
  } else if (!m.alerted && m.idleAction === 'sleep') {
    const floatT = (time * 0.9 + m.seed) % 1;
    ctx.save();
    ctx.globalAlpha = 1 - floatT * 0.8;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0c0a09';
    ctx.fillText('z', 5 + floatT * 8, topY - 4 - floatT * 14);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('z', 4 + floatT * 8, topY - 5 - floatT * 14);
    ctx.restore();
  }

  if (m.alertFlashTimer > 0) {
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#0c0a09';
    ctx.fillText('!', 1, topY - 13);
    ctx.fillStyle = '#facc15';
    ctx.fillText('!', 0, topY - 14);
  }

  // 13. HP Bar (hide for disguised unalerted Junk Mimic so it really looks like a crate!)
  const hideHp = m.id === 'mimic_scrapper' && !m.alerted && m.hp === m.maxHp;
  if (!hideHp && (m.hp < m.maxHp || m.tier === 'miniboss' || m.tier === 'mapBoss' || m.tier === 'elite')) {
    const bw = Math.max(32, r * 2.2);
    const bh = m.tier === 'mapBoss' ? 7 : 5;
    const bx = Math.floor(-bw / 2);
    const by = topY - 10;
    ctx.fillStyle = '#0c0a09';
    ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
    const ratio = Math.max(0, m.hp / m.maxHp);
    ctx.fillStyle = m.tier === 'mapBoss' ? '#f43f5e' : m.tier === 'miniboss' ? '#f59e0b' : '#ef4444';
    ctx.fillRect(bx, by, Math.floor(bw * ratio), bh);
  }

  ctx.restore();
}

export function drawLootDrop(ctx, drop, camX, camY, time, showLabel = false) {
  const x = Math.floor(drop.x - camX);
  const y = Math.floor(drop.y - camY);
  const bob = Math.round(Math.sin(time * 5 + drop.seed) * 3);
  const meta = RARITY_META[drop.tier] || RARITY_META.common;

  ctx.save();
  ctx.translate(x, y);

  if (meta.beam) {
    const grad = ctx.createLinearGradient(0, 0, 0, -72);
    grad.addColorStop(0, meta.color);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.65 + Math.sin(time * 6) * 0.15;
    ctx.fillStyle = grad;
    ctx.fillRect(-4, -72, 8, 72);
    ctx.globalAlpha = 1;
  }

  drawSoftShadow(ctx, 0, 7, 8, 3.5, Math.max(0, -bob));

  if (drop.kind === 'banknotes') {
    ctx.fillStyle = '#0c0a09';
    ctx.fillRect(-9, -6 + bob, 18, 12);
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(-8, -5 + bob, 16, 10);
    ctx.fillStyle = '#86efac';
    ctx.fillRect(-6, -3 + bob, 12, 6);
    ctx.fillStyle = '#14532d';
    ctx.fillRect(-2, -3 + bob, 4, 6);
  } else if (drop.kind === 'soulgem') {
    ctx.fillStyle = '#e879f9';
    ctx.fillRect(-4, -10 + bob, 8, 20);
    ctx.fillRect(-8, -4 + bob, 16, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-2, -4 + bob, 4, 4);
  } else {
    ctx.fillStyle = '#0c0a09';
    ctx.fillRect(-9, -9 + bob, 18, 18);
    ctx.fillStyle = meta.color;
    ctx.fillRect(-8, -8 + bob, 16, 16);
    ctx.fillStyle = '#1c1917';
    ctx.fillRect(-6, -6 + bob, 12, 12);
    ctx.fillStyle = drop.iconColor || meta.color;
    ctx.fillRect(-4, -4 + bob, 8, 8);
  }

  if (showLabel && drop.label) {
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    const txt = drop.qty > 1 && drop.kind === 'item' ? `${drop.label} x${drop.qty}` : drop.label;
    ctx.fillStyle = '#0c0a09';
    ctx.fillText(txt, 1, -14 + bob);
    ctx.fillStyle = meta.color;
    ctx.fillText(txt, 0, -15 + bob);
  }

  ctx.restore();
}

export function drawPortal(ctx, portal, camX, camY, time) {
  const x = Math.floor(portal.x - camX);
  const y = Math.floor(portal.y - camY);

  ctx.save();
  ctx.translate(x, y);

  const step = Math.floor(time * 8) % 4;
  const primary = portal.fromMapBoss ? '#f43f5e' : '#2dd4bf';

  const beam = ctx.createLinearGradient(0, 0, 0, -96);
  beam.addColorStop(0, portal.fromMapBoss ? 'rgba(244,63,94,0.48)' : 'rgba(45,212,191,0.48)');
  beam.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = beam;
  ctx.fillRect(-15, -96, 30, 96);

  ctx.strokeStyle = primary;
  ctx.lineWidth = 4;
  ctx.strokeRect(-28 - step, -28 - step, 56 + step * 2, 56 + step * 2);

  ctx.fillStyle = portal.fromMapBoss ? 'rgba(244, 63, 94, 0.28)' : 'rgba(45, 212, 191, 0.28)';
  ctx.fillRect(-20, -20, 40, 40);
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 2;
  ctx.strokeRect(-20 + step, -20 + step, 40 - step * 2, 40 - step * 2);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-6, -6, 12, 12);

  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0c0a09';
  ctx.fillText('EXTRACTION PORTAL [E]', 1, -41);
  ctx.fillStyle = '#fef08a';
  ctx.fillText('EXTRACTION PORTAL [E]', 0, -42);

  ctx.restore();
}
