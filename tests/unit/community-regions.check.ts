/**
 * Every country an admin can pick needs a community region, on the same continent as the rest of
 * the site puts it. Morocco, Benin and 60 others were missing until 2026-12-29.
 *
 * Run:  npx tsx tests/unit/community-regions.check.ts        (exits non-zero on failure)
 */
import { deriveCommunityLocation, WORLDWIDE } from "@/lib/community-regions";
import { COUNTRIES } from "@/lib/countries";
import { getContinent } from "@/lib/entity-continents";

let failed = 0;
for (const { code, name } of COUNTRIES) {
  const { region, continent } = deriveCommunityLocation(code);
  const other = getContinent(code);
  if (!region) {
    failed += 1;
    console.log(`FAIL  ${code} ${name}: no region`);
  } else if (other && other !== continent) {
    failed += 1;
    console.log(`FAIL  ${code} ${name}: ${region} is in ${continent}, getContinent says ${other}`);
  }
}
if (deriveCommunityLocation(null).region !== WORLDWIDE) {
  failed += 1;
  console.log("FAIL  no country should be worldwide");
}

console.log(failed ? `${failed} failed` : `PASS  ${COUNTRIES.length} countries have a region`);
process.exit(failed ? 1 : 0);
