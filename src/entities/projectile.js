export class Projectile {
  constructor({
    x,
    y,
    vx,
    vy,
    damage,
    owner,
    color,
    radius = 4,
    range = 420,
    pierce = 0,
    isCrit = false,
    lobHeight = 0,
    kind = 'bullet',
    silent = false,
  }) {
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
    this.vx = vx;
    this.vy = vy;
    this.damage = damage;
    this.owner = owner; // 'player' | 'enemy'
    this.color = color || (owner === 'player' ? '#fef08a' : '#f97316');
    this.radius = radius;
    this.totalDist = range;
    this.remainingDist = range;
    this.lobHeight = lobHeight;
    this.z = 0;
    this.pierce = pierce;
    this.isCrit = isCrit;
    this.kind = kind;
    this.silent = silent;
    this.hitIds = new Set();
    this.dead = false;
  }

  update(dt, worldW, worldH, obstacles) {
    this.prevX = this.x;
    this.prevY = this.y;
    const stepX = this.vx * dt;
    const stepY = this.vy * dt;
    this.x += stepX;
    this.y += stepY;
    this.remainingDist -= Math.hypot(stepX, stepY);

    if (this.lobHeight > 0) {
      const progress = Math.max(0, Math.min(1, 1 - this.remainingDist / Math.max(1, this.totalDist)));
      this.z = Math.sin(progress * Math.PI) * this.lobHeight;
    }

    if (this.remainingDist <= 0 || this.x < 0 || this.y < 0 || this.x > worldW || this.y > worldH) {
      this.dead = true;
      return;
    }

    for (const obs of obstacles) {
      if (obs.kind === 'crate') continue;
      if (this.z > 24 && obs.kind === 'prop_solid') continue; // Lobbed globs can arc over low cover!
      if (
        this.x + this.radius > obs.x &&
        this.x - this.radius < obs.x + obs.w &&
        this.y + this.radius > obs.y &&
        this.y - this.radius < obs.y + obs.h
      ) {
        this.dead = true;
        return;
      }
    }
  }

  draw(ctx, camX, camY) {
    const sx = Math.floor(this.x - camX);
    const sy = Math.floor(this.y - camY - this.z);
    const px = Math.floor(this.prevX - camX);
    const py = Math.floor(this.prevY - camY - this.z);

    // Ground shadow for 2.5D depth (especially dramatic for lobbed acid globs!)
    ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.beginPath();
    ctx.ellipse(sx, Math.floor(this.y - camY) + 3, Math.max(2, this.radius - 1), Math.max(1.5, this.radius * 0.55), 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp glowing arrow projectile for Bows!
    if (this.kind === 'arrow') {
      const ang = Math.atan2(this.vy, this.vx);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(ang);
      ctx.fillStyle = '#0c0a09';
      ctx.fillRect(-13, -2, 22, 4);
      ctx.fillStyle = '#d6d3d1';
      ctx.fillRect(-11, -1, 17, 2);
      // Glowing arrowhead
      ctx.fillStyle = this.isCrit ? '#fbbf24' : this.color;
      ctx.fillRect(5, -3, 5, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8, -1, 3, 2);
      // Fletching feathers
      ctx.fillStyle = '#f87171';
      ctx.fillRect(-13, -3, 4, 2);
      ctx.fillRect(-13, 1, 4, 2);
      ctx.restore();
      return;
    }

    // Crisp glowing tracer streak
    ctx.save();
    ctx.strokeStyle = this.color;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = Math.max(2, this.radius * 1.15);
    ctx.beginPath();
    ctx.moveTo(px - (sx - px) * 0.8, py - (sy - py) * 0.8);
    ctx.lineTo(sx, sy);
    ctx.stroke();
    ctx.restore();

    // Crisp outlined core pixel bolt
    ctx.fillStyle = '#0c0a09';
    ctx.fillRect(sx - this.radius - 1, sy - this.radius - 1, this.radius * 2 + 2, this.radius * 2 + 2);
    ctx.fillStyle = this.color;
    ctx.fillRect(sx - this.radius, sy - this.radius, this.radius * 2, this.radius * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx - Math.max(1, Math.floor(this.radius * 0.4)), sy - Math.max(1, Math.floor(this.radius * 0.4)), Math.max(2, Math.floor(this.radius * 0.8)), Math.max(2, Math.floor(this.radius * 0.8)));
  }
}
