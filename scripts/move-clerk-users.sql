-- Gives people's data to their new Clerk user ids, after the switch from Clerk's
-- development instance to production. Run it by hand in Supabase's SQL editor. It is not a
-- migration, and it must not run before the site uses the live keys.
--
-- 1. The site is deployed with the live Clerk keys, and each person has a user there.
-- 2. Fill in the people below: "old" is the id in development, "new" the one in production.
--    Name the filled-in copy *.local.sql, which git ignores: it holds email addresses.
-- 3. Run it. As a rehearsal it does all the work, reports it as an error, and so changes nothing.
-- 4. Set rehearsal to false and run it again.
--
-- It moves everybody or nobody. To undo it, swap "old" and "new" and run it again.
do $$
declare
  rehearsal constant boolean := true;
  people constant jsonb := '[
    {"email": "person@example.com", "old": "user_OLD", "new": "user_NEW"}
  ]';
  person record;
  col record;
  found_rows bigint;
  report text := '';
begin
  set local lock_timeout = '5s';
  lock table profiles, projects, snippets, optimization_logs, credit_ledger, credit_reservations, whop_webhook_events
    in share row exclusive mode;

  if jsonb_array_length(people) = 0 then
    raise exception 'Nobody to move';
  end if;
  if exists (
    select from jsonb_to_recordset(people) as p(email text, old text, new text)
    where p.email is null or p.old is null or p.new is null or p.old !~ '^user_[A-Za-z0-9]{20,}$' or p.new !~ '^user_[A-Za-z0-9]{20,}$'
  ) then
    raise exception 'Each person needs an email, and an old and a new Clerk id (user_...)';
  end if;
  if (select count(distinct id) <> count(*) from jsonb_to_recordset(people) as p(old text, new text), unnest(array[p.old, p.new]) as id) then
    raise exception 'An id is in the list twice';
  end if;

  for person in select * from jsonb_to_recordset(people) as p(email text, old text, new text) loop
    if not exists (select from profiles where clerk_id = person.old and lower(email) = lower(person.email)) then
      raise exception 'No profile has the id % and that email', person.old;
    end if;
    -- Whop's own records name the old id, so a later payment event would go to nobody
    if exists (select from profiles where clerk_id = person.old and (whop_membership_id is not null or whop_customer_id is not null)) then
      raise exception '% has a Whop subscription, which this script does not move', person.old;
    end if;
    if exists (select from credit_reservations where clerk_id = person.old and status = 'reserved') then
      raise exception '% has an upgrade under way. Try again in a few minutes', person.old;
    end if;

    -- Signing in on the new instance already made an empty profile. Set it aside, do not delete it.
    if exists (select from profiles where clerk_id = person.new
               and (lower(email) is distinct from lower(person.email) or plan_tier <> 'free' or whop_membership_id is not null)) then
      raise exception 'The profile of % is someone else''s, or has a plan', person.new;
    end if;
    update profiles set clerk_id = 'set-aside:' || person.new where clerk_id = person.new;

    -- Anything else under the new id was made after the switch, and has to be looked at first
    for col in
      select c.table_name, c.column_name from information_schema.columns c
      join information_schema.tables t using (table_schema, table_name)
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.data_type = 'text'
    loop
      execute format('select count(*) from public.%I where %I = $1', col.table_name, col.column_name) into found_rows using person.new;
      if found_rows > 0 then
        raise exception '% already has % rows in %', person.new, found_rows, col.table_name;
      end if;
    end loop;

    update profiles set clerk_id = person.new where clerk_id = person.old;
    -- One statement, because a snippet and its project must always have the same owner
    with moved as (update projects set user_id = person.new where user_id = person.old)
    update snippets set user_id = person.new where user_id = person.old;
    get diagnostics found_rows = row_count;
    report := report || format('%s -> %s: %s snippets', person.old, person.new, found_rows);
    update optimization_logs set user_id = person.new where user_id = person.old;
    get diagnostics found_rows = row_count;
    report := report || format(', %s history', found_rows);
    update credit_ledger set profile_clerk_id = person.new where profile_clerk_id = person.old;
    get diagnostics found_rows = row_count;
    report := report || format(', %s credit entries', found_rows);
    update credit_reservations set clerk_id = person.new where clerk_id = person.old;
    update whop_webhook_events set profile_clerk_id = person.new where profile_clerk_id = person.old;

    -- Catches a table added after this script was written
    for col in
      select c.table_name, c.column_name from information_schema.columns c
      join information_schema.tables t using (table_schema, table_name)
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE' and c.data_type = 'text'
    loop
      execute format('select count(*) from public.%I where %I = $1', col.table_name, col.column_name) into found_rows using person.old;
      if found_rows > 0 then
        raise exception '% rows in % still have the old id %', found_rows, col.table_name, person.old;
      end if;
    end loop;
    report := report || E'\n';
  end loop;

  if rehearsal then
    raise exception E'REHEARSAL WORKED, nothing was changed. It would move:\n%', report;
  end if;
  raise notice E'MOVED:\n%', report;
end $$;
