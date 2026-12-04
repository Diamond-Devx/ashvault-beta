class SoundManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _tone(freq, endFreq, duration, type = 'square', gainVal = 0.08) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  melee() {
    this._tone(240, 90, 0.09, 'sawtooth', 0.07);
  }

  spearThrust() {
    this._tone(360, 150, 0.08, 'triangle', 0.075);
  }

  shoot() {
    this._tone(520, 140, 0.07, 'square', 0.06);
  }

  bowShoot() {
    this._tone(310, 620, 0.11, 'triangle', 0.065);
    setTimeout(() => this._tone(540, 260, 0.06, 'sine', 0.035), 40);
  }

  mgShoot() {
    this._tone(420, 110, 0.045, 'sawtooth', 0.055);
  }

  hit() {
    this._tone(160, 70, 0.06, 'triangle', 0.08);
  }

  playerHurt() {
    this._tone(130, 55, 0.16, 'sawtooth', 0.11);
  }

  dodge() {
    this._tone(260, 420, 0.11, 'sine', 0.05);
  }

  pickup(highRarity = false) {
    if (highRarity) {
      this._tone(520, 880, 0.18, 'triangle', 0.09);
      setTimeout(() => this._tone(780, 1180, 0.22, 'triangle', 0.08), 80);
    } else {
      this._tone(440, 660, 0.08, 'triangle', 0.06);
    }
  }

  consume() {
    this._tone(320, 540, 0.14, 'sine', 0.07);
  }

  portalOpen() {
    this._tone(220, 580, 0.35, 'sine', 0.09);
    setTimeout(() => this._tone(330, 740, 0.35, 'triangle', 0.07), 120);
  }

  portalClose() {
    this._tone(580, 180, 0.32, 'sine', 0.09);
    setTimeout(() => this._tone(360, 95, 0.34, 'triangle', 0.07), 90);
  }

  bossAlert() {
    this._tone(110, 80, 0.45, 'sawtooth', 0.12);
    setTimeout(() => this._tone(95, 65, 0.55, 'sawtooth', 0.12), 260);
  }

  death() {
    this._tone(200, 45, 0.6, 'sawtooth', 0.12);
  }

  clang() {
    this._tone(920, 480, 0.09, 'square', 0.07);
    setTimeout(() => this._tone(640, 320, 0.07, 'triangle', 0.05), 35);
  }

  leap() {
    this._tone(180, 420, 0.14, 'sine', 0.06);
  }

  burrow() {
    this._tone(110, 52, 0.25, 'sawtooth', 0.08);
  }

  blink() {
    this._tone(740, 260, 0.1, 'triangle', 0.06);
  }

  dizzy() {
    this._tone(420, 280, 0.16, 'sine', 0.05);
    setTimeout(() => this._tone(280, 390, 0.16, 'sine', 0.045), 140);
  }

  emote() {
    this._tone(440, 660, 0.09, 'triangle', 0.055);
    setTimeout(() => this._tone(660, 880, 0.11, 'triangle', 0.055), 85);
  }

  reloadStart() {
    this._tone(320, 190, 0.07, 'square', 0.055);
    setTimeout(() => this._tone(240, 160, 0.06, 'triangle', 0.05), 80);
  }

  reloadDone() {
    this._tone(560, 740, 0.06, 'square', 0.06);
    setTimeout(() => this._tone(840, 1040, 0.07, 'triangle', 0.055), 65);
  }

  dryFire() {
    this._tone(180, 140, 0.04, 'square', 0.045);
  }
}

export const audio = new SoundManager();
