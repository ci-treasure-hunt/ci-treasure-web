/**
 * Checks for supabase/functions/_shared/send-photo.ts: the upload fallback when Telegram can't load
 * an event image, and that nothing is ever sent twice.
 *
 * Run:  npx tsx tests/unit/send-photo.check.ts        (exits non-zero on failure)
 */
import assert from "node:assert/strict";
import { reportLostPost, sendPhoto } from "../../supabase/functions/_shared/send-photo";

const IMG = "https://cdn.example.org/a.jpg";
const OK = { ok: true, result: { message_id: 7, chat: { id: -1 } } };
const REFUSED = { ok: false, description: "Bad Request: failed to get HTTP URL content" };
const json = (body: unknown) => new Response(JSON.stringify(body));
const jpg = (type = "image/jpeg") => new Response(new Blob([new Uint8Array(10)], { type }), { headers: { "Content-Type": type } });

function fake(...replies: Array<Response | Error>) {
  const calls: Array<{ url: string; body: unknown }> = [];
  const fn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body });
    const reply = replies.shift();
    if (!reply) throw new Error("unexpected call");
    if (reply instanceof Error) throw reply;
    return reply;
  }) as unknown as typeof fetch;
  return { fn, calls };
}
const fields = { chat_id: "@c", message_thread_id: 5, caption: "<b>Hi</b>", parse_mode: "HTML" };

async function main() {
  let f = fake(json(OK));
  assert.equal((await sendPhoto("T", IMG, fields, f.fn)).ok, true);
  assert.equal(f.calls.length, 1, "normal case: one call");

  f = fake(json(REFUSED), jpg(), json(OK));
  assert.equal((await sendPhoto("T", IMG, fields, f.fn)).result?.message_id, 7);
  const form = f.calls[2].body as FormData;
  assert.equal(form.get("caption"), "<b>Hi</b>");
  assert.equal(form.get("message_thread_id"), "5");
  assert.equal((form.get("photo") as File).name, "photo.jpg");

  f = fake(json({ ok: false, description: "Too Many Requests: retry after 5" }));
  assert.equal((await sendPhoto("T", IMG, fields, f.fn)).ok, false);
  assert.equal(f.calls.length, 1, "other errors: no second try");

  f = fake(new Error("timeout"));
  await assert.rejects(sendPhoto("T", IMG, fields, f.fn));
  assert.equal(f.calls.length, 1, "network error: no second try, the post may be out");

  f = fake(json(REFUSED), new Response("no", { status: 404 }));
  assert.match((await sendPhoto("T", IMG, fields, f.fn)).description ?? "", /HTTP 404/);

  f = fake(json(REFUSED), jpg("text/html"));
  assert.match((await sendPhoto("T", IMG, fields, f.fn)).description ?? "", /not uploadable/);

  f = fake(new Error("down"));
  await reportLostPost("T", "1", 84, "channel", { short_id: "abcd", title: "X" }, "why", f.fn);
  f = fake();
  await reportLostPost("T", undefined, 84, "channel", { short_id: "abcd", title: "X" }, "why", f.fn);
  assert.equal(f.calls.length, 0);
  console.log("ALL PASS");
}
main().catch((e) => { console.error(e); process.exit(1); });
