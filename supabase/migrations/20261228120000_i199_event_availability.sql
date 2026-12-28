-- I-199: sold-out status for events.
--
-- NULL means open or unknown and is never shown as "available". It covers the whole event: one full
-- price tier or room type stays in the price description. Organizers may set it on their own events
-- (events_update RLS), so protect_event_privileged_columns stays unchanged, and
-- on_events_update_revalidate already fires for any changed column.
alter table public.events
  add column if not exists availability text
  constraint events_availability_check check (availability in ('sold_out', 'waitlist'));

comment on column public.events.availability is
  'I-199: sold_out = no places left; waitlist = no places left, waiting list open; NULL = open or unknown.';

-- Visitors can report an event that has filled up or stopped taking registrations.
alter table public.reports drop constraint reports_reason_check;

alter table public.reports add constraint reports_reason_check
  check (reason = any (array[
    'incorrect_info',
    'spam_fake',
    'copyright',
    'inappropriate_photo',
    'misleading_or_unsafe',
    'illegal_other',
    'privacy_objection',
    'sold_out_or_closed'
  ]));
