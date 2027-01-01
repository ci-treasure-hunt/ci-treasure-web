// I-171: which editions a page lists, and which one a past page points to.
// Run: npx tsx tests/unit/editions.check.ts
import assert from "node:assert/strict";

import { isEditionsSeries, splitEditions } from "../../lib/event-display";

const e = (id: string, startDate: string, cancelled = false) => ({ id, startDate, endDate: startDate, cancelled });
const all = [e("a", "2026-05-01"), e("b", "2026-08-01"), e("c", "2027-03-01", true), e("d", "2027-06-01")];

const fromPast = splitEditions(all, all[0], "2027-01-01");
assert.deepEqual(fromPast.upcoming.map((x) => x.id), ["c", "d"]);
assert.equal(fromPast.next?.id, "d", "a cancelled edition is not the next one");
assert.equal(splitEditions(all, all[3], "2027-01-01").next, null);
assert.deepEqual(splitEditions([all[0], all[3]], all[3], "2027-01-01").upcoming, [], "past editions are not listed");
assert.equal(isEditionsSeries("editions"), true);
assert.equal(isEditionsSeries("sequential"), false);
console.log("editions: ok");
