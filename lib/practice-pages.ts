// I-197: config for the practice pages (/axis-syllabus, /bmc, /contactango). One entry drives the
// metadata, intro, event, community and teacher queries and links of its page; components/practice-page.tsx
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
  /** One or two sentences for the card on /formats */
  summary: string;
  /** Tailwind background classes for the header band */
  accent: string;
  teachersNote: string;
  /** External places to learn more. Check every URL by hand: the old axissyllabus.org domain now
   * serves casino spam, the network's real site is axissyllabus.net (checked 2026-12-28). */
  resources: {
    href: string;
    name: string;
    description: string;
    /** Slug in lib/event-features.ts: the card then links to our own events with it, once there are any */
    feature?: string;
  }[];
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
  summary: "Research into how humans move, drawn from anatomy and physics and explored through dancing.",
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

// Body-Mind Centering and BMC are registered service marks: only graduates authorized by the
// Body-Mind Centering Association may offer work under the name. Hence the teachers note.
export const BMC_PAGE: PracticePageConfig = {
  practice: "bmc",
  path: "/bmc",
  label: "Body-Mind Centering",
  title: "Body-Mind Centering (BMC) Workshops, Trainings & Teachers",
  description:
    "Upcoming Body-Mind Centering® (BMC®) workshops and trainings worldwide, with dates, places and teachers, plus where to learn more about the practice.",
  intro:
    "Body-Mind Centering® is an experiential study of the body through movement, touch, voice and attention, from bones, organs and fluids to the movement patterns of early childhood. Bonnie Bainbridge Cohen developed it and founded its school in the 1970s; licensed organizations now run its certification programs in several countries. Many Contact Improvisation dancers know it as a way to sense more finely while moving and touching.",
  summary: "Experiential study of the body through movement, touch, voice and attention.",
  accent:
    "bg-[radial-gradient(circle_at_80%_15%,rgba(255,255,255,0.28),transparent_24%),linear-gradient(135deg,#3a1f1a_0%,#a4553d_52%,#f3d9c2_100%)]",
  teachersNote:
    "Teachers in our directory whose work includes Body-Mind Centering. This is not a list of certified practitioners; the Body-Mind Centering Association keeps that one on bmcassociation.org.",
  resources: [
    {
      href: "https://www.bodymindcentering.com/",
      name: "The School for Body-Mind Centering",
      description: "Bonnie Bainbridge Cohen's own school: about the practice, licensed programs, locations and a course calendar.",
    },
    {
      href: "https://www.bmcassociation.org/",
      name: "Body-Mind Centering Association",
      description: "International membership organization, with a directory of certified professionals and online conferences.",
    },
    {
      href: "https://moveus.de/",
      name: "moveus",
      description: "Licensed certification programs in Germany.",
    },
  ],
};

// Spelled ContacTango, Contactango or Contango by different groups. How it began is told in different
// ways, so the intro stays with what the scene's own pages agree on (checked 2026-12-30).
export const CONTACTANGO_PAGE: PracticePageConfig = {
  practice: "contactango",
  path: "/contactango",
  label: "ContacTango",
  title: "ContacTango (Contango) Festivals, Workshops & Teachers",
  description:
    "Upcoming ContacTango (Contango) festivals, workshops and retreats, with dates, places and teachers, plus where to learn more about the dance.",
  intro:
    "ContacTango, also called Contango, brings Contact Improvisation and Argentine tango together. From tango come the music, the axis and the close connection between two people; from Contact Improvisation come shared weight, lifts and the way to the floor. There are no set steps and no fixed leader or follower, and you can dance alone, in pairs or in groups. Dancers have been exploring the mix since around the late 1990s, and its open dance evenings are often called jamilongas.",
  summary: "Contact Improvisation meets Argentine tango: improvised, to music, without fixed roles.",
  accent:
    "bg-[radial-gradient(circle_at_80%_15%,rgba(255,255,255,0.28),transparent_24%),linear-gradient(135deg,#2a0f1c_0%,#8f2f45_52%,#f2cdb8_100%)]",
  teachersNote: "Teachers in our directory who offer ContacTango as part of their work.",
  resources: [
    {
      href: "https://contango.dance/",
      name: "contango.dance",
      description: "The scene's own calendar, with regular evenings too, and a text about how the dance came about.",
    },
    {
      href: "https://gabrielekoch.net/international-festival-of-contact-improvisation-tango/",
      name: "International Festival of Contact Improvisation & Tango",
      description: "Festival in Wuppertal every February, with a summer edition in Barnin.",
    },
  ],
};

