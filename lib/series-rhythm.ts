// I-200 stage 2: the rhythms a series can have, and what a new rhythm does to its dates. Pure, shared
// by the editor (client), the save action and renewals (server).

import { addDays, daysBetween } from "@/lib/date-list";

export type Rhythm =
  | { unit: "weeks"; every: 1 | 2 | 3 | 4 }
  // nth weekday of the month; -1 is the last one.
  | { unit: "month"; nth: 1 | 2 | 3 | 4 | -1; weekday: number };

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// event_series.recurrence_rule. Null for anything we don't generate from.
export function parseRhythm(rule: string | null | undefined): Rhythm | null {
  const text = String(rule ?? "").trim();
  const weeks = /^FREQ=WEEKLY;INTERVAL=([1-4])$/.exec(text);
  if (weeks) return { unit: "weeks", every: Number(weeks[1]) as 1 | 2 | 3 | 4 };
  const month = /^FREQ=MONTHLY;BYDAY=([1-4]|-1)(SU|MO|TU|WE|TH|FR|SA)$/.exec(text);
  if (month) return { unit: "month", nth: Number(month[1]) as 1 | 2 | 3 | 4 | -1, weekday: DAYS.indexOf(month[2]) };
  return null;
}

export function rhythmRule(r: Rhythm): string {
  return r.unit === "weeks" ? `FREQ=WEEKLY;INTERVAL=${r.every}` : `FREQ=MONTHLY;BYDAY=${r.nth}${DAYS[r.weekday]}`;
}

export function describeRhythm(r: Rhythm): string {
  if (r.unit === "weeks") return r.every === 1 ? "every week" : `every ${r.every} weeks`;
  const nth = { 1: "first", 2: "second", 3: "third", 4: "fourth", [-1]: "last" }[r.nth];
  return `every ${nth} ${DAY_NAMES[r.weekday]} of the month`;
}

const utc = (iso: string) => new Date(`${iso}T00:00:00Z`);

// Days 29 to 31 only exist as a fifth weekday in some months, so they mean "the last one".
export function monthlyFrom(date: string): Rhythm {
  const d = utc(date);
  const nth = Math.ceil(d.getUTCDate() / 7);
  return { unit: "month", nth: (nth > 4 ? -1 : nth) as 1 | 2 | 3 | 4 | -1, weekday: d.getUTCDay() };
}

// The monthly rhythm most of these dates share, for a monthly series that moved to another day.
export function commonMonthly(dates: string[]): Rhythm | null {
  const counts = new Map<string, number>();
  for (const d of dates) {
    const rule = rhythmRule(monthlyFrom(d));
    counts.set(rule, (counts.get(rule) ?? 0) + 1);
  }
  const best = [...counts].sort((a, b) => b[1] - a[1])[0];
  return best ? parseRhythm(best[0]) : null;
}

function inMonth(r: Extract<Rhythm, { unit: "month" }>, year: number, month: number): string {
  if (r.nth === -1) {
    const last = new Date(Date.UTC(year, month + 1, 0));
    last.setUTCDate(last.getUTCDate() - ((last.getUTCDay() - r.weekday + 7) % 7));
    return last.toISOString().slice(0, 10);
  }
  const first = new Date(Date.UTC(year, month, 1));
  first.setUTCDate(1 + ((r.weekday - first.getUTCDay() + 7) % 7) + (r.nth - 1) * 7);
  return first.toISOString().slice(0, 10);
}

export function nextInRhythm(r: Rhythm, date: string): string {
  if (r.unit === "weeks") return addDays(date, r.every * 7);
  const d = utc(date);
  const same = inMonth(r, d.getUTCFullYear(), d.getUTCMonth());
  return same > date ? same : inMonth(r, d.getUTCFullYear(), d.getUTCMonth() + 1);
}

// Where an open-ended series continues. rhythmNext is the stored next regular date; without one the
// series simply continues one step after its last date.
export function firstRenewalDate(lastDate: string, r: Rhythm, rhythmNext: string | null, today: string): string {
  let next = rhythmNext ?? nextInRhythm(r, lastDate);
  while (next <= lastDate || next < today) next = nextInRhythm(r, next);
  return next;
}

export type PlanRow = { id: string; startDate: string; cancelled: boolean; locked: boolean };

export type RhythmPlan = {
  // New start date per kept row, only where it differs.
  moved: Record<string, string>;
  removed: string[];
  added: string[];
  // The first regular date after the planned ones, for renewals.
  next: string;
};

// Fits a series' dates to a rhythm from `start` to `end`. A date already in the rhythm keeps its
// event; other dates move to the nearest free one less than a week away; the rest is removed or
// added. Cancelled and locked dates stay, and nothing is planned on top of them. Dates are added up
// to `addUntil` only (the six-month limit).
export function planRhythm(rows: PlanRow[], r: Rhythm, start: string, end: string, addUntil: string): RhythmPlan {
  const plan: RhythmPlan = { moved: {}, removed: [], added: [], next: start };
  const targets: string[] = [];
  while (plan.next <= end && targets.length < 200) {
    targets.push(plan.next);
    plan.next = nextInRhythm(r, plan.next);
  }

  const fixed = new Set(rows.filter((x) => x.cancelled || x.locked).map((x) => x.startDate));
  const free = rows.filter((x) => !x.cancelled && !x.locked);
  const pool = new Map(free.filter((x) => x.startDate >= start).map((x) => [x.id, x.startDate]));
  let open = targets.filter((t) => !fixed.has(t));
  open = open.filter((t) => {
    const same = [...pool].filter(([, d]) => d === t);
    for (const [id] of same) pool.delete(id);
    return !same.length;
  });

  const nearest = (candidates: Array<[string, string]>, t: string) =>
    candidates
      .map(([id, d]) => ({ id, gap: Math.abs(daysBetween(d, t)) }))
      .filter((c) => c.gap < 7)
      .sort((a, b) => a.gap - b.gap)[0];
  for (const t of open) {
    // A new weekday can start a few days after the date it replaces (Tuesday 5th -> Wednesday 6th).
    const justBefore = t === start ? free.filter((x) => x.startDate < start).map((x): [string, string] => [x.id, x.startDate]) : [];
    const hit = nearest([...justBefore, ...pool], t);
    if (hit) {
      plan.moved[hit.id] = t;
      pool.delete(hit.id);
    } else if (t <= addUntil) {
      plan.added.push(t);
    }
  }
  plan.removed = [...pool.keys()];
  return plan;
}
