// The SparkLend map's read, done on the server (ui-jobs 963): the rail
// answer (GET /api/spark/rail/<address>?limit=500, Aave V3's contract with
// markets ["spark"]) through Aave V3's read (`readAaveFamilyRail`), each
// reserve it names with its symbol and decimals, and the markets page's
// roster. A 404 is the route not served yet: the map draws its gap state.
// Any other failure is null: the page says the index did not answer.
//
// FIXTURES (lib/spark/rail-map-fixture.ts). On a Vercel preview and in local
// dev, the made-up addresses 0x963...0001 to 0x963...0007 read their fixture
// in place of the route, and so does any address when SPARK_RAIL_FIXTURE
// names a file. Production never does. A fixture file that cannot be read
// goes to the route.

import { cache } from "react";
import { readAaveFamilyRail, type AaveRailRead } from "@/lib/aave-v3/rail-map-load";
import { SPARK_RAIL } from "@/lib/spark/rail-map-family";
import { loadSparkRailRoster } from "@/lib/spark/rail-map-markets";
import { sparkRailFixturePath, tryReadSparkFixture } from "@/lib/spark/rail-map-fixture";

/** The rows the map reads at most. */
const RAIL_LIMIT = 500;

/** The read, and whether it is a fixture's (the page says so). */
export interface SparkRailLoad {
  read: AaveRailRead | null;
  fromFixture: boolean;
}

export const loadSparkRail = cache(async (address: string): Promise<SparkRailLoad> => {
  const fixture = sparkRailFixturePath(address, process.env, process.cwd());
  if (fixture) {
    const read = await tryReadSparkFixture(fixture);
    if (read !== undefined) return { read, fromFixture: true };
  }
  const [read, roster] = await Promise.all([
    readAaveFamilyRail("spark", address, `limit=${RAIL_LIMIT}`, SPARK_RAIL),
    loadSparkRailRoster(),
  ]);
  return { read: read ? { ...read, roster } : null, fromFixture: false };
});
