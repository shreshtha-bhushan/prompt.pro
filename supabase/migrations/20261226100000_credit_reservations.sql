-- ==============================================================================
-- PromptPro — Durable credit reservations
--
-- Replaces the in-memory refund guard. Every upgrade now leaves a row that is
-- closed exactly once, as settled or refunded:
--
--   reserve_credits     charge, or replay / reject a repeated request ID
--   settle_reservation  the result was produced; keep the charge
--   refund_reservation  it failed; return the credits
--   sweep_reservations  pg_cron: refund rows whose server function died
--
-- LOCK ORDER is always profiles first, then credit_reservations. Keep it that way
-- in any new function, or two functions can deadlock each other.
--
-- Apply this BEFORE deploying the code that calls it. It is additive: the older
-- deployed code keeps using spend_credits(), which is unchanged.
-- ==============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.credit_reservations (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clerk_id     text NOT NULL,
  request_id   text NOT NULL,
  -- Hash of the request body, so one request ID cannot be reused for another prompt
  request_hash text NOT NULL,
  mode         text NOT NULL CHECK (mode IN ('quick', 'advanced', 'max')),
  cost         integer NOT NULL CHECK (cost >= 0),
  status       text NOT NULL DEFAULT 'reserved'
               CHECK (status IN ('reserved', 'settled', 'refunded')),
  -- Kept for 10 minutes so a client that lost the response can fetch it again
  result       jsonb,
  created_at   timestamptz NOT NULL DEFAULT now(),
  closed_at    timestamptz
);

-- A refunded attempt may be retried under the same request ID; a live one may not.
CREATE UNIQUE INDEX IF NOT EXISTS credit_reservations_live_request_idx
  ON public.credit_reservations (clerk_id, request_id)
  WHERE status IN ('reserved', 'settled');

-- Serves both concurrency counts and the sweeper. Only in-flight rows are indexed.
CREATE INDEX IF NOT EXISTS credit_reservations_active_idx
  ON public.credit_reservations (created_at)
  WHERE status = 'reserved';

CREATE INDEX IF NOT EXISTS credit_reservations_closed_at_idx
  ON public.credit_reservations (closed_at)
  WHERE closed_at IS NOT NULL;

-- Holds prompt output, so no client access at all.
ALTER TABLE public.credit_reservations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.credit_reservations FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.credit_reservations TO service_role;

ALTER TABLE public.credit_ledger
  ADD COLUMN IF NOT EXISTS reservation_id uuid;

