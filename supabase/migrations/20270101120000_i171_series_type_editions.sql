-- I-171: a third series type. "editions" links the same offering held again, at another time or
-- place (a yearly festival, a touring workshop). Each edition is its own listing.
alter type public.series_type add value if not exists 'editions';
