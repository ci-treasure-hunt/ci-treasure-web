-- I-201: the publish queue sets its own pace, around the clock (the community is worldwide).
-- Replaces the fixed times. The order of events is unchanged (publish_next_queued_event).

-- The wait between two releases. Pure, so the numbers can be checked with a plain select.
--   More than 5 waiting: waiting / 5 events a day, at most 10 a day.
--   5 or fewer: about one a day. 21 hours, so the time of day moves on for other time zones.
--   5 or fewer and none starts within 183 days: about every two days.
--   One starts within 42 days: at least four a day.
create or replace function public.publish_queue_gap(waiting integer, days_to_next integer)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case
    when days_to_next <= 42 then least(base.gap, interval '6 hours')
    else base.gap
  end
  from (
    select case
      when waiting > 5 then interval '24 hours' / least(10, waiting / 5.0)::double precision
      when days_to_next > 183 then interval '45 hours'
      else interval '21 hours'
    end as gap
  ) base
$$;

-- Runs every ten minutes. Publishes the next event once the wait is over and the channel has been
-- quiet for an hour. Returns the short_id, or null when it is not time yet.
create or replace function public.publish_queue_tick()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  waiting integer;
  days_to_next integer;
  last_release timestamptz;
  last_channel_post timestamptz;
begin
  select count(*), min(e.start_date) - current_date
    into waiting, days_to_next
    from public.event_publish_queue q
    join public.events e on e.id = q.event_id
    where q.published_at is null and q.skipped_at is null;

  if waiting = 0 then
    return null;
  end if;

  select max(published_at) into last_release from public.event_publish_queue;
  -- One minute of slack: the job never starts at exactly the same second.
  if last_release + public.publish_queue_gap(waiting, days_to_next) > now() + interval '1 minute' then
    return null;
  end if;

  select max(sent_at) into last_channel_post
    from public.tg_announcements where entity_type = 'event_channel';
  if last_channel_post > now() - interval '1 hour' then
    return null;
  end if;

  return public.publish_next_queued_event();
end;
$$;

revoke all on function public.publish_queue_gap(integer, integer) from public, anon, authenticated;
revoke all on function public.publish_queue_tick() from public, anon, authenticated;

comment on table public.event_publish_queue is
  'I-201: events approved for timed publishing. The publish-queue-tick job releases them; the pace depends on how many wait (publish_queue_gap).';

-- Pause / resume: select cron.alter_job((select jobid from cron.job where
--                 jobname = 'publish-queue-tick'), active := false);  -- true to resume
select cron.unschedule('publish-next-queued-event');
select cron.unschedule('publish-next-queued-event-extra');
select cron.schedule('publish-queue-tick', '*/10 * * * *', $$select public.publish_queue_tick()$$);
