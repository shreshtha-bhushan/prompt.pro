-- One bounded result per account. No prompt bodies cross this boundary.
begin;
create index if not exists ledger_usage_account_date on public.credit_ledger(profile_clerk_id, created_at);
create index if not exists ledger_usage_ref on public.credit_ledger(reservation_id) where reservation_id is not null;

create or replace function public.usage_summary(account_id text, window_days integer)
returns jsonb language sql stable security invoker set search_path = '' as $$
with bounds as (
  select (now() at time zone 'UTC')::date as today,
    case when window_days in (7,30,90,365) then window_days else 30 end as n
), logs as (
  select (created_at at time zone 'UTC')::date as day, site, score_before, score_after
  from public.optimization_logs, bounds
  where user_id = account_id and created_at >= ((today-364)::timestamp at time zone 'UTC') and created_at <= now()
), activity as (
  select day, count(*) as operations,
    count(*) filter(where score_after > 0) as scored,
    coalesce(sum(score_after) filter(where score_after > 0),0) as score,
    count(*) filter(where score_after > 0 and score_before is not null) as paired,
    coalesce(sum(score_before) filter(where score_after > 0 and score_before is not null),0) as before_sum,
    coalesce(sum(score_after) filter(where score_after > 0 and score_before is not null),0) as after_sum
  from logs group by day
), sites as (
  select site, count(*) as operations from logs,bounds where day > today-n group by site
), charges as (
  -- Paired refunds cancel the original debit even across midnight. Older
  -- entries without a reservation reference use signed posting-date totals.
  select (l.created_at at time zone 'UTC')::date as day, split_part(l.reason,'_',1) as mode,
    sum(-l.delta) as credits, sum(sign(-l.delta)) as runs
  from public.credit_ledger l cross join bounds
  left join public.credit_reservations r on r.id=l.reservation_id and r.clerk_id=account_id
  where l.profile_clerk_id=account_id and l.created_at >= ((today-364)::timestamp at time zone 'UTC')
    and l.created_at <= now()
    and (l.reason in ('quick_optimize','advanced_optimize','max_optimize')
      or (l.reservation_id is null and l.reason in ('quick_optimize_refund','advanced_optimize_refund','max_optimize_refund')))
    and (r.status is null or r.status='settled')
    and not exists (select 1 from public.credit_ledger f where f.reservation_id=l.reservation_id
      and f.profile_clerk_id=account_id and f.reason=l.reason||'_refund')
  group by 1,2
)
select jsonb_build_object('today',today,'activity',coalesce((select jsonb_agg(activity order by day) from activity),'[]'),
  'sites',coalesce((select jsonb_agg(sites) from sites),'[]'),
  'charges',coalesce((select jsonb_agg(charges order by day) from charges),'[]'))
from bounds
$$;
revoke all on function public.usage_summary(text,integer) from public,anon,authenticated;
grant execute on function public.usage_summary(text,integer) to service_role;
commit;
