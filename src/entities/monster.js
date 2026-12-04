let monsterUid = 1;

export class Monster {
  constructor(def, x, y, diffScalars) {
    this.uid = `mon_${monsterUid++}`;
    this.def = def;
    this.id = def.id;
    this.name = def.name;
    this.archetype = def.archetype;
    this.tier = def.tier;
    this.tameable = Boolean(def.tameable);
    this.gait = def.gait || (def.archetype === 'tank' ? 'heavy' : 'biped');
    this.quirk = def.quirk || null;
    this.idleBehaviors = def.idleBehaviors || ['look_around', 'scratch'];

    this.x = x;
    this.y = y;
    this.homeX = x;
    this.homeY = y;
    this.vx = 0;
    this.vy = 0;
    this.knockX = 0;
    this.knockY = 0;

    // 2.5D elevation & expressive procedural animation state
    this.z = this.gait === 'hover' ? 8 : 0;
    this.vz = 0;
    this.scaleX = 1;
    this.scaleY = 1;
    this.tilt = 0;
    this.spinAngle = 0;
    this.facingX = Math.random() < 0.5 ? 1 : -1;
    this.aimAngle = 0;
    this.stridePhase = Math.random() * Math.PI * 2;
    this.animFrame = 0;
    this.stepDustCooldown = 0;
    this.afterimages = [];

    // Paced exploration aggro & rich idle behavior state machine
    this.aggroRadius =
      this.tier === 'mapBoss' ? 540 : this.tier === 'miniboss' ? 390 : this.tier === 'elite' ? 330 : 285;
    this.leashRadius = this.tier === 'mapBoss' ? 9999 : this.aggroRadius * 2.2;
    this.alerted = false;
    this.alertFlashTimer = 0;
    this.startleTimer = 0;

    this.idleAction = this.id === 'mimic_scrapper' ? 'shell_hide' : 'wander';
    this.idleActionTimer = 1.6 + Math.random() * 2.8;
    this.patrolTargetX = x;
    this.patrolTargetY = y;
    this.scanAngle = Math.random() * Math.PI * 2;
    this.ambientFxTimer = 0.4 + Math.random() * 0.8;

    this.maxHp = Math.round(def.hp * (diffScalars.hpMult || 1));
    this.hp = this.maxHp;
    this.damage = Math.round(def.damage * (diffScalars.dmgMult || 1));
    this.speed = def.speed;
    this.radius = def.radius || 15;
    this.color = def.color;
    this.accent = def.accent;

    // Multi-pattern Boss & Miniboss combat state
    this.enraged = false;
    this.overdrive = false; // Phase 3 (<30% HP) for Map Boss!
    this.hasSummonedAdds = false;
    this.lastPattern = null;
    this.attackCooldown = 0.5 + Math.random() * 0.4;
    this.specialCooldown = 1.6 + Math.random() * 0.7;
    this.telegraphTimer = 0;
    this.telegraphAngle = 0;
    this.telegraphRadius = 0;
    this.pendingSpecial = null;
    this.followUpTimer = 0;
    this.followUpAction = null;

    this.chargeTimer = 0;
    this.chargeDirX = 0;
    this.chargeDirY = 0;
    this.chargeEndBurst = false;
    this.chargeComboRemaining = 0;

    // Continuous rotating spiral barrage channel state
    this.spiralTimer = 0;
    this.spiralFireTick = 0;
    this.spiralAngle = 0;
    this.spiralSpinDir = 1;

    // Quirky species signature move states (for regulars, elites & bosses!)
    this.quirkCooldown = 2.6 + Math.random() * 2.4;
    this.quirkState = null; // e.g., 'pounce_windup', 'pounce_air', 'burrow_dive', 'burrow_move', 'burrow_erupt', 'whirlwind_windup', 'whirlwind_spin', 'shell_turtle', 'puff_windup', 'laser_aim', 'shield_brace', 'chest_pound', 'leap_air'
    this.quirkTimer = 0;
    this.quirkDirX = 0;
    this.quirkDirY = 0;
    this.quirkTargetX = x;
    this.quirkTargetY = y;
    this.quirkHitCooldown = 0;

    this.dizzyTimer = 0;
    this.burrowed = false;
    this.shelled = this.id === 'mimic_scrapper';
    this.shielded = false;
    this.puffed = false;
    this.laserActive = false;
    this.attackAnimTimer = 0;

    this.hitFlashTimer = 0;
    this.seed = Math.random() * 100;
    this.dead = false;
  }

  alert() {
    if (!this.alerted) {
      this.alerted = true;
      this.alertFlashTimer = 0.8;
      this.startleTimer = 0.28;
      this.idleAction = 'combat';
      // Expressive startle pop!
      if (this.shelled) {
        this.shelled = false;
        this.vz = 175;
        this.scaleX = 0.78;
        this.scaleY = 1.32;
      } else if (this.gait !== 'hover') {
        this.vz = Math.max(this.vz, 130);
        this.scaleX = 0.84;
        this.scaleY = 1.24;
      } else {
        this.scaleX = 1.22;
        this.scaleY = 0.82;
      }
    }
  }

  _addAfterimage(color = null, life = 0.24) {
    this.afterimages.push({
      x: this.x,
      y: this.y,
      z: this.z,
      facingX: this.facingX,
      frame: this.animFrame,
      color: color || this.accent,
      life,
      maxLife: life,
    });
    if (this.afterimages.length > 6) this.afterimages.shift();
  }

