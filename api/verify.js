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

    if (!token || token.length < 16) {
      return sendJson(res, 401, { ok: false, error: 'NO_TOKEN' });
    }

    const keys = await sql`
      SELECT code, role, label, is_active
      FROM ashvault_keys
      WHERE session_token = ${token}
        AND is_active = true
      LIMIT 1
    `;

    if (keys.length === 0) {
      return sendJson(res, 401, { ok: false, error: 'INVALID_SESSION' });
    }

    const k = keys[0];
    const players = await sql`
      UPDATE ashvault_players
      SET last_seen_at = now()
      WHERE key_code = ${k.code}
      RETURNING player_name, play_seconds, kills_normal, kills_miniboss, kills_boss, runs_total, runs_extracted
    `;
    const p = players[0] || {};

    return sendJson(res, 200, {
      ok: true,
      key_code: k.code,
      role: k.role,
      label: k.label,
      player_name: p.player_name || k.label || 'NOMAD',
      stats: {
        play_seconds: p.play_seconds || 0,
        kills_normal: p.kills_normal || 0,
        kills_miniboss: p.kills_miniboss || 0,
        kills_boss: p.kills_boss || 0,
        runs_total: p.runs_total || 0,
        runs_extracted: p.runs_extracted || 0,
      },
    });
  } catch (err) {
    console.error('verify error:', err);
    return sendJson(res, 500, { ok: false, error: 'SERVER_ERROR' });
  }
}
