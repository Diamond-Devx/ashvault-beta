import { gameState, canContainerAcceptItem, addItemPartialToContainer } from './gameState.js';
import { RARITY_META } from './config.js';
import { audio } from './audio.js';
import { LightingSystem } from './lighting.js';
import {
  drawWastelandGround,
  drawBuildingWall,
  drawDoorways,
  drawWorldProp,
  drawInteractable,
  drawBuildingRoofs,
  drawGroundHazards,
  drawPlayer,
  drawPlayerOverheadBar,
  drawMonster,
  drawLootDrop,
  drawPortal,
} from './sprites.js';
import { Player } from '../entities/player.js';
import { Monster } from '../entities/monster.js';
import { Projectile } from '../entities/projectile.js';
import { ExtractionPortal } from '../entities/portal.js';
import { ParticleSystem } from '../entities/particle.js';
import { generateWastelandMap, SpawnSystem } from '../systems/spawnSystem.js';
import { performPlayerAttack, updateProjectilesAndCollisions } from '../systems/combatSystem.js';
import { rollMonsterLoot, rollContainerLoot } from '../systems/lootSystem.js';
import { phaseHooks } from '../systems/phaseHooks.js';

const INTERACT_PROMPTS = {
  crate: '[E] Loot Salvage Crate',
  military_locker: '[E] Breach Military Locker',
  med_cabinet: '[E] Search Medical Cabinet',
  lore_terminal: '[E] Read Vault Lore Terminal',
  merchant: '[E] Trade with Wasteland Merchant (Skills & Supplies)',
};

/**
 * Ray-casts the player's tactical flashlight cone against solid building/interior walls.
 * Rays entering through doorways continue inside buildings until hitting an interior wall or maxDist!
 */
export function computeFlashlightPolygon(ox, oy, aimAngle, maxDist, halfAngle, obstacles, rayCount = 48) {
  const blockers = [];
  const minX = ox - maxDist - 24;
  const maxX = ox + maxDist + 24;
  const minY = oy - maxDist - 24;
  const maxY = oy + maxDist + 24;

  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i];
    if (o.kind !== 'building_wall' && o.kind !== 'interior_wall' && o.kind !== 'ruin_wall') continue;
    if (o.x + o.w < minX || o.x > maxX || o.y + o.h < minY || o.y > maxY) continue;
    blockers.push(o);
  }

  const poly = [{ x: ox, y: oy }];
  for (let r = 0; r <= rayCount; r++) {
    const ang = aimAngle - halfAngle + (r / rayCount) * (halfAngle * 2);
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);
    const invX = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
    const invY = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;

    let bestT = maxDist;
    for (let j = 0; j < blockers.length; j++) {
      const b = blockers[j];
      const tx1 = (b.x - ox) * invX;
      const tx2 = (b.x + b.w - ox) * invX;
      const tminX = Math.min(tx1, tx2);
      const tmaxX = Math.max(tx1, tx2);

      const ty1 = (b.y - oy) * invY;
      const ty2 = (b.y + b.h - oy) * invY;
      const tminY = Math.min(ty1, ty2);
      const tmaxY = Math.max(ty1, ty2);

      const tEnter = Math.max(tminX, tminY);
      const tExit = Math.min(tmaxX, tmaxY);
      if (tExit >= 0 && tEnter <= tExit && tEnter >= 0 && tEnter < bestT) {
        bestT = tEnter;
      }
    }

    const hitT = bestT < maxDist ? Math.min(maxDist, bestT + 2) : maxDist;
    poly.push({ x: ox + dx * hitT, y: oy + dy * hitT });
  }
  return poly;
}

export class RunEngine {
  constructor(canvas, input, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.input = input;
    this.callbacks = callbacks;

    this.running = false;
    this.paused = false;
    this.rafId = null;
    this.lastTime = 0;

    this.run = null;
    this.camera = { x: 0, y: 0 };
    this.lighting = new LightingSystem();

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
    this.viewW = w;
    this.viewH = h;
  }

