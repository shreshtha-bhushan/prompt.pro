-- Projects group a user's context blocks, usually one project per client.
-- Safe with the live extension and dashboard: it only adds a table and an empty column.

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (user_id, id)
);
create unique index projects_user_name_idx
  on public.projects (user_id, lower(btrim(name)));

alter table public.projects enable row level security;
create policy projects_own on public.projects for all to authenticated
  using (user_id = (select auth.jwt() ->> 'sub'))
  with check (user_id = (select auth.jwt() ->> 'sub'));
revoke all on table public.projects from anon;
grant select, insert, update, delete on table public.projects
  to authenticated, service_role;

alter table public.snippets
  add column project_id uuid,
  add constraint snippets_project_context_only
    check (project_id is null or type = 'context'),
  add constraint snippets_project_fk
    foreign key (user_id, project_id)
    references public.projects (user_id, id) on delete cascade;
create index snippets_user_project_idx
  on public.snippets (user_id, project_id) where project_id is not null;
