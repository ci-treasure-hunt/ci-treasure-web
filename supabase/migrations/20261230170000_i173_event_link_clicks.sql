-- I-173: count clicks from an event page (or a /go/<short_id> link in a post) to the organizer's
-- registration page, website and other links. See lib/link-clicks.ts in this repo.
--
-- No personal data: no IP, no user agent, no user id. Only the event, the kind of link, the source
-- label and the time. Written by app/go/[shortId]/route.ts and read by /admin/clicks, both with the
-- service role, so RLS is on with no policies and the other roles hold no grants.

create table public.event_link_clicks (
  id bigint generated always as identity primary key,
  event_id uuid not null references public.events (id) on delete cascade,
  link_type text not null check (link_type ~ '^[A-Za-z0-9_-]{1,40}$'),
  source text not null check (source ~ '^[a-z_]{1,32}$'),
  created_at timestamptz not null default now()
);

create index event_link_clicks_event_id_idx on public.event_link_clicks (event_id);

alter table public.event_link_clicks enable row level security;
revoke all on public.event_link_clicks from anon, authenticated;
revoke all on sequence public.event_link_clicks_id_seq from anon, authenticated;
select public.block_oauth_client_tokens('public.event_link_clicks');

comment on table public.event_link_clicks is
  'I-173: clicks on event links, without personal data. Deny-all (RLS), service role only.';

-- Rollback: drop table public.event_link_clicks;
