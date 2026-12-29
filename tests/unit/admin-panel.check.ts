/**
 * I-155: checks for the admin panel's own logic: link rows, search, paging, event columns and the
 * expected order of the publish queue.
 *
 * Run:  npx tsx tests/unit/admin-panel.check.ts        (exits non-zero on failure)
 */
import { eventDetailColumns } from "@/lib/admin-events";
import { diffLinkRows, matchesSearch, parseLinkRows, rankByName } from "@/lib/admin-links";
import { pageHref, paginate } from "@/lib/admin-paging";
import { sanitizeAdminPractices } from "@/lib/admin-profiles";
import { expectedOrder, paceLabel } from "@/lib/publish-queue";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

const A = "aaaaaaaa-0000-4000-8000-000000000001";
const B = "aaaaaaaa-0000-4000-8000-000000000002";

check("links not sent: null, so nothing changes", parseLinkRows(undefined), null);
check("empty list: remove all", parseLinkRows([]), []);
check("empty role is null, duplicates and bad ids dropped", parseLinkRows([{ id: A, role: " " }, { id: A, role: "x" }, { id: "nope" }, null]), [
  { id: A, role: null },
]);
check("diff: only what changed", diffLinkRows([{ id: A, role: null }, { id: B, role: "owner" }], [{ id: A, role: "founder" }]), {
  remove: [B],
  upsert: [{ id: A, role: "founder" }],
});
check("diff: same rows, no write", diffLinkRows([{ id: A, role: "owner" }], [{ id: A, role: "owner" }]), { remove: [], upsert: [] });

check("search ignores accents", matchesSearch("Mélanie Jolly Chauvigny", "melanie"), true);
check("search needs every word", matchesSearch("Anna Berlin", "anna paris"), false);
check("empty search matches", matchesSearch("Anna", ""), true);
check("names that start with the query first", rankByName([{ name: "Joanna" }, { name: "Anna" }], "anna").map((r) => r.name), ["Anna", "Joanna"]);

const many = Array.from({ length: 120 }, (_, i) => i);
check("last page is short", paginate(many, "3").rows.length, 20);
check("page out of range is clamped", paginate(many, "99").page, 3);
check("garbage page is page 1", paginate(many, "x").page, 1);
check("page link keeps filters", pageHref("/admin/events", { q: "a b", status: ["draft", "pending"], page: "4" }, 2), "/admin/events?q=a+b&status=draft&status=pending&page=2");

check("event columns: nothing sent, nothing written", eventDetailColumns({ type: "jam" }, null), {});
check(
  "event columns: cleaned",
  eventDetailColumns(
    { type: "jam", discipline: [], level: "mixed", languages: ["en"], languagesOther: "FI, en", features: ["jams", "sauna"], accommodationType: ["yurt"], imageCredit: " ", adminNotes: "x" },
    null,
  ),
  { discipline: ["contact_improvisation"], level: "all_levels", language: ["en", "fi"], features: ["sauna"], accommodation_type: null, image_credit: null, admin_notes: "x" },
);
check("a stored practice outside the list survives, a new one does not", sanitizeAdminPractices(["odd_tag", "made_up", "yoga"], ["odd_tag"]), ["odd_tag", "yoga"]);

const e = (id: string, startDate: string, city: string, isCi = true, position: number | null = null) => ({ id, startDate, city, isCi, position, queuedAt: "2026-12-01" });
const order = (rows: ReturnType<typeof e>[], last: { city: string; isCi: boolean } | null = null) => expectedOrder(rows, last, "2026-12-29").map((r) => r.id);
check("soonest first", order([e("b", "2027-05-01", "Rome"), e("a", "2027-04-01", "Berlin")]), ["a", "b"]);
check("a position wins", order([e("a", "2027-04-01", "Berlin"), e("b", "2027-05-01", "Rome", true, 1)]), ["b", "a"]);
check("not the same city twice in a row", order([e("a", "2027-04-01", "Berlin"), e("b", "2027-04-02", "Berlin"), e("c", "2027-05-01", "Rome")]), ["a", "c", "b"]);
check("within 28 days beats the city rule", order([e("a", "2027-01-10", "Berlin"), e("b", "2027-04-02", "Rome")], { city: "Berlin", isCi: true }), ["a", "b"]);
check("not two without CI in a row", order([e("a", "2027-04-01", "Berlin", false), e("b", "2027-05-01", "Rome")], { city: "Oslo", isCi: false }), ["b", "a"]);
check("pace: 47 waiting", paceLabel(47, 60), "about 9 a day");
check("pace: few and soon", paceLabel(3, 10), "about 4 a day");
check("pace: few and far", paceLabel(3, 200), "about one every two days");

console.log(failed === 0 ? "\nALL PASS" : `\n${failed} FAILURE(S)`);
process.exit(failed === 0 ? 0 : 1);
