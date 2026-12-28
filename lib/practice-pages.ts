// I-197: config for the practice pages (/axis-syllabus, later /bmc). One entry drives the
// metadata, intro, event and teacher queries and links of its page; components/practice-page.tsx
// renders it and app/<path>/page.tsx is a thin wrapper. The footer strip, the sitemap and the
// revalidate webhook read this list too, so a new practice needs an entry here and a wrapper.
// /water-dance predates this and mixes two practices with a CI feature, so it keeps its own page.
export type PracticePageConfig = {
  /** `discipline` tag on events and profiles */
  practice: string;
  path: string;
  /** Short name, for the footer strip and running text */
  label: string;
  /** <title> and H1 */
  title: string;
  description: string;
  intro: string;
  /** Tailwind background classes for the header band */
  accent: string;
  teachersNote: string;
  /** External places to learn more. Check every URL by hand: the old axissyllabus.org domain now
   * serves casino spam, the network's real site is axissyllabus.net (checked 2026-12-28). */
  resources: { href: string; name: string; description: string }[];
};

export const AXIS_SYLLABUS_PAGE: PracticePageConfig = {
  practice: "axis_syllabus",
  path: "/axis-syllabus",
  label: "Axis Syllabus",
  title: "Axis Syllabus Workshops, Trainings & Teachers",
  description:
    "Upcoming Axis Syllabus workshops, intensives and trainings worldwide, with dates, places and teachers, plus where to learn more about the practice.",
  intro:
    "The Axis Syllabus is a body of research into how humans move, drawn from anatomy and physics and explored through dancing. Dancer and choreographer Frey Faust first brought it together in the late 1990s, and an international network of teachers, artists and movement researchers has kept developing it since. Many of them also teach Contact Improvisation.",
  accent:
    "bg-[radial-gradient(circle_at_80%_15%,rgba(255,255,255,0.28),transparent_24%),linear-gradient(135deg,#241c2c_0%,#7a4a5c_52%,#ecd5c5_100%)]",
  teachersNote:
    "Teachers in our directory whose work includes the Axis Syllabus. This is not a list of certified teachers; the network keeps that one on axissyllabus.net.",
  resources: [
    {
      href: "https://www.axissyllabus.net/axis-syllabus",
      name: "Axis Syllabus network",
      description: "About the practice, with a directory of certified teachers and the network's own calendar.",
    },
    {
      href: "https://www.laradicedeiviandanti.org/teachersprogram",
      name: "La Radice dei Viandanti",
      description: "Italian dance organization that runs the Axis Syllabus Teacher's Program.",
    },
    {
      href: "https://www.lexosquelette.org/axis-syllabus-oasis",
      name: "L'Exosquelette",
      description: "School in Luc-en-Diois, France, with regular Axis Syllabus workshops (in French).",
    },
  ],
};

export const PRACTICE_PAGES: PracticePageConfig[] = [AXIS_SYLLABUS_PAGE];
