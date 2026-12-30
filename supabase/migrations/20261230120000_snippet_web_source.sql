-- A note can also be saved from any web page. Only widens what is allowed, so every row and the live extension keep working.
-- 'web' takes an http(s) address without a user name, ? or #, or no address. The four chats keep their own rule.
alter table public.snippets
  drop constraint snippets_source_site_known,
  drop constraint snippets_source_url_safe,
  add constraint snippets_source_site_known
    check (source_site in ('chatgpt', 'claude', 'gemini', 'grok', 'web')),
  add constraint snippets_source_url_safe check (
    source_url is null or (
      source_site is not null
      and char_length(source_url) <= 500
      and case when source_site = 'web'
        then source_url ~ '^https?://[^/?#@[:space:]]+(/[^?#[:space:]]*)?$'
        else source_url ~ '^https://(chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com|grok\.com)/[^?#[:space:]]*$'
      end
    )
  );
