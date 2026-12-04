import { ensureSchema, getSql, sendJson } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return sendJson(res, 405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
  }

  try {
    await ensureSchema();
    const sql = getSql();

    const rows = await sql`
      SELECT
        player_name,
        role,
        kills_normal,
        kills_miniboss,
        kills_boss,
        (kills_normal + kills_miniboss + kills_boss) AS total_kills,
        runs_extracted,
        runs_total,
        play_seconds,
        max_atk,
        best_zone,
        last_seen_at
      FROM ashvault_players
      ORDER BY
        (kills_normal + kills_miniboss + kills_boss) DESC,
        kills_boss DESC,
        kills_miniboss DESC,
        play_seconds DESC
      LIMIT 50
    `;

    return sendJson(res, 200, { ok: true, entries: rows });
  } catch (err) {
    console.error('leaderboard error:', err);
    return sendJson(res, 500, { ok: false, error: 'SERVER_ERROR', entries: [] });
  }
}