  startRun(zoneId, difficultyKey) {
    const zoneDef = gameState.zonesById.get(zoneId);
    if (!zoneDef) throw new Error(`Unknown zone: ${zoneId}`);
    const diffScalars =
      (zoneDef.difficulties && zoneDef.difficulties[difficultyKey]) || {
        label: 'Standard',
        hpMult: 1,
        dmgMult: 1,
        spawnRateMult: 1,
        banknoteMult: 1,
        lootMult: 1,
      };

    const worldW = zoneDef.mapWidth;
    const worldH = zoneDef.mapHeight;
    const world = generateWastelandMap(worldW, worldH, zoneDef);

    const equipment = structuredClone(gameState.save.equipment);
    const runBag = structuredClone(gameState.save.runBag);
    const player = new Player(worldW / 2, worldH / 2, equipment);

    const run = {
      zoneDef,
      difficultyKey,
      diffScalars,
      worldW,
      worldH,
      world,
      obstacles: world.obstacles,
      player,
      runBag,
      runBagCapacity: gameState.save.runBagCapacity,
      monsters: [],
      projectiles: [],
      hazards: [],
      lootDrops: [],
      portals: [],
      particles: new ParticleSystem(),
      spawnSystem: new SpawnSystem(zoneDef, diffScalars),
      elapsed: 0,
      screenShake: 0,
      monstersSlain: 0,
      minibossesDefeated: 0,
      mapBossesDefeated: 0,
      banknotesEarned: 0,
      soulGemsEarned: 0,
      poisDiscovered: 1, // Insertion Pad starts discovered
      totalPois: world.pois.length,
      currentLocation: world.pois[0]?.shortName || 'VAULT 04 PAD',
      lootLog: [],
      nearbyInteractable: null,
      flashlightPoly: null,
      ended: false,
      onAnnouncement: (msg, kind) => this.callbacks.onAnnouncement(msg, kind),
      onMonsterKilled: (monster) => this._handleMonsterKilled(monster),
    };

    this.run = run;
    gameState.activeRun = run;
    this.running = true;
    this.paused = false;
    this.input.blocked = false;
    this.input.clearAll();

    this.camera.x = player.x - this.viewW / 2;
    this.camera.y = player.y - this.viewH / 2;

    phaseHooks.emit('onRunStarted', { run });
    const startMsg =
      zoneDef.id === 'challenge'
        ? `CHALLENGER'S CITADEL: Elite-only hostiles! 1.5× Boss Loot — Defeat Bosses to extract (Quit = Death).`
        : zoneDef.id === 'endless'
        ? `ENDLESS EXPANSE: 5880×5880 Frontier — Defeat 6 Minibosses or 1 Map Boss to open an exit (+5% Rare & Cosmetics).`
        : zoneDef.id === 'foundry'
        ? `SCORCHED FOUNDRY: 2× Scrap & Material yields! Raid 9 refineries & defeat ${zoneDef.minibossesForMapBoss} Minibosses.`
        : `EXPEDITION STARTED: Explore ruined buildings, raid POIs & defeat ${zoneDef.minibossesForMapBoss || 12} Minibosses.`;
    this.callbacks.onAnnouncement(startMsg, zoneDef.id === 'challenge' ? 'boss' : 'info');

    this.lastTime = performance.now();
    this._loop(this.lastTime);
  }

  stop() {
    this.running = false;
    this.paused = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.run = null;
    gameState.activeRun = null;
  }

  setPaused(paused) {
    this.paused = paused;
    this.input.blocked = paused;
    if (paused) {
      this.input.mouse.down = false;
    }
  }

  handlePushForwardFromPortal(portal) {
    if (!this.run || !portal) return { portalRemoved: false, nextType: null, delaySec: 0 };
    const run = this.run;

    if (!portal.fromMapBoss) {
      run.portals = run.portals.filter((p) => p.uid !== portal.uid);
      if (run.nearbyInteractable?.type === 'portal' && run.nearbyInteractable.entity?.uid === portal.uid) {
        run.nearbyInteractable = null;
      }

      run.particles.burst(portal.x, portal.y, '#2dd4bf', 24, 200);
      run.particles.shockwave(portal.x, portal.y, 72, '#2dd4bf');
      run.particles.floatText(portal.x, portal.y - 24, 'PORTAL COLLAPSED', '#2dd4bf', 14);
      audio.portalClose();

      const delaySec = run.spawnSystem.nextBossDelaySec || 30.0;
      run.spawnSystem.resumeAfterPushForward(run, delaySec);
      return {
        portalRemoved: true,
        nextType: run.spawnSystem.pendingBossType,
        delaySec,
      };
    }

    // Map Boss portal remains open so the player isn't soft-locked if they keep scavenging
    portal.interactCooldown = 2.0;
    return { portalRemoved: false, nextType: null, delaySec: 0 };
  }

  useQuickConsumable(slotIndex) {
    if (!this.run || this.paused) return false;
    const consumables = this.run.runBag.filter((inst) => {
      const def = gameState.itemsById.get(inst.itemId);
      return def && def.category === 'consumable';
    });
    const inst = consumables[slotIndex];
    if (!inst) return false;
    return this.consumeBagItemByUid(inst.uid);
  }

  consumeBagItemByUid(uid) {
    if (!this.run) return false;
    const idx = this.run.runBag.findIndex((it) => it.uid === uid);
    if (idx === -1) return false;
    const inst = this.run.runBag[idx];
    const def = gameState.itemsById.get(inst.itemId);
    if (!def || def.category !== 'consumable') return false;

    const ok = this.run.player.applyConsumable(def);
    if (ok) {
      inst.qty -= 1;
      if (inst.qty <= 0) {
        this.run.runBag.splice(idx, 1);
      }
      this.run.particles.floatText(this.run.player.x, this.run.player.y - 26, `Used ${def.name}`, '#4ade80', 12);
      return true;
    }
    return false;
  }

