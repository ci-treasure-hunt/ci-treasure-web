-- I-206: Steve's list of 4+ day events goes live.
--
-- 1. announce-event and announce-event-cancelled now also run the list sync before they answer, which
--    takes longer than the old 5 s. pg_net sends in the background, so a longer timeout never holds up
--    the save. Same functions as before otherwise (as 20261017221000 did for communities).
-- 2. Every 6 hours: finished events leave (02:45 follows archive-past-events at 02:00), and changed
--    dates, sold-out marks and labels are picked up.

create or replace function public.trigger_announce_event_published()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'vault', 'extensions'
as $$
declare
  secret text;
begin
  if old.status = 'published' or new.status is distinct from 'published' then
    return coalesce(new, old);
  end if;

  select decrypted_secret into secret
  from vault.decrypted_secrets
  where name = 'announce_webhook_secret'
  limit 1;

  if secret is null then
    return coalesce(new, old);
  end if;

  perform net.http_post(
    url := 'https://ormttcjjsumbmvyennfx.supabase.co/functions/v1/announce-event',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || secret
    ),
    body := jsonb_build_object(
      'type', tg_op,
      'table', tg_table_name,
      'record', to_jsonb(new),
      'old_record', to_jsonb(old)
    ),
    timeout_milliseconds := 120000
  );

  return coalesce(new, old);
end;
$$;

create or replace function public.trigger_announce_event_cancelled()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'vault', 'extensions'
as $$
declare
  secret text;
begin
  if old.cancelled = true or new.cancelled is distinct from true then
    return coalesce(new, old);
  end if;

  select decrypted_secret into secret
  from vault.decrypted_secrets
  where name = 'announce_webhook_secret'
  limit 1;

  if secret is null then
    return coalesce(new, old);
  end if;

  perform net.http_post(
    url := 'https://ormttcjjsumbmvyennfx.supabase.co/functions/v1/announce-event-cancelled',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || secret
    ),
    body := jsonb_build_object(
      'type', tg_op,
      'table', tg_table_name,
      'record', to_jsonb(new),
      'old_record', to_jsonb(old)
    ),
    timeout_milliseconds := 120000
  );

  return coalesce(new, old);
end;
$$;

select cron.schedule(
  'sync-event-lists-6h',
  '45 2,8,14,20 * * *',
  $$
    select net.http_post(
      url := 'https://ormttcjjsumbmvyennfx.supabase.co/functions/v1/sync-event-lists',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'announce_webhook_secret')
      ),
      body := '{"target":"live"}'::jsonb,
      timeout_milliseconds := 120000
    );
  $$
);
