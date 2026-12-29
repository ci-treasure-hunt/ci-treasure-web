// I-167: config for the event-type listing pages (/festivals, /workshops, /retreats,
// /intensives, /long-jams, /jams, /trainings). One entry drives metadata, the H1/intro copy, and the
// getEventsByType() query for its page — see components/event-type-listing.tsx for the shared
// render and app/<slug>/page.tsx for the thin per-route wrappers.
//
// Intro copy below is a first draft written during build (2026-09-02), not final — flagged in
// the I-167 spec as a to-do to review/rewrite before ship, not stub text (see
// feedback_new_event_creation / bio conventions on never shipping placeholder copy — this is
// real, considered text, just not yet signed off).
export type EventTypePageConfig = {
  /** DB `events.type` value; also picks the header color */
  type: string;
  /** Further types listed on the same page, too few for a page of their own */
  alsoTypes?: string[];
  /** URL path, e.g. "/festivals" */
  path: string;
  /** <title> and H1 base, before " Worldwide" / site suffix handling */
  label: string;
  /** Card on /formats: short name, usual length (from our listings, 2026-12-29), one or two sentences */
  name: string;
  length: string;
  summary: string;
  /** Meta description, ~150-160 chars */
  description: string;
  /** One defining paragraph, rendered under the H1, distinguishing this type from its neighbors */
  intro: string;
  /**
   * I-148. The guide a reader of THIS listing most likely wants next. Tightest intent match on
   * the site: someone browsing /festivals is by definition considering going to one. Phrased as
   * what the guide gives them, not as "read our guide", so it reads as help rather than promotion.
   * Optional, so a future type can ship before a guide exists for it.
   */
  guide?: { href: string; label: string };
};

