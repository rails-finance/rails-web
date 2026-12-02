// The Liquity V2 map's read, done on the server (ui-jobs 875): the rail
// answer (GET /api/liquity-v2/rail/<address>) through the adapter
// (`liquityRailAnswer`). A 404 is the route not served yet: the map draws
// its gap state. Any other failure is null: the page says the index did not
// answer. In development, LIQUITY_RAIL_FIXTURE=<path to a JSON file> reads
// that file in place of the route (scripts/fixtures/liquity-v2-rail-map/).

import { cache } from "react";
import { boxHop, SSR_FETCH_TIMEOUT_MS } from "@/lib/shared/listing-ssr";
import { LIQUITY_RAIL_UNSERVED, liquityRailAnswer, type LiquityRailAnswer } from "@/lib/liquity-v2/rail-map";

/** The rows the map reads at most. */
const RAIL_LIMIT = 500;

export const loadLiquityRail = cache(async (address: string): Promise<LiquityRailAnswer | null> => {
  const fixture = process.env.NODE_ENV !== "production" ? process.env.LIQUITY_RAIL_FIXTURE : undefined;
  if (fixture) {
    const { readFile } = await import("node:fs/promises");
    return liquityRailAnswer(JSON.parse(await readFile(fixture, "utf8")));
  }
  try {
    const hop = await boxHop();
    if (!hop) return null;
    const res = await fetch(`${hop.baseUrl}/api/liquity-v2/rail/${address}?limit=${RAIL_LIMIT}`, {
      cache: "no-store",
      headers: hop.headers,
      signal: AbortSignal.timeout(SSR_FETCH_TIMEOUT_MS),
    });
    if (res.status === 404) return LIQUITY_RAIL_UNSERVED;
    if (!res.ok) return null;
    return liquityRailAnswer(await res.json());
  } catch (err) {
    console.error("liquity v2 map read failed:", err);
    return null;
  }
});
