// I-195: which events count as "mine", and what the preferences form may store.
import { cityKey, cleanPreferences, isMine, mineRules } from "../../lib/my-events";

let failures = 0;
function check(name: string, ok: boolean) {
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
}

const ev = (id: string, country: string | null, city: string | null) => ({ id, country, city }) as Parameters<typeof isMine>[0];
const rules = mineRules({ countries: ["PT"], cities: [cityKey("DE", "Berlin"), cityKey("PL", "Kraków")], startWithMine: true }, ["followed"]);

check("chosen country", isMine(ev("a", "PT", "Lisbon"), rules));
check("chosen city", isMine(ev("a", "DE", "Berlin"), rules));
check("another city of that country does not count", !isMine(ev("a", "DE", "Munich"), rules));
check("same city name in another country does not count", !isMine(ev("a", "US", "Berlin"), rules));
check("accents and case do not matter", isMine(ev("a", "PL", "krakow"), rules));
check("followed event anywhere", isMine(ev("followed", "JP", "Tokyo"), rules));
check("followed online event without a place", isMine(ev("followed", null, null), rules));
check("event without a place", !isMine(ev("a", null, null), rules));
check("nothing chosen, nothing mine", !isMine(ev("a", "PT", "Lisbon"), mineRules({ countries: [], cities: [], startWithMine: true })));

const clean = cleanPreferences({
  countries: ["DE", "DE", "de", "X", "<b>"],
  cities: ["DE:Berlin", " DE:berlin ", "Berlin", "DE:", "DE:a,b", "DE:<b>"],
  startWithMine: false,
});
check("bad and double countries are dropped", clean.countries.join() === "DE");
check("bad and double cities are dropped", clean.cities.join() === "DE:Berlin");
check("start_with_mine is kept", clean.startWithMine === false);

if (failures) {
  console.error(`${failures} failed`);
  process.exit(1);
}
