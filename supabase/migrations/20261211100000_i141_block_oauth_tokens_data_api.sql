-- I-141: keep the sign-in keys that AI assistants receive out of the Data API.
--
-- When someone connects an assistant (Claude, later ChatGPT or Muse) through our OAuth server,
-- the assistant gets an access token for that person. The token is meant only for our MCP
-- connector at /api/mcp, which verifies it and then does all database work with the service role,
-- through the same checks as the website (review status, limits, validation).
--
-- Without this migration the same token also works directly against the Data API (PostgREST,
-- Realtime) with the person's own RLS rights, skipping those checks. OAuth tokens carry a
-- client_id claim; normal website sessions do not. So we add one RESTRICTIVE policy per table that
-- refuses any request whose token has a client_id. Normal sessions, anon and the service role are
-- unaffected (service role bypasses RLS; anon and website tokens have no client_id).
--
-- Supabase Auth itself already refuses OAuth tokens on its account endpoints (/user etc.), and
-- storage.objects has no policies for end users, so the Data API was the only open door.
--
-- NEW TABLES: a table created later does not get this policy automatically. In the migration
-- that creates a public table with RLS, add:   select public.block_oauth_client_tokens('public.<table>');

create or replace function public.is_oauth_client_token()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'client_id', '') <> ''
$$;

comment on function public.is_oauth_client_token() is
  'I-141: true when the request token was issued to an OAuth client (AI assistant connector).';

create or replace function public.block_oauth_client_tokens(tbl regclass)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format('drop policy if exists "Block OAuth client tokens" on %s', tbl);
  execute format(
    'create policy "Block OAuth client tokens" on %s as restrictive for all to authenticated '
    'using (not (select public.is_oauth_client_token())) '
    'with check (not (select public.is_oauth_client_token()))',
    tbl
  );
end;
$$;

revoke execute on function public.block_oauth_client_tokens(regclass) from public, anon, authenticated;

comment on function public.block_oauth_client_tokens(regclass) is
  'I-141: adds the restrictive "Block OAuth client tokens" policy to a table. Call it in the migration that creates any new public table.';

do $$
declare
  t record;
begin
  for t in
    select c.oid::regclass as tbl
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and c.relrowsecurity
  loop
    perform public.block_oauth_client_tokens(t.tbl);
  end loop;
end;
$$;

-- The two claim RPCs are SECURITY DEFINER (they bypass RLS) and act for auth.uid(), so they need
-- their own guard. Bodies unchanged apart from the guard after the authentication check.

CREATE OR REPLACE FUNCTION public.submit_event_claim(p_event_id uuid, p_role text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_profile_id uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if public.is_oauth_client_token() then
    raise exception 'Not available to connected apps';
  end if;

  if p_role not in ('organizer', 'teacher') then
    raise exception 'Invalid role';
  end if;

  select id into v_profile_id from profiles where user_id = v_uid;
  if v_profile_id is null then
    raise exception 'You need a claimed profile before you can claim an event';
  end if;

  if (select count(*) from event_claims where user_id = v_uid and status = 'pending') >= 10 then
    raise exception 'You have too many pending event claims — wait for one to be reviewed first';
  end if;

  if not exists (select 1 from events where id = p_event_id) then
    raise exception 'Event not found';
  end if;

  if p_role = 'organizer' and exists (
    select 1 from event_organizers where event_id = p_event_id and organizer_id = v_profile_id
  ) then
    raise exception 'You are already linked to this event as an organizer';
  end if;

  if p_role = 'teacher' and exists (
    select 1 from event_teachers where event_id = p_event_id and teacher_id = v_profile_id
  ) then
    raise exception 'You are already linked to this event as a teacher';
  end if;

  if exists (
    select 1 from event_claims
    where event_id = p_event_id and profile_id = v_profile_id and role = p_role and status = 'pending'
  ) then
    raise exception 'You already have a pending claim for this event and role';
  end if;

  insert into event_claims (event_id, profile_id, user_id, role)
  values (p_event_id, v_profile_id, v_uid, p_role);
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_profile_claim(p_profile_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF public.is_oauth_client_token() THEN
    RAISE EXCEPTION 'Not available to connected apps';
  END IF;

  -- One pending claim per user at a time.
  IF EXISTS (SELECT 1 FROM profiles WHERE claim_pending_user_id = v_uid) THEN
    RAISE EXCEPTION 'You already have a pending claim. Wait for it to be reviewed.';
  END IF;

  -- Target must exist, be unclaimed, and have no claim already pending.
  IF NOT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = p_profile_id
      AND user_id IS NULL
      AND claim_pending_user_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Profile not found, already claimed, or a claim is already pending';
  END IF;

  UPDATE profiles
  SET claim_pending_user_id = v_uid,
      updated_at = now()
  WHERE id = p_profile_id;
END;
$function$;
