// The Compound V3 map's read, done on the server (ui-jobs 963): the rail
// answer (GET /api/compound/rail/<address>?limit=500) and the names of the
// collateral tokens it lists. A base asset's symbol and decimals are the
// catalog's; a collateral's come from the answer where it names them, else
// from the api's stored token metadata (POST /api/reference/erc20, the read
// the Compound V3 position page's builder makes first), with no chain read:
// a token neither names is its address short, with no amounts. A 404 is the
// route not served yet: the map draws its gap state. Any other failure is
// null: the page says the index did not answer.
//
// FIXTURES (lib/compound-v3/rail-map-fixture.ts). On a Vercel preview and in
// local dev, the made-up addresses 0x963...c301 to 0x963...c307 read their
// fixture in place of the route, and so does any address when
// COMPOUND_V3_RAIL_FIXTURE names a file. Production never does.

import { cache } from "react";
import { boxHop, SSR_FETCH_TIMEOUT_MS } from "@/lib/shared/listing-ssr";
import { compoundAnswerCollateral, compoundRailAnswer } from "@/lib/compound-v3/rail-map";
import {
  COMPOUND_V3_RAIL_UNSERVED,
  compoundTokensOf,
  compoundV3RailFixturePath,
  tryReadCompoundV3Fixture,
  type CompoundRailRead,
} from "@/lib/compound-v3/rail-map-fixture";

/** The rows the map reads at most. */
const RAIL_LIMIT = 500;
const MAINNET = 1;

/** The read, and whether it is a fixture's (the page says so). */
export interface CompoundV3RailLoad {
  read: CompoundRailRead | null;
  fromFixture: boolean;
}

export const loadCompoundV3Rail = cache(async (address: string): Promise<CompoundV3RailLoad> => {
  const fixture = compoundV3RailFixturePath(address, process.env, process.cwd());
  if (fixture) {
    const read = await tryReadCompoundV3Fixture(fixture);
    if (read !== undefined) return { read, fromFixture: true };
  }
  try {
    const hop = await boxHop();
    if (!hop) return { read: null, fromFixture: false };
    const res = await fetch(`${hop.baseUrl}/api/compound/rail/${address}?limit=${RAIL_LIMIT}`, {
      cache: "no-store",
      headers: hop.headers,
      signal: AbortSignal.timeout(SSR_FETCH_TIMEOUT_MS),
    });
    if (res.status === 404) return { read: COMPOUND_V3_RAIL_UNSERVED, fromFixture: false };
    if (!res.ok) return { read: null, fromFixture: false };
    const answer = compoundRailAnswer(await res.json());
    const tokens = { ...answer.tokens };
    const unnamed = [...new Set(compoundAnswerCollateral(answer).map((c) => c.asset))].filter((a) => !tokens[a]);
    if (unnamed.length > 0) {
      try {
        const named = await fetch(`${hop.baseUrl}/api/reference/erc20`, {
          method: "POST",
          cache: "no-store",
          headers: { ...Object.fromEntries(new Headers(hop.headers)), "Content-Type": "application/json" },
          body: JSON.stringify({ chain: MAINNET, addresses: unnamed }),
          signal: AbortSignal.timeout(SSR_FETCH_TIMEOUT_MS),
        });
        if (named.ok) Object.assign(tokens, compoundTokensOf(((await named.json()) as { tokens?: unknown }).tokens));
      } catch (err) {
        console.warn("compound v3 map: the token names read failed; its collateral goes unnamed", err);
      }
    }
    return { read: { answer, tokens }, fromFixture: false };
  } catch (err) {
    console.error("Compound V3 map read failed:", err);
    return { read: null, fromFixture: false };
  }
});
