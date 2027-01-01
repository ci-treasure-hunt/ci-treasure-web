// I-209 B7: may the weekly website scan open this address? Follows robots.txt (RFC 9309): the group
// with our name counts, otherwise "*", and the longest matching rule wins.
import { fetchFollowingSafeRedirects } from "@/lib/rehost-image";

export const BOT_NAME = "CITreasureHunt";
const USER_AGENT = `Mozilla/5.0 (compatible; ${BOT_NAME}/1.0; +https://citreasurehunt.com)`;
// A language model reads the pages. A site that shuts out the model provider's crawlers says it does
// not want that, so we stay away too, although our own name is not on its list.
const ASKED_NAMES = [BOT_NAME, "ClaudeBot", "anthropic-ai"];
const MAX_LENGTH = 500_000;

type Group = { agents: string[]; rules: Array<{ allow: boolean; path: string }>; delay: number };

function parse(text: string): Group[] {
  const groups: Group[] = [];
  let open = false; // several user-agent lines in a row share one group
  for (const raw of text.slice(0, MAX_LENGTH).split(/\r\n|\r|\n/)) {
    const line = raw.split("#")[0];
    const colon = line.indexOf(":");
    if (colon === -1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (!open) groups.push({ agents: [], rules: [], delay: 0 });
      groups[groups.length - 1].agents.push(value.toLowerCase());
      open = true;
      continue;
    }
    const group = groups[groups.length - 1];
    if (!group) continue;
    if (field === "allow" || field === "disallow") {
      open = false;
      if (value) group.rules.push({ allow: field === "allow", path: value });
    } else if (field === "crawl-delay") {
      open = false;
      group.delay = Math.max(group.delay, Number(value) || 0);
    }
  }
  return groups;
}

/** "*" stands for any text, "$" for the end. Without a regular expression: the rules come from strangers. */
function matches(path: string, rule: string): boolean {
  const toEnd = rule.endsWith("$");
  const parts = (toEnd ? rule.slice(0, -1) : rule).split("*");
  if (!path.startsWith(parts[0])) return false;
  let at = parts[0].length;
  for (const part of parts.slice(1, toEnd ? -1 : undefined)) {
    const found = path.indexOf(part, at);
    if (found === -1) return false;
    at = found + part.length;
  }
  if (!toEnd) return true;
  const last = parts[parts.length - 1];
  return parts.length === 1 ? path.length === at : path.length - last.length >= at && path.endsWith(last);
}

export type RobotsAnswer = { allowed: boolean; delay: number };

export function checkRobots(text: string, url: string): RobotsAnswer {
  const groups = parse(text);
  const { pathname, search } = new URL(url);
  let allowed = true;
  let delay = 0;
  for (const name of ASKED_NAMES) {
    const named = groups.filter((g) => g.agents.includes(name.toLowerCase()));
    const mine = named.length > 0 ? named : groups.filter((g) => g.agents.includes("*"));
    let best = { allow: true, length: -1 };
    for (const rule of mine.flatMap((g) => g.rules)) {
      const { length } = rule.path;
      if (length < best.length || (length === best.length && !rule.allow)) continue;
      if (matches(pathname + search, rule.path)) best = { allow: rule.allow, length };
    }
    if (!best.allow) allowed = false;
    if (name === BOT_NAME) delay = Math.max(0, ...mine.map((g) => g.delay));
  }
  return { allowed, delay };
}

/** No robots.txt means yes. A server that does not answer properly means no, as the standard says. */
export async function askRobots(url: string): Promise<RobotsAnswer & { reached: boolean }> {
  const result = await fetchFollowingSafeRedirects(new URL("/robots.txt", url).href, "text/plain,*/*;q=0.5", USER_AGENT);
  if ("error" in result) return { allowed: false, delay: 0, reached: false };
  const { response } = result;
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    const missing = response.status >= 400 && response.status < 500 && response.status !== 429;
    return { allowed: missing, delay: 0, reached: missing };
  }
  return { ...checkRobots(await response.text(), url), reached: true };
}