  _pickNextPattern(dist) {
    const patterns = this.def.specialPatterns || [];
    if (patterns.length === 0) return null;

    const eligible = patterns.filter((p) => {
      if (p === 'summon_adds') return !this.hasSummonedAdds && this.hp < this.maxHp * 0.68;
      if (p === 'ground_slam' && dist > 230) return false;
      if (p === 'leap_slam' && (dist < 110 || dist > 420)) return false;
      return true;
    });
    if (eligible.length === 0) return patterns[0];

    const nonRepeat = eligible.filter((p) => p !== this.lastPattern);
    const pool = nonRepeat.length > 0 ? nonRepeat : eligible;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  _updatePhysicsAndSprings(dt, time, callbacks) {
    // Spring squash & stretch smoothly back to 1,1
    const spring = Math.min(1, 14 * dt);
    this.scaleX += (1 - this.scaleX) * spring;
    this.scaleY += (1 - this.scaleY) * spring;

    // Fade afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    // Vertical z gravity & landing squash
    if (this.gait === 'hover' && !this.burrowed && this.quirkState !== 'leap_air') {
      const targetHover = 8 + Math.sin(time * 5.2 + this.seed) * 3.5;
      this.z += (targetHover - this.z) * Math.min(1, 8 * dt);
      this.vz = 0;
    } else if (this.z > 0 || this.vz !== 0) {
      const prevZ = this.z;
      this.z += this.vz * dt;
      this.vz -= 780 * dt;
      if (this.z <= 0) {
        this.z = 0;
        const impact = Math.abs(this.vz);
        this.vz = 0;
        if (prevZ > 4 && impact > 110) {
          this.scaleX = 1.26;
          this.scaleY = 0.76;
          if (callbacks.onDustPuff) {
            callbacks.onDustPuff(this.x, this.y + this.radius * 0.4, impact > 240 ? 9 : 4, '#a8a29e');
          }
        }
      }
    }

    // Decay spin angle gently when not actively spinning
    if (this.quirkState !== 'whirlwind_spin' && this.quirkState !== 'burrow_dive') {
      this.spinAngle *= Math.pow(0.002, dt);
      if (Math.abs(this.spinAngle) < 0.02) this.spinAngle = 0;
    }
  }

  update(dt, player, worldW, worldH, obstacles, callbacks, time = 0) {
    if (this.dead) return;
    if (this.hitFlashTimer > 0) this.hitFlashTimer -= dt;
    if (this.alertFlashTimer > 0) this.alertFlashTimer -= dt;
    if (this.startleTimer > 0) this.startleTimer -= dt;
    if (this.attackCooldown > 0) this.attackCooldown -= dt;
    if (this.specialCooldown > 0) this.specialCooldown -= dt;
    if (this.quirkCooldown > 0) this.quirkCooldown -= dt;
    if (this.quirkHitCooldown > 0) this.quirkHitCooldown -= dt;
    if (this.attackAnimTimer > 0) this.attackAnimTimer -= dt;
    if (this.stepDustCooldown > 0) this.stepDustCooldown -= dt;

    this.laserActive = false;

    this._updatePhysicsAndSprings(dt, time, callbacks);

    // Enraged Phase 2 & Map Boss Phase 3 Overdrive!
    const enrageThresh = this.tier === 'mapBoss' ? 0.65 : 0.55;
    if ((this.tier === 'miniboss' || this.tier === 'mapBoss') && !this.enraged && this.hp <= this.maxHp * enrageThresh) {
      this.enraged = true;
      this.speed = Math.round(this.speed * 1.2);
      this.scaleX = 1.32;
      this.scaleY = 0.74;
      if (callbacks.onBossEnraged) callbacks.onBossEnraged(this, 'ENRAGED!');
    }
    if (this.tier === 'mapBoss' && !this.overdrive && this.hp <= this.maxHp * 0.32) {
      this.overdrive = true;
      this.hasSummonedAdds = false; // Allow desperate Phase 3 reinforcement wave!
      this.speed = Math.round(this.speed * 1.15);
      this.specialCooldown = 0.4;
      this.scaleX = 1.4;
      this.scaleY = 0.68;
      if (callbacks.onBossEnraged) callbacks.onBossEnraged(this, 'PHASE 3 // OVERDRIVE!');
    }

    // Delayed second-wave boss combo
    if (this.followUpTimer > 0) {
      this.followUpTimer -= dt;
      if (this.followUpTimer <= 0 && this.followUpAction) {
        const fn = this.followUpAction;
        this.followUpAction = null;
        fn();
      }
    }

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const dist = Math.hypot(dx, dy) || 0.001;
    const dirX = dx / dist;
    const dirY = dy / dist;
    this.aimAngle = Math.atan2(dy, dx);

    // =========================================================================
    // 1. UNALERTED AMBIENT LIFE & RICH IDLE POSTURES (หลายกิริยาบท!)
    // =========================================================================
    if (!this.alerted) {
      const effectiveAggro = this.idleAction === 'sleep' ? this.aggroRadius * 0.72 : this.idleAction === 'shell_hide' ? 145 : this.aggroRadius;
      if (dist <= effectiveAggro) {
        this.alert();
      } else {
        this._updateIdleBehavior(dt, worldW, worldH, obstacles, callbacks, time);
        return;
      }
    } else if (dist > this.leashRadius && this.tier !== 'mapBoss' && !this.quirkState) {
      this.alerted = false;
      this.telegraphTimer = 0;
      this.pendingSpecial = null;
      this.shielded = false;
      this.puffed = false;
      this.burrowed = false;
      this.idleAction = this.id === 'mimic_scrapper' ? 'shell_hide' : 'wander';
      this.idleActionTimer = 2.0;
      return;
    }

    // Face player during combat
    if (Math.abs(dx) > 6 && this.quirkState !== 'whirlwind_spin') {
      this.facingX = dx >= 0 ? 1 : -1;
    }

    // Brief startle hop pause when just alerted
    if (this.startleTimer > 0) {
      this.tilt = Math.sin(this.startleTimer * 35) * 0.14;
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, 0, 0, callbacks);
      return;
    }

    // Dizzy recovery state (after Buzzsaw Scav whirlwind!)
    if (this.dizzyTimer > 0) {
      this.dizzyTimer -= dt;
      this.tilt = Math.sin(time * 16 + this.seed) * 0.24;
      this.scaleX = 1 + Math.sin(time * 14) * 0.07;
      this.scaleY = 1 - Math.sin(time * 14) * 0.07;
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, 0, 0, callbacks);
      return;
    }

    // =========================================================================
    // 2. ACTIVE QUIRKY SIGNATURE MOVE EXECUTION
    // =========================================================================
    if (this.quirkState) {
      this._updateQuirkState(dt, player, dx, dy, dist, dirX, dirY, worldW, worldH, obstacles, callbacks, time);
      return;
    }