-- ──────────────────────────────────────────────────────────────────────────────
-- refund_reservation: true only for the call that actually returned the credits
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.refund_reservation(p_reservation_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clerk_id text;
  v_cost     integer;
  v_mode     text;
BEGIN
  SELECT clerk_id INTO v_clerk_id
    FROM public.credit_reservations
   WHERE id = p_reservation_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  PERFORM 1 FROM public.profiles WHERE clerk_id = v_clerk_id FOR UPDATE;

  UPDATE public.credit_reservations
     SET status = 'refunded', closed_at = now()
   WHERE id = p_reservation_id
     AND status = 'reserved'
  RETURNING cost, mode INTO v_cost, v_mode;
  IF NOT FOUND THEN
    RETURN false;  -- already settled or refunded
  END IF;

  IF v_cost > 0 THEN
    UPDATE public.profiles
       SET credits_balance = credits_balance + v_cost,
           plan_updated_at = now()
     WHERE clerk_id = v_clerk_id;
    -- A deleted profile has no balance to return the credits to
    IF FOUND THEN
      INSERT INTO public.credit_ledger (profile_clerk_id, delta, reason, reservation_id)
      VALUES (v_clerk_id, v_cost, v_mode || '_optimize_refund', p_reservation_id);
    END IF;
  END IF;

  RETURN true;
END;
$$;

-- ──────────────────────────────────────────────────────────────────────────────
-- reserve_credits: returns {outcome, ...} instead of raising for expected cases
--
--   reserved              reservation_id, balance
--   replay                result (null once purged), balance
--   in_progress           the same request is still running
--   request_id_reused     same ID, different body
--   user_busy             p_user_limit upgrades already running for this user
--   global_busy           p_global_limit upgrades already running overall
--   insufficient_credits  balance
--   profile_not_found
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.reserve_credits(
  p_clerk_id     text,
  p_request_id   text,
  p_request_hash text,
  p_mode         text,
  p_cost         integer,
  p_user_limit   integer,
  p_global_limit integer
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  -- Functions stop at 30s, so an open row older than this has no server behind it
  c_dead_after constant interval := interval '60 seconds';
  v_balance    integer;
  v_existing   public.credit_reservations%ROWTYPE;
  v_active     integer;
  v_id         uuid;
BEGIN
  IF p_cost IS NULL OR p_cost < 0 THEN
    RAISE EXCEPTION 'invalid_cost';
  END IF;

  -- Serialises everything below per user
  SELECT credits_balance INTO v_balance
    FROM public.profiles
   WHERE clerk_id = p_clerk_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('outcome', 'profile_not_found');
  END IF;

  SELECT * INTO v_existing
    FROM public.credit_reservations
   WHERE clerk_id = p_clerk_id
     AND request_id = p_request_id
     AND status IN ('reserved', 'settled');

  IF FOUND THEN
    IF v_existing.request_hash <> p_request_hash THEN
      RETURN jsonb_build_object('outcome', 'request_id_reused');
    END IF;
    IF v_existing.status = 'settled' THEN
      RETURN jsonb_build_object(
        'outcome', 'replay', 'result', v_existing.result, 'balance', v_balance);
    END IF;
    IF v_existing.created_at > clock_timestamp() - c_dead_after THEN
      RETURN jsonb_build_object('outcome', 'in_progress');
    END IF;
    -- Its server died. Return those credits now rather than waiting for the sweeper.
    PERFORM public.refund_reservation(v_existing.id);
    SELECT credits_balance INTO v_balance
      FROM public.profiles
     WHERE clerk_id = p_clerk_id;
  END IF;

  SELECT count(*) INTO v_active
    FROM public.credit_reservations
   WHERE status = 'reserved'
     AND created_at > clock_timestamp() - c_dead_after
     AND clerk_id = p_clerk_id;
  IF v_active >= p_user_limit THEN
    RETURN jsonb_build_object('outcome', 'user_busy', 'balance', v_balance);
  END IF;

  -- Not locked across users, so a burst can overshoot by a few. It protects the
  -- provider account from runaway load; it is not a billing guarantee.
  SELECT count(*) INTO v_active
    FROM public.credit_reservations
   WHERE status = 'reserved'
     AND created_at > clock_timestamp() - c_dead_after;
  IF v_active >= p_global_limit THEN
    RETURN jsonb_build_object('outcome', 'global_busy', 'balance', v_balance);
  END IF;

  IF v_balance < p_cost THEN
    RETURN jsonb_build_object('outcome', 'insufficient_credits', 'balance', v_balance);
  END IF;

  INSERT INTO public.credit_reservations (clerk_id, request_id, request_hash, mode, cost, created_at)
  VALUES (p_clerk_id, p_request_id, p_request_hash, p_mode, p_cost, clock_timestamp())
  RETURNING id INTO v_id;

  IF p_cost > 0 THEN
    UPDATE public.profiles
       SET credits_balance = credits_balance - p_cost,
           plan_updated_at = now()
     WHERE clerk_id = p_clerk_id;
    INSERT INTO public.credit_ledger (profile_clerk_id, delta, reason, reservation_id)
    VALUES (p_clerk_id, -p_cost, p_mode || '_optimize', v_id);
  END IF;

  RETURN jsonb_build_object(
    'outcome', 'reserved', 'reservation_id', v_id, 'balance', v_balance - p_cost);
END;
$$;

-- ──────────────────────────────────────────────────────────────────────────────
-- settle_reservation: false if the row was already refunded
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.settle_reservation(
  p_reservation_id uuid,
  p_result         jsonb
) RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.credit_reservations
     SET status = 'settled', closed_at = now(), result = p_result
   WHERE id = p_reservation_id
     AND status = 'reserved';
  RETURN FOUND;
END;
$$;

-- ──────────────────────────────────────────────────────────────────────────────
-- sweep_reservations: refund abandoned rows, forget results, drop old rows
-- ──────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.sweep_reservations()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r          record;
  v_refunded integer := 0;
BEGIN
  FOR r IN
    SELECT id, clerk_id
      FROM public.credit_reservations
     WHERE status = 'reserved'
       AND created_at < now() - interval '5 minutes'
     ORDER BY created_at
     LIMIT 500
  LOOP
    -- Never wait while holding other users' rows; a busy profile gets the next run
    PERFORM 1 FROM public.profiles WHERE clerk_id = r.clerk_id FOR UPDATE SKIP LOCKED;
    IF NOT FOUND AND EXISTS (SELECT 1 FROM public.profiles WHERE clerk_id = r.clerk_id) THEN
      CONTINUE;
    END IF;
    IF public.refund_reservation(r.id) THEN
      v_refunded := v_refunded + 1;
    END IF;
  END LOOP;

  UPDATE public.credit_reservations
     SET result = NULL
   WHERE closed_at < now() - interval '10 minutes'
     AND closed_at > now() - interval '1 day'
     AND result IS NOT NULL;

  -- The ledger is the permanent record
  DELETE FROM public.credit_reservations
   WHERE closed_at < now() - interval '30 days';

  RETURN v_refunded;
END;
$$;

REVOKE ALL ON FUNCTION public.refund_reservation(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reserve_credits(text, text, text, text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.settle_reservation(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sweep_reservations() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refund_reservation(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.reserve_credits(text, text, text, text, integer, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.settle_reservation(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.sweep_reservations() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'sweep-credit-reservations') THEN
      PERFORM cron.unschedule('sweep-credit-reservations');
    END IF;
    PERFORM cron.schedule(
      'sweep-credit-reservations',
      '* * * * *',
      'SELECT public.sweep_reservations();'
    );
  ELSE
    RAISE WARNING 'pg_cron is not enabled: abandoned credit reservations will not be refunded automatically';
  END IF;
END;
$$;

COMMIT;
