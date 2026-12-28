import { test, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

// I-200: "Change dates" on /dashboard/series/[id], played through with Yoad's case: every second
// week, listed in the wrong weeks. Same throwaway account pattern as organizer-series.spec.ts; the
// dates are pending, so nothing is public or announced.

const hasServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.NEXT_PUBLIC_SUPABASE_URL);

function isoInDays(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

test.describe.configure({ timeout: 120_000 });

test.describe('I-200 change the dates of a series (authenticated)', () => {
  test.skip(!hasServiceRole, 'SUPABASE_SERVICE_ROLE_KEY not set — skipping authenticated e2e coverage');

  const admin = hasServiceRole
    ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
    : null;
  const cleanup: { userIds: string[]; seriesIds: string[] } = { userIds: [], seriesIds: [] };

  test.afterAll(async () => {
    if (!admin) return;
    for (const seriesId of cleanup.seriesIds) {
      await admin.from('events').delete().eq('series_id', seriesId);
      await admin.from('event_series').delete().eq('id', seriesId);
    }
    for (const userId of cleanup.userIds) {
      await admin.from('profiles').delete().eq('user_id', userId);
      await admin.auth.admin.deleteUser(userId);
    }
  });

  test('move all later dates from the edit form, then one exception', async ({ page, baseURL }, testInfo) => {
    const email = `hello+pwtest-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@citreasurehunt.com`;
    const { data: created, error: createError } = await admin!.auth.admin.createUser({ email, email_confirm: true });
    if (createError || !created.user) throw createError ?? new Error('createUser failed');
    const userId = created.user.id;
    cleanup.userIds.push(userId);

    const { data: series, error: seriesError } = await admin!
      .from('event_series')
      .insert({
        title: 'Playwright Test Class', series_type: 'recurring', created_by: userId,
        recurrence_rule: 'FREQ=WEEKLY;INTERVAL=2',
      })
      .select('id')
      .single();
    if (seriesError) throw seriesError;
    cleanup.seriesIds.push(series.id);

    const base = {
      title: 'Playwright Test Class', type: 'class', timezone: 'Europe/Berlin', city: 'Testville', country: 'DE',
      start_time: '10:30', source: 'manual', status: 'pending', user_id: userId, series_id: series.id,
      discipline: ['contact_improvisation'],
    };
    const { data: rows, error: eventError } = await admin!
      .from('events')
      .insert([14, 28, 42, 56].map((d) => ({ ...base, start_date: isoInDays(d), end_date: isoInDays(d) })))
      .select('id, short_id, start_date');
    if (eventError) throw eventError;
    const id = Object.fromEntries(rows!.map((r) => [r.start_date, r.id]));
    const first = rows!.find((r) => r.start_date === isoInDays(14))!;

    const { data: link, error: linkError } = await admin!.auth.admin.generateLink({ type: 'magiclink', email });
    if (linkError || !link) throw linkError ?? new Error('generateLink returned no data');
    await page.goto(`${baseURL}/auth/confirm?token_hash=${link.properties.hashed_token}&type=magiclink&next=/dashboard`);
    await page.getByRole('button', { name: 'Finish signing in' }).click();
    await page.waitForURL((url) => url.pathname === '/dashboard', { timeout: 60_000 });

    // The way in from one date's edit form.
    await page.goto(`/events/${first.short_id}-playwright-test-class/edit`);
    // Retried: a value filled before hydration never reaches React's state.
    await expect(async () => {
      await page.getByLabel(/^Start date/).fill(isoInDays(14));
      await page.getByLabel(/^Start date/).fill(isoInDays(21));
      await expect(page.getByText('This is one of 4 upcoming dates.')).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await page.getByRole('link', { name: 'Move the later dates too' }).click();

    await expect(page.getByText('Move the 3 later dates too, one week later?')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: /^Save/ })).toBeDisabled();
    await page.screenshot({ path: testInfo.outputPath('question.png'), fullPage: true });
    await page.getByRole('button', { name: 'Yes, move them all' }).click();
    await page.screenshot({ path: testInfo.outputPath('moved.png'), fullPage: true });
    // No sideways scrolling, on the phone project in particular.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Save 4 changed dates' }).click();
    await expect(page.getByText(/Saved: 4 dates changed/)).toBeVisible({ timeout: 30_000 });

    const load = async () => {
      const { data } = await admin!.from('events').select('id, start_date, end_date, cancelled, status').eq('series_id', series.id);
      return Object.fromEntries((data ?? []).map((r) => [r.id, r]));
    };
    let after = await load();
    for (const d of [14, 28, 42, 56]) {
      expect(after[id[isoInDays(d)]]).toMatchObject({
        start_date: isoInDays(d + 7), end_date: isoInDays(d + 7), cancelled: false, status: 'pending',
      });
    }

    // The last date swaps weeks and another is called off: exceptions, so the rhythm stays.
    await page.getByRole('button', { name: 'Change dates' }).click();
    await page.locator('input[type="date"][aria-label^="New date"]').nth(3).fill(isoInDays(56));
    await page.getByLabel('Not happening').nth(1).check();
    await page.getByRole('button', { name: 'Save 2 changed dates' }).click();
    await expect(page.getByText(/Saved: 2 dates changed/)).toBeVisible({ timeout: 30_000 });
    after = await load();
    expect(after[id[isoInDays(56)]].start_date).toBe(isoInDays(56));
    expect(after[id[isoInDays(28)]]).toMatchObject({ start_date: isoInDays(35), cancelled: true });
    const { data: s } = await admin!.from('event_series').select('rhythm_next').eq('id', series.id).single();
    expect(s!.rhythm_next).toBe(isoInDays(77));
    await page.screenshot({ path: testInfo.outputPath('list.png'), fullPage: true });
  });

  test('weekly becomes every two weeks, with one extra date', async ({ page, baseURL }, testInfo) => {
    const email = `hello+pwtest-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@citreasurehunt.com`;
    const { data: created, error: createError } = await admin!.auth.admin.createUser({ email, email_confirm: true });
    if (createError || !created.user) throw createError ?? new Error('createUser failed');
    const userId = created.user.id;
    cleanup.userIds.push(userId);
    const { data: series, error: seriesError } = await admin!
      .from('event_series')
      .insert({
        title: 'Playwright Test Jam', series_type: 'recurring', created_by: userId,
        recurrence_rule: 'FREQ=WEEKLY;INTERVAL=1',
      })
      .select('id')
      .single();
    if (seriesError) throw seriesError;
    cleanup.seriesIds.push(series.id);
    // 26 weeks: as far ahead as an open-ended series is listed, so nothing needs adding.
    const weeks = Array.from({ length: 26 }, (_, i) => (i + 1) * 7);
    const { error: eventError } = await admin!.from('events').insert(
      weeks.map((d) => ({
        title: 'Playwright Test Jam', type: 'jam', timezone: 'Europe/Berlin', city: 'Testville', country: 'DE',
        source: 'manual', status: 'pending', user_id: userId, series_id: series.id,
        start_date: isoInDays(d), end_date: isoInDays(d),
      })),
    );
    if (eventError) throw eventError;

    const { data: link, error: linkError } = await admin!.auth.admin.generateLink({ type: 'magiclink', email });
    if (linkError || !link) throw linkError ?? new Error('generateLink returned no data');
    await page.goto(`${baseURL}/auth/confirm?token_hash=${link.properties.hashed_token}&type=magiclink&next=/dashboard`);
    await page.getByRole('button', { name: 'Finish signing in' }).click();
    await page.waitForURL((url) => url.pathname === '/dashboard', { timeout: 60_000 });

    await page.goto(`/dashboard/series/${series.id}`);
    await expect(async () => {
      await page.getByRole('button', { name: 'Change dates' }).click({ timeout: 2_000 });
      await expect(page.getByRole('button', { name: /^Change the rhythm/ })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    await page.getByRole('button', { name: /^Change the rhythm/ }).click();
    await page.getByLabel('Repeats').selectOption('2');
    await page.getByRole('button', { name: 'Fill in the dates' }).click();
    await expect(page.getByText('Filled in: every 2 weeks.')).toBeVisible();
    await expect(page.getByText('Removed: not in the new rhythm')).toHaveCount(13);
    // One of them stays after all, and one evening is new.
    await page.getByRole('button', { name: /^Keep / }).first().click();
    await page.getByRole('button', { name: '+ Add a date' }).click();
    await page.getByLabel('Added date 1').fill(isoInDays(10));
    await page.screenshot({ path: testInfo.outputPath('rhythm.png') , fullPage: true });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole('button', { name: 'Save all changes' }).click();
    await expect(page.getByText(/Saved: 12 dates removed, 1 date added \(live once we have checked them\)/)).toBeVisible({ timeout: 30_000 });

    const { data: rows } = await admin!.from('events').select('start_date, hide, status').eq('series_id', series.id).order('start_date');
    const shown = rows!.filter((r) => !r.hide);
    expect(shown.map((r) => r.start_date)).toEqual(
      [...weeks.filter((d) => d % 14 === 7), 14, 10].sort((a, b) => a - b).map(isoInDays),
    );
    expect(shown.every((r) => r.status === 'pending')).toBe(true);
    // Dates that were never public also leave the review queue.
    expect(rows!.filter((r) => r.hide).every((r) => r.status === 'rejected')).toBe(true);
    const { data: s } = await admin!.from('event_series').select('recurrence_rule, rhythm_next').eq('id', series.id).single();
    expect(s).toEqual({ recurrence_rule: 'FREQ=WEEKLY;INTERVAL=2', rhythm_next: isoInDays(189) });
  });
});
