import {
  ensureSchema,
  getSql,
  sanitizeName,
  sanitizeDeviceHash,
  generateSessionToken,
  sendJson,
  readJsonBody,
} from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { ok: false, error: 'METHOD_NOT_ALLOWED' });
  }

  try {
    await ensureSchema();
    const sql = getSql();
    const body = await readJsonBody(req);

    const code = String(body.code || '').trim().toUpperCase();
    const playerName = sanitizeName(body.playerName, 'NOMAD');
    const deviceHash = sanitizeDeviceHash(body.deviceHash);

    if (code.length < 6) {
      return sendJson(res, 400, {
        ok: false,
        error: 'INVALID_KEY',
        message: 'รูปแบบ Access Key ไม่ถูกต้อง',
      });
    }

    const keys = await sql`
      SELECT code, role, label, is_active, redeemed_at, session_token, device_hash
      FROM ashvault_keys
      WHERE code = ${code}
      LIMIT 1
    `;

    if (keys.length === 0) {
      return sendJson(res, 404, {
        ok: false,
        error: 'INVALID_KEY',
        message: 'ไม่พบ Key นี้ในระบบ กรุณาตรวจสอบอีกครั้ง',
      });
    }

    const k = keys[0];
    if (!k.is_active) {
      return sendJson(res, 403, {
        ok: false,
        error: 'REVOKED_KEY',
        message: 'Key นี้ถูกระงับการใช้งานแล้ว',
      });
    }

    // Already redeemed: only allow seamless resume on the SAME bound device
    if (k.redeemed_at) {
      if (deviceHash && k.device_hash && k.device_hash === deviceHash) {
        const players = await sql`
          UPDATE ashvault_players
          SET last_seen_at = now()
          WHERE key_code = ${k.code}
          RETURNING player_name, play_seconds, kills_normal, kills_miniboss, kills_boss, runs_total, runs_extracted
        `;
        const p = players[0] || {};
        return sendJson(res, 200, {
          ok: true,
          resumed: true,
          session_token: k.session_token,
          key_code: k.code,
          role: k.role,
          label: k.label,
          player_name: p.player_name || playerName,
          stats: {
            play_seconds: p.play_seconds || 0,
            kills_normal: p.kills_normal || 0,
            kills_miniboss: p.kills_miniboss || 0,
            kills_boss: p.kills_boss || 0,
            runs_total: p.runs_total || 0,
            runs_extracted: p.runs_extracted || 0,
          },
        });
      }

      return sendJson(res, 409, {
        ok: false,
        error: 'KEY_ALREADY_USED',
        message: 'Key นี้ถูกใช้งานไปแล้ว (1 Key ใช้ได้ 1 ครั้งต่อคนเท่านั้น)',
      });
    }

    // Atomic single-use claim: only succeeds if redeemed_at IS NULL right now
    const token = generateSessionToken();
    const claimed = await sql`
      UPDATE ashvault_keys
      SET redeemed_at   = now(),
          session_token = ${token},
          device_hash   = ${deviceHash || null}
      WHERE code = ${k.code}
        AND is_active = true
        AND redeemed_at IS NULL
      RETURNING code, role, label, session_token
    `;

    if (claimed.length === 0) {
      return sendJson(res, 409, {
        ok: false,
        error: 'KEY_ALREADY_USED',
        message: 'Key นี้เพิ่งถูกใช้งานไปแล้ว (1 Key ใช้ได้ 1 ครั้งต่อคนเท่านั้น)',
      });
    }

    await sql`
      INSERT INTO ashvault_players (key_code, player_name, role, first_seen_at, last_seen_at, last_sync_at)
      VALUES (${k.code}, ${playerName}, ${k.role}, now(), now(), now())
      ON CONFLICT (key_code) DO UPDATE
        SET player_name  = EXCLUDED.player_name,
            last_seen_at = now(),
            last_sync_at = now()
    `;

    return sendJson(res, 200, {
      ok: true,
      resumed: false,
      session_token: token,
      key_code: k.code,
      role: k.role,
      label: k.label,
      player_name: playerName,
      stats: {
        play_seconds: 0,
        kills_normal: 0,
        kills_miniboss: 0,
        kills_boss: 0,
        runs_total: 0,
        runs_extracted: 0,
      },
    });
  } catch (err) {
    console.error('redeem error:', err);
    return sendJson(res, 500, {
      ok: false,
      error: 'SERVER_ERROR',
      message: 'ระบบฐานข้อมูลขัดข้องชั่วคราว กรุณาลองใหม่',
    });
  }
}
