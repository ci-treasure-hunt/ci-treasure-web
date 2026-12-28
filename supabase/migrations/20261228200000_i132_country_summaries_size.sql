-- I-132: page size of a country page. The sitewide country band links full pages only; short and
-- starter pages are reached through /countries, breadcrumbs and the "Explore" box.
alter table public.country_summaries
  add column size text not null default 'full'
  constraint country_summaries_size_check check (size in ('full', 'short', 'starter'));

comment on column public.country_summaries.size is
  'full, short or starter (I-132). Only full pages appear in the sitewide country band.';
