/**
 * Checks that fetchFollowingSafeRedirects (lib/rehost-image.ts) only connects to public addresses,
 * also when a hostname changes its DNS answer between our check and the connection.
 *
 * Run:  npx tsx tests/unit/safe-fetch.check.ts        (exits non-zero on failure)
 */
import assert from "node:assert/strict";
import dns from "node:dns";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { fetchFollowingSafeRedirects, lookupPublicOnly } from "@/lib/rehost-image";

type Address = { address: string; family: number };
const PUBLIC: Address = { address: "93.184.216.34", family: 4 };
const LOOPBACK: Address = { address: "127.0.0.1", family: 4 };

// Fake DNS: what our own check sees, and what the connection sees.
let connectionAnswer: Address[] = [];
function fakeDns() {
  Object.assign(dns.promises, { lookup: async () => [PUBLIC] });
  Object.assign(dns, {
    lookup: (_host: string, _options: unknown, callback: (error: null, addresses: Address[]) => void) =>
      callback(null, connectionAnswer),
  });
}

const lookup = (all: boolean) =>
  new Promise<unknown>((resolve) =>
    lookupPublicOnly("example.test", { all }, (error, address) => resolve(error ? error.message : address)),
  );

async function main() {
  let requests = 0;
  const server = http.createServer((_request, response) => {
    requests += 1;
    response.end("INTERNAL");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  fakeDns(); // after listen(), which looks up its own address

  connectionAnswer = [LOOPBACK];
  const rebound = await fetchFollowingSafeRedirects(`http://rebind.test:${port}/`);
  assert.ok("error" in rebound, "a hostname that turns private after the check is refused");
  const literal = await fetchFollowingSafeRedirects(`http://127.0.0.1:${port}/`);
  assert.deepEqual(literal, { error: "URL not allowed" });
  assert.equal(requests, 0, "nothing reached the internal server");

  connectionAnswer = [PUBLIC, LOOPBACK];
  assert.equal(await lookup(true), "Address not allowed", "one private address among several is enough");
  connectionAnswer = [PUBLIC];
  assert.deepEqual(await lookup(true), [PUBLIC]);
  assert.equal(await lookup(false), PUBLIC.address);

  server.close();
  console.log("ALL PASS");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
