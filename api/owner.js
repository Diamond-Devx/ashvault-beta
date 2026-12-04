import { ensureSchema, getSql, sendJson, readJsonBody } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const body = await readJsonBody(req);
    const token = String(body.token || '').trim();
    const action = String(body.action || 'dashboard').trim();

    if (!token || token.length < 16) {
      return sendJson(res, 401, { ok: false, error: 'OWNER_ONLY' });
    }

    const owners = await sql`
      SELECT code
      FROM ashvault_keys
      WHERE session_token = ${token}
        AND role = 'owner'
        AND is_active = true
      LIMIT 1
    `;
    if (owners.length === 0) {
      return sendJson(res, 403, { ok: false, error: 'OWNER_ONLY' });
    }
    const ownerCode = owners[0].code;

    if (action === 'reset') {
      const code = String(body.code || '').trim().toUpperCase();
      if (!code || code === ownerCode) {
        return sendJson(res, 400, { ok: false, error: 'CANNOT_RESET_SELF' });
      }
      await sql`
        UPDATE ashvault_keys
        SET redeemed_at = NULL, session_token = NULL, device_hash = NULL, is_active = true
        WHERE code = ${code}
      `;
      return sendJson(res, 200, { ok: true, action: 'reset', code });
    }

    if (action === 'toggle') {
      const code = String(body.code || '').trim().toUpperCase();
      if (!code || code === ownerCode) {
        return sendJson(res, 400, { ok: false, error: 'CANNOT_DISABLE_SELF' });
      }
      await sql`
        UPDATE ashvault_keys
        SET is_active = NOT is_active
        WHERE code = ${code}
      `;
      return sendJson(res, 200, { ok: true, action: 'toggle', code });
    }

    if (action === 'add') {
      const code = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9\-]/g, '').slice(0, 32);
      const label = String(body.label || 'Tester').trim().slice(0, 32) || 'Tester';
      if (code.length < 6) {
        return sendJson(res, 400, { ok: false, error: 'INVALID_CODE' });
      }
      await sql`
        INSERT INTO ashvault_keys (code, role, label)
        VALUES (${code}, 'tester', ${label})
        ON CONFLICT (code) DO NOTHING
      `;
      return sendJson(res, 200, { ok: true, action: 'add', code });
    }

    // Default: dashboard telemetry + key status
    const entries = await sql`
      SELECT
        k.code,
        k.role,
        k.label,
        k.is_active,
        k.redeemed_at,
        coalesce(p.player_name, '-') AS player_name,
        coalesce(p.play_seconds, 0) AS play_seconds,
        coalesce(p.runs_total, 0) AS runs_total,
        coalesce(p.runs_extracted, 0) AS runs_extracted,
        coalesce(p.runs_died, 0) AS runs_died,
        coalesce(p.kills_normal, 0) AS kills_normal,
        coalesce(p.kills_miniboss, 0) AS kills_miniboss,
        coalesce(p.kills_boss, 0) AS kills_boss,
        coalesce(p.best_zone, '-') AS best_zone,
        coalesce(p.max_atk, 0) AS max_atk,
        coalesce(p.max_hp, 0) AS max_hp,
        coalesce(p.skills_count, 0) AS skills_count,
        coalesce(p.relics_count, 0) AS relics_count,
        coalesce(p.upgrades_level, 0) AS upgrades_level,
        coalesce(p.banknotes, 0) AS banknotes,
        coalesce(p.last_run_sec, 0) AS last_run_sec,
        p.first_seen_at,
        p.last_seen_at
      FROM ashvault_keys k
      LEFT JOIN ashvault_players p ON p.key_code = k.code
      ORDER BY k.role ASC, k.code ASC
    `;

    return sendJson(res, 200, { ok: true, entries });
  } catch (err) {
    console.error('owner error:', err);
    return sendJson(res, 500, { ok: false, error: 'SERVER_ERROR' });
  }
}
