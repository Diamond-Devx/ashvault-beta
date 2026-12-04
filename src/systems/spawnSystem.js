import { gameState } from '../core/gameState.js';
import { Monster } from '../entities/monster.js';
import { audio } from '../core/audio.js';
import { generateAdventureWorld } from '../world/worldGen.js';

export function generateWastelandMap(worldW, worldH, zoneDef = null) {
  return generateAdventureWorld(worldW, worldH, zoneDef);
}

/**
 * Paced Location-Based Spawn System
 * - Seeds finite POI garrisons & roadside camps at run start (no endless mob flood!)
 * - Once you clear a building/POI, you get real calm breathing room to loot, explore & prep
 * - Gradual distant reinforcements only trickle in slowly (every 30-42s) far away from the player
 * - Minibosses occupy specific POI strongholds with a breather window between spawns
 */
export class SpawnSystem {
  constructor(zoneDef, diffScalars) {
    this.zoneDef = zoneDef;
    this.diffScalars = diffScalars;
    this.reinforceTimer = 34.0;
    this.minibossCooldown = 6.0;
    this.nextBossDelaySec = 30.0;
    this.awaitingExtractionChoice = false;
    this.bossCountdownActive = false;
    this.pendingBossType = null;
    this.mapBossSpawned = false;
    this.seededPois = false;
  }

  pauseForExtractionChoice(run) {
    const targetMinibosses = this.zoneDef.minibossesForMapBoss || 12;
    this.awaitingExtractionChoice = true;
    this.bossCountdownActive = false;
    this.minibossCooldown = 0;
    this.pendingBossType = run.minibossesDefeated >= targetMinibosses ? 'mapBoss' : 'miniboss';
  }

  resumeAfterPushForward(run, delaySec = this.nextBossDelaySec) {
    const targetMinibosses = this.zoneDef.minibossesForMapBoss || 12;
    this.awaitingExtractionChoice = false;
    this.minibossCooldown = delaySec;
    this.bossCountdownActive = true;
    this.pendingBossType = run.minibossesDefeated >= targetMinibosses ? 'mapBoss' : 'miniboss';
  }

  _isBlocked(x, y, obstacles, pad = 28) {
    for (const obs of obstacles) {
      if (x > obs.x - pad && x < obs.x + obs.w + pad && y > obs.y - pad && y < obs.y + obs.h + pad) {
        return true;
      }
    }
    return false;
  }

  findSpawnNearPoint(cx, cy, worldW, worldH, obstacles, minR = 60, maxR = 220) {
    for (let attempt = 0; attempt < 25; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = minR + Math.random() * (maxR - minR);
      const x = Math.max(80, Math.min(worldW - 80, cx + Math.cos(ang) * dist));
      const y = Math.max(80, Math.min(worldH - 80, cy + Math.sin(ang) * dist));
      if (!this._isBlocked(x, y, obstacles, 30)) return { x, y };
    }
    return {
      x: Math.max(100, Math.min(worldW - 100, cx)),
      y: Math.max(100, Math.min(worldH - 100, cy + 170)),
    };
  }

  /**
   * Populates each named POI with a finite defending patrol so the map feels
   * handcrafted and safe to explore once cleared.
   */
  seedPoiGarrisons(run) {
    if (this.seededPois) return;
    this.seededPois = true;

    const pool = this.zoneDef.enemyPool;
    const elites = pool.filter((p) => {
      const d = gameState.monstersById.get(p);
      return d && d.tier === 'elite';
    });
    const regulars = pool.filter((p) => !elites.includes(p));
    const basePool = regulars.length > 0 ? regulars : elites;
    const extraScale = (this.diffScalars.spawnRateMult || 1) >= 1.15 ? 1 : 0;

    for (const poi of run.world.pois) {
      if (poi.id === 'poi_spawn') continue;
      const count = (poi.kind === 'military' ? 3 : 2) + extraScale;
      for (let i = 0; i < count; i++) {
        const useElite = poi.kind === 'military' && i === 0 && elites.length > 0;
        const id = useElite
          ? elites[Math.floor(Math.random() * elites.length)]
          : basePool[Math.floor(Math.random() * basePool.length)];
        const def = gameState.monstersById.get(id);
        if (!def) continue;
        const pos = this.findSpawnNearPoint(poi.x, poi.y, run.worldW, run.worldH, run.obstacles, 55, 200);
        run.monsters.push(new Monster(def, pos.x, pos.y, this.diffScalars));
      }
    }
  }

