import { CLOUD_CONFIG } from './cloudConfig.js';
import { gameState, computePlayerStats } from './gameState.js';

const SESSION_STORAGE_KEY = 'ashvault_beta_session_v1';
const DEVICE_STORAGE_KEY = 'ashvault_beta_device_v1';

const ZONE_RANK = {
  classic: 1,
  foundry: 2,
  challenge: 3,
  endless: 4,
};

function getOrCreateDeviceHash() {
  try {
    let id = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (!id) {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        id = crypto.randomUUID().replaceAll('-', '');
      } else {
        id = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}_${Math.random().toString(36).slice(2)}`;
      }
      localStorage.setItem(DEVICE_STORAGE_KEY, id);
    }
    return id.slice(0, 64);
  } catch {
    return 'fallback_dev_' + Math.random().toString(36).slice(2, 14);
  }
}

async function apiRequest(endpoint, { method = 'POST', body = null, keepalive = false } = {}) {
  const url = `${CLOUD_CONFIG.apiBase}/${endpoint}`;
  const init = {
    method,
    headers: { 'Content-Type': 'application/json' },
    keepalive: Boolean(keepalive),
  };
  if (body !== null && method !== 'GET') {
    init.body = JSON.stringify(body);
  }
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({ ok: false, message: `HTTP ${res.status}` }));
  return data;
}

class CloudClient {
  constructor() {
    this.session = null; // { session_token, key_code, role, label, player_name, stats }
    this.deviceHash = getOrCreateDeviceHash();

    // Pending delta buffer for lightweight anti-cheat batched sync
    this._pending = {
      sec: 0,
      normal: 0,
      miniboss: 0,
      boss: 0,
      runs: 0,
      extracted: 0,
      died: 0,
      lastRunSec: 0,
      bestZone: null,
    };
    this._tickTimer = null;
    this._syncTimer = null;
    this._syncInFlight = false;
    this._lastTickMs = Date.now();
    this._listeners = new Set();
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emit() {
    for (const fn of this._listeners) {
      try {
        fn(this.session);
      } catch {
        // ignore
      }
    }
  }

  isAuthenticated() {
    return Boolean(this.session && this.session.session_token);
  }

  isOwner() {
    return this.session?.role === 'owner';
  }

  getSavedSessionToken() {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed?.session_token || null;
    } catch {
      return null;
    }
  }

  _persistSession(sess) {
    this.session = sess;
    try {
      if (sess) {
        localStorage.setItem(
          SESSION_STORAGE_KEY,
          JSON.stringify({
            session_token: sess.session_token,
            key_code: sess.key_code,
            role: sess.role,
            player_name: sess.player_name,
          })
        );
      } else {
        localStorage.removeItem(SESSION_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
    this._emit();
  }

  logout() {
    this.flushProgress({ keepalive: true });
    this.stopTelemetry();
    this._persistSession(null);
  }

  async restoreSession() {
    const token = this.getSavedSessionToken();
    if (!token) return { ok: false, error: 'NO_TOKEN' };

    try {
      const res = await apiRequest('verify', { body: { token } });
      if (res && res.ok) {
        this._persistSession({
          session_token: token,
          key_code: res.key_code,
          role: res.role,
          label: res.label,
          player_name: res.player_name,
          stats: res.stats || {},
        });
        this.startTelemetry();
        return { ok: true, session: this.session };
      }
      this._persistSession(null);
      return { ok: false, error: res?.error || 'INVALID_SESSION' };
    } catch (err) {
      console.warn('Session verify failed:', err);
      return { ok: false, error: 'NETWORK_ERROR', message: err.message };
    }
  }

  async redeemKey(code, playerName) {
    const cleanCode = String(code || '').trim().toUpperCase();
    const cleanName = String(playerName || '').trim().slice(0, 24) || 'NOMAD';
    if (!cleanCode) {
      return { ok: false, message: 'กรุณากรอก Access Key' };
    }
    try {
      const res = await apiRequest('redeem', {
        body: {
          code: cleanCode,
          playerName: cleanName,
          deviceHash: this.deviceHash,
        },
      });
      if (res && res.ok) {
        this._persistSession({
          session_token: res.session_token,
          key_code: res.key_code,
          role: res.role,
          label: res.label,
          player_name: res.player_name || cleanName,
          stats: res.stats || {},
        });
        this.startTelemetry();
        return { ok: true, resumed: Boolean(res.resumed), session: this.session };
      }
      return {
        ok: false,
        error: res?.error || 'REDEEM_FAILED',
        message: res?.message || 'ไม่สามารถยืนยัน Key ได้',
      };
    } catch (err) {
      return {
        ok: false,
        error: 'NETWORK_ERROR',
        message: `เชื่อมต่อเซิร์ฟเวอร์ไม่สำเร็จ: ${err.message}`,
      };
    }
  }

  recordKill(tier) {
    if (!this.isAuthenticated()) return;
    if (tier === 'mapBoss') {
      this._pending.boss += 1;
    } else if (tier === 'miniboss') {
      this._pending.miniboss += 1;
    } else {
      this._pending.normal += 1;
    }
  }

  recordRunEnd({ outcome, durationSec = 0, zoneId = 'classic' }) {
    if (!this.isAuthenticated()) return;
    this._pending.runs += 1;
    if (outcome === 'extracted') this._pending.extracted += 1;
    else this._pending.died += 1;
    this._pending.lastRunSec = Math.max(1, Math.round(durationSec || 0));
    if (zoneId && ZONE_RANK[zoneId]) {
      const curRank = ZONE_RANK[this._pending.bestZone] || 0;
      if (ZONE_RANK[zoneId] >= curRank) this._pending.bestZone = zoneId;
    }
    this.flushProgress({ force: true });
  }

  startTelemetry() {
    if (this._tickTimer) return;
    this._lastTickMs = Date.now();

    // Count active play seconds only while tab is visible
    this._tickTimer = window.setInterval(() => {
      const now = Date.now();
      const dt = Math.round((now - this._lastTickMs) / 1000);
      this._lastTickMs = now;
      if (!document.hidden && dt > 0 && dt <= 10) {
        this._pending.sec += dt;
      }
    }, 5000);

    // Lightweight periodic sync every 30s
    this._syncTimer = window.setInterval(() => {
      this.flushProgress();
    }, 30000);

    if (!this._boundUnload) {
      this._boundUnload = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.flushProgress({ keepalive: true });
        } else {
          this._lastTickMs = Date.now();
        }
      });
      window.addEventListener('beforeunload', () => {
        this.flushProgress({ keepalive: true });
      });
    }
  }

  stopTelemetry() {
    if (this._tickTimer) {
      clearInterval(this._tickTimer);
      this._tickTimer = null;
    }
    if (this._syncTimer) {
      clearInterval(this._syncTimer);
      this._syncTimer = null;
    }
  }

  _collectGrowthSnapshot() {
    const save = gameState.save;
    if (!save) return {};
    const stats = computePlayerStats(save.equipment || {}, [], save.unlockedSkills || []);
    const up = save.baseUpgrades || {};
    const upgradesLevel =
      (up.stashLevel || 0) +
      (up.runBagLevel || 0) +
      (up.craftingBenchLevel || 0) +
      (up.enhancementAnvilLevel || 0) +
      (up.supplyShopLevel || 0);

    const bestZone = this._pending.bestZone || save.selectedZone || 'classic';
    return {
      playerName: this.session?.player_name || save.name || 'SURVIVOR',
      bestZone,
      maxAtk: Math.round(stats.totalAttack || 12),
      maxHp: Math.round(stats.maxHp || 110),
      skillsCount: (save.unlockedSkills || []).length,
      relicsCount: (save.discoveredRelics || []).length,
      upgradesLevel,
      banknotes: Math.round(save.currencies?.banknotes || 0),
    };
  }

  async flushProgress({ force = false, keepalive = false } = {}) {
    if (!this.isAuthenticated()) return;
    if (this._syncInFlight && !keepalive) return;

    const p = this._pending;
    const hasDelta =
      p.sec > 0 || p.normal > 0 || p.miniboss > 0 || p.boss > 0 || p.runs > 0;
    if (!hasDelta && !force) return;

    const snap = { ...p };
    this._pending = {
      sec: 0,
      normal: 0,
      miniboss: 0,
      boss: 0,
      runs: 0,
      extracted: 0,
      died: 0,
      lastRunSec: 0,
      bestZone: null,
    };

    const growth = this._collectGrowthSnapshot();
    this._syncInFlight = true;
    try {
      const res = await apiRequest('sync', {
        body: {
          token: this.session.session_token,
          playerName: growth.playerName || this.session.player_name,
          deltaSec: snap.sec,
          deltaNormal: snap.normal,
          deltaMiniboss: snap.miniboss,
          deltaBoss: snap.boss,
          deltaRuns: snap.runs,
          deltaExtracted: snap.extracted,
          deltaDied: snap.died,
          bestZone: growth.bestZone || null,
          maxAtk: growth.maxAtk ?? null,
          maxHp: growth.maxHp ?? null,
          skillsCount: growth.skillsCount ?? null,
          relicsCount: growth.relicsCount ?? null,
          upgradesLevel: growth.upgradesLevel ?? null,
          banknotes: growth.banknotes ?? null,
          lastRunSec: snap.lastRunSec || null,
        },
        keepalive,
      });

      if (res && res.ok && this.session) {
        this.session.stats = {
          ...(this.session.stats || {}),
          play_seconds: res.play_seconds,
          kills_normal: res.kills_normal,
          kills_miniboss: res.kills_miniboss,
          kills_boss: res.kills_boss,
          runs_total: res.runs_total,
          runs_extracted: res.runs_extracted,
        };
      }
    } catch (err) {
      this._pending.sec += snap.sec;
      this._pending.normal += snap.normal;
      this._pending.miniboss += snap.miniboss;
      this._pending.boss += snap.boss;
      this._pending.runs += snap.runs;
      this._pending.extracted += snap.extracted;
      this._pending.died += snap.died;
      if (!keepalive) console.warn('Telemetry sync deferred:', err.message);
    } finally {
      this._syncInFlight = false;
    }
  }

  async fetchLeaderboard() {
    const res = await apiRequest('leaderboard', { method: 'GET' });
    return Array.isArray(res?.entries) ? res.entries : [];
  }

  async fetchOwnerDashboard() {
    if (!this.isOwner()) return { ok: false, error: 'OWNER_ONLY' };
    return apiRequest('owner', {
      body: { token: this.session.session_token, action: 'dashboard' },
    });
  }

  async ownerManageKey(action, code, label = '') {
    if (!this.isOwner()) return { ok: false, error: 'OWNER_ONLY' };
    return apiRequest('owner', {
      body: { token: this.session.session_token, action, code, label },
    });
  }
}

export const cloudClient = new CloudClient();

export function formatDurationShort(totalSeconds) {
  const s = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${sec}s`;
  return `${sec}s`;
}
