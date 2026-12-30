-- I-209: posts that got stuck are read again, and original content is deleted after 30 days.
--
-- Both run through /api/intake/tick on the website, because reading needs the website's code and flyers
-- can only be removed through the storage API. The rules live here. The website is called only when there
-- is something to do.

-- When the last event of a post was published, rejected or deleted. Set by intake_tick.
alter table public.intake_items add column events_decided_at timestamptz;

-- Three attempts. Never again once events were created from a post, so nothing is saved twice.
create function public.intake_due_for_retry()
returns table (id uuid)
language sql stable security invoker set search_path = ''
as $$
  select i.id
  from public.intake_items i
  where i.source = 'telegram_group'
    and i.content_deleted_at is null
    and i.event_ids = '{}'
    and i.attempts < 3
    and ((i.status = 'new' and i.updated_at < now() - interval '5 minutes')
      or (i.status = 'failed' and i.updated_at < now() - interval '10 minutes')
      or (i.status = 'reading' and i.updated_at < now() - interval '15 minutes'))
  order by i.created_at;
$$;

-- 30 days after a post came in. If events were created from it, 30 days after the last one was decided.
create function public.intake_due_for_deletion()
returns table (id uuid, image_paths text[], event_ids uuid[])
language sql stable security invoker set search_path = ''
as $$
  select i.id, i.image_paths, i.event_ids
  from public.intake_items i
  where i.content_deleted_at is null
    and i.created_at < now() - interval '30 days'
    and (i.event_ids = '{}' or i.events_decided_at < now() - interval '30 days')
  order by i.created_at;
$$;

create function public.intake_tick()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  secret text;
begin
  update public.intake_items i
    set events_decided_at = now()
    where i.event_ids <> '{}'
      and i.events_decided_at is null
      and not exists (select 1 from public.events e where e.id = any (i.event_ids) and e.status = 'pending');

  if not exists (select 1 from public.intake_due_for_retry())
     and not exists (select 1 from public.intake_due_for_deletion()) then
    return null;
  end if;

  select decrypted_secret into secret
    from vault.decrypted_secrets where name = 'revalidate_secret' limit 1;
  if secret is null then
    return null;
  end if;
  perform net.http_post(
    url := 'https://citreasurehunt.com/api/intake/tick',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 10000
  );
  return 'called';
end;
$$;

revoke all on function public.intake_due_for_retry() from public, anon, authenticated;
revoke all on function public.intake_due_for_deletion() from public, anon, authenticated;
revoke all on function public.intake_tick() from public, anon, authenticated;
grant execute on function public.intake_due_for_retry() to service_role;
grant execute on function public.intake_due_for_deletion() to service_role;

select cron.schedule('intake-tick', '20 * * * *', 'select public.intake_tick()');

-- Rollback:
--   select cron.unschedule('intake-tick');
--   drop function public.intake_tick(), public.intake_due_for_deletion(), public.intake_due_for_retry();
--   alter table public.intake_items drop column events_decided_at;
