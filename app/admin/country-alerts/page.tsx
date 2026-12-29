import { requireAdminUser } from "@/lib/admin-auth";
import { countCountryAlerts, countryAlertsEnabled } from "@/lib/country-alerts";

// I-195 C2: how many people want to hear about each country. Counts only, no addresses.
export default async function AdminCountryAlertsPage() {
  await requireAdminUser();
  const counts = await countCountryAlerts();
  const total = counts.reduce((sum, c) => sum + c.confirmed, 0);

  // Asked for in the "Your country is missing?" box on /countries: which page to write next.
  const groups = [
    { title: "Open for signup on their own page", rows: counts.filter((c) => c.open) },
    { title: "Asked for on the Countries page", rows: counts.filter((c) => !c.open) },
  ];

  return (
    <section>
      <h1 className="font-serif text-3xl text-slate-950">Country alerts</h1>
      <p className="mt-2 max-w-2xl text-sm text-slate-600">
        People who want an email when a new event is listed in a country. {total} confirmed in total. The signup box is{" "}
        {countryAlertsEnabled() ? "on" : "off"}. Unconfirmed signups are deleted after seven days.
      </p>
      {groups.map(({ title, rows }) => (
        <div key={title} className="mt-8">
          <h2 className="font-serif text-xl text-slate-950">
            {title} ({rows.length})
          </h2>
          {rows.length ? (
            <table className="mt-3 w-full max-w-2xl text-left text-sm">
              <thead className="text-xs uppercase tracking-[0.18em] text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Country</th>
                  <th className="py-2 pr-4">Confirmed</th>
                  <th className="py-2 pr-4">Unconfirmed</th>
                  <th className="py-2">Last email</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.iso} className="border-t border-(--color-sand-strong)">
                    <td className="py-2 pr-4 font-medium">{c.label}</td>
                    <td className="py-2 pr-4">{c.confirmed}</td>
                    <td className="py-2 pr-4">{c.unconfirmed}</td>
                    <td className="py-2">{c.lastSentAt ? c.lastSentAt.slice(0, 10) : "none yet"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mt-3 text-sm text-slate-600">None yet.</p>
          )}
        </div>
      ))}
    </section>
  );
}
