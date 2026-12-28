-- ==============================================================================
-- PromptPro — Ultra keeps 365 days of history
--
-- Ultra is sold with 365 days of history, but the nightly clean-up deleted every
-- upgrade after 180 days. From now on an upgrade is kept
--
--   365 days   while its owner is on Ultra (plan_tier 'max'), and for 30 days after
--              Ultra ends, so that a failed payment does not erase half a year
--   180 days   for everyone else, as before
--
-- The function keeps its name and argument. The nightly job and
-- /api/admin/prune-logs call it with 180 and need no change here.
-- The same rule for the website: historyKeptDays() in web/src/lib/plans.ts.
--
-- Apply this BEFORE deploying the website that promises it. It is additive.
-- ==============================================================================

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS ultra_ended_at timestamptz;

COMMENT ON COLUMN public.profiles.ultra_ended_at IS
  'When the account last left Ultra. Null while on Ultra, or if it never was. Set by a trigger.';

-- A trigger, so that every way a plan can change is covered
CREATE OR REPLACE FUNCTION public.note_ultra_end()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.plan_tier = 'max' THEN
    NEW.ultra_ended_at := NULL;
  ELSIF OLD.plan_tier = 'max' THEN
    NEW.ultra_ended_at := now();
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.note_ultra_end() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS note_ultra_end ON public.profiles;
CREATE TRIGGER note_ultra_end
  BEFORE UPDATE OF plan_tier ON public.profiles
  FOR EACH ROW
  WHEN (OLD.plan_tier IS DISTINCT FROM NEW.plan_tier)
  EXECUTE FUNCTION public.note_ultra_end();

CREATE OR REPLACE FUNCTION public.cleanup_old_optimization_logs(days_threshold integer DEFAULT 180)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted_count integer;
BEGIN
  IF days_threshold IS NULL OR days_threshold < 1 THEN
    RAISE EXCEPTION 'days_threshold must be at least 1 day';
  END IF;

  DELETE FROM public.optimization_logs l
   WHERE l.created_at < now() - make_interval(days => days_threshold)
     AND (
       l.created_at < now() - interval '365 days'
       OR NOT EXISTS (
         SELECT 1
           FROM public.profiles p
          WHERE p.clerk_id = l.user_id
            AND (p.plan_tier = 'max' OR p.ultra_ended_at > now() - interval '30 days')
       )
     );

  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_old_optimization_logs(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_old_optimization_logs(integer) TO service_role;

COMMIT;
