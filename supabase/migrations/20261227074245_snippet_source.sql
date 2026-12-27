-- Where a context block was saved from. Additive only, so the live extension and dashboard keep working.
alter table public.snippets
  add column source_site text,
  add column source_url text,
  add constraint snippets_source_site_known
    check (source_site in ('chatgpt', 'claude', 'gemini', 'grok')),
  add constraint snippets_source_url_safe check (
    source_url is null or (
      source_site is not null
      and char_length(source_url) <= 500
      and source_url ~ '^https://(chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com|grok\.com)/[^?#[:space:]]*$'
    )
  );
