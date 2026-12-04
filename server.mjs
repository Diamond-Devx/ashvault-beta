import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const LOCAL_DB_PATH = path.join(__dirname, '.local-beta-db.json');

// Local development demo keys only (production keys live securely in Neon Postgres)
const SEED_KEYS = [
  { code: 'ASH-LOCAL-OWNER', role: 'owner',  label: 'Local Dev Owner' },
  { code: 'ASH-LOCAL-TEST1', role: 'tester', label: 'Local Dev Tester 01' },
  { code: 'ASH-LOCAL-TEST2', role: 'tester', label: 'Local Dev Tester 02' },
];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

async function readBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => {
      raw += c;
      if (raw.length > 64 * 1024) raw = raw.slice(0, 64 * 1024);
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

async function loadLocalDb() {
  try {
    const txt = await fs.readFile(LOCAL_DB_PATH, 'utf-8');
    return JSON.parse(txt);
  } catch {
    const db = {
      keys: SEED_KEYS.map((k) => ({
        ...k,
        is_active: true,
        redeemed_at: null,
        session_token: null,
        device_hash: null,
      })),
      players: {},
    };
    await fs.writeFile(LOCAL_DB_PATH, JSON.stringify(db, null, 2));
    return db;
  }
}

async function saveLocalDb(db) {
  await fs.writeFile(LOCAL_DB_PATH, JSON.stringify(db, null, 2));
}

function clampInt(v, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

async function handleLocalApi(urlPath, req, res) {
  const db = await loadLocalDb();
  const body = req.method === 'POST' ? await readBody(req) : {};
  const nowIso = new Date().toISOString();

  if (urlPath === '/api/redeem' && req.method === 'POST') {
    const code = String(body.code || '').trim().toUpperCase();
    const playerName = String(body.playerName || 'NOMAD').trim().slice(0, 24) || 'NOMAD';
    const deviceHash = String(body.deviceHash || '').trim().slice(0, 64);
    const k = db.keys.find((x) => x.code === code);
    if (!k) return sendJson(res, 404, { ok: false, error: 'INVALID_KEY', message: 'ไม่พบ Key นี้ในระบบ กรุณาตรวจสอบอีกครั้ง' });
    if (!k.is_active) return sendJson(res, 403, { ok: false, error: 'REVOKED_KEY', message: 'Key นี้ถูกระงับการใช้งานแล้ว' });

    if (k.redeemed_at) {
      if (deviceHash && k.device_hash === deviceHash) {
        const p = db.players[k.code] || {};
        p.last_seen_at = nowIso;
        await saveLocalDb(db);
        return sendJson(res, 200, {
          ok: true,
          resumed: true,
          session_token: k.session_token,
          key_code: k.code,
          role: k.role,
          label: k.label,
          player_name: p.player_name || playerName,
          stats: p,
        });
      }
      return sendJson(res, 409, {
        ok: false,
        error: 'KEY_ALREADY_USED',
        message: 'Key นี้ถูกใช้งานไปแล้ว (1 Key ใช้ได้ 1 ครั้งต่อคนเท่านั้น)',
      });
    }

    k.redeemed_at = nowIso;
    k.session_token = crypto.randomBytes(24).toString('hex');
    k.device_hash = deviceHash || null;
    db.players[k.code] = {
      key_code: k.code,
      player_name: playerName,
      role: k.role,
      play_seconds: 0,
      runs_total: 0,
      runs_extracted: 0,
      runs_died: 0,
      kills_normal: 0,
      kills_miniboss: 0,
      kills_boss: 0,
      best_zone: 'classic',
      max_atk: 12,
      max_hp: 110,
      skills_count: 0,
      relics_count: 0,
      upgrades_level: 0,
      banknotes: 0,
      last_run_sec: 0,
      first_seen_at: nowIso,
      last_seen_at: nowIso,
      last_sync_at: nowIso,
    };
    await saveLocalDb(db);
    return sendJson(res, 200, {
      ok: true,
      resumed: false,
      session_token: k.session_token,
      key_code: k.code,
      role: k.role,
      label: k.label,
      player_name: playerName,
      stats: db.players[k.code],
    });
  }

  if (urlPath === '/api/verify' && req.method === 'POST') {
    const token = String(body.token || '').trim();
    const k = db.keys.find((x) => x.session_token === token && x.is_active);
    if (!k) return sendJson(res, 401, { ok: false, error: 'INVALID_SESSION' });
    const p = db.players[k.code] || {};
    p.last_seen_at = nowIso;
    await saveLocalDb(db);
    return sendJson(res, 200, {
      ok: true,
      key_code: k.code,
      role: k.role,
      label: k.label,
      player_name: p.player_name || k.label,
      stats: p,
    });
  }

  if (urlPath === '/api/sync' && req.method === 'POST') {
    const token = String(body.token || '').trim();
    const k = db.keys.find((x) => x.session_token === token && x.is_active);
    if (!k) return sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
    const p = db.players[k.code];
    if (!p) return sendJson(res, 404, { ok: false, error: 'NO_PLAYER' });

    const elapsed = Math.max(5, (Date.now() - Date.parse(p.last_sync_at || nowIso)) / 1000);
    p.play_seconds += clampInt(body.deltaSec, 0, Math.min(Math.ceil(elapsed) + 12, 600));
    p.kills_normal += clampInt(body.deltaNormal, 0, Math.min(Math.ceil(elapsed * 2.2) + 15, 500));
    p.kills_miniboss += clampInt(body.deltaMiniboss, 0, Math.min(Math.ceil(elapsed / 6) + 2, 30));
    p.kills_boss += clampInt(body.deltaBoss, 0, Math.min(Math.ceil(elapsed / 35) + 1, 5));
    const runs = clampInt(body.deltaRuns, 0, 3);
    p.runs_total += runs;
    p.runs_extracted += clampInt(body.deltaExtracted, 0, runs);
    p.runs_died += clampInt(body.deltaDied, 0, runs);
    if (body.playerName) p.player_name = String(body.playerName).trim().slice(0, 24) || p.player_name;
    if (body.bestZone) p.best_zone = String(body.bestZone);
    if (body.maxAtk != null) p.max_atk = Math.max(p.max_atk, clampInt(body.maxAtk, 0, 2500));
    if (body.maxHp != null) p.max_hp = Math.max(p.max_hp, clampInt(body.maxHp, 50, 5000));
    if (body.skillsCount != null) p.skills_count = Math.max(p.skills_count, clampInt(body.skillsCount, 0, 20));
    if (body.relicsCount != null) p.relics_count = Math.max(p.relics_count, clampInt(body.relicsCount, 0, 30));
    if (body.upgradesLevel != null) p.upgrades_level = Math.max(p.upgrades_level, clampInt(body.upgradesLevel, 0, 50));
    if (body.banknotes != null) p.banknotes = clampInt(body.banknotes, 0, 99999999);
    if (body.lastRunSec > 0) p.last_run_sec = clampInt(body.lastRunSec, 1, 86400);
    p.last_seen_at = nowIso;
    p.last_sync_at = nowIso;
    await saveLocalDb(db);
    return sendJson(res, 200, { ok: true, ...p });
  }

  if (urlPath === '/api/leaderboard' && req.method === 'GET') {
    const entries = Object.values(db.players)
      .map((p) => ({
        player_name: p.player_name,
        role: p.role,
        kills_normal: p.kills_normal,
        kills_miniboss: p.kills_miniboss,
        kills_boss: p.kills_boss,
        total_kills: p.kills_normal + p.kills_miniboss + p.kills_boss,
        runs_extracted: p.runs_extracted,
        runs_total: p.runs_total,
        play_seconds: p.play_seconds,
        max_atk: p.max_atk,
        best_zone: p.best_zone,
        last_seen_at: p.last_seen_at,
      }))
      .sort((a, b) => b.total_kills - a.total_kills || b.kills_boss - a.kills_boss || b.kills_miniboss - a.kills_miniboss);
    return sendJson(res, 200, { ok: true, entries });
  }

  if (urlPath === '/api/owner' && req.method === 'POST') {
    const token = String(body.token || '').trim();
    const owner = db.keys.find((x) => x.session_token === token && x.role === 'owner' && x.is_active);
    if (!owner) return sendJson(res, 403, { ok: false, error: 'OWNER_ONLY' });

    const action = String(body.action || 'dashboard');
    if (action === 'reset') {
      const k = db.keys.find((x) => x.code === String(body.code || '').toUpperCase());
      if (k && k.code !== owner.code) {
        k.redeemed_at = null;
        k.session_token = null;
        k.device_hash = null;
        k.is_active = true;
        await saveLocalDb(db);
      }
      return sendJson(res, 200, { ok: true, action: 'reset' });
    }
    if (action === 'toggle') {
      const k = db.keys.find((x) => x.code === String(body.code || '').toUpperCase());
      if (k && k.code !== owner.code) {
        k.is_active = !k.is_active;
        await saveLocalDb(db);
      }
      return sendJson(res, 200, { ok: true, action: 'toggle' });
    }
    if (action === 'add') {
      const code = String(body.code || '').trim().toUpperCase();
      if (code.length >= 6 && !db.keys.some((x) => x.code === code)) {
        db.keys.push({
          code,
          role: 'tester',
          label: String(body.label || 'Tester').slice(0, 32),
          is_active: true,
          redeemed_at: null,
          session_token: null,
          device_hash: null,
        });
        await saveLocalDb(db);
      }
      return sendJson(res, 200, { ok: true, action: 'add' });
    }

    const entries = db.keys.map((k) => {
      const p = db.players[k.code] || {};
      return {
        code: k.code,
        role: k.role,
        label: k.label,
        is_active: k.is_active,
        redeemed_at: k.redeemed_at,
        player_name: p.player_name || '-',
        play_seconds: p.play_seconds || 0,
        runs_total: p.runs_total || 0,
        runs_extracted: p.runs_extracted || 0,
        runs_died: p.runs_died || 0,
        kills_normal: p.kills_normal || 0,
        kills_miniboss: p.kills_miniboss || 0,
        kills_boss: p.kills_boss || 0,
        best_zone: p.best_zone || '-',
        max_atk: p.max_atk || 0,
        max_hp: p.max_hp || 0,
        skills_count: p.skills_count || 0,
        relics_count: p.relics_count || 0,
        upgrades_level: p.upgrades_level || 0,
        banknotes: p.banknotes || 0,
        last_run_sec: p.last_run_sec || 0,
        first_seen_at: p.first_seen_at || null,
        last_seen_at: p.last_seen_at || null,
      };
    });
    return sendJson(res, 200, { ok: true, entries });
  }

  return sendJson(res, 404, { ok: false, error: 'NOT_FOUND' });
}

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

    if (urlPath.startsWith('/api/')) {
      await handleLocalApi(urlPath, req, res);
      return;
    }

    // Block direct web access to server-only folders/files
    if (
      urlPath.startsWith('/api') ||
      urlPath.startsWith('/supabase') ||
      urlPath.includes('.local-beta-db') ||
      urlPath.includes('package.json') ||
      urlPath.includes('server.mjs')
    ) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const relativePath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
    const filePath = path.resolve(__dirname, relativePath);

    if (!filePath.startsWith(__dirname)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    const data = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  } catch (err) {
    if (err && (err.code === 'ENOENT' || err.code === 'EISDIR')) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal Server Error');
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`ASHVAULT running at http://127.0.0.1:${PORT}`);
});
