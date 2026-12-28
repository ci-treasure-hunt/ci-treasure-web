-- I-197: fills the "Beyond CI" Telegram topic (t.me/citreasurehunt/3480) with the events that were
-- live before it existed. One silent post every four hours, soonest event first. When nothing is
-- left, the job removes itself.

create or replace function public.beyond_ci_backfill()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_event public.events;
  secret text;
begin
  -- Same rules as announce-event: in person, two days or more, tagged, no CI tag. Dates of a series
  -- are left to announce-event, which posts only one of several identical dates.
  select e.* into next_event
    from public.events e
    where e.status = 'published'
      and e.cancelled is not true
      and e.start_date >= current_date
      and e.end_date > e.start_date
      and e.format is distinct from 'online'
      and e.type <> 'class'
      and e.series_id is null
      and cardinality(e.discipline) > 0
      and not ('contact_improvisation' = any (e.discipline))
      and not exists (
        select 1 from public.tg_announcements a
        where a.entity_type = 'event' and a.entity_id = e.id and a.thread_id = 3480
      )
    order by e.start_date, e.short_id
    limit 1;

  if next_event.id is null then
    perform cron.unschedule(jobid) from cron.job where jobname = 'beyond-ci-backfill';
    return null;
  end if;

  select decrypted_secret into secret
    from vault.decrypted_secrets where name = 'announce_webhook_secret' limit 1;
  if secret is null then
    return null;
  end if;

  perform net.http_post(
    url := 'https://ormttcjjsumbmvyennfx.supabase.co/functions/v1/announce-event',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    body := jsonb_build_object('backfill', true, 'record', to_jsonb(next_event)),
    timeout_milliseconds := 30000
  );
  return next_event.short_id;
end;
$$;

revoke all on function public.beyond_ci_backfill() from public, anon, authenticated;

-- Stop early: select cron.unschedule('beyond-ci-backfill');
select cron.schedule('beyond-ci-backfill', '0 */4 * * *', $$select public.beyond_ci_backfill()$$);
