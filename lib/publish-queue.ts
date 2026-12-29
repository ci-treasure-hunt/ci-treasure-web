// I-201 / I-155: the publish queue as the admin page shows it. The database does the releasing
// (publish_next_queued_event, publish_queue_tick); expectedOrder repeats its ORDER BY so the page
// can show what comes next. Change both together.

export type QueuedEvent = {
  id: string;
  title: string;
  type: string;
  startDate: string;
  city: string | null;
  country: string | null;
  isCi: boolean;
  position: number | null;
  queuedAt: string;
};

type LastRelease = { city: string | null; isCi: boolean } | null;

const DAY = 24 * 60 * 60 * 1000;

export function expectedOrder<T extends Omit<QueuedEvent, "title" | "type" | "country">>(
  waiting: T[],
  last: LastRelease,
  today: string,
): T[] {
  const soonLimit = new Date(Date.parse(today) + 28 * DAY).toISOString().slice(0, 10);
  const left = [...waiting];
  const order: T[] = [];
  let previous = last;
  while (left.length) {
    const rank = (e: T): Array<number | string> => [
      e.position ?? Number.POSITIVE_INFINITY,
      e.startDate <= soonLimit ? 0 : 1,
      (previous?.city && e.city === previous.city) || (previous && !previous.isCi && !e.isCi) ? 1 : 0,
      e.startDate,
      e.queuedAt,
    ];
    const ranked = left.map((event) => ({ event, key: rank(event) }));
    ranked.sort((a, b) => {
      for (let i = 0; i < a.key.length; i += 1) {
        if (a.key[i] < b.key[i]) return -1;
        if (a.key[i] > b.key[i]) return 1;
      }
      return 0;
    });
    const next = ranked[0].event;
    left.splice(left.indexOf(next), 1);
    order.push(next);
    previous = { city: next.city, isCi: next.isCi };
  }
  return order;
}

/** Same steps as publish_queue_gap, in words. */
export function paceLabel(waiting: number, daysToNext: number | null): string {
  if (!waiting || daysToNext === null) return "";
  const hours = waiting > 5 ? 24 / Math.min(10, waiting / 5) : daysToNext > 183 ? 45 : 21;
  const gap = daysToNext <= 42 ? Math.min(hours, 6) : hours;
  if (gap >= 40) return "about one every two days";
  if (gap >= 20) return "about one a day";
  return `about ${Math.round(24 / gap)} a day`;
}
