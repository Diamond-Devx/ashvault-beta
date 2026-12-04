let dropUid = 1;

export class LootDrop {
  constructor({ x, y, kind, itemId = null, qty = 1, tier = 'common', label = '', iconColor = null }) {
    this.uid = `drp_${dropUid++}`;
    this.x = x;
    this.y = y;
    const ang = Math.random() * Math.PI * 2;
    const spd = 45 + Math.random() * 55;
    this.vx = Math.cos(ang) * spd;
    this.vy = Math.sin(ang) * spd;

    this.kind = kind; // 'banknotes' | 'soulgem' | 'item'
    this.itemId = itemId;
    this.qty = qty;
    this.tier = tier;
    this.label = label;
    this.iconColor = iconColor;
    this.seed = Math.random() * 50;
    this.warnCooldown = 0;
    this.collected = false;
  }

  update(dt, player, canAccept = true) {
    if (this.warnCooldown > 0) this.warnCooldown -= dt;

    // Initial scatter deceleration
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.vx *= Math.pow(0.02, dt);
    this.vy *= Math.pow(0.02, dt);

    const dx = player.x - this.x;
    const dy = player.y - this.y;
    const dist = Math.hypot(dx, dy) || 0.001;

    // Only magnet-pull if player's Run Bag can actually accept this item (or it's currency).
    // When bag is full, items stay visibly resting right where they dropped on the ground!
    if (canAccept) {
      const magnetRange = Math.max(54, player.stats.pickupRadius || 54);
      if (dist < magnetRange) {
        const pull = 360 * dt;
        this.x += (dx / dist) * Math.min(pull, dist);
        this.y += (dy / dist) * Math.min(pull, dist);
      }
      return { touched: dist <= 22, blockedByFull: false };
    }

    return { touched: false, blockedByFull: dist <= 28 };
  }
}
