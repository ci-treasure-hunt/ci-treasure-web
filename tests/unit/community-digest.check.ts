/**
 * Checks for supabase/functions/_shared/community-digest.ts: the daily "new on the list" message.
 *
 * Run:  npx tsx tests/unit/community-digest.check.ts        (exits non-zero on failure)
 */
import assert from "node:assert/strict";
import { digestMessages, type DigestEntry } from "../../supabase/functions/_shared/community-digest";

const c = (name: string, country: string | null, chats: string[] = [], emoji = ""): DigestEntry => ({ name, country, chats, emoji });

assert.deepEqual(digestMessages([], "communities"), []);
assert.deepEqual(digestMessages([c("Oriu (Poitiers)", "FR")], "communities"), ["✨☝️🇫🇷 Oriu (Poitiers) new on the list☝️✨"]);
assert.deepEqual(digestMessages([c("Ara", "ES", [], "👥")], "communities"), ["✨☝️🇪🇸👥 Ara new on the list☝️✨"]);

const few = [c("Zed", "JP"), c("Alpha <1>", "JP", ["WhatsApp", "LINE"]), c("Lausanne", "CH"), c("Everywhere", null)];
assert.deepEqual(digestMessages(few, "communities"), [
  "✨☝️ 4 new communities on the list ☝️✨\n\n🇨🇭 Lausanne\n🇯🇵 Alpha &lt;1&gt;, Zed\n🌐 Everywhere",
]);
// Only communities with a chat group count in the chat topic; one of them gives the single line.
assert.deepEqual(digestMessages(few, "chats"), ["✨☝️🇯🇵 Alpha &lt;1&gt; (WhatsApp, LINE) new on the list☝️✨"]);
assert.deepEqual(digestMessages([c("Lausanne", "CH")], "chats"), []);

// Long lists split below Telegram's limit and lose nobody, within one country and across many.
for (const country of [() => "DE", (i: number) => ["DE", "FR", "IT", "JP", "US"][i % 5]]) {
  const many = Array.from({ length: 300 }, (_, i) => c(`Community number ${String(i).padStart(3, "0")} somewhere`, country(i)));
  const parts = digestMessages(many, "communities");
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(p.length <= 4096, `part of ${p.length}`);
  for (const m of many) assert.equal(parts.join("\n").split(m.name).length, 2, m.name);
}
console.log("ALL PASS");
