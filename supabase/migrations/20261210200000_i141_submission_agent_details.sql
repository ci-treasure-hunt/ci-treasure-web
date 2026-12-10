-- I-141 Stage B0: structured details an assistant sends with submit_event for the review pass:
-- teachers and a venue that are not listed yet (name, role, website, the bio text from the event
-- page), and why there is no image or registration link. Read by the admin pending queue and the
-- /reviewagent skill, which creates the profiles and venues through the normal rules.
-- Private like the rest of event_submissions (service role only).

alter table public.event_submissions
  add column if not exists agent_details jsonb;
