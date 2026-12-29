-- I-206: wording set by hand for an event's line in Steve's Telegram list of 4+ day events (topic
-- 174), where the shortening rules in functions/_shared/event-list.ts read badly.
-- null = use the rules; place '' = show no place. A table of its own, not columns on events, so
-- Telegram wording stays out of the public API. Service role only.

create table if not exists public.tg_event_labels (
  event_id   uuid primary key references public.events(id) on delete cascade,
  title      text,
  place      text,
  updated_at timestamptz not null default now()
);

alter table public.tg_event_labels enable row level security;
revoke all on public.tg_event_labels from anon, authenticated;
select public.block_oauth_client_tokens('public.tg_event_labels');
