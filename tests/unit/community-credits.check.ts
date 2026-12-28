/**
 * I-153: checks for the community credits the admin event form saves.
 *
 * Run:  npx tsx tests/unit/community-credits.check.ts        (exits non-zero on failure)
 */
import { communityCreditRows } from "@/lib/admin-events";

let failed = 0;
function check(label: string, actual: unknown, expected: unknown) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}`);
  if (!ok) console.log(`        got=${JSON.stringify(actual)} want=${JSON.stringify(expected)}`);
}

const a = { communityId: "a", name: "A", role: "lead" };
const b = { communityId: "b", name: "B", role: "hosting_venue" };

check("field not sent: leave credits alone", communityCreditRows("e", undefined), null);
check("empty list: remove all", communityCreditRows("e", []), []);
check("rows carry community_id, not organizer_id", communityCreditRows("e", [a, b]), [
  { event_id: "e", community_id: "a", role: "lead" },
  { event_id: "e", community_id: "b", role: "hosting_venue" },
]);
check("the same community twice is saved once", communityCreditRows("e", [a, { ...a, role: "co-organizer" }]), [
  { event_id: "e", community_id: "a", role: "lead" },
]);

console.log(failed === 0 ? "\nALL PASS" : `\n${failed} FAILURE(S)`);
process.exit(failed === 0 ? 0 : 1);
