// I-197: the three strands of /water-dance and the cards that explain them. The bodywork styles are
// text only, neither tags nor event features: most have one or two events, and a feature needs about
// four by two teachers. No health claims in the descriptions. Sources read on 2026-12-30.

export const WATER_STRANDS = [
  { id: "water-dance", label: "Water dance" },
  { id: "ci-in-water", label: "CI in water" },
  { id: "aquatic-bodywork", label: "Aquatic bodywork" },
] as const;

export type WaterStrandId = (typeof WATER_STRANDS)[number]["id"];

type WaterCard = {
  href: string;
  name: string;
  description: string;
  link?: { href: string; label: string; ariaLabel?: string };
};

export const WATER_GROUPS: { title: string; intro: string; cards: WaterCard[] }[] = [
  {
    title: "Dancing in water",
    intro:
      "Here the dance itself is the practice, alone, with a partner or in a group. The water carries much of your weight, so lifting someone is easy, everything slows down, and you can move in all directions.",
    cards: [
      {
        href: "https://researchcatalogue.net/view/1489535/1496418",
        name: "Contact Improvisation in water",
        description:
          "The touch, shared weight and improvisation of Contact Improvisation, in a warm pool, a lake or the sea. Often it happens in shallow water, and many events combine it with dancing on land. The link leads to a talk with three dancers who work this way.",
        link: { href: "#ci-in-water", label: "See events", ariaLabel: "See Contact Improvisation in water events" },
      },
      {
        href: "https://projectlimb.net/",
        name: "Underwater dance",
        description:
          "Dancing below the surface on a single breath, with skills from freediving. Some courses stay in shallow water, others go deeper and ask for diving experience. Learn it with a trained teacher, and never practice it alone. The link leads to projectLIMB, a dance group that has combined dance and freediving since 2014.",
        link: { href: "#water-dance", label: "See water dance events" },
      },
    ],
  },
  {
    title: "Aquatic bodywork",
    intro:
      "One person floats, and the other holds, moves and stretches them, usually in warm water about chest deep. It is closer to massage than to a dance between equals, but the listening through touch will feel familiar to many CI dancers. Most of the events are trainings, often in several steps that build on each other.",
    cards: [
      {
        href: "https://www.watsu.com/",
        name: "Watsu",
        description:
          "The name comes from “water” and “shiatsu.” Harold Dull began it around 1980 at Harbin Hot Springs in California, when he took the stretches of Zen Shiatsu into warm water. The person receiving floats at the surface.",
        link: { href: "/communities/worldwide-aquatic-bodywork-association-waba", label: "See the worldwide association" },
      },
      {
        href: "https://wata.world/",
        name: "WATA (WaterDance)",
        description:
          "Short for the German “WasserTanzen,” water dancing. Arjana Brunschwiler and Peter Schröter created it in Switzerland in 1987. The person receiving wears a nose clip and is gently guided underwater, coming up regularly to breathe.",
        link: { href: "/teachers/arjana-brunschwiler", label: "See Arjana Brunschwiler's events" },
      },
      {
        href: "https://www.healing-dance.org/what-is-healing-dance",
        name: "Healing Dance",
        description:
          "Alexander George, who came from ballet, developed it in 1993 after learning Watsu. It moves the person receiving in flowing, rhythmic patterns. Most of the trainings stay at the surface, and three go underwater.",
        link: { href: "/communities/healing-dance-institute", label: "See the Healing Dance Institute" },
      },
      {
        href: "https://aguahara.org/que-es/",
        name: "Aguahara",
        description:
          "Named after the Spanish word for water and the Japanese word for the center of the body. It ranges from sessions, where one person is carried through the water, to free exploration and dancing together. The site is in Spanish.",
        link: { href: "/communities/comunidad-aguahara", label: "See the Aguahara community" },
      },
      {
        href: "https://ojanzu.com/janzu/",
        name: "Janzu",
        description:
          "Created by Juan Villatoro Garza from Mexico. One person is held and moved through the water, and the giver tries to do as little as possible and to force nothing. The site is in French.",
        link: { href: "/communities/colectivo-agua", label: "See Colectivo Agua, a school in Mexico" },
      },
    ],
  },
];
