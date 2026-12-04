-- ============================================================================
-- ASHVAULT Closed Beta — Minimal Anti-Cheat Database Schema (Supabase/Postgres)
-- Only 2 ultra-lightweight tables + locked RLS + SECURITY DEFINER RPCs.
-- Direct anon reads/writes to tables are BLOCKED to prevent key scraping & cheating.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- 1. Access Keys Table (1 Owner + 10 Testers, managed via DB)
CREATE TABLE IF NOT EXISTS public.ashvault_keys (
  code          text PRIMARY KEY,
  role          text NOT NULL DEFAULT 'tester' CHECK (role IN ('owner', 'tester')),
  label         text NOT NULL DEFAULT '',
  is_active     boolean NOT NULL DEFAULT true,
  redeemed_at   timestamptz,
  session_token text UNIQUE,
  device_hash   text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- 2. Compact Player Telemetry & Leaderboard Table (~150 bytes/row)
CREATE TABLE IF NOT EXISTS public.ashvault_players (
  key_code       text PRIMARY KEY REFERENCES public.ashvault_keys(code) ON DELETE CASCADE,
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
);

CREATE INDEX IF NOT EXISTS idx_ashvault_players_kills
  ON public.ashvault_players ((kills_normal + kills_miniboss + kills_boss) DESC);

-- Strict Row-Level Security: NO direct access for anon/authenticated
ALTER TABLE public.ashvault_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ashvault_players ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ashvault_keys FROM anon, authenticated;
REVOKE ALL ON TABLE public.ashvault_players FROM anon, authenticated;

-- ============================================================================
-- Example Key Seed (replace with your own private keys in the database)
-- ============================================================================
-- INSERT INTO public.ashvault_keys (code, role, label) VALUES
--   ('ASH-OWN-XXXX-XXXX', 'owner',  'Game Owner'),
--   ('ASH-T01-XXXX-XXXX', 'tester', 'Tester 01')
-- ON CONFLICT (code) DO NOTHING;

-- ============================================================================
-- RPC 1: Redeem Access Key (Atomic 1-time-per-person lock)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.av_redeem_key(
  p_code text,
  p_player_name text DEFAULT 'SURVIVOR',
  p_device_hash text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_code       text := upper(trim(coalesce(p_code, '')));
  v_name       text := left(regexp_replace(trim(coalesce(p_player_name, '')), '[^\w\-\s\u0E00-\u0E7F]', '', 'g'), 24);
  v_dev        text := left(trim(coalesce(p_device_hash, '')), 64);
  v_key        public.ashvault_keys%ROWTYPE;
  v_player     public.ashvault_players%ROWTYPE;
  v_token      text;
BEGIN
  IF length(v_code) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_KEY', 'message', 'รูปแบบ Key ไม่ถูกต้อง');
  END IF;

  IF v_name = '' THEN
    v_name := 'NOMAD';
  END IF;

  -- Lock row atomically to prevent race-condition double redemption
  SELECT * INTO v_key
  FROM public.ashvault_keys
  WHERE code = v_code
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_KEY', 'message', 'ไม่พบ Key นี้ในระบบ กรุณาตรวจสอบอีกครั้ง');
  END IF;

  IF NOT v_key.is_active THEN
    RETURN jsonb_build_object('ok', false, 'error', 'REVOKED_KEY', 'message', 'Key นี้ถูกระงับการใช้งานแล้ว');
  END IF;

  -- Already redeemed? Only allow seamless resume on the SAME bound device!
  IF v_key.redeemed_at IS NOT NULL THEN
    IF v_dev <> '' AND v_key.device_hash IS NOT NULL AND v_key.device_hash = v_dev THEN
      SELECT * INTO v_player FROM public.ashvault_players WHERE key_code = v_key.code;
      UPDATE public.ashvault_players
      SET last_seen_at = now()
      WHERE key_code = v_key.code;

      RETURN jsonb_build_object(
        'ok', true,
        'resumed', true,
        'session_token', v_key.session_token,
        'key_code', v_key.code,
        'role', v_key.role,
        'label', v_key.label,
        'player_name', coalesce(v_player.player_name, v_name),
        'stats', jsonb_build_object(
          'play_seconds', coalesce(v_player.play_seconds, 0),
          'kills_normal', coalesce(v_player.kills_normal, 0),
          'kills_miniboss', coalesce(v_player.kills_miniboss, 0),
          'kills_boss', coalesce(v_player.kills_boss, 0)
        )
      );
    END IF;

    RETURN jsonb_build_object(
      'ok', false,
      'error', 'KEY_ALREADY_USED',
      'message', 'Key นี้ถูกใช้งานไปแล้ว (1 Key ใช้ได้ 1 ครั้งต่อคนเท่านั้น)'
    );
  END IF;

  -- First-time redemption: mint cryptographic session token & bind device
  v_token := encode(gen_random_bytes(24), 'hex');

  UPDATE public.ashvault_keys
  SET redeemed_at   = now(),
      session_token = v_token,
      device_hash   = NULLIF(v_dev, '')
  WHERE code = v_key.code;

  INSERT INTO public.ashvault_players (key_code, player_name, role, first_seen_at, last_seen_at, last_sync_at)
  VALUES (v_key.code, v_name, v_key.role, now(), now(), now())
  ON CONFLICT (key_code) DO UPDATE
    SET player_name  = EXCLUDED.player_name,
        last_seen_at = now(),
        last_sync_at = now();

  RETURN jsonb_build_object(
    'ok', true,
    'resumed', false,
    'session_token', v_token,
    'key_code', v_key.code,
    'role', v_key.role,
    'label', v_key.label,
    'player_name', v_name,
    'stats', jsonb_build_object(
      'play_seconds', 0,
      'kills_normal', 0,
      'kills_miniboss', 0,
      'kills_boss', 0
    )
  );
END;
$$;

-- ============================================================================
-- RPC 2: Verify Existing Session Token
-- ============================================================================
CREATE OR REPLACE FUNCTION public.av_verify_session(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_key    public.ashvault_keys%ROWTYPE;
  v_player public.ashvault_players%ROWTYPE;
BEGIN
  IF coalesce(trim(p_token), '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'NO_TOKEN');
  END IF;

  SELECT * INTO v_key
  FROM public.ashvault_keys
  WHERE session_token = trim(p_token)
    AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'INVALID_SESSION');
  END IF;

  SELECT * INTO v_player FROM public.ashvault_players WHERE key_code = v_key.code;

  UPDATE public.ashvault_players
  SET last_seen_at = now()
  WHERE key_code = v_key.code;

  RETURN jsonb_build_object(
    'ok', true,
    'key_code', v_key.code,
    'role', v_key.role,
    'label', v_key.label,
    'player_name', coalesce(v_player.player_name, v_key.label),
    'stats', jsonb_build_object(
      'play_seconds', coalesce(v_player.play_seconds, 0),
      'kills_normal', coalesce(v_player.kills_normal, 0),
      'kills_miniboss', coalesce(v_player.kills_miniboss, 0),
      'kills_boss', coalesce(v_player.kills_boss, 0),
      'runs_total', coalesce(v_player.runs_total, 0),
      'runs_extracted', coalesce(v_player.runs_extracted, 0)
    )
  );
END;
$$;

-- ============================================================================
-- RPC 3: Anti-Cheat Progress & Kill Telemetry Sync
-- Validates token & clamps deltas against real wall-clock elapsed time!
-- ============================================================================
CREATE OR REPLACE FUNCTION public.av_sync_progress(
  p_token           text,
  p_player_name     text DEFAULT NULL,
  p_delta_sec       integer DEFAULT 0,
  p_delta_normal    integer DEFAULT 0,
  p_delta_miniboss  integer DEFAULT 0,
  p_delta_boss      integer DEFAULT 0,
  p_delta_runs      integer DEFAULT 0,
  p_delta_extracted integer DEFAULT 0,
  p_delta_died      integer DEFAULT 0,
  p_best_zone       text DEFAULT NULL,
  p_max_atk         integer DEFAULT NULL,
  p_max_hp          integer DEFAULT NULL,
  p_skills_count    integer DEFAULT NULL,
  p_relics_count    integer DEFAULT NULL,
  p_upgrades_level  integer DEFAULT NULL,
  p_banknotes       integer DEFAULT NULL,
  p_last_run_sec    integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_key        public.ashvault_keys%ROWTYPE;
  v_player     public.ashvault_players%ROWTYPE;
  v_elapsed    numeric;
  v_sec        integer;
  v_normal     integer;
  v_miniboss   integer;
  v_boss       integer;
  v_runs       integer;
  v_extracted  integer;
  v_died       integer;
  v_clean_name text;
  v_zone       text;
BEGIN
  SELECT * INTO v_key
  FROM public.ashvault_keys
  WHERE session_token = trim(coalesce(p_token, ''))
    AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'UNAUTHORIZED');
  END IF;

  SELECT * INTO v_player
  FROM public.ashvault_players
  WHERE key_code = v_key.code
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.ashvault_players (key_code, player_name, role)
    VALUES (v_key.code, coalesce(NULLIF(trim(p_player_name), ''), v_key.label, 'SURVIVOR'), v_key.role)
    RETURNING * INTO v_player;
  END IF;

  -- Server-side wall-clock window since last sync (anti-cheat rate cap)
  v_elapsed := GREATEST(5.0, EXTRACT(EPOCH FROM (now() - v_player.last_sync_at)));

  -- Clamp playtime delta to real elapsed wall-clock time (+12s grace for network jitter, max 600s/sync)
  v_sec := LEAST(GREATEST(0, coalesce(p_delta_sec, 0)), LEAST(CEIL(v_elapsed)::integer + 12, 600));

  -- Clamp kill deltas to physically plausible combat rates per elapsed window
  v_normal   := LEAST(GREATEST(0, coalesce(p_delta_normal, 0)),   LEAST(CEIL(v_elapsed * 2.2)::integer + 15, 500));
  v_miniboss := LEAST(GREATEST(0, coalesce(p_delta_miniboss, 0)), LEAST(CEIL(v_elapsed / 6.0)::integer + 2, 30));
  v_boss     := LEAST(GREATEST(0, coalesce(p_delta_boss, 0)),     LEAST(CEIL(v_elapsed / 35.0)::integer + 1, 5));

  -- Clamp run deltas
  v_runs      := LEAST(GREATEST(0, coalesce(p_delta_runs, 0)), 3);
  v_extracted := LEAST(GREATEST(0, coalesce(p_delta_extracted, 0)), v_runs);
  v_died      := LEAST(GREATEST(0, coalesce(p_delta_died, 0)), v_runs);

  -- Optional sanitized name
  v_clean_name := left(regexp_replace(trim(coalesce(p_player_name, '')), '[^\w\-\s\u0E00-\u0E7F]', '', 'g'), 24);
  IF v_clean_name = '' THEN
    v_clean_name := v_player.player_name;
  END IF;

  -- Validate zone whitelist
  v_zone := CASE
    WHEN p_best_zone IN ('classic', 'challenge', 'endless', 'foundry') THEN p_best_zone
    ELSE v_player.best_zone
  END;

  UPDATE public.ashvault_players
  SET player_name    = v_clean_name,
      play_seconds   = play_seconds + v_sec,
      runs_total     = runs_total + v_runs,
      runs_extracted = runs_extracted + v_extracted,
      runs_died      = runs_died + v_died,
      kills_normal   = kills_normal + v_normal,
      kills_miniboss = kills_miniboss + v_miniboss,
      kills_boss     = kills_boss + v_boss,
      best_zone      = v_zone,
      max_atk        = GREATEST(max_atk, LEAST(GREATEST(0, coalesce(p_max_atk, max_atk)), 2500))::smallint,
      max_hp         = GREATEST(max_hp,  LEAST(GREATEST(50, coalesce(p_max_hp, max_hp)), 5000))::smallint,
      skills_count   = GREATEST(skills_count, LEAST(GREATEST(0, coalesce(p_skills_count, skills_count)), 20))::smallint,
      relics_count   = GREATEST(relics_count, LEAST(GREATEST(0, coalesce(p_relics_count, relics_count)), 30))::smallint,
      upgrades_level = GREATEST(upgrades_level, LEAST(GREATEST(0, coalesce(p_upgrades_level, upgrades_level)), 50))::smallint,
      banknotes      = LEAST(GREATEST(0, coalesce(p_banknotes, banknotes)), 99999999),
      last_run_sec   = CASE WHEN p_last_run_sec IS NOT NULL AND p_last_run_sec > 0
                            THEN LEAST(p_last_run_sec, 86400)
                            ELSE last_run_sec END,
      last_seen_at   = now(),
      last_sync_at   = now()
  WHERE key_code = v_key.code
  RETURNING * INTO v_player;

  RETURN jsonb_build_object(
    'ok', true,
    'play_seconds', v_player.play_seconds,
    'kills_normal', v_player.kills_normal,
    'kills_miniboss', v_player.kills_miniboss,
    'kills_boss', v_player.kills_boss
  );
END;
$$;

-- ============================================================================
-- RPC 4: Public Leaderboard (Normal / Miniboss / BossMap / Total)
-- Exposes ONLY safe display stats, never keys or tokens.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.av_get_leaderboard(p_limit integer DEFAULT 30)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb)
  FROM (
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
    FROM public.ashvault_players
    ORDER BY
      (kills_normal + kills_miniboss + kills_boss) DESC,
      kills_boss DESC,
      kills_miniboss DESC,
      play_seconds DESC
    LIMIT LEAST(GREATEST(1, coalesce(p_limit, 30)), 100)
  ) t;
$$;

-- ============================================================================
-- RPC 5: Owner Telemetry & Key Status Dashboard (Owner Token Only)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.av_owner_dashboard(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_owner public.ashvault_keys%ROWTYPE;
  v_rows  jsonb;
BEGIN
  SELECT * INTO v_owner
  FROM public.ashvault_keys
  WHERE session_token = trim(coalesce(p_token, ''))
    AND role = 'owner'
    AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'OWNER_ONLY');
  END IF;

  SELECT coalesce(jsonb_agg(row_to_json(t) ORDER BY t.role ASC, t.code ASC), '[]'::jsonb)
  INTO v_rows
  FROM (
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
    FROM public.ashvault_keys k
    LEFT JOIN public.ashvault_players p ON p.key_code = k.code
  ) t;

  RETURN jsonb_build_object('ok', true, 'entries', v_rows);
END;
$$;

-- ============================================================================
-- RPC 6: Owner Key Management (Reset / Toggle Active / Add New Key)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.av_owner_manage_key(
  p_token  text,
  p_action text,
  p_code   text,
  p_label  text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_owner public.ashvault_keys%ROWTYPE;
  v_code  text := upper(trim(coalesce(p_code, '')));
BEGIN
  SELECT * INTO v_owner
  FROM public.ashvault_keys
  WHERE session_token = trim(coalesce(p_token, ''))
    AND role = 'owner'
    AND is_active = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'OWNER_ONLY');
  END IF;

  IF p_action = 'reset' THEN
    IF v_code = v_owner.code THEN
      RETURN jsonb_build_object('ok', false, 'error', 'CANNOT_RESET_SELF');
    END IF;
    UPDATE public.ashvault_keys
    SET redeemed_at = NULL, session_token = NULL, device_hash = NULL, is_active = true
    WHERE code = v_code;
    RETURN jsonb_build_object('ok', true, 'action', 'reset', 'code', v_code);

  ELSIF p_action = 'toggle' THEN
    IF v_code = v_owner.code THEN
      RETURN jsonb_build_object('ok', false, 'error', 'CANNOT_DISABLE_SELF');
    END IF;
    UPDATE public.ashvault_keys
    SET is_active = NOT is_active
    WHERE code = v_code;
    RETURN jsonb_build_object('ok', true, 'action', 'toggle', 'code', v_code);

  ELSIF p_action = 'add' THEN
    IF length(v_code) < 6 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'INVALID_CODE');
    END IF;
    INSERT INTO public.ashvault_keys (code, role, label)
    VALUES (v_code, 'tester', left(coalesce(NULLIF(trim(p_label), ''), 'Tester'), 32))
    ON CONFLICT (code) DO NOTHING;
    RETURN jsonb_build_object('ok', true, 'action', 'add', 'code', v_code);
  END IF;

  RETURN jsonb_build_object('ok', false, 'error', 'UNKNOWN_ACTION');
END;
$$;

-- Grant execute ONLY on the 6 RPC functions to anon & authenticated
GRANT EXECUTE ON FUNCTION public.av_redeem_key(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.av_verify_session(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.av_sync_progress(text, text, integer, integer, integer, integer, integer, integer, integer, text, integer, integer, integer, integer, integer, integer, integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.av_get_leaderboard(integer) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.av_owner_dashboard(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.av_owner_manage_key(text, text, text, text) TO anon, authenticated;
