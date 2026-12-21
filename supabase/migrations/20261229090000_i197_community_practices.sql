-- I-197: practice tags for communities.
--
-- Events and profiles carry `discipline` (user-facing label "Practice"); communities did not, so a
-- non-CI group could only be listed by blurring the CI directory that answers "where can I dance CI
-- in X". Same column name and vocabulary as events/profiles (ci-treasure-hunt/docs/web/practice-tags.md).
--
-- Every existing row is a CI community, so the default fills them with {contact_improvisation} and
-- nothing changes for them. NOT NULL plus a non-empty check: a community always has at least one
-- practice, and "CI by default" filters can rely on the column instead of treating NULL as CI.
--
-- communities uses column-level grants since I-111, so the new public column needs its own grant.
-- No new table, so no block_oauth_client_tokens call; the existing revalidate trigger on
-- communities already fires on any column change.

alter table public.communities
  add column if not exists discipline text[] not null default '{contact_improvisation}';

alter table public.communities
  add constraint communities_discipline_not_empty check (cardinality(discipline) > 0);

grant select (discipline) on public.communities to anon, authenticated;
