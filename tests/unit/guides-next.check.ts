// I-148: every text ends with a "Read next" box. Run: npx tsx tests/unit/guides-next.check.ts
import assert from "node:assert";
import { readdirSync } from "node:fs";

import { GUIDE_SECTIONS, nextGuideSlug } from "../../lib/guides";

const files = readdirSync("content/guides").filter((f) => f.endsWith(".md")).map((f) => f.replace(/\.md$/, ""));
const listed = GUIDE_SECTIONS.flatMap((s) => s.slugs);

for (const slug of files) {
  const next = nextGuideSlug(slug);
  assert.notStrictEqual(next, slug, `${slug} points at itself`);
  assert.ok(files.includes(next), `${slug} points at ${next}, which does not exist`);
}
for (const slug of listed) assert.ok(files.includes(slug), `${slug} is in a group but has no file`);
assert.ok(files.includes(nextGuideSlug("a-text-in-no-group")));

console.log("guides-next: ok");
