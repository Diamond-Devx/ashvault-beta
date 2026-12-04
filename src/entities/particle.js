export class ParticleSystem {
  constructor() {
    this.particles = [];
    this.rings = [];
    this.floatingTexts = [];
    this.ash = [];
    // 2-layer parallax atmospheric ash & warm drifting embers
    for (let i = 0; i < 56; i++) {
      const foreground = i >= 34;
      const isEmber = foreground && i % 4 === 0;
      this.ash.push({
        x: Math.random(),
        y: Math.random(),
        size: foreground ? 2 + Math.floor(Math.random() * 2) : 1 + Math.floor(Math.random() * 2),
        speedX: (foreground ? 0.032 : 0.012) + Math.random() * 0.025,
        speedY: (foreground ? 0.04 : 0.016) + Math.random() * 0.03,
        alpha: foreground ? 0.28 + Math.random() * 0.25 : 0.1 + Math.random() * 0.16,
        color: isEmber ? '#fb923c' : foreground ? '#e7e2da' : '#a8a29e',
        wobble: Math.random() * Math.PI * 2,
      });
    }
  }

  burst(x, y, color = '#f97316', count = 8, speed = 120) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        z: 2 + Math.random() * 6,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        vz: 40 + Math.random() * 90,
        gravity: 260,
        size: 2 + Math.floor(Math.random() * 4),
        color,
        life: 0.26 + Math.random() * 0.26,
        maxLife: 0.52,
      });
    }
  }

  dust(x, y, count = 4, color = '#a8a29e') {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 18 + Math.random() * 42;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y + (Math.random() - 0.5) * 5,
        z: 1,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s * 0.6 - 8,
        vz: 16 + Math.random() * 24,
        gravity: 35,
        size: 3 + Math.floor(Math.random() * 3),
        color,
        life: 0.28 + Math.random() * 0.22,
        maxLife: 0.5,
      });
    }
  }

  casing(x, y, aimAngle) {
    const ejectAngle = aimAngle + (Math.random() < 0.5 ? 1 : -1) * (1.35 + Math.random() * 0.45);
    const spd = 55 + Math.random() * 45;
    this.particles.push({
      x,
      y,
      z: 8,
      vx: Math.cos(ejectAngle) * spd,
      vy: Math.sin(ejectAngle) * spd,
      vz: 105 + Math.random() * 45,
      gravity: 460,
      size: 2,
      color: '#facc15',
      life: 0.48,
      maxLife: 0.48,
      bounce: true,
    });
  }

  sweat(x, y) {
    this.particles.push({
      x,
      y,
      z: 10,
      vx: (Math.random() - 0.5) * 30,
      vy: -12,
      vz: 65,
      gravity: 320,
      size: 3,
      color: '#38bdf8',
      life: 0.42,
      maxLife: 0.42,
    });
  }

  shockwave(x, y, maxRadius = 64, color = '#f59e0b') {
    this.rings.push({
      x,
      y,
      radius: 8,
      maxRadius,
      color,
      life: 0.34,
      maxLife: 0.34,
    });
  }

  floatText(x, y, text, color = '#ffffff', size = 13) {
    this.floatingTexts.push({
      x,
      y,
      text,
      color,
      size,
      vy: -38,
      life: 0.85,
      maxLife: 0.85,
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(0.12, dt);
      p.vy *= Math.pow(0.12, dt);
      if (p.gravity) {
        p.z = (p.z || 0) + (p.vz || 0) * dt;
        p.vz = (p.vz || 0) - p.gravity * dt;
        if (p.z < 0) {
          p.z = 0;
          if (p.bounce && Math.abs(p.vz) > 40) {
            p.vz = -p.vz * 0.45;
          } else {
            p.vz = 0;
          }
        }
      }
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const t = 1 - Math.max(0, r.life / r.maxLife);
      r.radius = 8 + (r.maxRadius - 8) * (1 - Math.pow(1 - t, 2.2));
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.y += t.vy * dt;
      t.life -= dt;
      if (t.life <= 0) this.floatingTexts.splice(i, 1);
    }

    for (const a of this.ash) {
      a.wobble += dt * 2.2;
      a.x = (a.x + (a.speedX + Math.sin(a.wobble) * 0.004) * dt + 1) % 1;
      a.y = (a.y + a.speedY * dt) % 1;
    }
  }

  drawGroundRings(ctx, camX, camY) {
    for (const r of this.rings) {
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha * 0.78;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1.5, 4 * alpha);
      ctx.beginPath();
      ctx.ellipse(Math.floor(r.x - camX), Math.floor(r.y - camY), r.radius, r.radius * 0.65, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  drawWorld(ctx, camX, camY) {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      const sx = Math.floor(p.x - camX);
      const sy = Math.floor(p.y - camY - (p.z || 0));
      if ((p.z || 0) > 2) {
        ctx.globalAlpha = alpha * 0.35;
        ctx.fillStyle = '#000000';
        ctx.fillRect(sx, Math.floor(p.y - camY), p.size, Math.max(1, p.size - 1));
      }
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(sx, sy, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    ctx.textAlign = 'center';
    for (const t of this.floatingTexts) {
      ctx.globalAlpha = Math.max(0, Math.min(1, t.life / (t.maxLife * 0.6)));
      ctx.font = `bold ${t.size}px monospace`;
      ctx.fillStyle = '#000000';
      ctx.fillText(t.text, Math.floor(t.x - camX) + 1, Math.floor(t.y - camY) + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, Math.floor(t.x - camX), Math.floor(t.y - camY));
    }
    ctx.globalAlpha = 1;
  }

  drawAmbientAsh(ctx, viewW, viewH) {
    for (const a of this.ash) {
      ctx.globalAlpha = a.alpha;
      ctx.fillStyle = a.color;
      ctx.fillRect(Math.floor(a.x * viewW), Math.floor(a.y * viewH), a.size, a.size);
    }
    ctx.globalAlpha = 1;
  }
}
