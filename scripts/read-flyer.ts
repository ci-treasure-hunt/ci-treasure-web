/**
 * I-209 A1: reads one local flyer or text file and prints the events. Saves nothing.
 *
 * Run:  npx tsx --env-file=.env.local scripts/read-flyer.ts flyer.jpg [post.txt] [--sent 2027-01-15] [--model <id>]
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { prepareImage, readEvents } from "@/lib/intake/read";

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { sent: { type: "string" }, model: { type: "string" } },
  });
  if (positionals.length === 0) throw new Error("Give at least one image or .txt file");
  const isText = (path: string) => path.toLowerCase().endsWith(".txt");
  const result = await readEvents(
    {
      text: positionals.filter(isText).map((path) => readFileSync(path, "utf8")).join("\n\n"),
      images: await Promise.all(positionals.filter((path) => !isText(path)).map((path) => prepareImage(readFileSync(path)))),
      sentOn: values.sent ?? new Date().toISOString().slice(0, 10),
    },
    values.model,
  );
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
