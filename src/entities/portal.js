let portalUid = 1;

export class ExtractionPortal {
  constructor(x, y, { fromMapBoss = false, sourceName = 'Miniboss' } = {}) {
    this.uid = `prt_${portalUid++}`;
    this.x = x;
    this.y = y;
    this.radius = 44;
    this.fromMapBoss = fromMapBoss;
    this.sourceName = sourceName;
    this.interactCooldown = 0;
  }

  update(dt) {
    if (this.interactCooldown > 0) this.interactCooldown -= dt;
  }

  isPlayerNear(player) {
    return Math.hypot(player.x - this.x, player.y - this.y) <= this.radius + player.radius + 14;
  }
}
