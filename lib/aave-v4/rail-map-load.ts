// The Aave V4 map's read, done on the server (ui-jobs 963, 982): the rail
// answer (GET <api root>/rail/<address>?limit=500, Aave V3's contract with a
// zone per spoke the address used; the api root is the chain's setting,
// /api/aave-v4 or /api/aave-v4-base) and the names of the reserves it lists.
// The answer names a reserve by its id alone, so its symbol, decimals and
// token come from the reads Aave V4's position page makes, on the box, no
// chain read: the positions list, then on Ethereum the hubs' credit lines and
// on Base the spoke's reserves, then, for a reserve none names, the
// timeline's window (lib/aave-v4/rail-map.ts `aaveV4RailTokens`). A 404 is
// the route not served yet: the map draws its gap state. Any other failure
// is null: the page says the index did not answer.
//
// FIXTURES (lib/aave-v4/rail-map-fixture.ts). On a Vercel preview and in
// local dev, the made-up addresses 0x963...0001 to 0x963...0008 (Base:
// 0x982...0001 to 0x982...0006) read their fixture in place of the route,
// and so does any address when AAVE_V4_RAIL_FIXTURE (Base:
// AAVE_V4_BASE_RAIL_FIXTURE) names a file. Production never does.

import { cache } from "react";
import { boxHop, SSR_FETCH_TIMEOUT_MS } from "@/lib/shared/listing-ssr";
import { TIMELINE_WINDOW_ROWS } from "@/lib/shared/timeline-opening-balance";
import { fetchAaveV4Positions, fetchAaveV4Timeline } from "@/lib/api/fetch-aave-v4";
import type { AaveV4HubsResponse } from "@/lib/api/fetch-aave-v4-hubs";
import { aaveRailAnswerReserves } from "@/lib/aave-v3/rail-map";
import {
  aaveV4AnswerMarkets,
  aaveV4RailAnswer,
  aaveV4RailCoverage,
  aaveV4RailTokens,
  type AaveV4NameSources,
} from "@/lib/aave-v4/rail-map";
import { aaveV4RailDeployment, aaveV4RailSetting, type AaveV4RailSetting } from "@/lib/aave-v4/rail-map-family";
import {
  AAVE_V4_RAIL_UNSERVED,
  aaveV4RailFixturePath,
  tryReadAaveV4Fixture,
  type AaveV4RailRead,
} from "@/lib/aave-v4/rail-map-fixture";

/** The rows the map reads at most. */
const RAIL_LIMIT = 500;

/** The read, and whether it is a fixture's (the page says so). */
export interface AaveV4RailLoad {
  read: AaveV4RailRead | null;
  fromFixture: boolean;
}

/** A read that failed names nothing. */
const quiet = async <T>(what: string, p: Promise<T>): Promise<T | null> => {
  try {
    return await p;
  } catch (err) {
    console.warn(`aave v4 map: the ${what} read failed; its reserves go unnamed`, err);
    return null;
  }
};

/** GET /api/aave-v4-base/reserves `reserves`, the fields that name one
 *  (rails-server routes/baseAaveV4.ts). */
interface AaveV4BaseReserveNames {
  reserves?: { spoke: string; reserveId: number; symbol: string | null; underlying?: string; decimals?: number }[];
}

/** A read of the api root's JSON, null where it does not answer. */
const getJson = <T>(url: string, headers: HeadersInit): Promise<T | null> =>
  fetch(url, { cache: "no-store", headers, signal: AbortSignal.timeout(SSR_FETCH_TIMEOUT_MS) }).then((r) =>
    r.ok ? (r.json() as Promise<T>) : null,
  );

export const loadAaveV4Rail = cache(
  async (address: string, chain: AaveV4RailSetting["chain"] = "ethereum"): Promise<AaveV4RailLoad> => {
    const setting = aaveV4RailSetting(chain);
    return loadWith(address, setting);
  },
);

async function loadWith(address: string, setting: AaveV4RailSetting): Promise<AaveV4RailLoad> {
  const fixture = aaveV4RailFixturePath(address, process.env, process.cwd(), setting);
  if (fixture) {
    const read = await tryReadAaveV4Fixture(fixture, setting);
    if (read !== undefined) return { read, fromFixture: true };
  }
  const root = setting.apiRoot;
  try {
    const hop = await boxHop();
    if (!hop) return { read: null, fromFixture: false };
    const res = await fetch(`${hop.baseUrl}${root}/rail/${address}?limit=${RAIL_LIMIT}`, {
      cache: "no-store",
      headers: hop.headers,
      signal: AbortSignal.timeout(SSR_FETCH_TIMEOUT_MS),
    });
    if (res.status === 404) return { read: AAVE_V4_RAIL_UNSERVED, fromFixture: false };
    if (!res.ok) return { read: null, fromFixture: false };
    const json: unknown = await res.json();
    const markets = aaveV4AnswerMarkets(json, setting);
    const answer = aaveV4RailAnswer(json, setting);
    const named = aaveRailAnswerReserves(answer, (x) => x, aaveV4RailDeployment(markets, setting));
    const sources: AaveV4NameSources = {};
    if (named.length > 0) {
      const { baseUrl, headers } = hop;
      if (setting.chain === "base") {
        // Base: the positions list, then every reserve the spoke lists.
        const [positions, reserves] = await Promise.all([
          quiet("positions", fetchAaveV4Positions({ wallet: address, baseUrl, headers, apiRoot: root })),
          quiet("reserves", getJson<AaveV4BaseReserveNames>(`${baseUrl}${root}/reserves`, headers)),
        ]);
        sources.positions = [
          ...(positions?.positions ?? []),
          ...(reserves?.reserves ?? []).flatMap((r) =>
            r.symbol
              ? [
                  {
                    spoke: r.spoke,
                    reserveId: r.reserveId,
                    reserveSymbol: r.symbol,
                    reserveAddress: r.underlying,
                    reserveDecimals: r.decimals,
                  },
                ]
              : [],
          ),
        ];
      } else {
        const [positions, hubs] = await Promise.all([
          quiet("positions", fetchAaveV4Positions({ wallet: address, baseUrl, headers })),
          quiet("hubs", getJson<AaveV4HubsResponse>(`${baseUrl}/api/aave-v4/hubs`, headers)),
        ]);
        sources.positions = positions?.positions ?? [];
        sources.lines = hubs?.lines ?? [];
      }
      // A reserve the address no longer holds: the timeline's window names it.
      const first = aaveV4RailTokens(answer, markets, sources, setting);
      if (named.some((r) => !first.tokens[r.address])) {
        const timeline = await quiet(
          "timeline",
          fetchAaveV4Timeline({ wallet: address, baseUrl, headers, recent: TIMELINE_WINDOW_ROWS, apiRoot: root }),
        );
        sources.events = timeline?.events ?? [];
      }
    }
    const coverage = aaveV4RailCoverage(json);
    return {
      read: {
        answer,
        markets,
        roster: null,
        ...aaveV4RailTokens(answer, markets, sources, setting),
        ...(coverage === undefined ? {} : { coverage }),
      },
      fromFixture: false,
    };
  } catch (err) {
    console.error("Aave V4 map read failed:", err);
    return { read: null, fromFixture: false };
  }
}
