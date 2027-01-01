-- How many notes and saved prompts a plan holds, kept by the database itself: the dashboard writes to this table directly.
-- Nothing is deleted or changed. An account over its limit keeps everything, and can edit, move and delete it.
-- The numbers are those of web/src/lib/plans.ts: change both together (plan-item-limits.test.ts compares them).
-- Apply this before the website that calls add_snippets goes live. The website from before keeps working with it.

-- Who is an admin is known to our sign-in service only. The server copies it here (syncAdmin in web/src/lib/profile-store.ts).
alter table public.profiles add column is_admin boolean not null default false;

-- Null is no limit. An account without a profile is a Free one.
create function public.snippet_limit(p_user_id text, p_is_note boolean) returns integer
  language sql stable security definer set search_path = '' as $$
  select case coalesce((select case when is_admin then 'max' else plan_tier end from public.profiles where clerk_id = p_user_id), 'free')
    when 'max' then null
    when 'plus' then case when p_is_note then 100 else 250 end
    else case when p_is_note then 15 else 25 end
  end
$$;

-- Saves at the same time take turns, so that two can't both take the last place.
create function public.lock_snippets(p_user_id text) returns void
  language sql set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('snippets:' || p_user_id, 0))
$$;

-- Runs after the row is in, so that a save that arrives twice is still told that its id is taken.
create function public.snippets_plan_limit() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  is_note constant boolean := new.type is not distinct from 'context';
  most integer;
  held integer;
begin
  if tg_op = 'UPDATE' and new.user_id is not distinct from old.user_id
    and is_note = (old.type is not distinct from 'context') then
    return null;
  end if;

  most := public.snippet_limit(new.user_id, is_note);
  if most is null then return null; end if;

  perform public.lock_snippets(new.user_id);
  select count(*) into held from public.snippets
    where user_id = new.user_id and (type is not distinct from 'context') = is_note;
  if held > most then
    raise exception 'PLAN_LIMIT' using detail = format('This plan holds %s %s.', most, case when is_note then 'notes' else 'saved prompts' end);
  end if;
  return null;
end $$;

create trigger snippets_plan_limit
  after insert or update of type, user_id on public.snippets
  for each row execute function public.snippets_plan_limit();

-- Adds the items that fit, in the order of the list, and answers the places (from 0) of those that did not.
-- An item that is there already, or earlier in the list, is not added again and does not count as left out.
create function public.add_snippets(p_user_id text, p_items jsonb) returns integer[]
  language plpgsql set search_path = '' as $$
declare
  left_out integer[];
begin
  perform public.lock_snippets(p_user_id);

  with sent as (
    select (i.place - 1)::integer as place, r.*,
      row_number() over (partition by r.type, r.title, r.content order by i.place) as copy
    from jsonb_array_elements(p_items) with ordinality as i(item, place)
    cross join lateral jsonb_to_record(i.item)
      as r(title text, content text, type text)
  ), fresh as (
    select s.*, row_number() over (partition by s.type = 'context' order by s.place) as nth
    from sent s
    where s.copy = 1 and not exists (
      select 1 from public.snippets t
      where t.user_id = p_user_id and t.type = s.type and t.title = s.title and t.content = s.content)
  ), room as (
    select is_note, public.snippet_limit(p_user_id, is_note) as most,
      (select count(*) from public.snippets where user_id = p_user_id and (type is not distinct from 'context') = is_note) as held
    from (values (true), (false)) as kinds(is_note)
  ), judged as (
    select f.*, (room.most is null or room.held + f.nth <= room.most) as fits
    from fresh f join room on room.is_note = (f.type = 'context')
  ), added as (
    insert into public.snippets (user_id, title, content, type)
    select p_user_id, title, content, type from judged where fits
  )
  select coalesce(array_agg(place order by place) filter (where not fits), '{}') into left_out from judged;

  return left_out;
end $$;

revoke all on function public.snippet_limit(text, boolean) from public, anon, authenticated;
revoke all on function public.lock_snippets(text) from public, anon, authenticated;
revoke all on function public.snippets_plan_limit() from public, anon, authenticated;
revoke all on function public.add_snippets(text, jsonb) from public, anon, authenticated;
grant execute on function public.snippet_limit(text, boolean) to service_role;
grant execute on function public.lock_snippets(text) to service_role;
grant execute on function public.add_snippets(text, jsonb) to service_role;
