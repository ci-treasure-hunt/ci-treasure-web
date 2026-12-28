-- I-195 C2 (2026-12-28): "tell me when something is listed in this country".
--
-- Some country pages (list in lib/country-alerts.ts) offer an email signup. Double opt-in; one email when a new
-- Contact Improvisation event in that country goes online, at most one per week. Sent by the edge
-- function country-alerts through Resend. Separate from the newsletter list (EmailOctopus).
-- Spec: ci-treasure-hunt/docs/issues/i-195-dancer-accounts.md, section C2.
--
-- country_alert_subscribers, one row per address and country:
--   token                 in the email links (/country-alerts/<token>); confirms and unsubscribes.
--   country_label, _slug  as the site writes them, so the edge function needs no country list.
--   confirmation_sent_at  last confirmation email, so a double click does not send two.
--   confirmed_at          NULL until the button on the confirmation page is pressed. Rows still
--                         NULL seven days after created_at are deleted by the daily job.
--   last_sent_at          last alert email.
-- Unsubscribing deletes the row.
--
-- event_first_online: when an event was first seen published. events has no such column, and
-- created_at is wrong for it (review and the publish queue sit in between). Everything online so
-- far, ended events included, is seeded here, so nobody gets old events as news.

create table if not exists public.country_alert_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email = lower(email) and length(email) <= 254),
  iso text not null check (iso ~ '^[A-Z]{2}$'),
  country_label text not null,
  country_slug text not null,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  confirmation_sent_at timestamptz,
  confirmed_at timestamptz,
  last_sent_at timestamptz,
  unique (email, iso)
);

create table if not exists public.event_first_online (
  event_id uuid primary key references public.events (id) on delete cascade,
  first_seen_at timestamptz not null default now()
);

alter table public.country_alert_subscribers enable row level security;
alter table public.event_first_online enable row level security;
revoke all on public.country_alert_subscribers from anon, authenticated;
revoke all on public.event_first_online from anon, authenticated;
select public.block_oauth_client_tokens('public.country_alert_subscribers');
select public.block_oauth_client_tokens('public.event_first_online');

comment on table public.country_alert_subscribers is
  'I-195 C2: email signups per country. Deny-all (RLS), service role only. Personal data: see privacy policy section 18.';
comment on table public.event_first_online is
  'I-195 C2: when an event was first seen published. Filled daily by country_alerts_prepare().';

insert into public.event_first_online (event_id)
select id from public.events where status::text in ('published', 'archived')
on conflict do nothing;

-- Daily housekeeping: forget unconfirmed signups, note newly published events.
create or replace function public.country_alerts_prepare()
returns void
language sql
set search_path = ''
as $$
  delete from public.country_alert_subscribers
  where confirmed_at is null and created_at < now() - interval '7 days';

  insert into public.event_first_online (event_id)
  select id from public.events where status::text in ('published', 'archived')
  on conflict do nothing;
$$;

-- Who gets which events now. Read-only: an event not noted yet counts as seen now, so a dry run
-- (which skips the prepare step) reports the same as a real one.
--   * a series is one entry, new only when its first date was: more dates are not news.
--   * upcoming, in person, not cancelled or hidden, tagged Contact Improvisation.
--   * as_of is what the sender stores as last_sent_at: the database's own clock, so an event noted
--     moments ago can never count as newer than the email it was in.
--   * six days and 20 hours, not seven days: the job runs at the same time every day, and an exact
--     week would slip to the eighth day whenever it starts a few seconds earlier.
create or replace function public.country_alerts_due()
returns table (
  subscriber_id uuid,
  email text,
  token uuid,
  country_label text,
  country_slug text,
  as_of timestamptz,
  events jsonb
)
language sql
stable
set search_path = ''
as $$
  with online as (
    select
      e.short_id, e.title, e.type::text as type, e.start_date, e.end_date, e.city, e.country,
      coalesce(e.series_id, e.id) as unit,
      min(coalesce(f.first_seen_at, now())) over (partition by coalesce(e.series_id, e.id)) as unit_first_seen,
      e.end_date >= current_date
        and not coalesce(e.hide, false)
        and not coalesce(e.cancelled, false)
        and coalesce(e.format, 'in_person') <> 'online'
        and 'contact_improvisation' = any (e.discipline) as eligible
    from public.events e
    left join public.event_first_online f on f.event_id = e.id
    where e.status::text in ('published', 'archived')
  ),
  news as (
    select distinct on (unit) *
    from online
    where eligible
    order by unit, start_date
  )
  select
    s.id, s.email, s.token, s.country_label, s.country_slug, now(),
    jsonb_agg(
      jsonb_build_object(
        'shortId', n.short_id, 'title', n.title, 'type', n.type,
        'startDate', n.start_date, 'endDate', n.end_date, 'city', n.city
      ) order by n.start_date, n.title
    )
  from public.country_alert_subscribers s
  join news n on n.country = s.iso and n.unit_first_seen > greatest(s.confirmed_at, s.last_sent_at)
  where s.confirmed_at is not null
    and (s.last_sent_at is null or s.last_sent_at < now() - interval '6 days 20 hours')
  group by s.id
  order by coalesce(s.last_sent_at, s.confirmed_at);
$$;

revoke execute on function public.country_alerts_prepare() from public, anon, authenticated;
revoke execute on function public.country_alerts_due() from public, anon, authenticated;
grant execute on function public.country_alerts_prepare() to service_role;
grant execute on function public.country_alerts_due() to service_role;

-- Daily at 08:00 UTC, after the series reminders (07:00). Same bearer-secret pattern.
select cron.schedule(
  'country-alerts-daily',
  '0 8 * * *',
  $$
    select net.http_post(
      url := 'https://ormttcjjsumbmvyennfx.supabase.co/functions/v1/country-alerts',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'announce_webhook_secret')
      ),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  $$
);

-- Rollback:
--   select cron.unschedule('country-alerts-daily');
--   drop function public.country_alerts_due(); drop function public.country_alerts_prepare();
--   drop table public.country_alert_subscribers; drop table public.event_first_online;
