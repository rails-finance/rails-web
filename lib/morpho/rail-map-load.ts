// The Morpho map's read, done on the server (ui-jobs 963): the rail answer
// (GET /api/morpho/rail/<address>?limit=500) through the adapter
// (`morphoRailAnswer`). The answer names each market's tokens with their
// symbols and decimals, so nothing else is read. A 404 is the route not
// served yet: the map draws its gap state. Any other failure is null: the
// page says the index did not answer.
//
// FIXTURES. Outside production the page reads a fixture in place of the
// route: the file MORPHO_RAIL_FIXTURE names, as Aave V3's map does, or, with
// no env set, the fixture whose made-up address the URL names
// (MORPHO_RAIL_FIXTURE_ADDRESSES, scripts/fixtures/morpho-rail-map/). A
// fixture's `_http_status` stands for the route's: 404 the route not served,
// any other failure the index not answering. Only a fixture draws vault
// zones; a live answer goes through `morphoRailLive`.

import { cache } from "react";
import { boxHop, SSR_FETCH_TIMEOUT_MS } from "@/lib/shared/listing-ssr";
import {
  MORPHO_RAIL_UNSERVED,
  morphoRailAnswer,
  morphoRailOfReply,
  type MorphoRailAnswer,
  type MorphoRailAnswerJson,
} from "@/lib/morpho/rail-map-answer";

/** The rows the map reads at most. */
const RAIL_LIMIT = 500;

/** Each fixture's made-up address, by its file's name. */
export const MORPHO_RAIL_FIXTURE_ADDRESSES: Record<string, string> = {
  "0x9630000000000000000000000000000000000001": "borrower",
  "0x9630000000000000000000000000000000000002": "supplier",
  "0x9630000000000000000000000000000000000003": "vault",
  "0x9630000000000000000000000000000000000004": "too-heavy",
  "0x9630000000000000000000000000000000000005": "error",
  "0x9630000000000000000000000000000000000006": "slots",
  "0x9630000000000000000000000000000000000007": "liquidator",
};

async function readFixture(path: string): Promise<MorphoRailAnswer | null> {
  const { readFile } = await import("node:fs/promises");
  // A saved answer in the route's shape, with `_http_status` where the
  // route failed.
  const json = JSON.parse(await readFile(path, "utf8")) as MorphoRailAnswerJson & { _http_status?: number };
  const status = typeof json._http_status === "number" ? json._http_status : 200;
  if (status === 404) return MORPHO_RAIL_UNSERVED;
  return status === 200 ? morphoRailAnswer(json) : null;
}

/** The rail answer for an address, or its fixture; null where the read
 *  fails, the unserved answer on a 404. */
export const loadMorphoRail = cache(async (address: string): Promise<MorphoRailAnswer | null> => {
  if (process.env.NODE_ENV !== "production") {
    const name = MORPHO_RAIL_FIXTURE_ADDRESSES[address];
    const path =
      process.env.MORPHO_RAIL_FIXTURE ??
      (name
        ? (await import("node:path")).join(process.cwd(), "scripts/fixtures/morpho-rail-map", `${name}.json`)
        : null);
    if (path) return readFixture(path);
  }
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
});
