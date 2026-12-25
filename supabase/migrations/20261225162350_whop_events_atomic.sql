-- ==============================================================================
-- PromptPro — Apply a Whop billing event in one transaction
--
-- Previously the plan change, the ledger row and the "processed" mark were three
-- separate writes, and payment.succeeded and membership.activated each refilled
-- the balance. Now:
--   * all of it commits together, or none of it does and Whop's retry is safe
--   * the balance is refilled once per 30-day window
--   * a late event for an old membership cannot undo a newer one
--   * the ledger records the real change, not the full allotment
--
-- Apply this BEFORE deploying the code that calls it. It is additive.
-- ==============================================================================

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS whop_event_at timestamptz;

COMMENT ON COLUMN public.profiles.whop_event_at IS
  'Timestamp of the newest Whop event applied to this profile';

ALTER TABLE public.credit_ledger
  DROP CONSTRAINT IF EXISTS credit_ledger_reason_check;
ALTER TABLE public.credit_ledger
  ADD CONSTRAINT credit_ledger_reason_check CHECK (
    reason IN (
      'quick_optimize',
      'advanced_optimize',
      'max_optimize',
      'monthly_reset',
      'admin_grant',
      'admin_deduct',
      'quick_optimize_refund',
      'advanced_optimize_refund',
      'max_optimize_refund',
      'plan_grant',
      'plan_downgrade'
    )
  );

-- Returns {outcome, previous_tier, granted}
--   applied | duplicate | stale | ignored
-- Raises event_not_logged or profile_not_found so the webhook answers 500 and
-- Whop retries.
CREATE OR REPLACE FUNCTION public.apply_whop_event(
  p_event_id      text,
  p_clerk_id      text,
  p_kind          text,
  p_tier          text,
  p_period        text,
  p_customer_id   text,
  p_membership_id text,
  p_event_at      timestamptz
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_processed  timestamptz;
  v            public.profiles%ROWTYPE;
  v_membership text;
  v_same       boolean;
  v_older      boolean;
  v_allotment  integer;
  v_grant      boolean := false;
  v_balance    integer;
  v_outcome    text := 'applied';
BEGIN
  IF p_kind NOT IN ('activate', 'deactivate', 'payment_failed') THEN
    RAISE EXCEPTION 'invalid_kind';
  END IF;

  -- Two deliveries of the same event queue here; the second sees processed_at
  SELECT processed_at INTO v_processed
    FROM public.whop_webhook_events
   WHERE event_id = p_event_id
     FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'event_not_logged';
  END IF;
  IF v_processed IS NOT NULL THEN
    RETURN jsonb_build_object('outcome', 'duplicate', 'granted', false);
  END IF;

  SELECT * INTO v FROM public.profiles WHERE clerk_id = p_clerk_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'profile_not_found';
  END IF;

  -- Older code stored the payment ID here for payment events; treat that as unknown
  v_membership := CASE WHEN v.whop_membership_id LIKE 'pay%' THEN NULL
                       ELSE v.whop_membership_id END;
  v_same  := coalesce(v_membership = p_membership_id, false);
  v_older := coalesce(p_event_at < v.whop_event_at, false);

  IF p_kind = 'activate' THEN
    v_allotment := CASE p_tier WHEN 'plus' THEN 500 WHEN 'max' THEN 2000 END;
    IF v_allotment IS NULL THEN
      RAISE EXCEPTION 'invalid_tier';
    END IF;

    -- An older activation of a different membership still counts when nothing is
    -- active: the customer switched plans and the events crossed.
    IF v_older AND (v_same OR v.plan_status = 'active') THEN
      v_outcome := 'stale';
    ELSE
      -- Every refill, here and in reset_due_credits(), moves credits_reset_at to 30
      -- days ahead. More than 10 days left means this window was already filled.
      v_grant := v.plan_tier <> p_tier
              OR v.plan_status <> 'active'
              OR v.credits_reset_at <= now() + interval '10 days'
              OR (v_membership IS NOT NULL
                  AND p_membership_id IS NOT NULL
                  AND NOT v_same);
      v_balance := CASE WHEN v_grant THEN v_allotment ELSE v.credits_balance END;

      UPDATE public.profiles
         SET plan_tier          = p_tier,
             plan_status        = 'active',
             billing_period     = coalesce(p_period, billing_period),
             whop_customer_id   = coalesce(p_customer_id, whop_customer_id),
             whop_membership_id = coalesce(p_membership_id, v_membership),
             whop_event_at      = greatest(whop_event_at, p_event_at),
             credits_balance    = v_balance,
             credits_reset_at   = CASE WHEN v_grant THEN now() + interval '30 days'
                                       ELSE credits_reset_at END,
             plan_updated_at    = now()
       WHERE clerk_id = p_clerk_id;

      IF v_balance <> v.credits_balance THEN
        INSERT INTO public.credit_ledger (profile_clerk_id, delta, reason)
        VALUES (p_clerk_id, v_balance - v.credits_balance, 'plan_grant');
      END IF;
    END IF;

  ELSE
    IF v_membership IS NOT NULL AND p_membership_id IS NOT NULL AND NOT v_same THEN
      v_outcome := 'ignored';  -- an old membership ending under a newer one
    ELSIF v.plan_tier = 'free' AND NOT v_same THEN
      v_outcome := 'ignored';  -- e.g. a declined card on a first checkout
    ELSIF v_older THEN
      v_outcome := 'stale';
    ELSE
      v_balance := least(v.credits_balance, 50);

      UPDATE public.profiles
         SET plan_tier       = 'free',
             plan_status     = CASE p_kind WHEN 'payment_failed' THEN 'past_due' ELSE 'canceled' END,
             whop_event_at   = greatest(whop_event_at, p_event_at),
             credits_balance = v_balance,
             plan_updated_at = now()
       WHERE clerk_id = p_clerk_id;

      IF v_balance <> v.credits_balance THEN
        INSERT INTO public.credit_ledger (profile_clerk_id, delta, reason)
        VALUES (p_clerk_id, v_balance - v.credits_balance, 'plan_downgrade');
      END IF;
    END IF;
  END IF;

  UPDATE public.whop_webhook_events
     SET processed_at = now(), profile_clerk_id = p_clerk_id
   WHERE event_id = p_event_id;

  RETURN jsonb_build_object(
    'outcome', v_outcome, 'previous_tier', v.plan_tier, 'granted', v_grant);
END;
$$;

REVOKE ALL ON FUNCTION public.apply_whop_event(text, text, text, text, text, text, text, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_whop_event(text, text, text, text, text, text, text, timestamptz) TO service_role;

COMMIT;