  _loop(now) {
    if (!this.running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (!this.paused && this.run && !this.run.ended) {
      this._update(dt);
    }

    if (this.run) {
      this._render();
      this.callbacks.onHudTick(this.run);
    }

    this.input.endFrame();
    this.rafId = requestAnimationFrame((t) => this._loop(t));
  }

  _update(dt) {
    const run = this.run;
    const { player, monsters, lootDrops, portals, obstacles, particles, worldW, worldH, world } = run;
    run.elapsed += dt;
    if (run.screenShake > 0) run.screenShake = Math.max(0, run.screenShake - 28 * dt);

    // Quick keys 1-4 for food/drinks
    if (this.input.wasPressed('Digit1')) this.useQuickConsumable(0);
    if (this.input.wasPressed('Digit2')) this.useQuickConsumable(1);
    if (this.input.wasPressed('Digit3')) this.useQuickConsumable(2);
    if (this.input.wasPressed('Digit4')) this.useQuickConsumable(3);

    // Update player
    player.update(dt, this.input, this.camera, worldW, worldH, obstacles, (pl, weaponDef) => {
      performPlayerAttack(pl, weaponDef, run);
    });

    // Drain player FX events (footstep dust, brass shell casings, sweat drops, reloads, emotes!)
    if (player.fxQueue && player.fxQueue.length > 0) {
      while (player.fxQueue.length > 0) {
        const fx = player.fxQueue.shift();
        if (fx.type === 'dust') particles.dust(fx.x, fx.y, fx.count, fx.color);
        else if (fx.type === 'casing') particles.casing(fx.x, fx.y, fx.angle);
        else if (fx.type === 'sweat') particles.sweat(fx.x, fx.y);
        else if (fx.type === 'emote') particles.burst(fx.x, fx.y - 10, '#fef08a', 8, 95);
        else if (fx.type === 'reload_start') particles.burst(fx.x, fx.y + 4, '#64748b', 4, 65);
        else if (fx.type === 'reload_done') {
          particles.burst(fx.x, fx.y - 6, '#38bdf8', 6, 85);
          particles.floatText(fx.x, fx.y - 36, 'RELOADED', '#bae6fd', 11);
        }
      }
    }

    // Update Fog-of-War exploration grid (160px cells)
    const fogCellX = Math.floor(player.x / 160);
    const fogCellY = Math.floor(player.y / 160);
    for (let fy = fogCellY - 1; fy <= fogCellY + 1; fy++) {
      for (let fx = fogCellX - 1; fx <= fogCellX + 1; fx++) {
        world.fogVisited.add(`${fx},${fy}`);
      }
    }

    // Update POI discovery & current location readout
    let activeLoc = 'ASH WASTELAND';
    const tileX = Math.floor(player.x / world.tileSize);
    const tileY = Math.floor(player.y / world.tileSize);
    if (world.roads.hRows.includes(tileY) || world.roads.vCols.includes(tileX)) {
      activeLoc = 'RUINED HIGHWAY';
    }
    for (const poi of world.pois) {
      const dist = Math.hypot(player.x - poi.x, player.y - poi.y);
      if (dist <= poi.radius) {
        activeLoc = poi.shortName;
        if (!poi.discovered) {
          poi.discovered = true;
          run.poisDiscovered += 1;
          const bonus = Math.round((poi.rewardBanknotes || 25) * (run.diffScalars.banknoteMult || 1));
          run.banknotesEarned += bonus;
          audio.pickup(true);
          particles.floatText(player.x, player.y - 34, `DISCOVERED! +${bonus} ฿`, '#fbbf24', 14);
          this.callbacks.onAnnouncement(`LANDMARK DISCOVERED: ${poi.name} (+${bonus} Banknotes)`, 'portal');
        }
      }
    }
    run.currentLocation = activeLoc;

    // Building Roof Visibility:
    // - Inside a building: roof smoothly fades completely (0.0) so you see the whole interior normally.
    // - Outside a building: roof stays opaque (1.0), and ONLY the ray-casted flashlight beam slices open
    //   a view into the interior along the exact light path through doorways!
    for (const b of world.buildings) {
      const inside =
        player.x >= b.x + 8 &&
        player.x <= b.x + b.w - 8 &&
        player.y >= b.y + 8 &&
        player.y <= b.y + b.h - 8;
      b.playerInside = inside;
      const targetAlpha = inside ? 0 : 1;
      b.roofAlpha += (targetAlpha - b.roofAlpha) * Math.min(1, 10 * dt);
    }

    // Ray-cast tactical flashlight cone against building & interior walls
    run.flashlightPoly = computeFlashlightPolygon(player.x, player.y, player.aimAngle, 360, 0.44, obstacles, 48);

    // Update spawner
    run.spawnSystem.update(dt, run);

    // Update monsters
    const enemyCallbacks = {
      spawnEnemyProjectile: (monster, angle, speed, damage, opts = {}) => {
        run.projectiles.push(
          new Projectile({
            x: monster.x + Math.cos(angle) * (monster.radius + 6),
            y: monster.y + Math.sin(angle) * (monster.radius + 6),
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            damage,
            owner: 'enemy',
            color: opts.color || (monster.tier === 'mapBoss' ? '#f43f5e' : '#fb923c'),
            radius: opts.radius || (monster.tier === 'mapBoss' ? 6 : 4),
            range: opts.range || 460,
            lobHeight: opts.lobHeight || 0,
          })
        );
      },
      onEnemyMeleeHit: (monster, damage) => {
        const dealt = player.takeDamage(damage);
        if (dealt > 0) {
          particles.burst(player.x, player.y, '#ef4444', 7, 130);
          particles.floatText(player.x, player.y - 24, `-${dealt}`, '#f87171', 14);
          run.screenShake = Math.max(run.screenShake, 7);
        }
      },
      onBossSlam: (monster, radius, damage) => {
        particles.burst(monster.x, monster.y, '#f59e0b', 20, 230);
        particles.shockwave(monster.x, monster.y, radius, '#f59e0b');
        run.screenShake = Math.max(run.screenShake, 10);
        if (Math.hypot(player.x - monster.x, player.y - monster.y) <= radius + player.radius) {
          const dealt = player.takeDamage(damage);
          if (dealt > 0) {
            particles.floatText(player.x, player.y - 26, `-${dealt}`, '#f87171', 15);
          }
        }
      },
      onQuirkSlam: (monster, radius, damage) => {
        particles.burst(monster.x, monster.y, monster.accent || '#fb923c', 14, 180);
        particles.shockwave(monster.x, monster.y, radius, monster.accent || '#fb923c');
        run.screenShake = Math.max(run.screenShake, monster.tier === 'miniboss' || monster.tier === 'mapBoss' ? 9 : 5);
        if (Math.hypot(player.x - monster.x, player.y - monster.y) <= radius + player.radius) {
          const dealt = player.takeDamage(damage);
          if (dealt > 0) {
            particles.floatText(player.x, player.y - 26, `-${dealt}`, '#f87171', 14);
          }
        }
      },
      onDustPuff: (x, y, count, color) => {
        particles.dust(x, y, count, color);
      },
      onSpark: (x, y, color, count) => {
        particles.burst(x, y, color, count, 115);
      },
      onQuirkSound: (kind) => {
        if (kind === 'leap' && audio.leap) audio.leap();
        else if (kind === 'burrow' && audio.burrow) audio.burrow();
        else if (kind === 'blink' && audio.blink) audio.blink();
        else if (kind === 'dizzy' && audio.dizzy) audio.dizzy();
      },
      onBossEnraged: (monster, label = 'ENRAGED!') => {
        particles.burst(monster.x, monster.y, '#f43f5e', 28, 230);
        particles.shockwave(monster.x, monster.y, monster.radius + 84, '#f43f5e');
        particles.floatText(monster.x, monster.y - monster.radius - 18, label, '#f43f5e', 16);
        run.screenShake = Math.max(run.screenShake, 10);
        audio.bossAlert();
        if (label.includes('OVERDRIVE')) {
          this.callbacks.onAnnouncement(`${monster.name.toUpperCase()} ENTERED PHASE 3 OVERDRIVE!`, 'boss');
        }
      },
      spawnHazard: (x, y, radius, delay, damage, color) => {
        run.hazards.push({
          x: Math.max(40, Math.min(worldW - 40, x)),
          y: Math.max(40, Math.min(worldH - 40, y)),
          radius,
          timer: delay,
          duration: delay,
          damage,
          color: color || '#f97316',
        });
      },
      onBossSummon: (monster, summonId, count) => {
        const sDef = gameState.monstersById.get(summonId);
        if (!sDef) return;
        particles.burst(monster.x, monster.y, '#c084fc', 18, 170);
        particles.shockwave(monster.x, monster.y, monster.radius + 54, '#c084fc');
        particles.floatText(monster.x, monster.y - monster.radius - 16, 'REINFORCEMENTS!', '#c084fc', 14);
        for (let s = 0; s < count; s++) {
          const ang = (Math.PI * 2 * s) / count + Math.random() * 0.5;
          const sx = Math.max(80, Math.min(worldW - 80, monster.x + Math.cos(ang) * 76));
          const sy = Math.max(80, Math.min(worldH - 80, monster.y + Math.sin(ang) * 76));
          const add = new Monster(sDef, sx, sy, run.diffScalars);
          add.alert();
          monsters.push(add);
        }
      },
    };

    for (let i = monsters.length - 1; i >= 0; i--) {
      const m = monsters[i];
      if (m.dead) {
        monsters.splice(i, 1);
        continue;
      }
      // Keep distant monsters dormant until player is within 950px (or always active for MapBoss!)
      const distToPlayer = Math.hypot(m.x - player.x, m.y - player.y);
      if (distToPlayer < 950 || m.tier === 'mapBoss') {
        m.update(dt, player, worldW, worldH, obstacles, enemyCallbacks, run.elapsed);
      }
    }

    // Update projectiles & combat collisions
    updateProjectilesAndCollisions(dt, run);

    // Update Boss Meteor / Artillery ground hazards
    for (let i = run.hazards.length - 1; i >= 0; i--) {
      const h = run.hazards[i];
      h.timer -= dt;
      if (h.timer <= 0) {
        particles.burst(h.x, h.y, h.color || '#f97316', 18, 220);
        particles.shockwave(h.x, h.y, h.radius, h.color || '#f97316');
        run.screenShake = Math.max(run.screenShake, 8);
        if (Math.hypot(player.x - h.x, player.y - h.y) <= h.radius + player.radius * 0.6) {
          const dealt = player.takeDamage(h.damage);
          if (dealt > 0) {
            particles.floatText(player.x, player.y - 26, `-${dealt}`, '#f87171', 15);
          }
        }
        run.hazards.splice(i, 1);
      }
    }

    // Update loot drops & auto-pickup (respects full bag: un-accepted items remain on ground!)
    for (let i = lootDrops.length - 1; i >= 0; i--) {
      const d = lootDrops[i];
      const isCurrency = d.kind === 'banknotes' || d.kind === 'soulgem';
      const canAccept = isCurrency || canContainerAcceptItem(run.runBag, run.runBagCapacity, d.itemId);
      const { touched, blockedByFull } = d.update(dt, player, canAccept);

      if (blockedByFull && d.warnCooldown <= 0) {
        d.warnCooldown = 2.0;
        particles.floatText(d.x, d.y - 18, 'BAG FULL! [Tab]', '#f87171', 11);
      }

      if (touched) {
        if (d.kind === 'banknotes') {
          run.banknotesEarned += d.qty;
          particles.floatText(player.x, player.y - 22, `+${d.qty} ฿`, '#4ade80', 13);
          audio.pickup(false);
          lootDrops.splice(i, 1);
        } else if (d.kind === 'soulgem') {
          run.soulGemsEarned += d.qty;
          run.lootLog.push({ name: 'SoulGem (GemSoul)', tier: 'soulgem', qty: d.qty });
          particles.floatText(player.x, player.y - 26, `+1 SOULGEM!`, '#e879f9', 16);
          audio.pickup(true);
          this.callbacks.onAnnouncement('ULTRA-RARE DROP: SoulGem (GemSoul) acquired!', 'rare');
          lootDrops.splice(i, 1);
        } else {
          const { added, remaining } = addItemPartialToContainer(run.runBag, run.runBagCapacity, d.itemId, d.qty);
          if (added > 0) {
            const highTier = ['very_rare', 'artifact', 'dimensional', 'secret_relic'].includes(d.tier);
            run.lootLog.push({ name: d.label, tier: d.tier, qty: added });
            particles.floatText(
              player.x,
              player.y - 22,
              `+${added > 1 ? `${added}x ` : ''}${d.label}`,
              RARITY_META[d.tier]?.color || '#e5e7eb',
              highTier ? 14 : 12
            );
            audio.pickup(highTier);
            if (['artifact', 'dimensional', 'secret_relic'].includes(d.tier)) {
              this.callbacks.onAnnouncement(`${RARITY_META[d.tier].label.toUpperCase()} LOOTED: ${d.label}`, 'rare');
            }
          }
          if (remaining <= 0) {
            lootDrops.splice(i, 1);
          } else {
            // Keep remaining uncollected quantity right on the ground!
            d.qty = remaining;
            if (d.warnCooldown <= 0) {
              d.warnCooldown = 2.0;
              particles.floatText(player.x, player.y - 30, 'BAG FULL! Left on ground', '#f87171', 12);
            }
          }
        }
      }
    }

    // Detect nearest interactable (Portals first, then Containers & Lore Terminals)
    run.nearbyInteractable = null;
    for (const p of portals) {
      p.update(dt);
      if (p.isPlayerNear(player)) {
        run.nearbyInteractable = { type: 'portal', entity: p, prompt: '[E] Open Extraction Portal' };
      }
    }

    if (!run.nearbyInteractable) {
      for (const item of world.interactables) {
        if (item.opened) continue;
        const cx = item.x + item.w / 2;
        const cy = item.y + item.h / 2;
        if (Math.hypot(player.x - cx, player.y - cy) <= 58) {
          run.nearbyInteractable = {
            type: 'container',
            entity: item,
            prompt: INTERACT_PROMPTS[item.kind] || '[E] Scavenge',
          };
          break;
        }
      }
    }

    // Handle [E] Interaction
    if (this.input.wasPressed('KeyE') && run.nearbyInteractable) {
      if (run.nearbyInteractable.type === 'portal') {
        const portal = run.nearbyInteractable.entity;
        if (portal.interactCooldown <= 0) {
          this.setPaused(true);
          this.callbacks.onPortalInteract(portal, run);
        }
      } else if (run.nearbyInteractable.type === 'container') {
        const obj = run.nearbyInteractable.entity;
        if (obj.kind === 'merchant') {
          this.setPaused(true);
          if (this.callbacks.onMerchantInteract) {
            this.callbacks.onMerchantInteract(obj, run);
          }
          return;
        }
        obj.opened = true;
        const ox = obj.x + obj.w / 2;
        const oy = obj.y + obj.h / 2;

        if (obj.kind === 'lore_terminal') {
          const bounty = Math.round(20 * (run.diffScalars.banknoteMult || 1));
          run.banknotesEarned += bounty;
          audio.pickup(true);
          particles.burst(ox, oy, '#22d3ee', 12, 110);
          particles.floatText(ox, oy - 18, `DATA RECOVERED +${bounty} ฿`, '#22d3ee', 13);
          this.callbacks.onAnnouncement(obj.loreText, 'portal');
        } else {
          const drops = rollContainerLoot(obj.kind, ox, oy, run.diffScalars, run.zoneDef);
          run.lootDrops.push(...drops);
          particles.burst(ox, oy, obj.kind === 'military_locker' ? '#a3e635' : '#fbbf24', 12, 120);
          audio.pickup(obj.kind === 'military_locker');
          if (run.runBag.length >= run.runBagCapacity) {
            this.callbacks.onAnnouncement('RUN BAG FULL — Uncollected items stay on the ground. Press [Tab] to make space.', 'warning');
          }
        }
      }
    }

    // Update particles
    particles.update(dt);

    // Smooth camera follow
    const targetCamX = player.x - this.viewW / 2;
    const targetCamY = player.y - this.viewH / 2;
    this.camera.x += (targetCamX - this.camera.x) * Math.min(1, 10 * dt);
    this.camera.y += (targetCamY - this.camera.y) * Math.min(1, 10 * dt);
    this.camera.x = Math.max(-40, Math.min(worldW - this.viewW + 40, this.camera.x));
    this.camera.y = Math.max(-40, Math.min(worldH - this.viewH + 40, this.camera.y));

    // Check player death
    if (player.hp <= 0 && !run.ended) {
      run.ended = true;
      audio.death();
      this.setPaused(true);
      this.callbacks.onPlayerDeath(run);
    }
  }

  _handleMonsterKilled(monster) {
    const run = this.run;
    run.monstersSlain += 1;
    run.particles.burst(monster.x, monster.y, monster.accent, monster.tier === 'mapBoss' ? 32 : 14, 180);

    // Leave persistent pixel combat splat decal on ground (cap at 120 decals)
    if (run.world.decals.length < 140) {
      run.world.decals.push({
        kind: 'splat',
        x: monster.x,
        y: monster.y,
        color: monster.tier === 'mapBoss' ? 'rgba(168, 85, 247, 0.5)' : 'rgba(127, 29, 29, 0.5)',
      });
    }

    const drops = rollMonsterLoot(monster, run.zoneDef, run.diffScalars, run.player.stats);
    run.lootDrops.push(...drops);

    if (monster.tier === 'miniboss') {
      run.minibossesDefeated += 1;
      const target = run.zoneDef.minibossesForMapBoss || 12;
      const isEndless = run.zoneDef.extractionRule === 'endless_6_miniboss_or_1_boss';
      const exitInterval = run.zoneDef.exitMinibossCount || 6;
      const shouldOpenPortal = !isEndless || run.minibossesDefeated % exitInterval === 0;

      if (shouldOpenPortal) {
        const portal = new ExtractionPortal(monster.x, monster.y, {
          fromMapBoss: false,
          sourceName: monster.name,
        });
        run.portals.push(portal);
        run.spawnSystem.pauseForExtractionChoice(run);
        audio.portalOpen();
        const nextHint =
          run.minibossesDefeated >= target && !run.spawnSystem.mapBossSpawned
            ? 'Press [E] at Portal to Extract or Push Forward for the MAP BOSS.'
            : 'Press [E] at Portal to Extract or Push Forward.';
        this.callbacks.onAnnouncement(
          `MINIBOSS SLAIN (${run.minibossesDefeated}/${target}) — Extraction Portal Opened! ${nextHint}`,
          'portal'
        );
      } else {
        const toExit = exitInterval - (run.minibossesDefeated % exitInterval);
        run.spawnSystem.resumeAfterPushForward(run, 18.0);
        this.callbacks.onAnnouncement(
          `MINIBOSS SLAIN (${run.minibossesDefeated}) — Defeat ${toExit} more for an Endless Exit Portal! Next in 18s.`,
          'warning'
        );
      }
    } else if (monster.tier === 'mapBoss') {
      run.mapBossesDefeated += 1;
      const portal = new ExtractionPortal(monster.x, monster.y, {
        fromMapBoss: true,
        sourceName: monster.name,
      });
      run.portals.push(portal);
      audio.portalOpen();
      this.callbacks.onAnnouncement(
        `MAP BOSS DEFEATED: ${monster.name}! Sovereign Extraction Portal Opened!`,
        'boss'
      );
    }

    phaseHooks.emit('onMonsterKilled', { monster, run });
  }

  _render() {
    const ctx = this.ctx;
    const run = this.run;
    const shakeX = run.screenShake > 0 ? Math.round((Math.random() - 0.5) * run.screenShake) : 0;
    const shakeY = run.screenShake > 0 ? Math.round((Math.random() - 0.5) * run.screenShake) : 0;
    const camX = Math.floor(this.camera.x + shakeX);
    const camY = Math.floor(this.camera.y + shakeY);

    ctx.imageSmoothingEnabled = false;

    // 1. Pixel-art wasteland ground, roads, interior floors & ground decals
    drawWastelandGround(ctx, run.world, camX, camY, this.viewW, this.viewH, run.worldW, run.worldH, run.elapsed);

    // 1b. Doorway ground thresholds & open door leaves
    drawDoorways(ctx, run.world.doors, camX, camY, this.viewW, this.viewH, run.elapsed, 'ground');

    // 1c. Ground impact shockwave rings & Boss Meteor Hazard targets (flat on terrain)
    run.particles.drawGroundRings(ctx, camX, camY);
    drawGroundHazards(ctx, run.hazards, camX, camY, run.elapsed);

    // 2. Extraction Portals & Ground Loot Drops
    for (const portal of run.portals) {
      drawPortal(ctx, portal, camX, camY, run.elapsed);
    }
    for (const drop of run.lootDrops) {
      const near = Math.hypot(drop.x - run.player.x, drop.y - run.player.y) <= 96;
      drawLootDrop(ctx, drop, camX, camY, run.elapsed, near);
    }

    // 3. TRUE Y-SORTED 2.5D DEPTH PASS (Walls, Props, Containers, Monsters & Player!)
    // Ensures natural foreground/background occlusion as you weave behind trees, cars, crates, walls & bosses.
    const yQueue = [];

    for (const obs of run.obstacles) {
      if (obs.kind !== 'building_wall' && obs.kind !== 'ruin_wall' && obs.kind !== 'interior_wall') continue;
      if (
        obs.x + obs.w < camX - 48 ||
        obs.x > camX + this.viewW + 48 ||
        obs.y + obs.h < camY - 48 ||
        obs.y > camY + this.viewH + 48
      ) {
        continue;
      }
      yQueue.push({ sortY: obs.y + obs.h, type: 'wall', ref: obs });
    }

    for (const prop of run.world.props) {
      if (
        prop.x + prop.w < camX - 80 ||
        prop.x > camX + this.viewW + 80 ||
        prop.y + prop.h < camY - 80 ||
        prop.y > camY + this.viewH + 80
      ) {
        continue;
      }
      yQueue.push({ sortY: prop.y + prop.h, type: 'prop', ref: prop });
    }

    for (const item of run.world.interactables) {
      if (
        item.x + item.w < camX - 48 ||
        item.x > camX + this.viewW + 48 ||
        item.y + item.h < camY - 48 ||
        item.y > camY + this.viewH + 48
      ) {
        continue;
      }
      yQueue.push({ sortY: item.y + item.h, type: 'interactable', ref: item });
    }

    for (const m of run.monsters) {
      if (m.dead) continue;
      if (m.x < camX - 96 || m.x > camX + this.viewW + 96 || m.y < camY - 96 || m.y > camY + this.viewH + 96) {
        continue;
      }
      yQueue.push({ sortY: m.y + m.radius * 0.55, type: 'monster', ref: m });
    }

    yQueue.push({ sortY: run.player.y + run.player.radius * 0.55, type: 'player', ref: run.player });

    yQueue.sort((a, b) => a.sortY - b.sortY);

    for (const entry of yQueue) {
      if (entry.type === 'wall') drawBuildingWall(ctx, entry.ref, camX, camY);
      else if (entry.type === 'prop') drawWorldProp(ctx, entry.ref, camX, camY, run.elapsed);
      else if (entry.type === 'interactable') drawInteractable(ctx, entry.ref, camX, camY, run.elapsed);
      else if (entry.type === 'monster') drawMonster(ctx, entry.ref, camX, camY, run.elapsed);
      else if (entry.type === 'player') drawPlayer(ctx, entry.ref, camX, camY, run.elapsed);
    }

    // 9. Projectiles
    for (const p of run.projectiles) {
      p.draw(ctx, camX, camY);
    }

    // 10. Opaque Building Roofs (sliced open ONLY along the ray-casted flashlight beam when outside;
    //     fully hidden when standing inside the building!)
    drawBuildingRoofs(ctx, run.world.buildings, camX, camY, this.viewW, this.viewH, run.flashlightPoly);

    // 10b. Glowing Overhead Doorway / Gate Indicators (visible even when roof is on!)
    drawDoorways(ctx, run.world.doors, camX, camY, this.viewW, this.viewH, run.elapsed, 'overhead');

    // 11. Dynamic Lighting, Ray-Casted Tactical Flashlight Cone, Campfire/Portal Glow & Shadows
    this.lighting.render(ctx, run, camX, camY, this.viewW, this.viewH);

    // 11b. Overhead Player HP, Stamina & Reload Bar (crisp above lighting!)
    drawPlayerOverheadBar(ctx, run.player, camX, camY);

    // 12. World particles & floating combat text (drawn crisp above lighting)
    run.particles.drawWorld(ctx, camX, camY);

    // 13. Ambient Ash Overlay & Subtle Edge Vignette
    run.particles.drawAmbientAsh(ctx, this.viewW, this.viewH);
    const vig = ctx.createRadialGradient(
      this.viewW / 2,
      this.viewH / 2,
      Math.min(this.viewW, this.viewH) * 0.42,
      this.viewW / 2,
      this.viewH / 2,
      Math.max(this.viewW, this.viewH) * 0.78
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(8,6,5,0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // 14. Offscreen Target Indicators (Map Boss / Miniboss / Extraction Portal)
    this._drawOffscreenIndicators(ctx, run, camX, camY);

    // 15. Explorer Minimap (Roads, Buildings, Fog-of-War, Undiscovered '?' POIs)
    this._drawMinimap(ctx, run);
  }

  _drawOffscreenIndicators(ctx, run, camX, camY) {
    const targets = [];
    for (const m of run.monsters) {
      if (m.dead) continue;
      if (m.tier === 'mapBoss') targets.push({ x: m.x, y: m.y, color: '#f43f5e', label: 'BOSS' });
      else if (m.tier === 'miniboss') targets.push({ x: m.x, y: m.y, color: '#f59e0b', label: m.poiName || 'MINIBOSS' });
    }
    for (const p of run.portals) {
      targets.push({ x: p.x, y: p.y, color: '#2dd4bf', label: 'EXIT' });
    }

    const pad = 44;
    for (const t of targets) {
      const sx = t.x - camX;
      const sy = t.y - camY;
      if (sx >= 24 && sx <= this.viewW - 24 && sy >= 24 && sy <= this.viewH - 24) continue;

      const ang = Math.atan2(sy - this.viewH / 2, sx - this.viewW / 2);
      const ix = Math.max(pad, Math.min(this.viewW - pad, this.viewW / 2 + Math.cos(ang) * (this.viewW / 2 - pad)));
      const iy = Math.max(pad + 34, Math.min(this.viewH - pad - 44, this.viewH / 2 + Math.sin(ang) * (this.viewH / 2 - pad)));

      ctx.save();
      ctx.translate(Math.floor(ix), Math.floor(iy));
      ctx.fillStyle = '#0c0a09';
      ctx.fillRect(-6, -6, 12, 12);
      ctx.fillStyle = t.color;
      ctx.fillRect(-4, -4, 8, 8);
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0c0a09';
      ctx.fillText(t.label, 1, -10);
      ctx.fillStyle = t.color;
      ctx.fillText(t.label, 0, -11);
      ctx.restore();
    }
  }

  _drawMinimap(ctx, run) {
    const size = 168;
    const mx = this.viewW - size - 16;
    const my = 16;
    const scaleX = size / run.worldW;
    const scaleY = size / run.worldH;
    const world = run.world;

    ctx.save();
    ctx.fillStyle = 'rgba(13, 11, 9, 0.9)';
    ctx.fillRect(mx, my, size, size);

    // Explored Fog-of-War highlight cells
    ctx.fillStyle = 'rgba(72, 62, 50, 0.35)';
    for (const key of world.fogVisited) {
      const [fx, fy] = key.split(',').map(Number);
      ctx.fillRect(
        mx + fx * 160 * scaleX,
        my + fy * 160 * scaleY,
        Math.ceil(160 * scaleX),
        Math.ceil(160 * scaleY)
      );
    }

    // Main cross highway & inner ring boulevard on minimap
    ctx.fillStyle = 'rgba(110, 110, 120, 0.42)';
    const roadH = world.roads.hRows[0] * world.tileSize * scaleY;
    const roadV = world.roads.vCols[0] * world.tileSize * scaleX;
    ctx.fillRect(mx, my + roadH, size, Math.max(3, world.tileSize * 3 * scaleY));
    ctx.fillRect(mx + roadV, my, Math.max(3, world.tileSize * 3 * scaleX), size);
    if (world.roads.ring) {
      const rg = world.roads.ring;
      const rx = mx + rg.left * world.tileSize * scaleX;
      const ry = my + rg.top * world.tileSize * scaleY;
      const rw = (rg.right - rg.left + rg.width) * world.tileSize * scaleX;
      const rh = (rg.bot - rg.top + rg.width) * world.tileSize * scaleY;
      ctx.strokeStyle = 'rgba(110, 110, 120, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(rx, ry, rw, rh);
    }

    // Building footprints
    for (const b of world.buildings) {
      ctx.fillStyle = b.roofTrim || '#78716c';
      ctx.fillRect(
        mx + b.x * scaleX,
        my + b.y * scaleY,
        Math.max(4, b.w * scaleX),
        Math.max(4, b.h * scaleY)
      );
    }

    // POI markers ('?' for undiscovered landmarks to invite exploration!)
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    for (const poi of world.pois) {
      if (poi.id === 'poi_spawn') continue;
      const px = Math.floor(mx + poi.x * scaleX);
      const py = Math.floor(my + poi.y * scaleY);
      if (!poi.discovered) {
        ctx.fillStyle = '#fef08a';
        ctx.fillText('?', px, py + 3);
      } else {
        ctx.fillStyle = '#4ade80';
        ctx.fillRect(px - 2, py - 2, 4, 4);
      }
    }

    // Unopened containers & Wasteland Merchants on minimap
    for (const it of world.interactables) {
      if (it.opened) continue;
      if (it.kind === 'merchant') {
        const mxPos = Math.floor(mx + it.x * scaleX);
        const myPos = Math.floor(my + it.y * scaleY);
        ctx.fillStyle = '#0c0a09';
        ctx.fillRect(mxPos - 4, myPos - 4, 8, 8);
        ctx.fillStyle = '#4ade80';
        ctx.font = 'bold 9px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('$', mxPos, myPos + 3);
        continue;
      }
      const fx = Math.floor(it.x / 160);
      const fy = Math.floor(it.y / 160);
      if (!world.fogVisited.has(`${fx},${fy}`)) continue;
      ctx.fillStyle = it.kind === 'lore_terminal' ? '#22d3ee' : it.kind === 'military_locker' ? '#a3e635' : '#fbbf24';
      ctx.fillRect(mx + it.x * scaleX - 1, my + it.y * scaleY - 1, 2, 2);
    }

    // Portals
    for (const p of run.portals) {
      ctx.fillStyle = p.fromMapBoss ? '#f43f5e' : '#2dd4bf';
      ctx.fillRect(mx + p.x * scaleX - 3, my + p.y * scaleY - 3, 6, 6);
    }

    // Monsters
    for (const m of run.monsters) {
      if (m.dead) continue;
      if (m.tier === 'mapBoss') {
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(mx + m.x * scaleX - 4, my + m.y * scaleY - 4, 8, 8);
      } else if (m.tier === 'miniboss') {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(mx + m.x * scaleX - 3, my + m.y * scaleY - 3, 6, 6);
      } else {
        const dist = Math.hypot(m.x - run.player.x, m.y - run.player.y);
        if (dist < 620 * (run.player.stats.radarRangeBonus || 1)) {
          ctx.fillStyle = m.tier === 'elite' ? '#fb7185' : 'rgba(239, 68, 68, 0.72)';
          ctx.fillRect(mx + m.x * scaleX - 1, my + m.y * scaleY - 1, 2, 2);
        }
      }
    }

    // Player blip
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(mx + run.player.x * scaleX - 3, my + run.player.y * scaleY - 3, 6, 6);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(mx + run.player.x * scaleX - 2, my + run.player.y * scaleY - 2, 4, 4);

    // Minimap border & label
    ctx.strokeStyle = '#78716c';
    ctx.lineWidth = 2;
    ctx.strokeRect(mx, my, size, size);

    ctx.font = 'bold 10px monospace';
    ctx.fillStyle = '#d6cfc7';
    ctx.textAlign = 'left';
    ctx.fillText(`POIs ${run.poisDiscovered}/${run.totalPois} (?=UNEXPLORED)`, mx + 5, my + size - 6);
    ctx.restore();
  }
}
