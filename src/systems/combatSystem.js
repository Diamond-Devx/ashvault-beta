import { Projectile } from '../entities/projectile.js';
import { audio } from '../core/audio.js';

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function performPlayerAttack(player, weaponDef, run) {
  const wStats = weaponDef.stats || {};
  const baseDmg = (weaponDef.computedDamage || wStats.damage || 12) + player.stats.damageBonus;

  if (weaponDef.weaponType === 'ranged') {
    const pellets = wStats.pellets || 1;
    const spread = wStats.spread || 0.05;
    const speed = wStats.projectileSpeed || 560;
    const range = wStats.range || 400;
    const pierce = wStats.pierce || 0;

    for (let i = 0; i < pellets; i++) {
      const jitter = (Math.random() - 0.5) * spread * 2;
      const angle = player.aimAngle + jitter;
      const isCrit = Math.random() < player.stats.critChance;
      const dmg = Math.round(baseDmg * (isCrit ? player.stats.critMult : 1));
        run.projectiles.push(
          new Projectile({
            x: player.x + Math.cos(angle) * 16,
            y: player.y + Math.sin(angle) * 16,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            damage: dmg,
            owner: 'player',
            color: isCrit ? '#fbbf24' : weaponDef.iconColor || '#fef08a',
            radius: pierce > 0 ? 5 : 4,
            range,
            pierce,
            isCrit,
            kind: weaponDef.weaponClass === 'bow' ? 'arrow' : 'bullet',
            silent: Boolean(wStats.silent),
          })
        );
    }
    return;
  }

  // Melee arc / Spear narrow piercing thrust attack
  const reach = wStats.range || 64;
  const halfArc = (wStats.arc || 1.5) / 2;
  const kbForce = wStats.knockback || 230;
  let hitAny = false;

  for (const m of run.monsters) {
    if (m.dead || m.burrowed) continue;
    const dx = m.x - player.x;
    const dy = m.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > reach + m.radius) continue;

    const ang = Math.atan2(dy, dx);
    const diff = Math.abs(normalizeAngle(ang - player.aimAngle));
    if (diff <= halfArc) {
      const isCrit = Math.random() < player.stats.critChance;
      const dmg = Math.round(baseDmg * (isCrit ? player.stats.critMult : 1));
      damageMonster(m, dmg, isCrit, Math.cos(ang) * kbForce, Math.sin(ang) * kbForce, player, run);
      hitAny = true;
    }
  }

  if (hitAny) {
    audio.hit();
  }
}

