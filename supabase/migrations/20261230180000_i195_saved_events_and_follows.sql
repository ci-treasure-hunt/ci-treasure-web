-- I-195 A and C, first version: a signed-in dancer can save events, follow teachers, organizers and
-- communities, and choose the countries and cities the event list starts with.
--
-- Everything here is private to the account: each person reads and changes only their own rows, and
-- nobody, the followed teacher included, sees who follows them. Deleting the account deletes the rows.
-- No emails are sent from this data yet; reminders and digests are a later step.

create table public.saved_events (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, event_id)
);
create index saved_events_event_id_idx on public.saved_events (event_id);

create table public.follows (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete cascade,
  community_id uuid references public.communities (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint follows_one_target check (num_nonnulls(profile_id, community_id) = 1),
  unique (user_id, profile_id),
  unique (user_id, community_id)
);
create index follows_profile_id_idx on public.follows (profile_id);
create index follows_community_id_idx on public.follows (community_id);

-- cities are stored as "DE:Berlin", so that the same city name in two countries stays apart.
create table public.dancer_preferences (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  countries text[] not null default '{}',
  cities text[] not null default '{}',
  start_with_mine boolean not null default true,
  updated_at timestamptz not null default now(),
  constraint dancer_preferences_countries check (
    cardinality(countries) <= 60 and array_to_string(countries, ',', '?') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'
  ),
  constraint dancer_preferences_cities check (cardinality(cities) <= 60 and length(array_to_string(cities, ',')) <= 6000)
);

alter table public.saved_events enable row level security;
alter table public.follows enable row level security;
alter table public.dancer_preferences enable row level security;

revoke all on public.saved_events, public.follows, public.dancer_preferences from anon, authenticated;
revoke all on sequence public.follows_id_seq from anon, authenticated;
grant select, insert, delete on public.saved_events to authenticated;
grant select, insert, delete on public.follows to authenticated;
grant select, insert, update, delete on public.dancer_preferences to authenticated;

create policy saved_events_own on public.saved_events for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy follows_own on public.follows for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy dancer_preferences_own on public.dancer_preferences for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

select public.block_oauth_client_tokens('public.saved_events');
select public.block_oauth_client_tokens('public.follows');
select public.block_oauth_client_tokens('public.dancer_preferences');

comment on table public.saved_events is 'I-195 A: events a person saved. Own rows only.';
comment on table public.follows is 'I-195 C: teachers, organizers and communities a person follows. Own rows only, never shown to the followed.';
comment on table public.dancer_preferences is 'I-195: countries and cities a person''s event list starts with. Own row only.';

-- Rollback: drop table public.saved_events, public.follows, public.dancer_preferences;
