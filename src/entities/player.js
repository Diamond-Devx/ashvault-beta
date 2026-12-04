import { BASE_PLAYER_STATS, RARITY_META } from '../core/config.js';
import { computePlayerStats, getItemDef } from '../core/gameState.js';
import { audio } from '../core/audio.js';

export class Player {
  constructor(x, y, equipment) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.radius = 14;
    this.aimAngle = 0;

    // 2.5D procedural animation & natural movement state
    this.z = 0;
    this.vz = 0;
    this.scaleX = 1;
    this.scaleY = 1;
    this.tilt = 0;
    this.stridePhase = 0;
    this.animFrame = 0;
    this.isSprinting = false;
    this.recoil = 0;
    this.dodgeSpin = 0;
    this.afterimages = [];
    this.stepDustTimer = 0;
    this.sweatTimer = 0;

    // Flowing wasteland scarf physics nodes (world-space trailing points)
    this.scarfNodes = [
      { x, y },
      { x, y },
      { x, y },
    ];

    // Idle fidgets & quirky player emotes [G]
    this.idleTime = 0;
    this.idleFidget = null; // 'stretch' | 'check_weapon' | 'look_around' | 'pant'
    this.idleFidgetTimer = 0;
    this.emoteTimer = 0;
    this.emoteType = null; // 'twirl' | 'hop_salute' | 'spin_taunt'
    this.emoteCycle = 0;
    this.fxQueue = [];

    this.equipment = equipment;
    this.buffs = [];
    this.stats = computePlayerStats(this.equipment, this.buffs);

    this.hp = this.stats.maxHp;
    this.stamina = this.stats.maxStamina;
    this.fatigue = this.stats.maxFatigue;

    this.attackCooldown = 0;
    this.dodgeCooldown = 0;
    this.dodgeTimer = 0;
    this.dodgeDirX = 0;
    this.dodgeDirY = 0;

    this.hitFlashTimer = 0;
    this.invulnTimer = 0;
    this.swingTimer = 0;
    this.swingDir = 1;
    this.muzzleFlashTimer = 0;
    this.lastSwingRange = 62;

    // Ranged Weapon Magazine & Reload State
    this.activeWeaponId = null;
    this.ammo = 0;
    this.maxAmmo = 0;
    this.reloadTimer = 0;
    this.reloadDuration = 1.25;

