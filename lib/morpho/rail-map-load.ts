// The Morpho map's read, done on the server (ui-jobs 963): the rail answer
// (GET /api/morpho/rail/<address>?limit=500) through the adapter
// (`morphoRailAnswer`). The answer names each market's tokens with their
// symbols and decimals, so nothing else is read. A 404 is the route not
// served yet: the map draws its gap state. Any other failure is null: the
// page says the index did not answer.
//
// FIXTURES (lib/morpho/rail-map-fixture.ts). On a Vercel preview and in
// local dev, the made-up addresses 0x963...0001 to 0x963...0007 read their
// fixture in place of the route, and so does any address when
// MORPHO_RAIL_FIXTURE names a file. The runtime gate keeps production off the
// fixtures: with VERCEL_ENV "production", or no VERCEL_ENV outside `next dev`,
// every address goes to the route. A fixture file that cannot be read also
// goes to the route. The build's exclude of the fixture files (next.config.ts)
// applies only when VERCEL_ENV is "production" at build time and is a size measure.

import { cache } from "react";
import { boxHop, SSR_FETCH_TIMEOUT_MS } from "@/lib/shared/listing-ssr";
import { morphoRailFixturePath, tryReadMorphoFixture } from "@/lib/morpho/rail-map-fixture";
import { morphoRailOfReply, type MorphoRailAnswer } from "@/lib/morpho/rail-map-answer";

/** The rows the map reads at most. */
const RAIL_LIMIT = 500;

/** The map's read and whether a fixture answered it: the banner and the
 *  page's fixture context go by the file read. */
export interface MorphoRailLoad {
  answer: MorphoRailAnswer | null;
  fromFixture: boolean;
}

/** The rail answer for an address, or its fixture; null where the read
 *  fails, the unserved answer on a 404. */
export const loadMorphoRail = cache(async (address: string): Promise<MorphoRailLoad> => {
  const fixture = morphoRailFixturePath(address, process.env, process.cwd());
  if (fixture) {
    const read = await tryReadMorphoFixture(fixture);
    if (read !== undefined) return { answer: read, fromFixture: true };
  }
  return { answer: await readRoute(address), fromFixture: false };
});

async function readRoute(address: string): Promise<MorphoRailAnswer | null> {
  try {
    const hop = await boxHop();
    if (!hop) return null;
    const res = await fetch(`${hop.baseUrl}/api/morpho/rail/${address}?limit=${RAIL_LIMIT}`, {
      cache: "no-store",
      headers: hop.headers,
      signal: AbortSignal.timeout(SSR_FETCH_TIMEOUT_MS),
    });
    // One read, no retry: a 404 is the route not deployed yet.
    return morphoRailOfReply(res.status, () => res.json());
  } catch (err) {
    console.error("morpho map read failed:", err);
    return null;
  }
}
