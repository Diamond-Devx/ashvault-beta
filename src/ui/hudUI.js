import { getItemDef } from '../core/gameState.js';
import { getItemIconDataUrl } from '../core/itemIcons.js';

export class HudUI {
  constructor(onQuickUse) {
    this.onQuickUse = onQuickUse;
    this.overlay = document.getElementById('hud-overlay');
    this.zoneLabel = document.getElementById('hud-zone-label');
    this.timerEl = document.getElementById('hud-timer');
    this.locationNameEl = document.getElementById('hud-location-name');
    this.poiCountEl = document.getElementById('hud-poi-count');
    this.mbCount = document.getElementById('hud-miniboss-count');
    this.mbFill = document.getElementById('hud-miniboss-fill');
    this.bossStatusEl = document.getElementById('hud-boss-status');
    this.banknotesEl = document.getElementById('hud-banknotes');
    this.soulgemsEl = document.getElementById('hud-soulgems');
    this.bagCountEl = document.getElementById('hud-bag-count');

    this.bossBar = document.getElementById('hud-boss-bar');
    this.bossName = document.getElementById('hud-boss-name');
    this.bossHpText = document.getElementById('hud-boss-hp-text');
    this.bossHpFill = document.getElementById('hud-boss-hp-fill');
    this.spawnCountdownEl = document.getElementById('hud-spawn-countdown');
    this.announcementEl = document.getElementById('hud-announcement');

    this.hpFill = document.getElementById('hud-hp-fill');
    this.hpText = document.getElementById('hud-hp-text');
    this.staFill = document.getElementById('hud-sta-fill');
    this.staText = document.getElementById('hud-sta-text');
    this.fatFill = document.getElementById('hud-fat-fill');
    this.fatText = document.getElementById('hud-fat-text');
    this.ammoRow = document.getElementById('hud-ammo-row');
    this.ammoFill = document.getElementById('hud-ammo-fill');
    this.ammoText = document.getElementById('hud-ammo-text');
    this.buffsEl = document.getElementById('hud-buffs');

    this.interactPrompt = document.getElementById('hud-interact-prompt');
    this.quickbar = document.getElementById('hud-quickbar');

    this._announceTimeout = null;
    this._lastQuickSig = '';
  }

  show() {
    this.overlay.classList.remove('hidden');
  }

  hide() {
    this.overlay.classList.add('hidden');
    this.announcementEl.classList.add('hidden');
    if (this.spawnCountdownEl) this.spawnCountdownEl.classList.add('hidden');
    if (this.bossStatusEl) this.bossStatusEl.classList.add('hidden');
  }

  announce(message, kind = 'info') {
    this.announcementEl.textContent = message;
    this.announcementEl.className = `announcement ${kind}`;
    this.announcementEl.classList.remove('hidden');
    if (this._announceTimeout) clearTimeout(this._announceTimeout);
    this._announceTimeout = setTimeout(() => {
      this.announcementEl.classList.add('hidden');
    }, 4500);
  }