export function damageMonster(monster, dmg, isCrit, knockX, knockY, player, run, opts = {}) {
  if (monster.dead || monster.burrowed) return;

  // Frontal Riot Shield block for Riot Bulwark!
  if (monster.shielded) {
    const attackFromX = player.x - monster.x;
    const isFrontal = (attackFromX >= 0 && monster.facingX > 0) || (attackFromX <= 0 && monster.facingX < 0);
    if (isFrontal) {
      dmg = Math.max(1, Math.round(dmg * 0.2));
      monster.hitFlashTimer = 0.06;
      monster.scaleX = 0.88;
      monster.scaleY = 1.14;
      if (audio.clang) audio.clang();
      run.particles.burst(monster.x + monster.facingX * 14, monster.y, '#38bdf8', 8, 160);
      run.particles.floatText(monster.x, monster.y - monster.radius - 12, `BLOCKED (${dmg})`, '#38bdf8', 11);
      monster.hp -= dmg;
      if (monster.hp <= 0) {
        monster.dead = true;
        run.onMonsterKilled(monster);
      }
      return;
    }
  }

  // Armored Crate Shell reduction for Junk Mimic!
  let finalDmg = dmg;
  if (monster.shelled) {
    finalDmg = Math.max(1, Math.round(dmg * 0.28));
    if (audio.clang) audio.clang();
    run.particles.burst(monster.x, monster.y, '#fbbf24', 7, 150);
    run.particles.floatText(monster.x, monster.y - monster.radius - 12, `CLANG -${finalDmg}`, '#fbbf24', 11);
  }

  monster.hp -= finalDmg;
  monster.hitFlashTimer = 0.1;
  // Tactile hit recoil squash & tiny wobble!
  monster.scaleX = 1.22;
  monster.scaleY = 0.82;
  monster.tilt = (knockX >= 0 ? 1 : -1) * 0.22;
  monster.alert();
  monster.applyKnockback(knockX, knockY);

  // Alert nearby squad mates guarding the same POI (190px radius) — skipped for Silent Bow hits!
  if (!opts.silent) {
    for (const ally of run.monsters) {
      if (!ally.dead && !ally.alerted && Math.hypot(ally.x - monster.x, ally.y - monster.y) <= 190) {
        ally.alert();
      }
    }
  }

  // Lifesteal stat (e.g. Signet of the Cinder)
  if (player.stats.lifesteal > 0 && player.hp > 0) {
    const heal = finalDmg * player.stats.lifesteal;
    player.hp = Math.min(player.stats.maxHp, player.hp + heal);
  }

  if (!monster.shelled) {
    run.particles.burst(monster.x, monster.y, isCrit ? '#fbbf24' : '#f97316', isCrit ? 9 : 5, 130);
    run.particles.floatText(
      monster.x + (Math.random() - 0.5) * 14,
      monster.y - monster.radius - 8 - (monster.z || 0),
      isCrit ? `${finalDmg}!` : `${finalDmg}`,
      isCrit ? '#fbbf24' : '#f8fafc',
      isCrit ? 15 : 12
    );
  }

  if (monster.hp <= 0) {
    monster.dead = true;
    // Spore Bloater quirky death pop: sprays toxic spore globs!
    if (monster.id === 'spore_bloater') {
      run.particles.burst(monster.x, monster.y, '#a3e635', 18, 200);
      if (run.particles.shockwave) run.particles.shockwave(monster.x, monster.y, 68, '#a3e635');
      for (let s = 0; s < 6; s++) {
        const ang = (Math.PI * 2 * s) / 6 + 0.3;
        run.projectiles.push(
          new Projectile({
            x: monster.x,
            y: monster.y,
            vx: Math.cos(ang) * 195,
            vy: Math.sin(ang) * 195,
            damage: Math.round(monster.damage * 0.75),
            owner: 'enemy',
            color: '#a3e635',
            radius: 5,
            range: 190,
            lobHeight: 36,
          })
        );
      }
    }
    run.onMonsterKilled(monster);
  }
}

export function updateProjectilesAndCollisions(dt, run) {
  const { projectiles, monsters, player, obstacles, worldW, worldH, particles } = run;

  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.update(dt, worldW, worldH, obstacles);
    if (p.dead) {
      particles.burst(p.x, p.y, p.color, 3, 60);
      projectiles.splice(i, 1);
      continue;
    }

    if (p.owner === 'player') {
      for (const m of monsters) {
        if (m.dead || m.burrowed || p.hitIds.has(m.uid)) continue;
        const dist = Math.hypot(p.x - m.x, p.y - m.y);
        if (dist <= m.radius + p.radius) {
          p.hitIds.add(m.uid);
          const spd = Math.hypot(p.vx, p.vy) || 1;
          damageMonster(m, p.damage, p.isCrit, (p.vx / spd) * 140, (p.vy / spd) * 140, player, run, {
            silent: p.silent,
          });
          audio.hit();
          if (p.pierce > 0) {
            p.pierce -= 1;
          } else {
            p.dead = true;
            break;
          }
        }
      }
    } else {
      // Enemy projectile hitting player
      const dist = Math.hypot(p.x - player.x, p.y - player.y);
      if (dist <= player.radius + p.radius) {
        const dealt = player.takeDamage(p.damage);
        if (dealt > 0) {
          particles.burst(player.x, player.y, '#ef4444', 7, 120);
          particles.floatText(player.x, player.y - 24, `-${dealt}`, '#f87171', 14);
          run.screenShake = Math.max(run.screenShake, 6);
        }
        p.dead = true;
      }
    }

    if (p.dead) {
      projectiles.splice(i, 1);
    }
  }
}
