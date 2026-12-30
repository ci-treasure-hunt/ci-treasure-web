// I-141 Stage B0: the rules an assistant follows before submit_event, served by
// get_submission_guide. Condensed from the editors' own event checklist so an event sent from an
// assistant reads like one an editor added. submit_event requires GUIDE_VERSION, which only this
// guide returns, so an assistant cannot submit without having fetched it.
//
// Change the version whenever a rule changes, so assistants holding an older copy fetch it again.
// Rules the server can check are also enforced in lib/mcp/submit.ts; this text explains them.

export const GUIDE_VERSION = "2026-12-30b";

export const SUBMISSION_GUIDE = `CI Treasure Hunt: how to submit an event (guide version ${GUIDE_VERSION})

Every submission is checked by an editor before it is published. Your job is to make that check fast: send exactly what the event's own sources say, in our format, and flag anything uncertain.

WORKFLOW
1. Read the event's own page (and its registration page if separate). Prefer the organizer's page over listings sites.
2. check_listed with title, start date and link. If it is listed, stop and tell the user.
3. search_venues for the place; search_teachers for every teacher, organizer and musician named. Use the slugs you find.
4. submit_event with guide_version "${GUIDE_VERSION}". Fix any error it returns and call again with the same idempotency_key.
5. Tell the user it is in review, not published.

STRUCTURE: one event or several?
- Different dates or places on different pages: separate events.
- One booking fee, named session blocks: one event.
- A regular weekly or monthly jam or class with drop-in: send only the next date, say "recurring" in notes.
- A course of several dates booked only as a whole (no drop-in): one event of type class from first to last date; list the session dates in notes.
- Unclear booking structure: send your best guess and explain in notes.

TYPE
festival (multi-day open gathering), workshop (teacher-led, a day or a weekend), intensive (several full days of training), retreat (residential, often rural), long_jam (extended open practice, several days), training (multi-module professional training), camp (residential multi-day), residency (several weeks), jam or class (one regular session).

TITLE
- Keep the event's own name. Translate a generic descriptive part to English; keep brand names and named formats in the original language (e.g. "Jahresgruppe" stays).
- Short. With a brand, prefer "<Brand> with <Teacher>" over "<Brand>: Contact Improvisation Workshop". Do not add "Contact Improvisation Workshop" or similar padding: type and practice are shown anyway.
- Add the city only if the title says nothing about the place, trailing with a space ("... Bonn"), never directly after a person's name.
- No dashes as separators (no em or en dashes), no all caps, no emoji, no dates except a year that is part of the name.

DESCRIPTION
- English, American spelling, written in your own words from the sources, 60 to 200 words: what happens, format, schedule, who teaches, setting.
- No em dashes: use a comma, colon or semicolon.
- No health or healing claims (heals, therapeutic, trauma release, treats anything). Describe the practice instead.
- No phone numbers, email addresses or prices in the description.

PRACTICES
contact_improvisation unless the program is clearly something else. Add another practice only when it is a named, substantial part of the program, not an influence. Up to 3. dance_improvisation is redundant next to contact_improvisation.

FEATURES
Only what the source clearly states, from the fixed list. Never "jams" on a jam or long_jam. "residential" only if participants sleep on site. A method (underscore, instant_composition, tuning_scores, body_weather and so on) only if it is taught or danced in the program, not if it is named as an influence.

PRICES
- Only published prices. None published: send none and say so in notes. Never ask the user for a price.
- Amounts in normal units (350 for 350 EUR); the server converts. One item per tier, its label in description (e.g. "Early bird"). A price that only applies for a time gets valid_from and/or valid_through (whole days, last day included: "before 15 Jan" is valid_through 14 Jan), and the date is not repeated in description. Only dates the source states. What is included goes in price_notes.

LINKS
- source_url: the event's own page.
- links: registration (forms, ticket pages, a /register page), info_pack (PDF, Canva), schedule, facebook_event (facebook.com/events/... only), video, telegram or whatsapp only for a group made for this event, instagram or youtube only for the event's own account.
- No registration link published yet: say so in no_registration_reason.
- Never phone numbers as links.

IMAGE
- image_url: the event's own flyer or photo from its page (a direct image link). Not a portrait of a person found elsewhere, not a stock photo.
- None on the page: give no_image_reason. The server then tries the page's own preview image.

PEOPLE AND PLACES
- Listed teachers: teacher_slugs; listed organizers: organizer_slugs. Not listed: unlisted_people with name, role, their own website if the page links it, and their bio text copied from the event page if it has one (never write a bio yourself). People only, never a group or studio name: credit the lead person instead.
- Listed venue: venue_slug. Not listed: venue_name and venue_address, plus venue_website if known. A private home stays unnamed: city and country only.
- Location is where the event happens. A person's city is where they live, never their nationality.
- Never name an organizer the event itself does not name publicly.

NOTES
Anything uncertain: conflicting dates, your choice between two types, a missing price, why it is not a duplicate. The editor reads these first.
`;