  update(run) {
    const p = run.player;
    const mins = Math.floor(run.elapsed / 60).toString().padStart(2, '0');
    const secs = Math.floor(run.elapsed % 60).toString().padStart(2, '0');

    this.zoneLabel.textContent = `${run.zoneDef.shortName.toUpperCase()} // ${run.difficultyKey.toUpperCase()}`;
    this.timerEl.textContent = `${mins}:${secs}`;
    if (this.locationNameEl) this.locationNameEl.textContent = run.currentLocation || 'ASH WASTELAND';
    if (this.poiCountEl) this.poiCountEl.textContent = `POI ${run.poisDiscovered}/${run.totalPois}`;

    const targetMb = run.zoneDef.minibossesForMapBoss || 12;
    const activeMapBoss = run.monsters.find((m) => !m.dead && m.tier === 'mapBoss');
    const anyActiveMiniboss = run.monsters.find((m) => !m.dead && m.tier === 'miniboss');
    const spawner = run.spawnSystem;

    if (run.mapBossesDefeated > 0) {
      this.mbCount.textContent = `BOSS SLAIN (${run.minibossesDefeated}/${targetMb})`;
    } else if (activeMapBoss) {
      this.mbCount.textContent = `MAP BOSS ACTIVE!`;
    } else if (run.minibossesDefeated >= targetMb) {
      this.mbCount.textContent = `READY (${run.minibossesDefeated}/${targetMb})`;
    } else {
      this.mbCount.textContent = `${run.minibossesDefeated} / ${targetMb}`;
    }
    this.mbFill.style.width = `${Math.min(100, (run.minibossesDefeated / targetMb) * 100)}%`;

    // Boss Spawn Status / Post-Miniboss Portal Choice / 30s Next-Boss Countdown
    if (this.bossStatusEl) {
      if (spawner?.awaitingExtractionChoice) {
        this.bossStatusEl.textContent = 'PORTAL OPEN • [E] EXTRACT / CONTINUE';
        this.bossStatusEl.className = 'objective-status portal';
      } else if (spawner?.bossCountdownActive && spawner.minibossCooldown > 0) {
        const sec = Math.max(1, Math.ceil(spawner.minibossCooldown));
        const secStr = String(sec).padStart(2, '0');
        const isMapBossNext = spawner.pendingBossType === 'mapBoss';
        this.bossStatusEl.textContent = isMapBossNext
          ? `MAP BOSS IN 00:${secStr}`
          : `NEXT MINIBOSS IN 00:${secStr}`;
        this.bossStatusEl.className = `objective-status ${isMapBossNext ? 'boss' : 'countdown'}${sec <= 5 ? ' urgent' : ''}`;
      } else if (activeMapBoss) {
        this.bossStatusEl.textContent = `ACTIVE: ${activeMapBoss.name.toUpperCase()}`;
        this.bossStatusEl.className = 'objective-status boss';
      } else if (anyActiveMiniboss) {
        this.bossStatusEl.textContent = `SIGHTED: ${(anyActiveMiniboss.poiName || 'MINIBOSS').toUpperCase()}`;
        this.bossStatusEl.className = 'objective-status active';
      } else {
        this.bossStatusEl.className = 'objective-status hidden';
      }
    }

    this.banknotesEl.textContent = run.banknotesEarned;
    this.soulgemsEl.textContent = run.soulGemsEarned;
    this.bagCountEl.textContent = `${run.runBag.length}/${run.runBagCapacity}`;

    // Vitals
    const hpPct = Math.max(0, Math.min(100, (p.hp / p.stats.maxHp) * 100));
    const staPct = Math.max(0, Math.min(100, (p.stamina / p.stats.maxStamina) * 100));
    const fatPct = Math.max(0, Math.min(100, (p.fatigue / p.stats.maxFatigue) * 100));

    this.hpFill.style.width = `${hpPct}%`;
    this.hpText.textContent = `${Math.ceil(p.hp)}/${p.stats.maxHp}`;
    this.staFill.style.width = `${staPct}%`;
    this.staText.textContent = `${Math.floor(p.stamina)}/${p.stats.maxStamina}`;
    this.fatFill.style.width = `${fatPct}%`;
    this.fatText.textContent = `${Math.floor(fatPct)}%${p.fatigue <= 15 ? ' !' : ''}`;

    // Ranged Weapon Magazine / Reload indicator
    if (this.ammoRow) {
      if (p.weaponType === 'ranged' && p.maxAmmo > 0) {
        this.ammoRow.classList.remove('hidden');
        if (p.reloadTimer > 0) {
          const pct = Math.max(0, Math.min(100, (1 - p.reloadTimer / Math.max(0.1, p.reloadDuration)) * 100));
          this.ammoFill.style.width = `${pct}%`;
          this.ammoFill.classList.add('reloading');
          this.ammoText.textContent = `RLD ${p.reloadTimer.toFixed(1)}s`;
        } else {
          const pct = (p.ammo / p.maxAmmo) * 100;
          this.ammoFill.style.width = `${pct}%`;
          this.ammoFill.classList.remove('reloading');
          this.ammoText.textContent = `${p.ammo}/${p.maxAmmo}`;
        }
      } else {
        this.ammoRow.classList.add('hidden');
      }
    }

    // Active buffs
    if (p.buffs.length > 0) {
      this.buffsEl.innerHTML = p.buffs
        .map((b) => `<span class="buff-pill">${b.name.split(' ')[0]} ${Math.ceil(b.remaining)}s</span>`)
        .join('');
    } else {
      this.buffsEl.innerHTML = '';
    }

    // Active Map Boss or nearby Miniboss top bar
    const mapBoss = activeMapBoss;
    const miniboss = run.monsters.find(
      (m) => !m.dead && m.tier === 'miniboss' && Math.hypot(m.x - p.x, m.y - p.y) < 520
    );
    const featured = mapBoss || miniboss;
    if (featured) {
      this.bossBar.classList.remove('hidden');
      this.bossName.textContent = `${featured.tier === 'mapBoss' ? 'MAP BOSS' : 'MINIBOSS'} // ${featured.name.toUpperCase()}`;
      this.bossHpText.textContent = `${Math.max(0, Math.ceil(featured.hp))} / ${featured.maxHp}`;
      this.bossHpFill.style.width = `${Math.max(0, (featured.hp / featured.maxHp) * 100)}%`;
      if (this.spawnCountdownEl) this.spawnCountdownEl.classList.add('hidden');
    } else {
      this.bossBar.classList.add('hidden');
      if (this.spawnCountdownEl) {
        if (spawner?.awaitingExtractionChoice) {
          this.spawnCountdownEl.textContent = 'EXTRACTION PORTAL OPEN — PRESS [E] AT EXIT TO EXTRACT OR PUSH FORWARD';
          this.spawnCountdownEl.className = 'hud-panel spawn-countdown portal';
        } else if (spawner?.bossCountdownActive && spawner.minibossCooldown > 0) {
          const sec = Math.max(1, Math.ceil(spawner.minibossCooldown));
          const isMapBossNext = spawner.pendingBossType === 'mapBoss';
          this.spawnCountdownEl.textContent = isMapBossNext
            ? `MAP BOSS AWAKENING IN ${sec}s`
            : `NEXT MINIBOSS SPAWNING IN ${sec}s`;
          this.spawnCountdownEl.className = `hud-panel spawn-countdown ${isMapBossNext ? 'boss' : 'countdown'}${sec <= 5 ? ' urgent' : ''}`;
        } else {
          this.spawnCountdownEl.className = 'hud-panel spawn-countdown hidden';
        }
      }
    }

    // Context interact prompt
    if (run.nearbyInteractable) {
      this.interactPrompt.textContent = run.nearbyInteractable.prompt;
      this.interactPrompt.classList.remove('hidden');
    } else {
      this.interactPrompt.classList.add('hidden');
    }

    // Quick Consumable Bar [1]-[4]
    const consumables = run.runBag
      .filter((inst) => {
        const def = getItemDef(inst.itemId);
        return def && def.category === 'consumable';
      })
      .slice(0, 4);
    const sig = consumables.map((c) => `${c.uid}:${c.qty}`).join('|');
    if (sig !== this._lastQuickSig) {
      this._lastQuickSig = sig;
      let html = '';
      for (let i = 0; i < 4; i++) {
        const inst = consumables[i];
        const def = inst ? getItemDef(inst.itemId) : null;
        html += `
          <div class="quick-slot" data-quick-idx="${i}" title="${def ? def.name : 'Empty Quick Slot'}">
            <div class="quick-key">[${i + 1}] ${inst ? `x${inst.qty}` : ''}</div>
            ${
              def
                ? `<div style="display:flex; align-items:center; gap:5px;">
                     <img src="${getItemIconDataUrl(def)}" style="width:22px; height:22px; image-rendering:pixelated;" alt="" />
                     <span class="quick-name" style="color:#e7e2da">${def.name.split(' ')[0]}</span>
                   </div>`
                : `<div class="quick-name" style="color:#57534e; height:22px; display:flex; align-items:center;">Empty</div>`
            }
          </div>
        `;
      }
      this.quickbar.innerHTML = html;
      this.quickbar.querySelectorAll('[data-quick-idx]').forEach((el) => {
        el.addEventListener('click', () => this.onQuickUse(Number(el.dataset.quickIdx)));
      });
    }
  }
}
