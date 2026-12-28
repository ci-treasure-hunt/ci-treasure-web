-- I-029: new communities are announced together once a day instead of one Telegram message each.
-- The trigger puts a community into this queue when it goes live; the daily job announces whatever
-- is waiting. The website and the Telegram lists still change right away.
create table public.community_announce_queue (
  community_id uuid primary key references public.communities(id) on delete cascade,
  queued_at timestamptz not null default now(),
  announced_at timestamptz
);

comment on table public.community_announce_queue is
  'I-029: communities for the daily "new on the list" Telegram post. A row with announced_at is done and never posted again.';

-- No policies for anon or signed-in users: only the service role and the trigger use this table.
alter table public.community_announce_queue enable row level security;
select public.block_oauth_client_tokens('public.community_announce_queue');
revoke all on public.community_announce_queue from anon, authenticated;

create or replace function public.trigger_announce_community_published()
returns trigger
language plpgsql
security definer
set search_path = public, vault, extensions
as $$
declare
  secret text;
begin
  if new.status is distinct from 'published' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'published' then
    return new;
  end if;

  -- Announced one by one before 2026-12-28: never again, also when it is re-published.
  if not exists (select 1 from public.tg_announcements t where t.entity_type = 'community' and t.entity_id = new.id) then
    insert into public.community_announce_queue (community_id) values (new.id) on conflict do nothing;
  end if;

  select decrypted_secret into secret
  from vault.decrypted_secrets
  where name = 'announce_webhook_secret'
  limit 1;

  if secret is null then
    return new;
  end if;

  perform net.http_post(
    url := 'https://ormttcjjsumbmvyennfx.supabase.co/functions/v1/announce-community',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || secret
    ),
    body := jsonb_build_object(
      'type', tg_op,
      'table', tg_table_name,
      'record', to_jsonb(new),
      'old_record', case when tg_op = 'UPDATE' then to_jsonb(old) else null end
    ),
    timeout_milliseconds := 120000
  );

  return new;
end;
$$;

-- 17:00 UTC: 18:00 in Berlin in winter, 19:00 in summer.
select cron.schedule('announce-communities-daily', '0 17 * * *', $$
    select net.http_post(
      url := 'https://ormttcjjsumbmvyennfx.supabase.co/functions/v1/announce-community',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'announce_webhook_secret')
      ),
      body := '{"digest":true}'::jsonb,
      timeout_milliseconds := 60000
    )
    where exists (select 1 from public.community_announce_queue where announced_at is null);
$$);
