import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy - CI Treasure Hunt",
  description:
    "How CI Treasure Hunt collects, uses, and protects your data, including account information, cookies, and third-party services used on the site.",
};

export default function PrivacyPage() {
  return (
    <main className="mx-auto min-h-screen max-w-3xl px-5 py-14 sm:px-8">
      <h1 className="font-serif text-4xl text-slate-950">Privacy Policy</h1>
      <div className="mt-8 space-y-6 text-base leading-8 text-slate-700">
        <p className="text-sm text-slate-500">Last updated: January 2027</p>
        <section>
          <h2 className="font-semibold text-slate-950">1. Controller</h2>
          <p>
            Jan Auras
            <br />
            Lenbachstr. 17
            <br />
            10115 Berlin
            <br />
            Germany
            <br />
            Email:{" "}
            <a href="mailto:hello@citreasurehunt.com" className="underline">
              hello@citreasurehunt.com
            </a>
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">2. What this site does</h2>
          <p>
            CI Treasure Hunt is a non-commercial public directory of contact improvisation events and communities
            worldwide. We do not sell tickets, process payments, or organize events. We link to external organizer
            pages.
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">3. Hosting and server logs</h2>
          <p>
            This website is hosted by Vercel Inc. When you visit, technical data including IP address, browser type,
            requested pages, and access time may be logged by Vercel for security and stability purposes. We do not
            use these logs for profiling or tracking. See{" "}
            <a
              href="https://vercel.com/legal/privacy-notice"
              className="underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              Vercel&apos;s privacy policy
            </a>{" "}
            for details. Legal basis: Art. 6(1)(f) GDPR - legitimate interest in operating a stable website.
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">4. Analytics</h2>
          <p>
            This website uses Vercel Web Analytics (aggregate traffic: page views, referrers, top pages) and Vercel
            Speed Insights (Core Web Vitals: loading speed, layout stability, interactivity). Both tools are designed
            to be privacy-friendly: they do not use cookies or persistent identifiers and do not track visitors across
            sites. A short-lived hash derived from the visitor&apos;s IP address and user agent is used for unique
            visitor counting and is not stored. All data is aggregate only. It is processed by Vercel Inc. (US) under
            Standard Contractual Clauses. Legal basis:{" "}
            Art.&nbsp;6(1)(f) GDPR: legitimate interest in understanding how the site is used and performs so we can improve it.
          </p>
          <p>
            This website also uses Umami, a privacy-focused analytics tool (aggregate traffic: page views,
            referrers, visit duration). Like the tools above, Umami does not use cookies or persistent identifiers
            and does not track visitors across sites. Unlike Vercel&apos;s own tools, we run our own Umami instance
            rather than sending data to an analytics company: it is hosted on Vercel and its data is stored in a
            Supabase project of ours in the EU (Frankfurt, eu-central-1). No personally identifiable information is
            collected either way. Legal basis: Art.&nbsp;6(1)(f) GDPR, legitimate interest in understanding how the
            site is used and performs so we can improve it.
          </p>
          <p className="mt-3">
            We also count how often the links on an event page, such as the registration link, are used, and how
            often someone follows one of our own links to an event&apos;s registration from a post or an email. For
            each click we store only the event, the kind of link, where the link was (for example website, Telegram or
            newsletter) and the time. We do not store your IP address, your browser details or your account with it,
            and we set no cookie for it, so a click cannot be traced back to you. Links from our posts and emails may
            also tell the organizer&apos;s website that the visit came from CI Treasure Hunt. Legal basis:
            Art.&nbsp;6(1)(f) GDPR, legitimate interest in knowing whether listings are useful to dancers and
            organizers.
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">5. Event data</h2>
          <p>
            Event listings are stored in a database provided by Supabase Inc. (US), hosted in the EU (Frankfurt,
            eu-central-1), and are publicly displayed on the site. They consist of event details compiled from organizers&apos; own public announcements. Where an
            event credits named teachers, organizers or musicians, the personal data in those credits is covered by
            section 6 below. Contact email addresses and phone numbers on a listing are stored separately and shown
            only behind the check described in section 14. Data transfers to Supabase are governed by Standard Contractual Clauses (SCCs) under
            Art.&nbsp;46(2)(c) GDPR. See{" "}
            <a href="https://supabase.com/privacy" className="underline" target="_blank" rel="noopener noreferrer">
              Supabase&apos;s privacy policy
            </a>{" "}
            for details.
          </p>
          <p className="mt-2">
            <strong className="font-semibold text-slate-950">How we find events.</strong>{" "}
            Besides events people send us, we collect announcements from publicly accessible sources: websites and
            calendars of teachers, organizers and venues, and public posts and flyers. We follow the robots.txt rules
            of the websites we scan. To turn an announcement into a draft listing, we have its text and images read by
            Claude, an AI service of Anthropic Ireland, Limited, our processor. This can include names of teachers and
            organizers and contact details given for registration. Anthropic does not use this content to train its
            models and deletes it within 30 days, or later where the law requires it or a possible misuse is flagged
            (up to 2 years). Transfers to the US are governed by Standard Contractual Clauses (SCCs) under
            Art.&nbsp;46(2)(c) GDPR. See{" "}
            <a href="https://www.anthropic.com/legal/privacy" className="underline" target="_blank" rel="noopener noreferrer">
              Anthropic&apos;s privacy policy
            </a>{" "}
            for details. A person checks every event before it is published. We delete our copy of the original 30 days
            after it came in or, if it led to a draft, 30 days after we decided on it. If you ask, we tell you which
            source we used. Legal basis: Art.&nbsp;6(1)(f) GDPR: our legitimate interest in an accurate and complete
            directory. You can object at any time, as described in sections 6 and 10.
          </p>
          <p className="mt-2">
            Anyone can add an event through the &quot;Add an event&quot; form, with or without an account. The event
            details you enter, including the link you give, are shown on the event page once we have reviewed them. We
            also store what you tell us about yourself (whether you organize the event, teach at it, or are passing it
            on) and, if you paste it in, the text of the post where you saw the event. We use both only to check and
            complete the listing, and never show them on the site. If you are
            signed in, or sign in afterwards to manage the event, we record which account submitted it. If you are not
            signed in, the form is protected by the Turnstile check described in section 14, we do not store your IP
            address, and you can leave your own email address, which is optional. If you pass an event on, we use your
            email address (or, if you are signed in, your account&apos;s address) only to ask you about the event and to
            let you know once, when it is live, unless you also tick the newsletter box (section 8). We keep these details for as long as the event is on the site, and
            delete your email address on request. Legal basis: Art.&nbsp;6(1)(f) GDPR: legitimate interest in running
            a directory that people can add events to, and in being able to ask about a submission and tell the
            person who sent it in that it is live.
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">6.Teacher, organizer and musician profiles</h2>
          <p>
            Most profiles on this site are created by us, not by the person they describe. This section explains that
            processing, as required by Art.&nbsp;14 GDPR, which applies where personal data has not been obtained
            from the data subject.
          </p>
          <p className="mt-2">
            <strong className="font-semibold text-slate-950">What we store.</strong>{" "}
            Your name; the events you are
            credited on and your role in them (teacher, organizer, musician); the city and country where you are
            currently based, or a note that you travel without a fixed base; the practices you teach; a short
            biography, which in most cases is a summary we have written rather than text you wrote yourself, and
            which you can replace with your own words once you claim your profile; and
            links you publish yourself, such as your website, newsletter, or public social media profiles. We store
            an email address, or a phone number for calls or for WhatsApp, Telegram or Signal, only where you have
            published one yourself for professional contact, such as for registering for your event. We never source a
            photograph of a person: a profile has a photo only if you uploaded one yourself after claiming it.
          </p>
          <p className="mt-2">
            <strong className="font-semibold text-slate-950">Where it comes from.</strong>{" "}
            Publicly accessible
            sources only. In most cases this is the event organizer&apos;s own public page or announcement crediting
            who is teaching, together with your own public website or social media profile linked from it. We do not
            buy personal data, and we do not take it from private or closed groups.
          </p>
          <p className="mt-2">
            <strong className="font-semibold text-slate-950">Why we do this, and on what basis.</strong>{" "}
            A directory
            of Contact Improvisation events is not usable without the people who teach and organize them. Dancers
            look for events by teacher, and crediting teachers is standard practice in this field and is information
            organizers already publish themselves. Legal basis: Art.&nbsp;6(1)(f) GDPR: our legitimate interest in
            operating an accurate public directory of Contact Improvisation events and the people who run them,
            alongside the interest of teachers and organizers in being findable professionally. In weighing this
            against your own interests, we take into account that we process only professional information of a kind
            already published about you, and no photographs sourced by us. We do not seek out special categories of
            data within the meaning of Art.&nbsp;9 GDPR, and we do not infer anything about a person that their own
            public material does not state. Where such material, published by the person themselves, is reflected in
            a summary on this site, we process it on the basis of Art.&nbsp;9(2)(e) GDPR, which covers personal data
            manifestly made public by the data subject.
          </p>
          <p className="mt-2">
            <strong className="font-semibold text-slate-950">How long we keep it.</strong>{" "}
            For as long as the profile
            forms part of the event record, and in any case until you object or ask us to delete it. Past events stay
            online as an archive, so a profile may remain linked to an event that has already taken place.
          </p>
          <p className="mt-2">
            <strong className="font-semibold text-slate-950">Who else receives it.</strong>{" "}
            If you are credited on
            an event, your name is shown on that event&apos;s page as part of its record of who taught, organized or
            played music for it. Not everyone credited also has a profile page: some records exist only as that link
            between a person and an event. Profiles and event pages are public and can therefore be indexed by
            search engines. When an event is published we also announce it in our public Telegram channel and
            group, and that announcement names the teachers, organizers and musicians credited on the event, so
            those names are transmitted to Telegram (Telegram FZ-LLC, Dubai) and shown to its subscribers. Technically the data is stored
            by our hosting and database providers, Vercel Inc. and Supabase Inc. (US); transfers to Supabase are
            governed by Standard Contractual Clauses (SCCs) under Art.&nbsp;46(2)(c) GDPR. Announcements that
            name you can also be read by an AI service that works for us (section 5). We do not sell personal
            data and we do not share it with advertisers.
          </p>
          <p className="mt-2">
            <strong className="font-semibold text-slate-950">No automated decision-making.</strong>{" "}
            This data is not
            used for automated decision-making or profiling within the meaning of Art.&nbsp;22 GDPR.
          </p>
          <p className="mt-2">
            <strong className="font-semibold text-slate-950">Correcting or removing your profile.</strong>{" "}
            Email{" "}
            <a href="mailto:hello@citreasurehunt.com" className="underline">
              hello@citreasurehunt.com
            </a>{" "}
            and we will correct, hide, or delete it. You can also claim the profile and edit or deactivate it
            yourself from your dashboard at any time. Your further rights are set out in section 10.
          </p>
          {/* Art. 21(4) requires the right to object to be "explicitly brought to the attention of the data
              subject" and "presented clearly and separately" from other information, hence its own bordered
              block rather than another paragraph in the flow above. Don't merge it back in. */}
          <div className="mt-5 rounded-xl border-2 border-(--color-pine) bg-(--color-mist) p-5">
            <p className="font-semibold text-slate-950">Your right to object</p>
            <p className="mt-2">
              You have the right to object at any time to our processing of your personal data based on legitimate
              interest, under Art.&nbsp;21 GDPR. You do not need to give a reason. If you object, we will remove
              your profile and your name from the event credits it appears in. You can object by using the report
              button on your profile page and selecting
              &ldquo;This is my profile, please remove it&rdquo;, or by emailing{" "}
              <a href="mailto:hello@citreasurehunt.com" className="underline">
                hello@citreasurehunt.com
              </a>
              .
            </p>
          </div>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">7. Profile photos</h2>
          <p>
            If you upload a profile photo, it is stored in our Supabase Storage (Supabase Inc., US) and is not
            publicly visible until we&apos;ve reviewed and approved it. Approved photos are shown publicly on your
            teacher/organizer profile page, together with a photo credit if you provide one. You can replace or
            remove your photo at any time from your dashboard; a new upload is reviewed again before going live.
            Legal basis: Art.&nbsp;6(1)(a) GDPR: your consent, given by choosing to upload a photo. Data transfers
            to Supabase are governed by Standard Contractual Clauses (SCCs) under Art.&nbsp;46(2)(c) GDPR. See{" "}
            <a href="https://supabase.com/privacy" className="underline" target="_blank" rel="noopener noreferrer">
              Supabase&apos;s privacy policy
            </a>
            .
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">8. Newsletter</h2>
          <p>
            The newsletter is sent with EmailOctopus (EmailOctopus Limited, UK). When you subscribe, through the
            form on our newsletter page, the checkbox when you create an account, pass an event on or sign up for
            country alerts, or the button in your dashboard,
            our server passes your email address to EmailOctopus, which stores it and sends you an email to
            confirm your subscription. You only receive the newsletter after you confirm. Their{" "}
            <a
              href="https://emailoctopus.com/legal/privacy"
              className="underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              privacy policy
            </a>{" "}
            governs the data they hold. If you have an account with us, we already store your email address for
            it (see section 12), and we also note in your account whether you subscribed through it or declined the
            offer, so we do not ask again. Legal basis: Art. 6(1)(a) GDPR: your consent at the time of signup.
            We keep your address on the list until you unsubscribe or ask us to remove it. You can unsubscribe at
            any time via the link in any newsletter email, and withdrawing your consent that way does not affect
            the lawfulness of anything sent beforehand.
          </p>
          <p className="mt-2">
            The form on the newsletter page is protected by the Cloudflare Turnstile check described in section
            14, and we store a daily-rotating hash of your IP address to limit repeated signups, which cannot be
            used to identify you. Legal basis: Art. 6(1)(f) GDPR: legitimate interest in keeping the mailing list
            free from bots.
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">9. Feedback form</h2>
          <p>
            The feedback form at /feedback is provided by Tally (Tally Solutions BV, Belgium) and is embedded via
            iframe. If you submit a response, the data you enter is received by Tally and forwarded to us. We use
            this data solely to improve the site and do not share it. Tally&apos;s{" "}
            <a
              href="https://tally.so/help/privacy-policy"
              className="underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              privacy policy
            </a>{" "}
            governs Tally&apos;s own processing. Legal basis: Art. 6(1)(f) GDPR: legitimate interest in improving
            the service.
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">10. Your rights</h2>
          <p>
            Under the GDPR you have the right to access, correct, or delete personal data we hold about you, to
            restrict or object to processing, and to data portability where applicable. Where we rely on your
            consent, such as for the newsletter or a profile photo you uploaded, you can withdraw that consent at
            any time, and doing so does not affect the lawfulness of processing carried out beforehand. To exercise
            these rights, contact us at hello@citreasurehunt.com.
          </p>
          <p className="mt-2">
            You also have the right to lodge a complaint with the supervisory authority responsible for Berlin:{" "}
            <a
              href="https://www.datenschutz-berlin.de"
              className="underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              Berliner Beauftragte für Datenschutz und Informationsfreiheit
            </a>
            .
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">11. Reports</h2>
          <p>
            When you submit a report via the report form on an event, venue, community or profile page, we store
            the report itself: which listing it concerns, the reason you selected, and any details you choose to
            type. We also store a daily-rotating hash of your IP address to prevent abuse; that hash cannot be used
            to identify you and is not shared with third parties. Please do not include information in the details
            field that you do not want us to hold. Reports are kept while we act on them and for as long as they
            remain useful as a record of a listing&apos;s history; the IP hash rotates daily and is not retained
            beyond its rate-limiting purpose. Legal basis: Art. 6(1)(f) GDPR: legitimate interest in keeping
            listings accurate and preventing spam and abuse.
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">12. Accounts and login</h2>
          <p>
            If you create an account to manage your events, we use Supabase Auth (Supabase Inc., US) to sign you
            in. We never use passwords. There are two ways in, and you choose which.
          </p>
          <p className="mt-2">
            <strong className="font-semibold text-slate-950">By emailed link or code.</strong>{" "}
            We email you a single-use sign-in link together with a six-digit code, and either one signs you in.
            Section 13 covers how that email is delivered.
          </p>
          <p className="mt-2">
            <strong className="font-semibold text-slate-950">With your Google account.</strong>{" "}
            If you choose this, you are sent to Google to sign in there, and Google then tells us your email
            address, whether Google has verified it, your name, a link to your Google profile picture, and the
            account identifier Google uses for you. We keep that record so you can sign in again. We do not use
            your Google profile picture anywhere on this site: a profile page has a photo only if you uploaded
            one yourself, as described in section 7. We ask Google for nothing beyond the above, and we have no
            access to your Gmail, contacts, calendar, or any other Google service. Google learns that you are
            signing in to this site. Google LLC is based in the US, and transfers are governed by Standard
            Contractual Clauses (SCCs) under Art.&nbsp;46(2)(c) GDPR. See{" "}
            <a
              href="https://policies.google.com/privacy"
              className="underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              Google&apos;s privacy policy
            </a>
            . Signing in with Google is optional; the emailed link or code does the same job without involving
            Google.
          </p>
          <p className="mt-2">
            Either way, we store your email address and an internal user identifier, and set a session cookie so
            you stay signed in. That cookie is strictly necessary for login and is not used for tracking or
            profiling. Legal basis: Art.&nbsp;6(1)(b) GDPR: processing necessary to provide the account and
            organizer tools you request. We keep your account for as long as you have one; ask us to delete it
            and we remove it, along with the email address, the identifier, and any Google identity linked to
            it. Data transfers to Supabase are governed by Standard Contractual Clauses (SCCs) under
            Art.&nbsp;46(2)(c) GDPR. See{" "}
            <a href="https://supabase.com/privacy" className="underline" target="_blank" rel="noopener noreferrer">
              Supabase&apos;s privacy policy
            </a>
            .
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">13. Transactional email (sign-in links &amp; notifications)</h2>
          <p>
            Emails such as your sign-in link and code, and notifications about your event submissions or profile
            claims, are delivered through Resend (Resend, Inc., US). Resend receives your email address and the
            message content in order to send these emails. We have configured Resend&apos;s EU sending region
            (Ireland, <span className="font-mono text-sm">eu-west-1</span>), so message delivery is processed
            within the EU; because Resend is a US-incorporated company, however, its staff may access data from
            the US, so transfers are governed by Standard Contractual Clauses (SCCs) under Art.&nbsp;46(2)(c)
            GDPR. Legal basis: Art.&nbsp;6(1)(b) GDPR for login emails (necessary to provide the account), and
            Art.&nbsp;6(1)(f) GDPR: legitimate interest in operating the organizer tools, for related
            notifications. See{" "}
            <a href="https://resend.com/legal/privacy-policy" className="underline" target="_blank" rel="noopener noreferrer">
              Resend&apos;s privacy policy
            </a>
            .
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">14. Group links and contact details behind a check</h2>
          <p>
            Some community pages hide their private Telegram/WhatsApp/Signal/LINE group link behind a
            &quot;Request access&quot; button. Contact email addresses on community, venue, profile and event pages sit
            behind a &quot;Show email&quot; button, and phone numbers (for calls, WhatsApp, Telegram or Signal) behind a
            &quot;Show phone / WhatsApp&quot; button, to keep them from being scraped. Before revealing any of these, we run a
            Cloudflare Turnstile check: Turnstile collects technical data (such as browser and device signals,
            including your IP address) and sends it to Cloudflare, Inc. (US) to verify you&apos;re not a bot. We
            also store a daily-rotating hash of your IP address ourselves to rate-limit repeated requests; like the
            report-form hash in section 11, this cannot be used to identify you. Legal basis: Art. 6(1)(f) GDPR:
            legitimate interest in preventing these links from being scraped and spammed. See{" "}
            <a
              href="https://www.cloudflare.com/privacypolicy/"
              className="underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              Cloudflare&apos;s privacy policy
            </a>
            .
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">15. Maps</h2>
          <p>
            Pages that show a map, such as the events calendar, the communities map and venue pages, load map tiles
            from CARTO (CARTO Inc., US). Your browser requests those tiles directly, so CARTO receives your IP
            address and the tiles you request, which indicates the area of the map you are looking at. We send no
            other information to CARTO, and we do not receive anything back about you. The underlying map data comes
            from OpenStreetMap. Legal basis: Art. 6(1)(f) GDPR: legitimate interest in showing where events,
            communities and venues actually are. See{" "}
            <a
              href="https://carto.com/privacy/"
              className="underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              CARTO&apos;s privacy policy
            </a>
            .
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">16. Community submissions</h2>
          <p>
            Anyone can suggest a community through the &quot;Add a community&quot; form, without an account. We store
            what you enter about the community: its name, place, type, description and links, and optionally a
            contact email address or phone number for the community. After we have reviewed the submission, these
            details are shown on the community&apos;s page. Links to group chats, the contact email address and phone
            numbers are shown only behind the check described in section 14.
          </p>
          <p className="mt-2">
            You can also leave your own name or contact details. That field is optional, is only for us in case we have
            a question about the submission, and is never shown on the site. The form is protected by the Cloudflare
            Turnstile check described in section 14; we do not store your IP address. We keep the submission, including
            your optional contact details, for as long as the listing exists, or as a record if we decline it, and
            delete your contact details on request. Legal basis: Art.&nbsp;6(1)(f) GDPR: legitimate interest in
            running a directory that people can add to, and in being able to ask about a submission.
          </p>
          <p className="mt-2">
            The &quot;Suggest an edit&quot; form on a community&apos;s page works the same way: we store which community
            it concerns, the kind of change, what you write, and your optional name or contact, and nothing of it is
            shown on the site. We apply the change by hand if it is right. It is also protected by the Turnstile check,
            and we store a daily-rotating hash of your IP address to limit repeated suggestions, as for reports in
            section 11. We keep a suggestion as a record of the listing&apos;s history and delete your contact details
            on request. Legal basis: Art.&nbsp;6(1)(f) GDPR, as above.
          </p>
          <p className="mt-2">
            You can also send a photo for a community, from its page or with the &quot;Add a community&quot; form.
            Photos can show people. We store the photo, the photographer credit you give, and your optional name or
            contact, plus the same daily-rotating IP hash to limit repeated uploads. Every photo is reviewed before it
            is shown; a photo we decline is deleted, and a published photo shows the credit you gave. If you appear in
            a community photo and want it removed, use the report button on that page or email us, and we will take it
            down. Legal basis: Art.&nbsp;6(1)(f) GDPR: legitimate interest in showing what a community looks like,
            with the uploader&apos;s confirmation that the people in it agree.
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">17. Venue submissions</h2>
          <p>
            Anyone can add a venue through the &quot;Add a venue&quot; form, with or without an account, and a place
            entered with its street address in the event form is saved as a venue as well, so that others can select
            it. We store what you enter about the venue: its name, address, links, description, an optional contact
            email address for the venue (shown only behind the check described in section 14), and an optional photo
            with the photographer credit you give. A venue gets its own public page only after we have reviewed it,
            and its links, description and photo are shown only there. Its name and address also appear on the pages
            of events held there.
          </p>
          <p className="mt-2">
            If you are signed in, we record which account added the venue, to ask about a submission and to limit how
            many venues one account can add per day. If you are not signed in, the form is protected by the Turnstile
            check described in section 14, we do not store your IP address, and you can leave your own email address,
            which is optional and only for us in case we have a question. Neither is ever shown on the site. We keep
            them for as long as the venue exists, and delete your email address on request. Legal basis:
            Art.&nbsp;6(1)(f) GDPR: legitimate interest in running a directory of places that people can add to, and in
            being able to ask about a submission.
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">18. Email alerts for a country</h2>
          <p>
            On some country pages, and on the Countries page for a country of your choice, you can leave your email address to hear when a new Contact Improvisation event
            is listed in that country. We store your email address, the country, and the times you signed up,
            confirmed, and were last emailed. We first send you one email with a link to confirm. If you do not
            confirm, we delete the entry after about seven days. Once you have confirmed, we email you when a new
            event in that country goes online, at most once a week, and we use the address for nothing else.
          </p>
          <p className="mt-2">
            The entries are stored in our database at Supabase (Supabase Inc., US) and the emails are delivered
            through Resend, as described in section 13. Data transfers to Supabase are governed by Standard
            Contractual Clauses (SCCs) under Art.&nbsp;46(2)(c) GDPR. Legal basis: Art.&nbsp;6(1)(a) GDPR: your
            consent. You can withdraw it at any time through the link in every email, which deletes the entry;
            this does not affect the lawfulness of anything sent beforehand.
          </p>
          <p className="mt-2">
            The newsletter is separate: you are signed up for it only if you tick its box in the same form, and
            section 8 then applies. The form is protected by the Cloudflare Turnstile check described in section
            14, and we store a daily-rotating hash of your IP address to limit repeated signups, which cannot be
            used to identify you. Legal basis: Art.&nbsp;6(1)(f) GDPR: legitimate interest in preventing abuse of
            the form.
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">19. Settings kept in your browser</h2>
          <p>
            Apart from the login cookie described in section 12, the site keeps a few small entries in your
            browser&apos;s own storage: your choice of dark or light mode, if you use that switch, until you clear
            your browser data; group links you have already unlocked, so that you do not have to repeat the check
            for 30 minutes; and, until you close the tab, the last page and event filters you used, so that the
            back button returns you there. We do not collect these entries, they contain no identifier, and they
            are not used for tracking. You can delete them at any time in your browser settings. Legal basis:
            Section&nbsp;25(2) no.&nbsp;2 TDDDG (German Telecommunications Digital Services Data Protection Act):
            storage that is strictly necessary for a function you asked for.
          </p>
        </section>
        <section>
          <h2 className="font-semibold text-slate-950">20. Saved events, places and people you follow</h2>
          <p>
            If you have an account, you can save events, follow teachers, organizers and communities, and choose the
            countries and cities you are interested in. We store these choices with your account so that the site can
            show you your own list of events. Only you see them: we do not show the people you follow that you follow
            them, and we do not use your choices for advertising or send you emails because of them. We may count how
            often an event is saved or a page is followed, without looking at who did it.
          </p>
          <p className="mt-3">
            The entries are stored in our database at Supabase, as described in section 12. You can remove each of
            them at any time, and all of them are deleted together with your account. Legal basis:
            Art.&nbsp;6(1)(b) GDPR: providing the function you asked for; for the counts, Art.&nbsp;6(1)(f) GDPR:
            legitimate interest in understanding what is useful to dancers.
          </p>
        </section>

        <section>
          <h2 className="font-semibold text-slate-950">21. Changes to this policy</h2>
          <p>
            This policy will be updated when new features affecting data processing are added. The date at the top of
            this page reflects the most recent revision.
          </p>
        </section>
      </div>
    </main>
  );
}
