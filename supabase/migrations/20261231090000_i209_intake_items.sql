-- I-209: the event intake machine. One row per incoming post (Telegram first, later the paste field,
-- newsletters and collectors), so that a post is handled only once, can be retried after an error,
-- and its text and images can be deleted later.
--
-- Server only: posts can contain names and contact details. No policies on purpose, and no grants to
-- anon or authenticated. No sender name is stored. sender_key is a keyed hash for the limit per
-- person and is cleared after a short time.

create table public.intake_items (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  source text not null check (source in ('telegram_group', 'telegram_chat', 'website', 'newsletter', 'page', 'calendar')),
  source_ref text not null unique check (length(source_ref) between 3 and 300),
  sender_key text,
  sent_on date not null,
  -- The messages of the post, an album has several: [{"id": 7, "text": "...", "file_id": "..."}]
  parts jsonb not null default '[]' check (jsonb_typeof(parts) = 'array'),
  image_paths text[] not null default '{}',
  status text not null default 'new' check (status in ('new', 'reading', 'done', 'no_event', 'failed')),
  attempts smallint not null default 0,
  error text,
  result jsonb,
  event_ids uuid[] not null default '{}',
  model text,
  tokens_in integer,
  tokens_out integer,
  content_deleted_at timestamptz
);

create index intake_items_open_idx on public.intake_items (updated_at) where status in ('new', 'reading');
create index intake_items_created_at_idx on public.intake_items (created_at);

alter table public.intake_items enable row level security;
revoke all on public.intake_items from anon, authenticated;
select public.block_oauth_client_tokens('public.intake_items');

-- Stores one message. Telegram delivers every image of an album on its own, and sometimes the same
-- message twice: the first creates the row, the others are added to it, a repeated one changes nothing.
create function public.intake_add_part(p_source text, p_source_ref text, p_sent_on date, p_part jsonb)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  insert into public.intake_items as i (source, source_ref, sent_on, parts)
  values (p_source, p_source_ref, p_sent_on, jsonb_build_array(p_part))
  on conflict (source_ref) do update
    set parts = case
          when i.status <> 'new' or i.parts @> jsonb_build_array(jsonb_build_object('id', p_part -> 'id')) then i.parts
          else i.parts || jsonb_build_array(p_part)
        end,
        updated_at = case when i.status = 'new' then now() else i.updated_at end
  returning id;
$$;
revoke all on function public.intake_add_part(text, text, date, jsonb) from public, anon, authenticated;
grant execute on function public.intake_add_part(text, text, date, jsonb) to service_role;

-- Flyers. Private: no policies, only the server can read them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('intake-images', 'intake-images', false, 10485760, array['image/jpeg']);

-- Rollback:
--   delete from storage.buckets where id = 'intake-images';  (after emptying it)
--   drop function public.intake_add_part(text, text, date, jsonb);
--   drop table public.intake_items;
