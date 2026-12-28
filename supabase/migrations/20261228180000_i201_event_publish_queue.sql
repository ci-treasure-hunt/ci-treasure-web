-- I-201: publish queue. Approved events go out one at a time, every 12 hours, also when nobody is online.
--
-- A row here is the approval: only events that were queued on purpose are ever published, never
-- "every pending event" (submissions waiting for review and test events are pending too). The job
-- sets status = 'published' like the admin Approve button, so the existing triggers announce the
-- event on Telegram and refresh the site.
--
-- Queue an event:  insert into event_publish_queue (event_id, position) values (...);
-- Take one out:    delete from event_publish_queue where event_id = ... and published_at is null;
-- Pause / resume:  select cron.alter_job((select jobid from cron.job where
--                  jobname = 'publish-next-queued-event'), active := false);  -- true to resume
create table public.event_publish_queue (
  event_id uuid primary key references public.events(id) on delete cascade,
  -- Lowest first; rows without a position follow, soonest start first.
  position integer,
  queued_at timestamptz not null default now(),
  published_at timestamptz,
  skipped_at timestamptz,
  skip_reason text
);

comment on table public.event_publish_queue is
  'I-201: events approved for timed publishing. The publish-next-queued-event job releases one every 12 hours.';

-- No policies for anon or signed-in users: only the service role and the job use this table.
alter table public.event_publish_queue enable row level security;
select public.block_oauth_client_tokens('public.event_publish_queue');
revoke all on public.event_publish_queue from anon, authenticated;

-- Publishes the next queued event and returns its short_id, or null when nothing is ready. An event
-- that is no longer fit to publish is marked skipped with the reason, and the next one is tried, so
-- one bad row never costs a slot.
create or replace function public.publish_next_queued_event()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev record;
  reason text;
begin
  for ev in
    select e.id, e.short_id, e.status::text as status, e.start_date, e.image_url, e.hide, e.cancelled, e.user_id
    from public.event_publish_queue q
    join public.events e on e.id = q.event_id
    where q.published_at is null and q.skipped_at is null
    order by q.position nulls last, e.start_date, q.queued_at
    for update of q, e
  loop
    reason := case
      when ev.status <> 'pending' then 'status is ' || ev.status
      when ev.start_date <= current_date then 'already started'
      when coalesce(ev.image_url, '') = '' then 'no image'
      when ev.hide then 'hidden'
      when ev.cancelled then 'cancelled'
      -- Approve also emails the submitter that the event is live; this job can't.
      when ev.user_id is not null then 'submitted by a user, use Approve'
    end;

    if reason is null then
      update public.events set status = 'published' where id = ev.id;
      update public.event_publish_queue set published_at = now() where event_id = ev.id;
      return ev.short_id;
    end if;

    update public.event_publish_queue set skipped_at = now(), skip_reason = reason where event_id = ev.id;
  end loop;

  return null;
end;
$$;

revoke all on function public.publish_next_queued_event() from public, anon, authenticated;

-- 07:05 and 19:05 UTC: morning and evening in Europe.
select cron.schedule(
  'publish-next-queued-event',
  '5 7,19 * * *',
  $$select public.publish_next_queued_event()$$
);
