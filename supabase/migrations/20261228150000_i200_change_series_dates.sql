-- I-200: an organizer changes several dates of their series in one save.

-- The next date the series' rhythm expects after its last one. NULL: last date + one step, as before.
-- Set once dates have been changed, so that an exception on the last date doesn't throw every later
-- renewal off its rhythm (lib/series-renewal.ts).
alter table public.event_series
  add column if not exists rhythm_next date;

comment on column public.event_series.rhythm_next is
  'I-200: next regular date of an open-ended series, independent of exceptions; NULL = last date plus one step.';

-- All changes or none. SECURITY INVOKER: events_update RLS decides which dates the caller may change,
-- protect_event_privileged_columns still guards the rest. updated_at makes a stale page fail instead
-- of overwriting a newer edit.
create or replace function public.change_series_dates(p_series_id uuid, p_changes jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  c jsonb;
  n integer := 0;
begin
  for c in select * from jsonb_array_elements(p_changes) loop
    if (c->>'start_date')::date < current_date then
      raise exception 'series_dates_past';
    end if;
    update public.events e
    set start_date = (c->>'start_date')::date,
        end_date = (c->>'end_date')::date,
        segments = nullif(c->'segments', 'null'::jsonb),
        cancelled = (c->>'cancelled')::boolean,
        cancelled_text = case when (c->>'cancelled')::boolean then coalesce(e.cancelled_text, '') end,
        updated_by = auth.uid()
    where e.id = (c->>'id')::uuid
      and e.series_id = p_series_id
      and e.updated_at = (c->>'updated_at')::timestamptz
      and e.status in ('published', 'pending')
      and e.start_date >= current_date;
    if not found then
      raise exception 'series_dates_stale';
    end if;
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public.change_series_dates(uuid, jsonb) from public, anon;
grant execute on function public.change_series_dates(uuid, jsonb) to authenticated;