// One practice under many names, so the cards are the methods themselves (Jan, 2026-12-30). The
// methods are event features (group "method" in lib/event-features.ts), not practices of their own;
// Passing Through has too few events for one. Links read on 2026-12-30.
export const DANCE_IMPROVISATION_PAGE: PracticePageConfig = {
  practice: "dance_improvisation",
  path: "/dance-improvisation",
  label: "Dance Improvisation",
  title: "Dance Improvisation Workshops, Festivals & Teachers",
  description:
    "Upcoming dance improvisation and instant composition workshops, intensives and festivals worldwide, with dates, places and teachers.",
  intro:
    "You may know it as instant composition, Real Time Composition, Ensemble Thinking, Action Theater or Tuning Scores, or simply as dancing without a set choreography. Here are upcoming workshops, intensives and festivals, and the people who teach them. The list is still growing. If something is missing, please add it.",
  summary: "Instant composition, Ensemble Thinking, Action Theater and other ways of dancing without a set choreography.",
  accent:
    "bg-[radial-gradient(circle_at_80%_15%,rgba(255,255,255,0.28),transparent_24%),linear-gradient(135deg,#1b2433_0%,#4a5f8f_52%,#d9dcec_100%)]",
  teachersNote:
    "Teachers in our directory whose work includes dance improvisation. Many of them also teach Contact Improvisation.",
  resources: [
    {
      href: "https://instantcomposition.com/",
      name: "Instant composition",
      feature: "instant_composition",
      description: "Composing the piece while performing it. Many teachers use the name, each in their own way. This site collects notes and exercises.",
    },
    {
      href: "https://en.wikipedia.org/wiki/Lisa_Nelson",
      name: "Tuning Scores",
      feature: "tuning_scores",
      description: "Lisa Nelson's practice for groups: dancers and watchers shape the dance together, with calls such as “pause” and “replace.”",
    },
    {
      href: "https://ensemblethinking.org/",
      name: "Ensemble Thinking",
      feature: "ensemble_thinking",
      description: "Scores for composing as a group, begun by Nina Martin and developed with the collective Lower Left.",
    },
    {
      href: "https://joaofiadeiro.pt/real-time-composition/",
      name: "Real Time Composition",
      feature: "real_time_composition",
      description: "João Fiadeiro's method for making decisions together in the moment, developed in Lisbon.",
    },
    {
      href: "https://www.actiontheater.com/",
      name: "Action Theater",
      feature: "action_theater",
      description: "Ruth Zaporah's improvisation training, which joins movement, voice and speech.",
    },
    {
      href: "https://www.davidzambrano.org/",
      name: "Passing Through",
      description: "David Zambrano's group improvisation, in which everyone leads and follows while moving through the space.",
    },
    {
      href: "https://en.wikipedia.org/wiki/Simone_Forti",
      name: "Logomotion",
      feature: "logomotion",
      description: "Simone Forti's practice of moving and speaking at the same time, so that words and dance lead each other.",
    },
    {
      href: "https://skinnerreleasingnetwork.org/",
      name: "Skinner Releasing Technique",
      feature: "skinner_releasing",
      description: "Joan Skinner's approach to dancing with ease, through guided imagery, touch and improvisation.",
    },
    {
      href: "https://bodyweatheramsterdam.nl/",
      name: "Body Weather",
      feature: "body_weather",
      description: "Movement training and research that began around Min Tanaka in Japan, often outdoors, with close ties to butoh.",
    },
  ],
};

