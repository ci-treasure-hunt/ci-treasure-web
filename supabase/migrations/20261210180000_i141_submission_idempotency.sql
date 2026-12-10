-- I-141 Stage B0: safe retries for events sent through the MCP connector (submit_event).
--
-- An assistant that times out after the server already saved the event sends the same call again.
-- With the same idempotency_key from the same account, submit_event returns the first event
-- instead of creating a second pending row. On event_submissions (service-role only), not on
-- events: it is the private per-submission record, and the website never sets it.

alter table public.event_submissions
  add column if not exists idempotency_key text;

create unique index if not exists event_submissions_user_idempotency_key
  on public.event_submissions (user_id, idempotency_key)
  where idempotency_key is not null;
