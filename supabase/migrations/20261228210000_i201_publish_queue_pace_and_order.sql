-- I-201: the publish queue picks its own order and speeds up when it is long.
--
-- Order: a row with a position still goes first (manual override, normally left empty). Otherwise
-- events starting within 28 days, then avoiding a repeat of the last release's city and two events
-- without Contact Improvisation in a row, then soonest start.
-- Pace: 07:05 and 19:05 UTC always; 10:05, 13:05 and 16:05 UTC only while more than six events wait
-- or one of them starts within 28 days.
create or replace function public.publish_next_queued_event()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev record;
  reason text;
  last_city text;
  last_was_ci boolean;
begin
  select e.city, 'contact_improvisation' = any(e.discipline)
    into last_city, last_was_ci
    from public.event_publish_queue q
    join public.events e on e.id = q.event_id
    where q.published_at is not null
    order by q.published_at desc
    limit 1;

  for ev in
    select e.id, e.short_id, e.status::text as status, e.start_date, e.image_url, e.hide, e.cancelled, e.user_id
    from public.event_publish_queue q
    join public.events e on e.id = q.event_id
    where q.published_at is null and q.skipped_at is null
    order by
      q.position nulls last,
      (e.start_date <= current_date + 28) desc,
      (coalesce(e.city = last_city, false)
        or (not coalesce(last_was_ci, true)
            and not coalesce('contact_improvisation' = any(e.discipline), false))),
      e.start_date,
      q.queued_at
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

comment on column public.event_publish_queue.position is
  'Manual override: rows with a position go first, lowest first. Leave empty for the automatic order.';
comment on table public.event_publish_queue is
  'I-201: events approved for timed publishing. Two to five releases a day, depending on how many wait.';

select cron.schedule(
  'publish-next-queued-event-extra',
  '5 10,13,16 * * *',
  $$select public.publish_next_queued_event()
    where (select count(*) > 6 or coalesce(bool_or(e.start_date <= current_date + 28), false)
           from public.event_publish_queue q join public.events e on e.id = q.event_id
           where q.published_at is null and q.skipped_at is null)$$
);
