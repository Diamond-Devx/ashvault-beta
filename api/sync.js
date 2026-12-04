import {
  ensureSchema,
  getSql,
  sanitizeName,
  sanitizeZone,
  sendJson,
  readJsonBody,
} from './_db.js';

function clampInt(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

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
      return sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
    }

    const keys = await sql`
      SELECT code, role, label
      FROM ashvault_keys
      WHERE session_token = ${token}
        AND is_active = true
      LIMIT 1
    `;
    if (keys.length === 0) {
      return sendJson(res, 401, { ok: false, error: 'UNAUTHORIZED' });
    }
    const k = keys[0];

    const existing = await sql`
      SELECT
        player_name, best_zone, max_atk, max_hp, skills_count, relics_count,
        upgrades_level, banknotes, last_run_sec,
        EXTRACT(EPOCH FROM (now() - last_sync_at)) AS elapsed_sec
      FROM ashvault_players
      WHERE key_code = ${k.code}
      LIMIT 1
    `;

    let cur = existing[0];
    if (!cur) {
      const inserted = await sql`
        INSERT INTO ashvault_players (key_code, player_name, role)
        VALUES (${k.code}, ${sanitizeName(body.playerName, k.label || 'NOMAD')}, ${k.role})
        RETURNING player_name, best_zone, max_atk, max_hp, skills_count, relics_count,
                  upgrades_level, banknotes, last_run_sec, 10::numeric AS elapsed_sec
      `;
      cur = inserted[0];
    }

    // Server-side anti-cheat wall-clock elapsed window since last sync
    const elapsed = Math.max(5, Number(cur.elapsed_sec) || 5);

    const deltaSec = clampInt(body.deltaSec, 0, Math.min(Math.ceil(elapsed) + 12, 600));
    const deltaNormal = clampInt(body.deltaNormal, 0, Math.min(Math.ceil(elapsed * 2.2) + 15, 500));
    const deltaMiniboss = clampInt(body.deltaMiniboss, 0, Math.min(Math.ceil(elapsed / 6) + 2, 30));
    const deltaBoss = clampInt(body.deltaBoss, 0, Math.min(Math.ceil(elapsed / 35) + 1, 5));

    const deltaRuns = clampInt(body.deltaRuns, 0, 3);
    const deltaExtracted = clampInt(body.deltaExtracted, 0, deltaRuns);
    const deltaDied = clampInt(body.deltaDied, 0, deltaRuns);

    const playerName = body.playerName ? sanitizeName(body.playerName, cur.player_name) : cur.player_name;
    const bestZone = sanitizeZone(body.bestZone) || cur.best_zone || 'classic';

    const maxAtk = Math.max(cur.max_atk || 12, clampInt(body.maxAtk ?? cur.max_atk, 0, 2500));
    const maxHp = Math.max(cur.max_hp || 110, clampInt(body.maxHp ?? cur.max_hp, 50, 5000));
    const skillsCount = Math.max(cur.skills_count || 0, clampInt(body.skillsCount ?? cur.skills_count, 0, 20));
    const relicsCount = Math.max(cur.relics_count || 0, clampInt(body.relicsCount ?? cur.relics_count, 0, 30));
    const upgradesLevel = Math.max(cur.upgrades_level || 0, clampInt(body.upgradesLevel ?? cur.upgrades_level, 0, 50));
    const banknotes = clampInt(body.banknotes ?? cur.banknotes, 0, 99999999);
    const lastRunSec = body.lastRunSec > 0 ? clampInt(body.lastRunSec, 1, 86400) : cur.last_run_sec || 0;

    const updated = await sql`
      UPDATE ashvault_players
      SET player_name    = ${playerName},
          play_seconds   = play_seconds + ${deltaSec},
          runs_total     = runs_total + ${deltaRuns},
          runs_extracted = runs_extracted + ${deltaExtracted},
          runs_died      = runs_died + ${deltaDied},
          kills_normal   = kills_normal + ${deltaNormal},
          kills_miniboss = kills_miniboss + ${deltaMiniboss},
          kills_boss     = kills_boss + ${deltaBoss},
          best_zone      = ${bestZone},
          max_atk        = ${maxAtk},
          max_hp         = ${maxHp},
          skills_count   = ${skillsCount},
          relics_count   = ${relicsCount},
          upgrades_level = ${upgradesLevel},
          banknotes      = ${banknotes},
          last_run_sec   = ${lastRunSec},
          last_seen_at   = now(),
          last_sync_at   = now()
      WHERE key_code = ${k.code}
      RETURNING play_seconds, kills_normal, kills_miniboss, kills_boss, runs_total, runs_extracted
    `;

    const row = updated[0];
    return sendJson(res, 200, {
      ok: true,
      play_seconds: row.play_seconds,
      kills_normal: row.kills_normal,
      kills_miniboss: row.kills_miniboss,
      kills_boss: row.kills_boss,
      runs_total: row.runs_total,
      runs_extracted: row.runs_extracted,
    });
  } catch (err) {
    console.error('sync error:', err);
    return sendJson(res, 500, { ok: false, error: 'SERVER_ERROR' });
  }
}