    this.refreshVisuals();
  }

  refreshStats(keepHpRatio = false) {
    const prevMaxHp = this.stats ? this.stats.maxHp : BASE_PLAYER_STATS.maxHp;
    this.stats = computePlayerStats(this.equipment, this.buffs);
    if (keepHpRatio) {
      const ratio = this.hp / Math.max(1, prevMaxHp);
      this.hp = Math.min(this.stats.maxHp, Math.round(ratio * this.stats.maxHp));
    } else {
      this.hp = Math.min(this.hp, this.stats.maxHp);
    }
    this.stamina = Math.min(this.stamina, this.stats.maxStamina);
    this.refreshVisuals();
  }

  refreshVisuals() {
    const wDef = this.stats.weapon;
    this.weaponType = wDef?.weaponType || 'melee';
    this.weaponClass = wDef?.weaponClass || (this.weaponType === 'ranged' ? 'gun' : 'melee');
    this.weaponColor = wDef?.iconColor || '#d6d3d1';

    // Sync magazine capacity whenever weapon changes (Bows use noReload quiver!)
    const wId = wDef?.id || 'melee_default';
    if (this.weaponType === 'ranged' && !wDef?.stats?.noReload) {
      const mag = wDef?.stats?.magSize || 10;
      const rTime = wDef?.stats?.reloadTime || 1.3;
      this.reloadDuration = rTime;
      if (this.activeWeaponId !== wId) {
        this.activeWeaponId = wId;
        this.maxAmmo = mag;
        this.ammo = mag;
        this.reloadTimer = 0;
      } else {
        this.maxAmmo = mag;
        this.ammo = Math.min(this.ammo, mag);
      }
    } else {
      this.activeWeaponId = wId;
      this.maxAmmo = 0;
      this.ammo = 0;
      this.reloadTimer = 0;
    }

    const armorInst = this.equipment.armor;
    const armorDef = armorInst ? getItemDef(armorInst.itemId) : null;
    this.armorTierColor = armorDef ? (RARITY_META[armorDef.tier]?.color || '#78716c') : '#57534e';

    const helmInst = this.equipment.helmet;
    const helmDef = helmInst ? getItemDef(helmInst.itemId) : null;
    this.helmetTierColor = helmDef ? (RARITY_META[helmDef.tier]?.color || '#a8a29e') : '#78716c';
  }

  applyConsumable(def) {
    if (!def || !def.effects) return false;
    const e = def.effects;
    if (e.healHp) this.hp = Math.min(this.stats.maxHp, this.hp + e.healHp);
    if (e.restoreStamina) this.stamina = Math.min(this.stats.maxStamina, this.stamina + e.restoreStamina);
    if (e.restoreFatigue) this.fatigue = Math.min(this.stats.maxFatigue, this.fatigue + e.restoreFatigue);

    if (e.buffDuration && (e.fatigueDrainMult || e.speedBonus || e.damageBonus)) {
      const group = def.id.startsWith('drink_') ? 'drink' : 'food';
      const newBuff = {
        group,
        itemId: def.id,
        name: def.name,
        remaining: e.buffDuration,
        duration: e.buffDuration,
        fatigueDrainMult: e.fatigueDrainMult || 1,
        speedBonus: e.speedBonus || 0,
        damageBonus: e.damageBonus || 0,
      };
      const existingIdx = this.buffs.findIndex((b) => b.group === group);
      if (existingIdx !== -1) {
        this.buffs[existingIdx] = newBuff;
      } else {
        this.buffs.push(newBuff);
      }
      this.refreshStats(false);
    }
    this.scaleX = 0.86;
    this.scaleY = 1.2;
    audio.consume();
    return true;
  }

  triggerEmote() {
    if (this.dodgeTimer > 0 || this.emoteTimer > 0) return;
    const emotes = ['twirl', 'hop_salute', 'spin_taunt'];
    this.emoteType = emotes[this.emoteCycle % emotes.length];
    this.emoteCycle += 1;
    this.emoteTimer = 0.72;
    this.vz = this.emoteType === 'hop_salute' ? 210 : 145;
    this.scaleX = 0.82;
    this.scaleY = 1.28;
    if (audio.emote) audio.emote();
    this.fxQueue.push({ type: 'emote', emote: this.emoteType, x: this.x, y: this.y });
  }

  startReload() {
    if (this.weaponType !== 'ranged' || this.maxAmmo <= 0) return false;
    if (this.reloadTimer > 0 || this.ammo >= this.maxAmmo) return false;
    this.reloadTimer = this.reloadDuration;
    if (audio.reloadStart) audio.reloadStart();
    this.fxQueue.push({ type: 'reload_start', x: this.x, y: this.y });
    return true;
  }

  update(dt, input, camera, worldW, worldH, obstacles, onAttack) {
    // Update timers
    if (this.attackCooldown > 0) this.attackCooldown -= dt;
    if (this.dodgeCooldown > 0) this.dodgeCooldown -= dt;
    if (this.hitFlashTimer > 0) this.hitFlashTimer -= dt;
    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.swingTimer > 0) this.swingTimer -= dt;
    if (this.muzzleFlashTimer > 0) this.muzzleFlashTimer -= dt;
    if (this.stepDustTimer > 0) this.stepDustTimer -= dt;
    if (this.sweatTimer > 0) this.sweatTimer -= dt;
    if (this.emoteTimer > 0) this.emoteTimer -= dt;

    // Active gun reload countdown
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.reloadTimer = 0;
        this.ammo = this.maxAmmo;
        this.scaleX = 0.92;
        this.scaleY = 1.1;
        if (audio.reloadDone) audio.reloadDone();
        this.fxQueue.push({ type: 'reload_done', x: this.x, y: this.y });
      }
    }

    // Smooth springs for squash/stretch and recoil
    const spring = Math.min(1, 15 * dt);
    this.scaleX += (1 - this.scaleX) * spring;
    this.scaleY += (1 - this.scaleY) * spring;
    this.recoil *= Math.pow(0.0005, dt);

    // Vertical z gravity
    if (this.z > 0 || this.vz !== 0) {
      const prevZ = this.z;
      this.z += this.vz * dt;
      this.vz -= 820 * dt;
      if (this.z <= 0) {
        this.z = 0;
        if (prevZ > 4) {
          this.scaleX = 1.22;
          this.scaleY = 0.8;
          this.fxQueue.push({ type: 'dust', x: this.x, y: this.y + 10, count: 4, color: '#a8a29e' });
        }
        this.vz = 0;
      }
    }

    // Fade dodge afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    // Update buffs
    let buffsChanged = false;
    for (let i = this.buffs.length - 1; i >= 0; i--) {
      this.buffs[i].remaining -= dt;
      if (this.buffs[i].remaining <= 0) {
        this.buffs.splice(i, 1);
        buffsChanged = true;
      }
    }
    if (buffsChanged) this.refreshStats(false);

    // Aim toward mouse in world space
    const worldMouseX = input.mouse.x + camera.x;
    const worldMouseY = input.mouse.y + camera.y;
    this.aimAngle = Math.atan2(worldMouseY - this.y, worldMouseX - this.x);

    // Quirky Emote Key [G] & Tactical Manual Reload [R]
    if (!input.blocked && input.wasPressed('KeyG')) {
      this.triggerEmote();
    }
    if (!input.blocked && input.wasPressed('KeyR')) {
      this.startReload();
    }

    // Movement input
    let ix = 0;
    let iy = 0;
    if (input.isDown('KeyW') || input.isDown('ArrowUp')) iy -= 1;
    if (input.isDown('KeyS') || input.isDown('ArrowDown')) iy += 1;
    if (input.isDown('KeyA') || input.isDown('ArrowLeft')) ix -= 1;
    if (input.isDown('KeyD') || input.isDown('ArrowRight')) ix += 1;
    const len = Math.hypot(ix, iy);
    if (len > 0) {
      ix /= len;
      iy /= len;
      this.idleTime = 0;
      this.idleFidget = null;
    }

    // Dodge roll trigger
    if (
      !input.blocked &&
      input.wasPressed('Space') &&
      this.dodgeCooldown <= 0 &&
      this.dodgeTimer <= 0 &&
      this.stamina >= BASE_PLAYER_STATS.dodgeStaminaCost
    ) {
      this.stamina -= BASE_PLAYER_STATS.dodgeStaminaCost;
      this.dodgeTimer = BASE_PLAYER_STATS.dodgeDuration;
      this.dodgeCooldown = this.stats.dodgeCooldown;
      this.invulnTimer = BASE_PLAYER_STATS.dodgeDuration + 0.08;
      this.vz = 145;
      this.scaleX = 1.24;
      this.scaleY = 0.78;
      this.dodgeSpin = 0;
      if (len > 0) {
        this.dodgeDirX = ix;
        this.dodgeDirY = iy;
      } else {
        this.dodgeDirX = Math.cos(this.aimAngle);
        this.dodgeDirY = Math.sin(this.aimAngle);
      }
      this.fxQueue.push({ type: 'dust', x: this.x, y: this.y + 8, count: 6, color: '#cbd5e1' });
      audio.dodge();
    }

    const exhausted = this.fatigue <= 15;
    const isSprinting =
      !exhausted &&
      len > 0 &&
      this.dodgeTimer <= 0 &&
      (input.isDown('ShiftLeft') || input.isDown('ShiftRight')) &&
      this.stamina > 4;
    this.isSprinting = isSprinting;

    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      this.vx = this.dodgeDirX * BASE_PLAYER_STATS.dodgeSpeed;
      this.vy = this.dodgeDirY * BASE_PLAYER_STATS.dodgeSpeed;
      const dirSign = this.dodgeDirX >= 0 ? 1 : -1;
      const progress = 1 - Math.max(0, this.dodgeTimer) / BASE_PLAYER_STATS.dodgeDuration;
      this.dodgeSpin = dirSign * progress * Math.PI * 2;
      this.animFrame = 4;
      this.afterimages.push({
        x: this.x,
        y: this.y,
        z: this.z,
        flipX: Math.cos(this.aimAngle) < 0,
        frame: 4,
        spin: this.dodgeSpin,
        life: 0.18,
        maxLife: 0.18,
      });
      if (this.afterimages.length > 6) this.afterimages.shift();
    } else {
      this.dodgeSpin = 0;
      let speed = this.stats.moveSpeed;
      if (isSprinting) {
        speed *= BASE_PLAYER_STATS.sprintMult;
        this.stamina = Math.max(0, this.stamina - 24 * dt);
      }
      if (exhausted) {
        speed *= 0.8;
      }
      this.vx = ix * speed;
      this.vy = iy * speed;
    }

    // Natural Stride, Tilt, Footsteps & Idle Fidgets
    const moveSpeed = Math.hypot(this.vx, this.vy);
    if (this.dodgeTimer <= 0) {
      if (moveSpeed > 12) {
        const strideRate = isSprinting ? 0.082 : 0.068;
        this.stridePhase += moveSpeed * dt * strideRate;
        this.animFrame = 2 + (Math.floor(this.stridePhase / Math.PI) % 2);
        const targetTilt = (this.vx / Math.max(1, moveSpeed)) * (isSprinting ? 0.16 : 0.09) + Math.sin(this.stridePhase) * 0.06;
        this.tilt += (targetTilt - this.tilt) * Math.min(1, 14 * dt);
        if (this.stepDustTimer <= 0) {
          this.stepDustTimer = isSprinting ? 0.14 : 0.28;
          this.fxQueue.push({
            type: 'dust',
            x: this.x + (Math.random() - 0.5) * 8,
            y: this.y + 11,
            count: isSprinting ? 3 : 1,
            color: isSprinting ? '#a8a29e' : '#78716c',
          });
        }
      } else {
        this.idleTime += dt;
        this.tilt *= Math.pow(0.005, dt);
        // Gentle idle breathing between frames 0 and 1
        this.animFrame = Math.sin(this.idleTime * 3.0) > 0.35 ? 1 : 0;

        // Panting sweat drops when exhausted or low stamina
        if ((exhausted || this.stamina < 22) && this.sweatTimer <= 0) {
          this.sweatTimer = 0.65;
          this.fxQueue.push({ type: 'sweat', x: this.x + (Math.random() - 0.5) * 10, y: this.y - 12 });
        }

        // Quirky idle fidgets after standing still for 3.5s
        if (this.idleTime > 3.5) {
          if (this.idleFidgetTimer <= 0) {
            const fidgets = exhausted ? ['pant', 'stretch'] : ['stretch', 'check_weapon', 'look_around'];
            this.idleFidget = fidgets[Math.floor(Math.random() * fidgets.length)];
            this.idleFidgetTimer = 1.8 + Math.random() * 1.4;
          } else {
            this.idleFidgetTimer -= dt;
            if (this.idleFidget === 'stretch') {
              this.scaleY = 1.1 + Math.sin(this.idleTime * 6) * 0.05;
              this.scaleX = 0.92;
            } else if (this.idleFidget === 'look_around') {
              this.tilt = Math.sin(this.idleTime * 4) * 0.12;
            } else if (this.idleFidget === 'pant') {
              this.scaleY = 0.94 + Math.sin(this.idleTime * 11) * 0.06;
            }
          }
        }
      }
    }

    // Stamina regen when not sprinting or dodging
    if (!isSprinting && this.dodgeTimer <= 0) {
      const regenMult = exhausted ? 0.5 : 1.0;
      this.stamina = Math.min(this.stats.maxStamina, this.stamina + this.stats.staminaRegen * regenMult * dt);
    }

    // HP passive regen
    if (this.fatigue > 0 && this.hp > 0 && this.hp < this.stats.maxHp) {
      this.hp = Math.min(this.stats.maxHp, this.hp + this.stats.hpRegen * dt);
    }

    // Fatigue drain
    const sprintFatigueMult = isSprinting ? 2.1 : len > 0 ? 1.15 : 0.75;
    const drain = BASE_PLAYER_STATS.fatigueDrainPerSec * sprintFatigueMult * this.stats.effectiveFatigueDrainMult * dt;
    this.fatigue = Math.max(0, this.fatigue - drain);

    // Move & resolve collisions
    this._moveAndCollide(this.vx * dt, this.vy * dt, worldW, worldH, obstacles);

    // Update trailing scarf physics nodes
    const anchorX = this.x - (Math.cos(this.aimAngle) >= 0 ? 4 : -4);
    const anchorY = this.y - 4 - this.z;
    this.scarfNodes[0].x += (anchorX - this.scarfNodes[0].x) * Math.min(1, 24 * dt);
    this.scarfNodes[0].y += (anchorY - this.scarfNodes[0].y) * Math.min(1, 24 * dt);
    for (let i = 1; i < this.scarfNodes.length; i++) {
      const prev = this.scarfNodes[i - 1];
      const cur = this.scarfNodes[i];
      const windX = -this.vx * 0.015 + Math.sin(this.stridePhase + i * 1.4) * 1.8;
      const windY = 2.2 - this.vy * 0.01;
      cur.x += (prev.x + windX - cur.x) * Math.min(1, 15 * dt);
      cur.y += (prev.y + windY - cur.y) * Math.min(1, 15 * dt);
      const d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      if (d > 6) {
        cur.x = prev.x + ((cur.x - prev.x) / d) * 6;
        cur.y = prev.y + ((cur.y - prev.y) / d) * 6;
      }
    }

    // Attack input
    if (!input.blocked && input.mouse.down && this.attackCooldown <= 0 && this.dodgeTimer <= 0) {
      const w = this.stats.weapon;
      const wStats = w.stats || {};
      const cost = wStats.staminaCost || 5;

      if (w.weaponType === 'ranged') {
        const isBow = w.weaponClass === 'bow' || Boolean(wStats.noReload);
        const isMg = w.weaponClass === 'mg';
        if (!isBow && this.reloadTimer > 0) {
          // Currently reloading — cannot shoot yet
        } else if (!isBow && this.ammo <= 0) {
          this.startReload();
        } else if (this.stamina >= cost * 0.5) {
          this.stamina = Math.max(0, this.stamina - cost);
          const speed = wStats.attackSpeed || 2;
          this.attackCooldown = 1 / speed;
          this.idleTime = 0;
          this.idleFidget = null;
          if (!isBow) {
            this.ammo = Math.max(0, this.ammo - 1);
            this.muzzleFlashTimer = isMg ? 0.055 : 0.065;
            this.fxQueue.push({ type: 'casing', x: this.x, y: this.y - 2, angle: this.aimAngle });
          }
          this.recoil = isBow ? 4 : isMg ? 7.5 : 6;
          this.scaleX = isMg ? 0.9 : 0.93;
          this.scaleY = isMg ? 1.1 : 1.07;
          if (isBow && audio.bowShoot) audio.bowShoot();
          else if (isMg && audio.mgShoot) audio.mgShoot();
          else audio.shoot();
          onAttack(this, w);
          // Auto-trigger reload cleanly right after emptying the last round!
          if (!isBow && this.ammo <= 0) {
            this.startReload();
          }
        }
      } else if (this.stamina >= cost * 0.5) {
        this.stamina = Math.max(0, this.stamina - cost);
        const speed = wStats.attackSpeed || 2;
        this.attackCooldown = 1 / speed;
        this.idleTime = 0;
        this.idleFidget = null;
        this.swingTimer = 0.19;
        this.swingDir *= -1; // Alternating left/right combo slash!
        this.lastSwingRange = wStats.range || 62;
        this.scaleX = w.weaponClass === 'spear' ? 1.24 : 1.18;
        this.scaleY = 0.88;
        this.tilt = Math.cos(this.aimAngle) >= 0 ? 0.18 : -0.18;
        if (w.weaponClass === 'spear' && audio.spearThrust) audio.spearThrust();
        else audio.melee();
        onAttack(this, w);
      }
    }
  }

  takeDamage(rawDamage) {
    if (this.invulnTimer > 0 || this.hp <= 0) return 0;
    const mitigated = Math.max(1, Math.round(rawDamage - this.stats.defense * 0.6));
    this.hp = Math.max(0, this.hp - mitigated);
    this.hitFlashTimer = 0.16;
    this.invulnTimer = 0.32;
    this.scaleX = 1.26;
    this.scaleY = 0.78;
    audio.playerHurt();
    return mitigated;
  }

  _moveAndCollide(dx, dy, worldW, worldH, obstacles) {
    const r = this.radius;

    this.x = Math.max(r + 8, Math.min(worldW - r - 8, this.x + dx));
    for (const obs of obstacles) {
      if (this._circleRectOverlap(this.x, this.y, r, obs)) {
        if (dx > 0) this.x = obs.x - r;
        else if (dx < 0) this.x = obs.x + obs.w + r;
      }
    }

    this.y = Math.max(r + 8, Math.min(worldH - r - 8, this.y + dy));
    for (const obs of obstacles) {
      if (this._circleRectOverlap(this.x, this.y, r, obs)) {
        if (dy > 0) this.y = obs.y - r;
        else if (dy < 0) this.y = obs.y + obs.h + r;
      }
    }
  }

  _circleRectOverlap(cx, cy, cr, rect) {
    const nearX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const nearY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - nearX;
    const dy = cy - nearY;
    return dx * dx + dy * dy < cr * cr;
  }
}
