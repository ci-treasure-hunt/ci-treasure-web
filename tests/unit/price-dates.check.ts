/**
 * I-211: when a price applies (lib/price-dates.ts), that form saves keep the dates, and that the
 * Telegram headline price follows the same rule as the website.
 *
 * Run:  npx tsx tests/unit/price-dates.check.ts        (exits non-zero on failure)
 */
import { buildPrice, parsePriceItems } from "@/lib/organizer-events";
import { applicablePrices, formatPriceDates, normalizePriceDate, offerPrices, priceDatesError, priceStatus, todayInTimezone } from "@/lib/price-dates";
import { headlinePrice } from "../../supabase/functions/_shared/announce-format";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

check("real day kept", normalizePriceDate("2027-01-11"), "2027-01-11");
check("impossible or free-text day dropped", ["2027-02-30", "Jan 11", "", null].map(normalizePriceDate), [null, null, null, null]);

const early = { validThrough: "2027-01-11" };
const regular = { validFrom: "2027-01-12" };
check("last day still counts", priceStatus(early, "2027-01-11"), "current");
check("day after: ended", priceStatus(early, "2027-01-12"), "ended");
check("before first day: upcoming", priceStatus(regular, "2027-01-11"), "upcoming");
check("no dates: always current", priceStatus({}, "2030-01-01"), "current");
check("early bird running", applicablePrices([early, regular], "2027-01-11"), [early]);
check("early bird over", applicablePrices([early, regular], "2027-01-12"), [regular]);
check("only coming prices", applicablePrices([regular], "2027-01-01"), [regular]);
check("all ended: none", applicablePrices([early], "2027-02-01"), []);

check("mistyped year refused", [normalizePriceDate("0027-01-11"), priceDatesError([{ validThrough: "0027-01-11" }]) !== null], [null, true]);
check("offers: early bird, then the dated regular", offerPrices([early, regular], "2027-01-10"), [early, regular]);
check("offers: early bird, then an undated regular", offerPrices([early, {}], "2027-01-10"), [early, {}]);
check("offers: only the regular afterwards", offerPrices([early, regular], "2027-01-12"), [regular]);
check("offers: nothing left", offerPrices([early], "2027-01-12"), []);

const lateEvening = new Date("2027-01-11T23:30:00Z");
check("today is the event's day", [todayInTimezone("America/Los_Angeles", lateEvening), todayInTimezone("Asia/Bangkok", lateEvening)], ["2027-01-11", "2027-01-12"]);
check("bad timezone falls back to UTC", todayInTimezone("Nowhere/None", lateEvening), "2027-01-11");

check("labels", [
  formatPriceDates(early),
  formatPriceDates(regular),
  formatPriceDates({ validFrom: "2026-12-01", validThrough: "2027-01-11" }),
  formatPriceDates({ validFrom: "2027-01-02", validThrough: "2027-01-11" }),
  formatPriceDates({}),
], ["Until Jan 11, 2027", "From Jan 12, 2027", "Dec 1, 2026 to Jan 11, 2027", "Jan 2 to Jan 11, 2027", null]);

const row = { amount: "320", currency: "EUR", description: "Early bird", validFrom: "", validThrough: "2027-01-11" };
check("save keeps the dates", buildPrice(parsePriceItems([row]), ""), {
  items: [{ amount: 32000, currency: "EUR", description: "Early bird", valid_through: "2027-01-11" }],
});
check("save adds no empty date fields", parsePriceItems([{ ...row, validThrough: "" }]), [{ amount: 32000, currency: "EUR", description: "Early bird" }]);
check("amount without currency still dropped", parsePriceItems([{ ...row, currency: "" }]), []);
check("end before start refused", priceDatesError([{ ...row, validFrom: "2027-02-01" }]) !== null, true);
check("good dates accepted", priceDatesError([row]), null);

const price = {
  items: [
    { amount: 32000, currency: "EUR", description: "Early bird", valid_through: "2027-01-11" },
    { amount: 38000, currency: "EUR", description: "Regular", valid_from: "2027-01-12" },
  ],
};
const at = (day: string) => headlinePrice(price, "Europe/Berlin", new Date(`${day}T12:00:00Z`));
check("Telegram: early bird with its last day", at("2027-01-11")?.startsWith("From €320 (Early bird, until Jan 11"), true);
check("Telegram: regular afterwards", at("2027-01-12"), "From €380 (Regular)");
check("Telegram: only an ended price shows nothing", headlinePrice({ items: [price.items[0]] }, "Europe/Berlin", new Date("2027-03-01T12:00:00Z")), null);
check("Telegram: undated prices unchanged", headlinePrice({ items: [{ amount: 5000, currency: "EUR", description: "Standard" }] }), "From €50 (Standard)");

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nAll price date checks passed");
