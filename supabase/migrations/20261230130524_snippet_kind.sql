-- Marks the one note of a project that holds its rules. Additive only, so the live extension and dashboard keep working.
alter table public.snippets
  add column kind text,
  add constraint snippets_kind_known check (kind = 'rules'),
  add constraint snippets_rules_in_project check (kind is null or (type = 'context' and project_id is not null));
create unique index snippets_one_rules_note_idx
  on public.snippets (user_id, project_id) where kind = 'rules';

-- Older extensions and the dashboard can move the note without knowing about kind. It then becomes a normal note.
create function public.snippets_moved_rules() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.kind := null;
  return new;
end $$;
revoke all on function public.snippets_moved_rules() from public, anon, authenticated;
create trigger snippets_moved_rules
  before update on public.snippets
  for each row when (old.kind = 'rules' and (new.project_id is distinct from old.project_id or new.type is distinct from old.type))
  execute function public.snippets_moved_rules();