// Roots in dance therapy, so the page keeps to workshops and retreats for movers and makes no health
// claims (I-197). Do not link authenticmovementcommunity.org: it now carries unrelated ads (2026-12-30).
export const AUTHENTIC_MOVEMENT_PAGE: PracticePageConfig = {
  practice: "authentic_movement",
  path: "/authentic-movement",
  label: "Authentic Movement",
  title: "Authentic Movement Workshops, Retreats & Teachers",
  description:
    "Upcoming Authentic Movement workshops and retreats in many countries, with dates, places, teachers and groups, plus where to learn more about the practice.",
  intro:
    "One person moves with eyes closed and follows impulses from within. Another is there as a witness, watching without judging and staying aware of their own experience. Afterwards there is time to put into words what happened. The practice goes back to the dancer Mary Starks Whitehouse, who brought together dance and Jungian psychology. Her students took it in different directions: Joan Chodorow into dance therapy and Jungian analysis, Janet Adler into the Discipline of Authentic Movement. Many of the teachers here also teach Contact Improvisation. Some events ask for experience, others welcome beginners.",
  summary: "One person moves with eyes closed, another is there as a witness, and afterwards they put the experience into words.",
  accent:
    "bg-[radial-gradient(circle_at_80%_15%,rgba(255,255,255,0.14),transparent_24%),linear-gradient(135deg,#1d2b22_0%,#41614a_55%,#5c7c60_100%)]",
  teachersNote:
    "Some of them teach Authentic Movement as their main work, others bring it into Contact Improvisation or somatic work. Their training differs, so look at the profiles and feel free to ask them. For teachers of the Discipline of Authentic Movement, see the list kept by Circles of Four, linked below.",
  resources: [
    {
      href: "https://disciplineofauthenticmovement.com/circles-of-four/circles-of-four-faculty/",
      name: "Circles of Four",
      description: "The international program that prepares teachers of the Discipline of Authentic Movement, with a list of its teachers by country.",
    },
    {
      href: "https://en.wikipedia.org/wiki/Janet_Adler",
      name: "Janet Adler",
      description: "About the life, books and films of the teacher who developed the Discipline of Authentic Movement.",
    },
    {
      href: "https://en.wikipedia.org/wiki/Joan_Chodorow",
      name: "Joan Chodorow",
      description: "About the dance therapist and Jungian analyst who works with movement as active imagination.",
    },
    {
      href: "https://authenticmovementinstitute.com/",
      name: "Authentic Movement Institute",
      description: "Archive of a school in California that offered three-year trainings between 1993 and 2004.",
    },
    {
      href: "https://movimentoautentico.com/",
      name: "CIMA",
      description: "Center in Rio de Janeiro with groups, immersions and a library of articles (in Portuguese).",
    },
  ],
};

// Links read on 2027-01-01. Do not link daipanbutoh.com (domain for sale); the collective is on
// daipanbutohcollective.com.
export const BUTOH_PAGE: PracticePageConfig = {
  practice: "butoh",
  path: "/butoh",
  label: "Butoh",
  title: "Butoh Workshops, Festivals & Teachers",
  description:
    "Upcoming butoh workshops, retreats and festivals worldwide, with dates, places, teachers and groups, plus where to learn more about the dance.",
  intro:
    "Butoh emerged in Japan in the late 1950s, with Tatsumi Hijikata and Kazuo Ohno, and broke with how dance was supposed to look. There is no fixed technique. Dancers often work with images: the body becomes an animal, a stone, an old person or the wind, and the movement follows. It can be very slow, and it can also be wild, funny or grotesque. Today butoh is taught on several continents, and every teacher has their own way into it. Many workshops welcome people without dance experience, some ask for it.",
  summary: "Dance from Japan that grows out of inner images and transformation, often slow, sometimes wild.",
  accent:
    "bg-[radial-gradient(circle_at_80%_15%,rgba(255,255,255,0.12),transparent_24%),linear-gradient(135deg,#121212_0%,#3f2f30_55%,#7d5a54_100%)]",
  teachersNote:
    "Some of them teach butoh as their main work, others bring it into Contact Improvisation, theater or Body Weather. For many more butoh artists, by name and country, see the Butoh Directory, linked below.",
  resources: [
    {
      href: "https://butohdirectory.com/",
      name: "Butoh Directory",
      description: "More than 1,400 butoh artists by name, country and company, with a family tree of butoh. Artists can add themselves.",
    },
    {
      href: "http://www.art-c.keio.ac.jp/en/archives/list-of-archives/hijikata-tatsumi/",
      name: "Hijikata Tatsumi Archive",
      description: "Research archive on Tatsumi Hijikata and the artists he worked with, at Keio University in Tokyo.",
    },
    {
      href: "http://www.kazuoohnodancestudio.com/english/",
      name: "Kazuo Ohno Dance Studio",
      description: "About the lives and work of Kazuo Ohno and his son Yoshito, from their own studio in Yokohama.",
    },
    {
      href: "https://butohmanual.com/",
      name: "Shadowbody Butoh Manual",
      description: "A free online handbook with ideas and exercises for your own research.",
    },
    {
      href: "https://bodyweatheramsterdam.nl/",
      name: "Body Weather",
      feature: "body_weather",
      description: "Movement training and research that began around Min Tanaka in Japan, often outdoors, with close ties to butoh.",
    },
  ],
};

// /water-dance has no entry here (see above), but /formats shows a card for it in its color.
export const WATER_DANCE_ACCENT =
  "bg-[radial-gradient(circle_at_80%_15%,rgba(255,255,255,0.35),transparent_24%),linear-gradient(135deg,#0b2a3c_0%,#1f6f8b_50%,#9fd8e0_100%)]";

export const PRACTICE_PAGES: PracticePageConfig[] = [DANCE_IMPROVISATION_PAGE, AUTHENTIC_MOVEMENT_PAGE, BUTOH_PAGE, AXIS_SYLLABUS_PAGE, BMC_PAGE, CONTACTANGO_PAGE];
