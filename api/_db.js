import crypto from 'node:crypto';
import { neon } from '@neondatabase/serverless';

// Optional bootstrap keys via environment variable (JSON array of { code, role, label }).
// Production keys live directly in the Neon Postgres `ashvault_keys` table so they are
// never exposed in public source code.
function getEnvSeedKeys() {
  try {
    const raw = process.env.ASHVAULT_SEED_KEYS_JSON;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const VALID_ZONES = new Set(['classic', 'foundry', 'challenge', 'endless']);

let _sql = null;
let _schemaReadyPromise = null;

export function getSql() {
  if (_sql) return _sql;
  const conn =
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.NEON_DATABASE_URL ||
    '';
  if (!conn) {
    throw new Error('DATABASE_URL is not configured.');
  }
  _sql = neon(conn);
  return _sql;
}

export async function ensureSchema() {
  if (_schemaReadyPromise) return _schemaReadyPromise;
  const sql = getSql();
  _schemaReadyPromise = (async () => {
    await sql`
      CREATE TABLE IF NOT EXISTS ashvault_keys (
        code          text PRIMARY KEY,
        role          text NOT NULL DEFAULT 'tester' CHECK (role IN ('owner', 'tester')),
        label         text NOT NULL DEFAULT '',
        is_active     boolean NOT NULL DEFAULT true,
        redeemed_at   timestamptz,
        session_token text UNIQUE,
        device_hash   text,
        created_at    timestamptz NOT NULL DEFAULT now()
      )
    `;

    await sql`
      CREATE TABLE IF NOT EXISTS ashvault_players (
        key_code       text PRIMARY KEY REFERENCES ashvault_keys(code) ON DELETE CASCADE,
        player_name    text NOT NULL DEFAULT 'SURVIVOR',
        role           text NOT NULL DEFAULT 'tester' CHECK (role IN ('owner', 'tester')),
        play_seconds   integer NOT NULL DEFAULT 0 CHECK (play_seconds >= 0),
        runs_total     integer NOT NULL DEFAULT 0 CHECK (runs_total >= 0),
        runs_extracted integer NOT NULL DEFAULT 0 CHECK (runs_extracted >= 0),
        runs_died      integer NOT NULL DEFAULT 0 CHECK (runs_died >= 0),
        kills_normal   integer NOT NULL DEFAULT 0 CHECK (kills_normal >= 0),
        kills_miniboss integer NOT NULL DEFAULT 0 CHECK (kills_miniboss >= 0),
        kills_boss     integer NOT NULL DEFAULT 0 CHECK (kills_boss >= 0),
        best_zone      text NOT NULL DEFAULT 'classic',
        max_atk        smallint NOT NULL DEFAULT 12,
        max_hp         smallint NOT NULL DEFAULT 110,
        skills_count   smallint NOT NULL DEFAULT 0,
        relics_count   smallint NOT NULL DEFAULT 0,
        upgrades_level smallint NOT NULL DEFAULT 0,
        banknotes      integer NOT NULL DEFAULT 0,
        last_run_sec   integer NOT NULL DEFAULT 0,
        first_seen_at  timestamptz NOT NULL DEFAULT now(),
        last_seen_at   timestamptz NOT NULL DEFAULT now(),
        last_sync_at   timestamptz NOT NULL DEFAULT now()
      )
    `;

    // Seed any keys supplied via ASHVAULT_SEED_KEYS_JSON env var (idempotent)
    for (const k of getEnvSeedKeys()) {
      if (!k?.code) continue;
      await sql`
        INSERT INTO ashvault_keys (code, role, label)
        VALUES (${String(k.code).toUpperCase()}, ${k.role === 'owner' ? 'owner' : 'tester'}, ${String(k.label || '')})
        ON CONFLICT (code) DO NOTHING
      `;
    }
  })().catch((err) => {
    _schemaReadyPromise = null;
    throw err;
  });

  return _schemaReadyPromise;
}

export function sanitizeName(raw, fallback = 'NOMAD') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^\w\-\s\u0E00-\u0E7F]/g, '')
    .slice(0, 24)
    .trim();
  return cleaned || fallback;
}

export function sanitizeDeviceHash(raw) {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '')
    .slice(0, 64);
}

export function sanitizeZone(raw) {
  const z = String(raw || '').trim().toLowerCase();
  return VALID_ZONES.has(z) ? z : null;
}

export function generateSessionToken() {
  return crypto.randomBytes(24).toString('hex');
}

export function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.end(JSON.stringify(payload));
}

export async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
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