  update(dt, run) {
    if (!this.seededPois) {
      this.seedPoiGarrisons(run);
    }

    const { player, monsters, worldW, worldH, obstacles, world } = run;
    const nonSpawnPois = world.pois.filter((p) => p.id !== 'poi_spawn');

    // 1. Slow, gradual reinforcements ONLY at distant POIs (>= 780px away) when population gets low
    const normalCount = monsters.filter((m) => !m.dead && (m.tier === 'normal' || m.tier === 'elite')).length;
    const softCap = Math.round(16 * (this.diffScalars.spawnRateMult || 1));
    this.reinforceTimer -= dt;
    if (this.reinforceTimer <= 0) {
      this.reinforceTimer = Math.max(24, 38 / (this.diffScalars.spawnRateMult || 1));
      if (normalCount < softCap) {
        const distantPois = nonSpawnPois.filter((p) => Math.hypot(p.x - player.x, p.y - player.y) >= 760);
        const pickPoi = distantPois[Math.floor(Math.random() * distantPois.length)];
        if (pickPoi) {
          const pool = this.zoneDef.enemyPool;
          const elites = pool.filter((p) => {
            const d = gameState.monstersById.get(p);
            return d && d.tier === 'elite';
          });
          const regulars = pool.filter((p) => !elites.includes(p));
          const basePool = regulars.length > 0 ? regulars : elites;
          const packSize = Math.min(2, softCap - normalCount);
          for (let i = 0; i < packSize; i++) {
            const eliteChance = Math.min(0.28, 0.06 + run.minibossesDefeated * 0.02);
            const id =
              elites.length > 0 && Math.random() < eliteChance
                ? elites[Math.floor(Math.random() * elites.length)]
                : basePool[Math.floor(Math.random() * basePool.length)];
            const def = gameState.monstersById.get(id);
            if (!def) continue;
            const pos = this.findSpawnNearPoint(pickPoi.x, pickPoi.y, worldW, worldH, obstacles, 60, 190);
            monsters.push(new Monster(def, pos.x, pos.y, this.diffScalars));
          }
        }
      }
    }

    // 2. Paced Miniboss Strongholds (12 Minibosses -> Map Boss)
    // After a Miniboss dies, spawning pauses until the player chooses Push Forward at the Extraction Portal,
    // which collapses the portal and starts a 30s countdown for the next boss!
    if (this.awaitingExtractionChoice) {
      return;
    }

    const targetMinibosses = this.zoneDef.minibossesForMapBoss || 12;
    const activeMiniboss = monsters.find((m) => !m.dead && m.tier === 'miniboss');
    const activeMapBoss = monsters.find((m) => !m.dead && m.tier === 'mapBoss');

    if (run.minibossesDefeated < targetMinibosses) {
      if (!activeMiniboss) {
        this.minibossCooldown -= dt;
        if (this.minibossCooldown <= 0) {
          this.minibossCooldown = 0;
          this.bossCountdownActive = false;
          this.pendingBossType = null;

          const mbPool = this.zoneDef.minibossPool;
          const mbId = mbPool[run.minibossesDefeated % mbPool.length];
          const def = gameState.monstersById.get(mbId);

          // Choose a POI at least 520px away so it never ambushes you unfairly on spawn
          const candidates = nonSpawnPois
            .filter((p) => Math.hypot(p.x - player.x, p.y - player.y) >= 520)
            .sort((a, b) => {
              const da = Math.abs(Math.hypot(a.x - player.x, a.y - player.y) - 820);
              const db = Math.abs(Math.hypot(b.x - player.x, b.y - player.y) - 820);
              return da - db;
            });
          const targetPoi = candidates[Math.floor(Math.random() * Math.min(3, candidates.length))] || nonSpawnPois[0];

          if (def && targetPoi) {
            const pos = this.findSpawnNearPoint(targetPoi.x, targetPoi.y, worldW, worldH, obstacles, 145, 220);
            const mb = new Monster(def, pos.x, pos.y, this.diffScalars);
            mb.poiName = targetPoi.shortName;
            monsters.push(mb);
            run.onAnnouncement(
              `STRONGHOLD SIGNAL: ${mb.name} sighted guarding ${targetPoi.shortName} (${run.minibossesDefeated + 1}/${targetMinibosses})`,
              'warning'
            );
          }
        }
      }
    } else if (!this.mapBossSpawned && !activeMapBoss) {
      this.minibossCooldown -= dt;
      if (this.minibossCooldown <= 0) {
        this.minibossCooldown = 0;
        this.bossCountdownActive = false;
        this.pendingBossType = null;
        this.mapBossSpawned = true;
        const bossDef = gameState.monstersById.get(this.zoneDef.mapBossId);
        if (bossDef) {
          const pos = this.findSpawnNearPoint(player.x, player.y, worldW, worldH, obstacles, 520, 740);
          const boss = new Monster(bossDef, pos.x, pos.y, this.diffScalars);
          monsters.push(boss);
          audio.bossAlert();
          run.onAnnouncement(`ALL ${targetMinibosses} MINIBOSSES SLAIN — MAP BOSS AWAKENS: ${boss.name}!`, 'boss');
        }
      }
    }
  }
}