export const EVENT_TYPE_PAGES: EventTypePageConfig[] = [
  {
    type: "festival",
    alsoTypes: ["camp"],
    path: "/festivals",
    label: "Contact Improvisation Festivals",
    name: "Festivals & Camps",
    length: "Usually 3 to 9 days",
    summary: "Many teachers, workshops and jams in one place, with a large community. Camps are here too.",
    description:
      "Contact Improvisation festivals worldwide: multi-day gatherings with many teachers, workshops, jams and often performances. Hand-researched, updated daily.",
    intro:
      "A festival brings together many teachers, workshops, jams, and often performances in one place, usually over several days. It's the widest way to experience Contact Improvisation with a large community, rather than a single class or teacher. Camps are listed here too: similar gatherings, often outdoors and shaped more by the group itself.",
    guide: {
      href: "/guides/first-ci-festival-prep",
      label: "Going to your first one? What to pack, and how to pace a week",
    },
  },
  {
    type: "workshop",
    path: "/workshops",
    label: "Contact Improvisation Workshops",
    name: "Workshops",
    length: "Usually 1 to 4 days",
    summary: "A focused block of classes on one theme, with one teacher or a small team.",
    description:
      "Find a Contact Improvisation workshop: focused, teacher-led classes running from a single day to a weekend, listed worldwide and researched by hand.",
    intro:
      "A workshop is a focused block of classes with one teacher or teaching team, typically a single day up to a weekend. It's the most common way to study a specific theme or technique without committing to a longer gathering.",
    guide: {
      href: "/guides/what-is-contact-improvisation",
      label: "New to Contact Improvisation? Start with what it actually is",
    },
  },
  {
    type: "retreat",
    path: "/retreats",
    label: "Contact Improvisation Retreats",
    name: "Retreats",
    length: "Usually 3 to 7 days",
    summary: "Dancing, rest and reflection away from daily life, mostly with accommodation and at a slower pace.",
    description:
      "Contact Improvisation retreats worldwide: residential gatherings that pair dancing with rest and reflection, at a slower pace than a festival. Updated daily.",
    intro:
      "A retreat is a multi-day gathering at a residential venue away from daily life, pairing Contact Improvisation with rest and reflection, and often set somewhere quiet. Expect a slower, less densely scheduled pace than a festival or intensive.",
    guide: {
      href: "/guides/first-ci-festival-prep",
      label: "First multi-day event? What to pack, and how to pace yourself",
    },
  },
  {
    type: "intensive",
    alsoTypes: ["residency"],
    path: "/intensives",
    label: "Contact Improvisation Intensives & Residencies",
    name: "Intensives & Residencies",
    length: "Usually 4 to 10 days",
    summary: "Full days of study that go deep into one theme. Residencies, which often run longer, are here too.",
    description:
      "Contact Improvisation intensives and residencies worldwide: multi-day study with one teacher or team, one theme in depth. Hand-researched, updated daily.",
    intro:
      "An intensive is a multi-day deep-dive into Contact Improvisation, usually led by one teacher or a small teaching team around a single theme, going further into one thing than a festival's mixed program has room for. Residencies are listed here too: longer stays with more room for your own research and practice.",
    guide: {
      href: "/guides/first-ci-festival-prep",
      label: "First multi-day event? What to pack, and how to pace yourself",
    },
  },
  {
    type: "long_jam",
    path: "/long-jams",
    label: "Contact Improvisation Long Jams",
    name: "Long Jams",
    length: "Usually 3 to 6 days",
    summary: "Open dancing over several days. The point is practicing together rather than being taught.",
    description:
      "Contact Improvisation long jams worldwide: extended open dancing that runs well past an evening jam, sometimes for days. Hand-researched and updated daily.",
    intro:
      "A long jam is an extended open dance that runs longer than a typical evening or weekly jam, often a full day or across several days. Some have a facilitator or an opening warm-up, but the point is practicing together rather than being taught.",
    guide: {
      href: "/guides/contact-improvisation-jam-etiquette",
      label: "What happens at a jam, and the etiquette that holds it together",
    },
  },
  {
    type: "jam",
    alsoTypes: ["class", "lab"],
    path: "/jams",
    label: "Contact Improvisation Jams, Classes & Labs",
    name: "Jams, Classes & Labs",
    length: "Usually a few hours",
    summary: "A jam is open practice, a class teaches skills, and a lab explores a question together.",
    description:
      "Contact Improvisation jams, classes and labs worldwide: regular sessions you can join for a few hours, with dates and places, plus local communities.",
    intro:
      "A jam is an open session where people practice Contact Improvisation together, usually for a few hours and without a teacher leading the dancing. A class teaches the skills behind it, and a lab explores a question or theme together. Many places offer jams and classes every week, and this is how most people keep dancing between festivals and workshops.",
    guide: {
      href: "/guides/contact-improvisation-jam-etiquette",
      label: "First jam? What happens there, and the etiquette",
    },
  },
  {
    type: "training",
    path: "/trainings",
    label: "Contact Improvisation Trainings",
    name: "Trainings",
    length: "From a week to many months",
    summary: "Longer programs, often in several modules, for people who want to study in depth or prepare to teach.",
    description:
      "Contact Improvisation trainings worldwide: longer programs and teacher trainings, often in several modules, with dates, places and teachers. Updated daily.",
    intro:
      "A training is a longer program for people who want to study Contact Improvisation in depth or prepare to teach it, often with the same group over several modules. There is no official certificate in Contact Improvisation, so programs differ a lot: look at who teaches, how much time you spend together, and what the program prepares you for.",
    guide: {
      href: "/guides/contact-improvisation-vs-other-practices",
      label: "How Contact Improvisation relates to other practices",
    },
  },
];

// Where an event's type label leads: its listing page if there is one, else the filtered homepage.
// The listing pages hold CI events only, so an event of another practice keeps the filter.
export function getEventTypeHref(event: { type: string; discipline: string[] }): string {
  const page = event.discipline.includes("contact_improvisation")
    ? EVENT_TYPE_PAGES.find((c) => c.type === event.type || c.alsoTypes?.includes(event.type))
    : undefined;
  return page?.path ?? `/?type=${event.type}`;
}

export function getEventTypePageConfig(type: string): EventTypePageConfig {
  const config = EVENT_TYPE_PAGES.find((c) => c.type === type);
  if (!config) throw new Error(`No event type page config for type "${type}"`);
  return config;
}
