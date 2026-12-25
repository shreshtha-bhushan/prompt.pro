-- Every history, library and analytics read filters by user_id and sorts by
-- created_at. Neither table had an index on user_id, so each read scanned it all.
-- Both tables are nearly empty today; on a large table use CREATE INDEX CONCURRENTLY.

CREATE INDEX IF NOT EXISTS optimization_logs_user_created_idx
  ON public.optimization_logs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS snippets_user_created_idx
  ON public.snippets (user_id, created_at DESC);