    // =========================================================================
    // 3. TELEGRAPHED BOSS / MINIBOSS SPECIAL MOVES
    // =========================================================================
    if (this.telegraphTimer > 0) {
      this.telegraphTimer -= dt;
      // Expressive telegraph windup squash/vibration
      this.tilt = Math.sin(time * 42) * 0.1;
      this.scaleX = 1.15;
      this.scaleY = 0.86;
      if (this.telegraphTimer <= 0 && this.pendingSpecial) {
        const spec = this.pendingSpecial;
        this.pendingSpecial = null;
        this._executeSpecial(spec, player, dx, dy, dirX, dirY, callbacks);
      }
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, 0, 0, callbacks);
      return;
    }

    // Active continuous rotating Spiral Barrage channel!
    if (this.spiralTimer > 0) {
      this.spiralTimer -= dt;
      this.spiralFireTick -= dt;
      this.spiralAngle += this.spiralSpinDir * (this.overdrive ? 3.8 : 2.9) * dt;
      this.tilt = Math.sin(time * 22) * 0.14;
      if (this.spiralFireTick <= 0) {
        this.spiralFireTick = this.overdrive ? 0.085 : this.enraged ? 0.105 : 0.125;
        const arms = this.overdrive ? 4 : this.enraged || this.tier === 'mapBoss' ? 3 : 2;
        const pSpd = (this.def.projectileSpeed || 360) * 0.88;
        for (let a = 0; a < arms; a++) {
          const ang = this.spiralAngle + (Math.PI * 2 * a) / arms;
          callbacks.spawnEnemyProjectile(this, ang, pSpd, Math.round(this.damage * 0.78), {
            color: this.overdrive ? '#f43f5e' : this.accent,
            radius: this.tier === 'mapBoss' ? 6 : 5,
          });
        }
      }
      // Slowly drift toward player while channeling!
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, dirX * this.speed * 0.42, dirY * this.speed * 0.42, callbacks);
      return;
    }

    // Active boss dash / combo-charge movement
    if (this.chargeTimer > 0) {
      this.chargeTimer -= dt;
      const chargeSpeed = this.speed * (this.overdrive ? 3.9 : this.enraged ? 3.6 : 3.25);
      this.tilt = this.chargeDirX * 0.24;
      if (Math.random() < 0.5) this._addAfterimage(this.accent, 0.22);
      this._applyKnockbackAndMove(
        dt,
        worldW,
        worldH,
        obstacles,
        this.chargeDirX * chargeSpeed,
        this.chargeDirY * chargeSpeed,
        callbacks
      );
      if (dist <= this.radius + player.radius + 10 && this.attackCooldown <= 0) {
        this.attackCooldown = 0.45;
        callbacks.onEnemyMeleeHit(this, Math.round(this.damage * 1.25));
      }
      if (this.chargeTimer <= 0) {
        if (this.chargeComboRemaining > 0) {
          // Chain right into next charge with crisp rapid telegraph!
          this.chargeComboRemaining -= 1;
          this.pendingSpecial = 'charge_chain';
          this.telegraphAngle = this._leadAngle(player, chargeSpeed);
          this.telegraphTimer = this.overdrive ? 0.22 : 0.28;
          this.telegraphRadius = 0;
        } else if (this.chargeEndBurst) {
          this.chargeEndBurst = false;
          const shards = this.overdrive ? 12 : this.enraged ? 9 : 6;
          for (let i = 0; i < shards; i++) {
            const a = (Math.PI * 2 * i) / shards;
            callbacks.spawnEnemyProjectile(this, a, (this.def.projectileSpeed || 350) * 0.88, Math.round(this.damage * 0.74));
          }
        }
      }
      return;
    }

    // Trigger Miniboss / Map Boss multi-pattern specials (tighter, more aggressive tempo!)
    if ((this.tier === 'miniboss' || this.tier === 'mapBoss') && this.specialCooldown <= 0 && dist < 540) {
      const next = this._pickNextPattern(dist);
      if (next) {
        this.lastPattern = next;
        this.pendingSpecial = next;
        const baseCd = this.tier === 'mapBoss' ? 2.15 : 2.4;
        this.specialCooldown = this.overdrive ? baseCd * 0.58 : this.enraged ? baseCd * 0.72 : baseCd;
        this.telegraphAngle = this._leadAngle(player, this.def.projectileSpeed || 380);
        this.quirkTargetX = player.x + (player.vx || 0) * 0.28;
        this.quirkTargetY = player.y + (player.vy || 0) * 0.28;

        if (next === 'ground_slam') {
          this.telegraphTimer = this.overdrive ? 0.42 : this.enraged ? 0.48 : 0.58;
          this.telegraphRadius = this.radius + 88;
        } else if (next === 'leap_slam') {
          this.telegraphTimer = this.overdrive ? 0.34 : this.enraged ? 0.38 : 0.46;
          this.telegraphRadius = this.radius + 72;
        } else if (next === 'charge' || next === 'combo_charge') {
          this.telegraphTimer = this.overdrive ? 0.32 : this.enraged ? 0.38 : 0.46;
          this.telegraphRadius = 0;
        } else if (next === 'dash_flank') {
          this.telegraphTimer = 0.24;
          this.telegraphRadius = 0;
        } else if (next === 'meteor_barrage') {
          this.telegraphTimer = 0.38;
          this.telegraphRadius = this.radius + 32;
        } else if (next === 'summon_adds') {
          this.telegraphTimer = 0.55;
          this.telegraphRadius = this.radius + 38;
        } else {
          this.telegraphTimer = this.overdrive ? 0.32 : this.enraged ? 0.38 : 0.46;
          this.telegraphRadius = this.radius + 28;
        }
        return;
      }
    }

    // =========================================================================
    // 4. TRIGGER QUIRKY SIGNATURE MOVES FOR NORMAL & ELITE MONSTERS!
    // =========================================================================
    if (this.quirk && this.quirkCooldown <= 0 && this.tier !== 'mapBoss') {
      if (this._tryStartQuirk(player, dx, dy, dist, dirX, dirY, callbacks)) {
        return;
      }
    }

    // =========================================================================
    // 5. STANDARD NATURAL COMBAT LOCOMOTION & PRIMARY ATTACK
    // =========================================================================
    let moveX = 0;
    let moveY = 0;
    const preferred = this.def.preferredDistance || 0;
    const cdMult = this.enraged ? 0.78 : 1.0;

    if (preferred > 0) {
      if (dist > preferred + 25) {
        moveX = dirX * this.speed;
        moveY = dirY * this.speed;
      } else if (dist < preferred - 45) {
        moveX = -dirX * this.speed * 0.65;
        moveY = -dirY * this.speed * 0.65;
      } else {
        const sign = (this.seed % 2) > 1 ? 1 : -1;
        moveX = -dirY * this.speed * 0.55 * sign;
        moveY = dirX * this.speed * 0.55 * sign;
      }

      if (dist <= (this.def.attackRange || 300) && this.attackCooldown <= 0) {
        this.attackCooldown = (this.def.attackCooldown || 1.6) * (this.overdrive ? 0.68 : cdMult);
        this.attackAnimTimer = 0.22;
        this.scaleX = 0.85;
        this.scaleY = 1.18;
        const pSpd = this.def.projectileSpeed || 300;
        // Bosses & Minibosses lead their shots smartly based on player velocity!
        const baseAngle =
          this.tier === 'miniboss' || this.tier === 'mapBoss'
            ? this._leadAngle(player, pSpd)
            : Math.atan2(dy, dx);
        const burst = this.def.burstCount || 1;
        for (let b = 0; b < burst; b++) {
          const offset = burst === 1 ? 0 : (b - (burst - 1) / 2) * 0.14;
          callbacks.spawnEnemyProjectile(this, baseAngle + offset, pSpd, this.damage);
        }
      }
    } else {
      if (dist > this.radius + player.radius - 2) {
        moveX = dirX * this.speed;
        moveY = dirY * this.speed;
        // Creepy sinusoidal zig-zag weave for plague_crawler!
        if (this.quirk === 'zigzag_rush' && dist > 55) {
          const weave = Math.sin(time * 9 + this.seed) * 0.75;
          moveX += -dirY * this.speed * weave;
          moveY += dirX * this.speed * weave;
        }
      }
      if (dist <= (this.def.attackRange || 36) + player.radius && this.attackCooldown <= 0) {
        this.attackCooldown = (this.def.attackCooldown || 1.2) * cdMult;
        this.attackAnimTimer = 0.24;
        // Expressive melee lunge squash & stretch!
        this.scaleX = 1.25;
        this.scaleY = 0.82;
        this.tilt = this.facingX * 0.24;
        callbacks.onEnemyMeleeHit(this, this.damage);
      }
    }

    this._applyGaitAnimation(dt, moveX, moveY, time, callbacks);
    this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, moveX, moveY, callbacks);
  }

  _updateIdleBehavior(dt, worldW, worldH, obstacles, callbacks, time) {
    this.idleActionTimer -= dt;
    this.ambientFxTimer -= dt;

    if (this.idleActionTimer <= 0) {
      // Alternate between wandering and one of this species' characteristic idle actions!
      if (this.idleAction !== 'wander' && Math.random() < 0.62) {
        this.idleAction = 'wander';
        this.shelled = false;
        this.idleActionTimer = 2.0 + Math.random() * 2.4;
        const a = Math.random() * Math.PI * 2;
        const rad = 28 + Math.random() * 82;
        this.patrolTargetX = Math.max(80, Math.min(worldW - 80, this.homeX + Math.cos(a) * rad));
        this.patrolTargetY = Math.max(80, Math.min(worldH - 80, this.homeY + Math.sin(a) * rad));
      } else {
        const pick = this.idleBehaviors[Math.floor(Math.random() * this.idleBehaviors.length)] || 'look_around';
        this.idleAction = pick;
        this.shelled = pick === 'shell_hide';
        this.idleActionTimer = pick === 'sleep' || pick === 'shell_hide' ? 3.5 + Math.random() * 3.0 : 1.5 + Math.random() * 1.8;
      }
    }

    let mx = 0;
    let my = 0;

    if (this.idleAction === 'wander') {
      const pdx = this.patrolTargetX - this.x;
      const pdy = this.patrolTargetY - this.y;
      const pdist = Math.hypot(pdx, pdy);
      if (pdist > 10) {
        const walkSpd = this.speed * 0.36;
        mx = (pdx / pdist) * walkSpd;
        my = (pdy / pdist) * walkSpd;
        if (Math.abs(mx) > 4) this.facingX = mx >= 0 ? 1 : -1;
      } else {
        this.idleActionTimer = Math.min(this.idleActionTimer, 0.25);
      }
      this._applyGaitAnimation(dt, mx, my, time, callbacks);
    } else if (this.idleAction === 'sniff') {
      // Lower nose to ground, quick sniffing bobs
      this.tilt = this.facingX * (0.18 + Math.sin(time * 18 + this.seed) * 0.08);
      this.scaleX = 1.08;
      this.scaleY = 0.91 + Math.sin(time * 18) * 0.04;
      if (this.ambientFxTimer <= 0) {
        this.ambientFxTimer = 0.7;
        if (callbacks.onDustPuff) callbacks.onDustPuff(this.x + this.facingX * 10, this.y + 6, 2, '#78716c');
      }
    } else if (this.idleAction === 'look_around') {
      // Periodically glance left & right
      const glance = Math.sin(time * 2.2 + this.seed);
      this.facingX = glance >= 0 ? 1 : -1;
      this.tilt = Math.sin(time * 4.4 + this.seed) * 0.06;
      this.animFrame = 0;
    } else if (this.idleAction === 'sleep') {
      // Curled breathing rhythm
      this.scaleX = 1.12 + Math.sin(time * 2.4 + this.seed) * 0.05;
      this.scaleY = 0.84 - Math.sin(time * 2.4 + this.seed) * 0.04;
      this.tilt = 0.05;
      this.animFrame = 0;
    } else if (this.idleAction === 'shake') {
      // Rapid full-body dry-ash shake!
      this.tilt = Math.sin(time * 36 + this.seed) * 0.24;
      this.scaleX = 1 + Math.sin(time * 36) * 0.1;
      this.animFrame = Math.floor(time * 14) % 2;
      if (this.ambientFxTimer <= 0) {
        this.ambientFxTimer = 0.3;
        if (callbacks.onDustPuff) callbacks.onDustPuff(this.x, this.y, 3, '#a8a29e');
      }
    } else if (this.idleAction === 'scratch') {
      // Quick nervous fidgeting
      this.scaleY = 1 + Math.abs(Math.sin(time * 14 + this.seed)) * 0.08;
      this.tilt = Math.sin(time * 14) * 0.1;
      this.animFrame = Math.floor(time * 6) % 2;
    } else if (this.idleAction === 'taunt') {
      // Flexing / bouncing defiantly in place
      const beat = Math.sin(time * 8 + this.seed);
      this.scaleX = 1.06 + beat * 0.1;
      this.scaleY = 0.96 - beat * 0.08;
      this.animFrame = beat > 0 ? 1 : 0;
      if (this.z === 0 && beat > 0.92 && this.gait !== 'hover') {
        this.vz = 110;
      }
    } else if (this.idleAction === 'shell_hide') {
      // Totally still inside crate shell (occasional tiny peek!)
      this.tilt = 0;
      this.animFrame = Math.sin(time * 1.4 + this.seed) > 0.82 ? 1 : 0;
    } else if (this.idleAction === 'twitch') {
      // Uncanny erratic head-snap / micro-glitch
      const jerk = Math.sin(time * 23 + this.seed * 3);
      this.tilt = jerk > 0.72 ? 0.32 * this.facingX : jerk < -0.78 ? -0.28 * this.facingX : 0;
      this.animFrame = jerk > 0.5 ? 1 : 0;
    } else if (this.idleAction === 'rev_weapon') {
      // Buzzsaw / gun revving with bright sparks
      this.tilt = Math.sin(time * 28) * 0.12;
      this.animFrame = Math.floor(time * 16) % 2;
      if (this.ambientFxTimer <= 0) {
        this.ambientFxTimer = 0.22;
        if (callbacks.onSpark) callbacks.onSpark(this.x + this.facingX * 12, this.y - 2, '#fbbf24', 3);
      }
    } else if (this.idleAction === 'laser_scan') {
      // Drone / Sentinel sweeping radar beam
      this.scanAngle = Math.sin(time * 1.5 + this.seed) * 1.3 + (this.facingX < 0 ? Math.PI : 0);
      this.aimAngle = this.scanAngle;
      this.laserActive = true;
      this.tilt = Math.cos(time * 1.5 + this.seed) * 0.12;
      this.animFrame = Math.floor(time * 12) % 2;
    }

    this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, mx, my, callbacks);
  }

  _tryStartQuirk(player, dx, dy, dist, dirX, dirY, callbacks) {
    const q = this.quirk;
    if (q === 'pounce' && dist > 70 && dist < 245) {
      this.quirkState = 'pounce_windup';
      this.quirkTimer = 0.36;
      this.quirkDirX = dirX;
      this.quirkDirY = dirY;
      this.quirkCooldown = 3.8 + Math.random() * 1.6;
      return true;
    }
    if (q === 'high_leap' && dist > 85 && dist < 290) {
      this.quirkState = 'leap_windup';
      this.quirkTimer = 0.42;
      this.quirkTargetX = player.x;
      this.quirkTargetY = player.y;
      this.quirkCooldown = 4.0 + Math.random() * 1.4;
      return true;
    }
    if (q === 'burrow' && dist > 65 && dist < 310) {
      this.quirkState = 'burrow_dive';
      this.quirkTimer = 0.4;
      this.quirkCooldown = 5.4 + Math.random() * 1.6;
      if (callbacks.onQuirkSound) callbacks.onQuirkSound('burrow');
      return true;
    }
    if (q === 'shell_turtle' && dist < 210) {
      this.quirkState = 'shell_turtle';
      this.quirkTimer = 1.15;
      this.shelled = true;
      this.quirkCooldown = 5.2 + Math.random() * 1.5;
      this.scaleX = 1.24;
      this.scaleY = 0.78;
      return true;
    }
    if (q === 'belly_puff' && dist < 275) {
      this.quirkState = 'puff_windup';
      this.quirkTimer = 0.72;
      this.puffed = true;
      this.quirkCooldown = 4.4 + Math.random() * 1.4;
      return true;
    }
    if (q === 'whirlwind' && dist < 230) {
      this.quirkState = 'whirlwind_windup';
      this.quirkTimer = 0.38;
      this.quirkCooldown = 5.6 + Math.random() * 1.4;
      return true;
    }
    if (q === 'glitch_blink' && dist < 300) {
      this._addAfterimage(this.accent, 0.42);
      const side = Math.random() < 0.5 ? 1 : -1;
      const blinkDist = 92 + Math.random() * 48;
      const bx = this.x + (-dirY * side * 0.85 + dirX * 0.25) * blinkDist;
      const by = this.y + (dirX * side * 0.85 + dirY * 0.25) * blinkDist;
      this.quirkState = 'blink_pop';
      this.quirkTimer = 0.22;
      this.quirkTargetX = bx;
      this.quirkTargetY = by;
      this.quirkCooldown = 3.8 + Math.random() * 1.6;
      if (callbacks.onQuirkSound) callbacks.onQuirkSound('blink');
      return true;
    }
    if (q === 'shield_brace' && dist < 240) {
      this.quirkState = 'shield_brace';
      this.quirkTimer = 1.35;
      this.shielded = true;
      this.quirkCooldown = 5.0 + Math.random() * 1.5;
      return true;
    }
    if (q === 'laser_snipe' && dist > 90 && dist < (this.def.attackRange || 320)) {
      this.quirkState = 'laser_aim';
      this.quirkTimer = 0.68;
      this.telegraphAngle = Math.atan2(dy, dx);
      this.quirkCooldown = 4.2 + Math.random() * 1.5;
      return true;
    }
    if (q === 'chest_pound' && dist < 210) {
      this.quirkState = 'chest_pound';
      this.quirkTimer = 0.62;
      this.quirkCooldown = 5.0 + Math.random() * 1.8;
      return true;
    }
    if (q === 'backhop' && dist < 115) {
      const side = Math.random() < 0.5 ? 1 : -1;
      this.quirkState = 'backhop_air';
      this.quirkTimer = 0.34;
      this.quirkDirX = -dirX * 0.72 + -dirY * side * 0.68;
      this.quirkDirY = -dirY * 0.72 + dirX * side * 0.68;
      this.vz = 195;
      this.scaleX = 0.82;
      this.scaleY = 1.24;
      this.quirkCooldown = 4.2 + Math.random() * 1.8;
      if (callbacks.onQuirkSound) callbacks.onQuirkSound('leap');
      return true;
    }
    return false;
  }

  _updateQuirkState(dt, player, dx, dy, dist, dirX, dirY, worldW, worldH, obstacles, callbacks, time) {
    this.quirkTimer -= dt;

    // 1. FERAL POUNCE (Ash Stalker / Cinder Ghoul)
    if (this.quirkState === 'pounce_windup') {
      this.scaleX = 1.28;
      this.scaleY = 0.68;
      this.tilt = Math.sin(time * 48) * 0.14;
      if (this.quirkTimer <= 0) {
        this.quirkState = 'pounce_air';
        this.quirkTimer = 0.38;
        this.vz = 230;
        this.scaleX = 0.78;
        this.scaleY = 1.32;
        if (callbacks.onQuirkSound) callbacks.onQuirkSound('leap');
        if (callbacks.onDustPuff) callbacks.onDustPuff(this.x, this.y + 8, 6, '#a8a29e');
      }
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, 0, 0, callbacks);
      return;
    }
    if (this.quirkState === 'pounce_air') {
      const spd = this.speed * 3.0;
      this.tilt = this.quirkDirX * 0.28;
      this.animFrame = 1;
      if (Math.random() < 0.45) this._addAfterimage(this.accent, 0.18);
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, this.quirkDirX * spd, this.quirkDirY * spd, callbacks);
      if (dist <= this.radius + player.radius + 8 && this.quirkHitCooldown <= 0) {
        this.quirkHitCooldown = 0.5;
        callbacks.onEnemyMeleeHit(this, Math.round(this.damage * 1.2));
      }
      if (this.quirkTimer <= 0) {
        this.quirkState = null;
      }
      return;
    }

    // 2. SKY-HIGH VAULT LEAP (Blight Hopper & Boss Leap Slam!)
    if (this.quirkState === 'leap_windup') {
      this.scaleX = 1.34;
      this.scaleY = 0.62;
      this.tilt = Math.sin(time * 40) * 0.08;
      if (this.quirkTimer <= 0) {
        const ldx = this.quirkTargetX - this.x;
        const ldy = this.quirkTargetY - this.y;
        const ldist = Math.min(270, Math.hypot(ldx, ldy) || 1);
        const flightTime = 0.62;
        this.quirkState = 'leap_air';
        this.quirkTimer = flightTime;
        this.quirkDirX = (ldx / (Math.hypot(ldx, ldy) || 1)) * (ldist / flightTime);
        this.quirkDirY = (ldy / (Math.hypot(ldx, ldy) || 1)) * (ldist / flightTime);
        this.vz = 0.5 * 780 * flightTime; // exact arc so it lands right on flightTime!
        this.scaleX = 0.72;
        this.scaleY = 1.38;
        if (callbacks.onQuirkSound) callbacks.onQuirkSound('leap');
        if (callbacks.onDustPuff) callbacks.onDustPuff(this.x, this.y + 8, 8, '#a8a29e');
      }
      return;
    }
    if (this.quirkState === 'leap_air') {
      this.animFrame = 1;
      this.tilt = Math.max(-0.35, Math.min(0.35, this.quirkDirX * 0.0012));
      if (Math.random() < 0.35) this._addAfterimage(this.accent, 0.2);
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, this.quirkDirX, this.quirkDirY, callbacks);
      if (this.quirkTimer <= 0) {
        this.quirkState = null;
        this.z = 0;
        this.vz = 0;
        const slamRad = this.tier === 'miniboss' || this.tier === 'mapBoss' ? this.radius + 68 : this.radius + 36;
        if (callbacks.onQuirkSlam) {
          callbacks.onQuirkSlam(this, slamRad, Math.round(this.damage * 1.3));
        }
        if (this.tier === 'miniboss' || this.tier === 'mapBoss') {
          const count = this.enraged ? 10 : 6;
          for (let i = 0; i < count; i++) {
            const ang = (Math.PI * 2 * i) / count;
            callbacks.spawnEnemyProjectile(this, ang, (this.def.projectileSpeed || 320) * 0.85, Math.round(this.damage * 0.75));
          }
        }
      }
      return;
    }

    // 3. SUBTERRANEAN BURROW (Slag Burrower)
    if (this.quirkState === 'burrow_dive') {
      this.spinAngle += 22 * dt;
      this.scaleX = 0.75 + Math.max(0, this.quirkTimer * 0.6);
      this.scaleY = 0.5 + Math.max(0, this.quirkTimer * 1.2);
      if (callbacks.onDustPuff && Math.random() < 0.5) callbacks.onDustPuff(this.x, this.y + 6, 3, '#78350f');
      if (this.quirkTimer <= 0) {
        this.burrowed = true;
        this.quirkState = 'burrow_move';
        this.quirkTimer = 1.15;
      }
      return;
    }
    if (this.quirkState === 'burrow_move') {
      const spd = this.speed * 1.75;
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, dirX * spd, dirY * spd, callbacks);
      if (callbacks.onDustPuff && Math.random() < 0.65) {
        callbacks.onDustPuff(this.x + (Math.random() - 0.5) * 14, this.y + (Math.random() - 0.5) * 10, 3, '#92400e');
      }
      if (this.quirkTimer <= 0 || dist < 44) {
        this.quirkState = 'burrow_erupt_warn';
        this.quirkTimer = 0.34;
      }
      return;
    }
    if (this.quirkState === 'burrow_erupt_warn') {
      if (callbacks.onDustPuff && Math.random() < 0.7) callbacks.onDustPuff(this.x, this.y, 4, '#fb923c');
      if (this.quirkTimer <= 0) {
        this.burrowed = false;
        this.quirkState = null;
        this.vz = 240;
        this.scaleX = 0.72;
        this.scaleY = 1.42;
        if (callbacks.onQuirkSlam) callbacks.onQuirkSlam(this, this.radius + 46, Math.round(this.damage * 1.35));
      }
      return;
    }

    // 4. SHELL TURTLE + SIDEWAYS CRAB SCUTTLE (Junk Mimic)
    if (this.quirkState === 'shell_turtle') {
      this.shelled = true;
      this.tilt = Math.sin(time * 24) * 0.05;
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, 0, 0, callbacks);
      if (this.quirkTimer <= 0) {
        this.shelled = false;
        this.quirkState = 'crab_scuttle';
        this.quirkTimer = 0.52;
        const side = Math.random() < 0.5 ? 1 : -1;
        this.quirkDirX = dirX * 0.8 + -dirY * side * 0.6;
        this.quirkDirY = dirY * 0.8 + dirX * side * 0.6;
        this.vz = 155;
        this.scaleX = 0.8;
        this.scaleY = 1.28;
      }
      return;
    }
    if (this.quirkState === 'crab_scuttle') {
      const spd = this.speed * 2.55;
      this.animFrame = Math.floor(time * 18) % 2;
      this.tilt = Math.sin(time * 32) * 0.22;
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, this.quirkDirX * spd, this.quirkDirY * spd, callbacks);
      if (dist <= this.radius + player.radius + 6 && this.quirkHitCooldown <= 0) {
        this.quirkHitCooldown = 0.45;
        callbacks.onEnemyMeleeHit(this, Math.round(this.damage * 1.15));
      }
      if (this.quirkTimer <= 0) this.quirkState = null;
      return;
    }

    // 5. BELLY PUFF-UP & ARCING ACID BELCH (Spore Bloater)
    if (this.quirkState === 'puff_windup') {
      this.puffed = true;
      const swell = 1.18 + (0.72 - Math.max(0, this.quirkTimer)) * 0.35;
      this.scaleX = swell + Math.sin(time * 34) * 0.08;
      this.scaleY = swell - Math.sin(time * 34) * 0.08;
      this.tilt = Math.sin(time * 28) * 0.14;
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, 0, 0, callbacks);
      if (this.quirkTimer <= 0) {
        this.puffed = false;
        this.quirkState = null;
        this.scaleX = 0.72;
        this.scaleY = 1.32;
        const base = Math.atan2(dy, dx);
        for (let i = -1; i <= 1; i++) {
          callbacks.spawnEnemyProjectile(this, base + i * 0.24, 240, this.damage, {
            color: '#a3e635',
            radius: 6,
            lobHeight: 44,
          });
        }
        if (callbacks.onDustPuff) callbacks.onDustPuff(this.x, this.y, 10, '#a3e635');
      }
      return;
    }

    // 6. WHIRLWIND SPIN + DIZZY RECOVERY (Buzzsaw Scav)
    if (this.quirkState === 'whirlwind_windup') {
      this.tilt = Math.sin(time * 42) * 0.18;
      this.scaleX = 1.18;
      this.scaleY = 0.84;
      if (callbacks.onSpark && Math.random() < 0.6) callbacks.onSpark(this.x + this.facingX * 12, this.y, '#fbbf24', 2);
      if (this.quirkTimer <= 0) {
        this.quirkState = 'whirlwind_spin';
        this.quirkTimer = 1.35;
      }
      return;
    }
    if (this.quirkState === 'whirlwind_spin') {
      this.spinAngle += 24 * dt;
      this.animFrame = Math.floor(time * 20) % 2;
      const spd = this.speed * 1.85;
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, dirX * spd, dirY * spd, callbacks);
      if (callbacks.onSpark && Math.random() < 0.55) {
        callbacks.onSpark(this.x + (Math.random() - 0.5) * 24, this.y + (Math.random() - 0.5) * 24, '#fbbf24', 2);
      }
      if (dist <= this.radius + player.radius + 10 && this.quirkHitCooldown <= 0) {
        this.quirkHitCooldown = 0.32;
        callbacks.onEnemyMeleeHit(this, Math.round(this.damage * 0.78));
      }
      if (this.quirkTimer <= 0) {
        this.quirkState = null;
        this.spinAngle = 0;
        this.dizzyTimer = 1.55; // Quirky dizzy stagger with spinning stars!
        if (callbacks.onQuirkSound) callbacks.onQuirkSound('dizzy');
      }
      return;
    }

    // 7. GLITCH BLINK POP (Mirage Weaver / Volt Wisp / Rift Reaper)
    if (this.quirkState === 'blink_pop') {
      this.scaleX = 0.45;
      this.scaleY = 1.55;
      this.tilt = (Math.random() - 0.5) * 0.4;
      if (this.quirkTimer <= 0) {
        this.quirkState = null;
        const nx = Math.max(this.radius + 14, Math.min(worldW - this.radius - 14, this.quirkTargetX));
        const ny = Math.max(this.radius + 14, Math.min(worldH - this.radius - 14, this.quirkTargetY));
        let blocked = false;
        for (const obs of obstacles) {
          if (this._overlap(nx, ny, this.radius + 2, obs)) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          this._addAfterimage(this.accent, 0.35);
          this.x = nx;
          this.y = ny;
        }
        this.scaleX = 1.32;
        this.scaleY = 0.76;
        if (callbacks.onSpark) callbacks.onSpark(this.x, this.y, this.accent, 8);
      }
      return;
    }

    // 8. RIOT SHIELD BRACE + BASH (Riot Bulwark)
    if (this.quirkState === 'shield_brace') {
      this.shielded = true;
      const slowSpd = this.speed * 0.65;
      this._applyGaitAnimation(dt, dirX * slowSpd, dirY * slowSpd, time, callbacks);
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, dirX * slowSpd, dirY * slowSpd, callbacks);
      if (this.quirkTimer <= 0) {
        this.quirkState = 'shield_bash';
        this.quirkTimer = 0.34;
        this.quirkDirX = dirX;
        this.quirkDirY = dirY;
        this.scaleX = 1.25;
        this.scaleY = 0.85;
      }
      return;
    }
    if (this.quirkState === 'shield_bash') {
      const spd = this.speed * 3.1;
      if (Math.random() < 0.4) this._addAfterimage('#38bdf8', 0.18);
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, this.quirkDirX * spd, this.quirkDirY * spd, callbacks);
      if (dist <= this.radius + player.radius + 10 && this.quirkHitCooldown <= 0) {
        this.quirkHitCooldown = 0.5;
        callbacks.onEnemyMeleeHit(this, Math.round(this.damage * 1.25));
      }
      if (this.quirkTimer <= 0) {
        this.shielded = false;
        this.quirkState = null;
      }
      return;
    }

    // 9. LASER LOCK-ON SNIPE (Wasteland Marksman & Rogue Vault Drone)
    if (this.quirkState === 'laser_aim') {
      this.laserActive = true;
      // Gently track player for first half, then lock angle so player can dodge!
      if (this.quirkTimer > 0.24) {
        this.telegraphAngle = Math.atan2(dy, dx);
      }
      this.aimAngle = this.telegraphAngle;
      this.scaleX = 1.1;
      this.scaleY = 0.88; // crouched kneel aim
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, 0, 0, callbacks);
      if (this.quirkTimer <= 0) {
        this.laserActive = false;
        this.quirkState = null;
        this.scaleX = 0.82;
        this.scaleY = 1.22;
        const spd = (this.def.projectileSpeed || 380) * 1.3;
        callbacks.spawnEnemyProjectile(this, this.telegraphAngle, spd, Math.round(this.damage * 1.25), {
          color: this.accent,
          radius: 5,
        });
      }
      return;
    }

    // 10. CHEST-POUND FLEX & HEAVY HOP STOMP (Scrap Brute & Bunker Golem)
    if (this.quirkState === 'chest_pound') {
      const beat = Math.sin(time * 24);
      this.scaleX = 1.12 + beat * 0.14;
      this.scaleY = 0.92 - beat * 0.1;
      this.animFrame = beat > 0 ? 1 : 0;
      if (callbacks.onDustPuff && Math.random() < 0.35) callbacks.onDustPuff(this.x, this.y - 4, 2, this.accent);
      if (this.quirkTimer <= 0) {
        this.quirkState = 'stomp_hop';
        this.quirkTimer = 0.36;
        this.quirkDirX = dirX;
        this.quirkDirY = dirY;
        this.vz = 190;
      }
      return;
    }
    if (this.quirkState === 'stomp_hop') {
      const spd = this.speed * 2.2;
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, this.quirkDirX * spd, this.quirkDirY * spd, callbacks);
      if (this.quirkTimer <= 0) {
        this.quirkState = null;
        if (callbacks.onQuirkSlam) callbacks.onQuirkSlam(this, this.radius + 54, Math.round(this.damage * 1.25));
      }
      return;
    }

    // 11. AGILE BACKHOP / FLIP DODGE (Rust Raider / Cinder Spitter / Dread Enforcer)
    if (this.quirkState === 'backhop_air') {
      const spd = this.speed * 2.35;
      this.tilt = -this.facingX * 0.3;
      this._applyKnockbackAndMove(dt, worldW, worldH, obstacles, this.quirkDirX * spd, this.quirkDirY * spd, callbacks);
      if (this.quirkTimer <= 0) {
        this.quirkState = null;
        // Cheeky counter-shot if ranged!
        if ((this.def.preferredDistance || 0) > 0) {
          callbacks.spawnEnemyProjectile(this, Math.atan2(dy, dx), this.def.projectileSpeed || 320, this.damage);
        }
      }
      return;
    }

    this.quirkState = null;
  }

  _applyGaitAnimation(dt, mx, my, time, callbacks) {
    const spd = Math.hypot(mx, my);
    if (spd < 5) {
      // Gentle idle breathing
      this.tilt *= Math.pow(0.01, dt);
      this.animFrame = Math.sin(time * 2.8 + this.seed) > 0.45 ? 1 : 0;
      return;
    }

    const rate = this.gait === 'scuttle' ? 0.14 : this.gait === 'heavy' ? 0.06 : 0.095;
    const prevPhase = this.stridePhase;
    this.stridePhase += spd * dt * rate;
    this.animFrame = Math.floor(this.stridePhase / Math.PI) % 2;

    if (this.gait === 'quadruped') {
      const s = Math.sin(this.stridePhase);
      this.tilt = (mx >= 0 ? 1 : -1) * 0.1 + s * 0.14;
      if (this.z === 0 && s > 0.82 && Math.sin(prevPhase) <= 0.82) {
        this.vz = 95;
        if (callbacks.onDustPuff) callbacks.onDustPuff(this.x, this.y + 8, 2, '#a8a29e');
      }
    } else if (this.gait === 'biped') {
      this.tilt = Math.sin(this.stridePhase) * 0.11 + (mx / Math.max(1, this.speed)) * 0.08;
      this.scaleY = 1 + Math.abs(Math.sin(this.stridePhase)) * 0.06;
      if (this.stepDustCooldown <= 0 && spd > this.speed * 0.75) {
        this.stepDustCooldown = 0.34;
        if (callbacks.onDustPuff) callbacks.onDustPuff(this.x, this.y + this.radius * 0.55, 2, '#78716c');
      }
    } else if (this.gait === 'hover') {
      this.tilt = Math.max(-0.24, Math.min(0.24, (mx / Math.max(1, this.speed)) * 0.2));
      this.animFrame = Math.floor(time * 14 + this.seed) % 2;
    } else if (this.gait === 'scuttle') {
      this.tilt = Math.sin(this.stridePhase * 1.6) * 0.18;
      this.scaleX = 1 + Math.sin(this.stridePhase * 1.6) * 0.07;
      if (this.stepDustCooldown <= 0) {
        this.stepDustCooldown = 0.28;
        if (callbacks.onDustPuff) callbacks.onDustPuff(this.x, this.y + 6, 1, '#78716c');
      }
    } else if (this.gait === 'heavy') {
      const s = Math.sin(this.stridePhase);
      this.tilt = s * 0.1;
      if (s < -0.85 && Math.sin(prevPhase) >= -0.85) {
        // Heavy footfall thud!
        this.scaleX = 1.12;
        this.scaleY = 0.9;
        if (callbacks.onDustPuff) callbacks.onDustPuff(this.x, this.y + this.radius * 0.6, 4, '#a8a29e');
      }
    } else if (this.gait === 'hop') {
      if (this.z === 0) {
        this.vz = 155;
        this.scaleX = 0.86;
        this.scaleY = 1.2;
        if (callbacks.onDustPuff) callbacks.onDustPuff(this.x, this.y + 8, 3, '#a8a29e');
      }
      this.tilt = (mx >= 0 ? 1 : -1) * 0.14;
    } else if (this.gait === 'waddle') {
      this.tilt = Math.sin(this.stridePhase) * 0.24;
      this.scaleX = 1 + Math.abs(Math.sin(this.stridePhase)) * 0.1;
      this.scaleY = 1 - Math.abs(Math.sin(this.stridePhase)) * 0.08;
    }
  }

  _leadAngle(player, projSpeed) {
    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const dist = Math.hypot(dx, dy);
    const t = Math.min(0.5, dist / Math.max(120, projSpeed));
    const px = player.x + (player.vx || 0) * t * 0.56;
    const py = player.y + (player.vy || 0) * t * 0.56;
    return Math.atan2(py - this.y, px - this.x);
  }

  _executeSpecial(spec, player, dx, dy, dirX, dirY, callbacks) {
    const pSpd = this.def.projectileSpeed || 370;
    const aim = this._leadAngle(player, pSpd);

    if (spec === 'charge' || spec === 'combo_charge' || spec === 'charge_chain') {
      this.chargeTimer = this.overdrive ? 0.44 : this.enraged ? 0.42 : 0.38;
      this.chargeDirX = Math.cos(this.telegraphAngle);
      this.chargeDirY = Math.sin(this.telegraphAngle);
      this.chargeEndBurst = true;
      if (spec === 'combo_charge') {
        this.chargeComboRemaining = this.overdrive ? 2 : this.enraged ? 2 : 1;
      }
    } else if (spec === 'spiral_barrage') {
      this.spiralTimer = this.overdrive ? 1.45 : this.enraged ? 1.25 : 1.05;
      this.spiralFireTick = 0;
      this.spiralAngle = aim;
      this.spiralSpinDir = Math.random() < 0.5 ? 1 : -1;
    } else if (spec === 'meteor_barrage') {
      const count = this.overdrive ? 7 : this.enraged ? 5 : 4;
      if (callbacks.spawnHazard) {
        for (let i = 0; i < count; i++) {
          const lead = 0.25 + i * 0.14;
          const jitterA = Math.random() * Math.PI * 2;
          const jitterR = i === 0 ? 12 : 35 + Math.random() * 88;
          const hx = player.x + (player.vx || 0) * lead * 0.6 + Math.cos(jitterA) * jitterR;
          const hy = player.y + (player.vy || 0) * lead * 0.6 + Math.sin(jitterA) * jitterR;
          callbacks.spawnHazard(
            hx,
            hy,
            this.tier === 'mapBoss' ? 54 : 46,
            0.72 + i * 0.12,
            Math.round(this.damage * 1.15),
            this.overdrive ? '#f43f5e' : this.accent
          );
        }
      }
      // Also pressure with a fast aimed burst
      for (let i = -1; i <= 1; i++) {
        callbacks.spawnEnemyProjectile(this, aim + i * 0.18, pSpd * 1.05, Math.round(this.damage * 0.85));
      }
    } else if (spec === 'leap_slam') {
      this.quirkTargetX = player.x + (player.vx || 0) * 0.32;
      this.quirkTargetY = player.y + (player.vy || 0) * 0.32;
      const ldx = this.quirkTargetX - this.x;
      const ldy = this.quirkTargetY - this.y;
      const ldist = Math.min(340, Math.hypot(ldx, ldy) || 1);
      const flightTime = 0.58;
      this.quirkState = 'leap_air';
      this.quirkTimer = flightTime;
      this.quirkDirX = (ldx / (Math.hypot(ldx, ldy) || 1)) * (ldist / flightTime);
      this.quirkDirY = (ldy / (Math.hypot(ldx, ldy) || 1)) * (ldist / flightTime);
      this.vz = 0.5 * 780 * flightTime;
      this.scaleX = 0.72;
      this.scaleY = 1.38;
      if (callbacks.onQuirkSound) callbacks.onQuirkSound('leap');
    } else if (spec === 'dash_flank') {
      const side = Math.random() < 0.5 ? 1 : -1;
      this.chargeTimer = 0.26;
      this.chargeDirX = -dirY * side;
      this.chargeDirY = dirX * side;
      this.chargeEndBurst = false;
      this.followUpTimer = 0.26;
      this.followUpAction = () => {
        if (this.dead) return;
        const leadA = this._leadAngle(player, pSpd * 1.15);
        const count = this.overdrive ? 7 : this.enraged ? 5 : 4;
        for (let i = 0; i < count; i++) {
          const off = (i - (count - 1) / 2) * 0.1;
          callbacks.spawnEnemyProjectile(this, leadA + off, pSpd * 1.15, Math.round(this.damage * 0.88));
        }
      };
    } else if (spec === 'spread_burst') {
      const count = this.overdrive ? 9 : this.enraged ? 7 : 5;
      for (let i = 0; i < count; i++) {
        const off = (i - (count - 1) / 2) * 0.13;
        callbacks.spawnEnemyProjectile(this, aim + off, pSpd * 1.04, Math.round(this.damage * 0.85));
      }
      if (this.enraged || this.tier === 'mapBoss') {
        this.followUpTimer = 0.3;
        this.followUpAction = () => {
          if (this.dead) return;
          const lead2 = this._leadAngle(player, pSpd * 1.1);
          const c2 = this.overdrive ? 6 : 4;
          for (let i = 0; i < c2; i++) {
            const off = (i - (c2 - 1) / 2) * 0.14;
            callbacks.spawnEnemyProjectile(this, lead2 + off, pSpd * 1.1, Math.round(this.damage * 0.82));
          }
        };
      }
    } else if (spec === 'radial_spiral') {
      const count = this.def.radialCount || 12;
      for (let i = 0; i < count; i++) {
        const ang = aim + (Math.PI * 2 * i) / count;
        callbacks.spawnEnemyProjectile(this, ang, pSpd * 0.94, Math.round(this.damage * 0.85));
      }
      if (this.enraged || this.tier === 'mapBoss') {
        this.followUpTimer = 0.28;
        this.followUpAction = () => {
          if (this.dead) return;
          const halfStep = Math.PI / count;
          for (let i = 0; i < count; i++) {
            const ang = aim + halfStep + (Math.PI * 2 * i) / count;
            callbacks.spawnEnemyProjectile(this, ang, pSpd * 0.9, Math.round(this.damage * 0.82));
          }
        };
      }
    } else if (spec === 'ground_slam') {
      const rad = this.radius + 88;
      callbacks.onBossSlam(this, rad, Math.round(this.damage * 1.4));
      const debris = this.overdrive ? 14 : this.enraged ? 10 : 8;
      for (let i = 0; i < debris; i++) {
        const ang = (Math.PI * 2 * i) / debris;
        callbacks.spawnEnemyProjectile(this, ang, pSpd * 0.78, Math.round(this.damage * 0.76));
      }
    } else if (spec === 'summon_adds') {
      this.hasSummonedAdds = true;
      if (callbacks.onBossSummon) {
        callbacks.onBossSummon(this, this.def.summonId || 'ash_stalker', this.overdrive ? 4 : this.enraged ? 3 : 2);
      }
    }
  }

  applyKnockback(kx, ky) {
    const resist =
      this.tier === 'mapBoss'
        ? 0.04
        : this.tier === 'miniboss'
        ? 0.09
        : this.shelled || this.shielded
        ? 0.15
        : this.archetype === 'tank'
        ? 0.28
        : 1.0;
    this.knockX += kx * resist;
    this.knockY += ky * resist;
  }

  _applyKnockbackAndMove(dt, worldW, worldH, obstacles, mx, my) {
    this.vx = mx;
    this.vy = my;
    const totalDx = (mx + this.knockX) * dt;
    const totalDy = (my + this.knockY) * dt;
    this.knockX *= Math.pow(0.05, dt);
    this.knockY *= Math.pow(0.05, dt);

    const airborneVault = this.quirkState === 'leap_air' && this.z > 18;
    const r = this.radius;
    this.x = Math.max(r + 10, Math.min(worldW - r - 10, this.x + totalDx));
    for (const obs of obstacles) {
      if (airborneVault && obs.kind === 'prop_solid') continue;
      if (this._overlap(this.x, this.y, r, obs)) {
        if (totalDx > 0) this.x = obs.x - r;
        else if (totalDx < 0) this.x = obs.x + obs.w + r;
      }
    }

    this.y = Math.max(r + 10, Math.min(worldH - r - 10, this.y + totalDy));
    for (const obs of obstacles) {
      if (airborneVault && obs.kind === 'prop_solid') continue;
      if (this._overlap(this.x, this.y, r, obs)) {
        if (totalDy > 0) this.y = obs.y - r;
        else if (totalDy < 0) this.y = obs.y + obs.h + r;
      }
    }
  }

  _overlap(cx, cy, cr, rect) {
    const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
    const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
    const dx = cx - nx;
    const dy = cy - ny;
    return dx * dx + dy * dy < cr * cr;
  }
}
