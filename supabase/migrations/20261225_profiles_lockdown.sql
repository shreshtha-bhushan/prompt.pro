-- Close a self-service plan upgrade hole on public.profiles.
--
-- The live database had a policy that no migration created, "Users own their
-- data" (FOR ALL, auth.uid() = id). Together with table-level INSERT/UPDATE
-- grants, a signed-in Supabase user could set their own plan_tier and
-- credits_balance. All profile writes go through the service role, so clients
-- only need SELECT.

BEGIN;

DROP POLICY IF EXISTS "Users own their data" ON public.profiles;

REVOKE ALL ON TABLE public.profiles FROM anon, authenticated;
GRANT SELECT ON TABLE public.profiles TO authenticated;

-- Same excess grants on the billing tables. RLS has no write policy for these,
-- so this is a second layer rather than a fix.
REVOKE ALL ON TABLE public.credit_ledger FROM anon, authenticated;
GRANT SELECT ON TABLE public.credit_ledger TO authenticated;
REVOKE ALL ON TABLE public.whop_webhook_events FROM anon, authenticated;

COMMIT;
