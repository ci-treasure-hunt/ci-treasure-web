-- I-191 (2026-12-08): online events as their own category, free during the launch period.
--
-- Spec: ci-treasure-hunt/docs/issues/i-191-online-listings.md, Part B. The paid flow (Part A)
-- waits for the Gewerbeanmeldung in January 2027; until then online listings are free, and each
-- free listing runs until a cutoff date (31 March 2027, decided by Jan 2026-12-08) unless the
-- organizer pays the founding price by then.
--
--   format        in_person (default, every existing row) | online | hybrid.
--                 online: no venue, no place. city, country, lat, lng may be null for these rows
--                 only (constraint below), so an online program can never land on the map, a
--                 country page or a city list by accident.
--                 hybrid: has a place like any in-person event, plus an "also online" marker.
--   self_paced    an online course with no dates (start anytime, e.g. a video course). Its
--                 start_date is the day it was submitted and its end_date the end of the listing
--                 period (listed_until), so the archive job and every date filter keep working;
--                 the site shows "Self-paced, start anytime" instead of the dates. Online only.
--   listed_until  last day an online listing stays public. Set to the free-launch cutoff when an
--                 online event is submitted; a paid listing later moves it to the program's end.
--                 NULL = no listing limit (every in-person event).
--
-- The daily job at the end hides online listings whose listed_until has passed (hide = true, so
-- RLS drops them from every public read). Un-hiding after payment is an admin step: set hide =
-- false and move listed_until.

alter table public.events
  add column if not exists format text not null default 'in_person',
  add column if not exists listed_until date,
  add column if not exists self_paced boolean not null default false;

alter table public.events
  drop constraint if exists events_format_check;
alter table public.events
  add constraint events_format_check check (format in ('in_person', 'online', 'hybrid'));

alter table public.events alter column city drop not null;
alter table public.events alter column country drop not null;

-- The relaxation applies to online rows only. Everything else keeps the old NOT NULL behaviour.
alter table public.events
  drop constraint if exists events_place_required_unless_online;
alter table public.events
  add constraint events_place_required_unless_online
  check (format = 'online' or (city is not null and country is not null));

alter table public.events
  drop constraint if exists events_self_paced_only_online;
alter table public.events
  add constraint events_self_paced_only_online
  check (not self_paced or format = 'online');

create index if not exists events_format_online_idx
  on public.events (start_date)
  where format = 'online';

comment on column public.events.format is
  'I-191: in_person (default) | online | hybrid. Online rows may leave city/country/lat/lng null and are kept off the map, country pages and city lists.';
comment on column public.events.self_paced is
  'I-191: online course without dates (start anytime). start_date = submitted, end_date = end of the listing period; shown as "Self-paced, start anytime".';
comment on column public.events.listed_until is
  'I-191: last public day of an online listing (free launch: 2027-03-31; paid: program end). NULL = no limit. The daily job hide-expired-online-listings hides rows past it.';

-- Daily at 02:10 UTC, after archive-past-events (02:00).
select cron.schedule(
  'hide-expired-online-listings',
  '10 2 * * *',
  $$
    update public.events
    set hide = true
    where format = 'online'
      and listed_until is not null
      and listed_until < current_date
      and hide = false;
  $$
);
