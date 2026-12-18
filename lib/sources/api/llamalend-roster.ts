// LlamaLend market identity from rails-server's roster (ui-jobs 1068).
// ----------------------------------------------------------------------------
// GET /api/llamalend/markets serves llamalend_markets: every market the three
// factories (V1 lend, V1 mint, V2) list, with token identities and chain-read
// decimals. The timeline reads identity here, so a cold three-factory chain
// sweep (discoverLlamalendMarkets) no longer sits on its path; the sweep stays
// for prices and live reads. Identity is immutable per market, so the roster
// is cached for a few minutes and concurrent reads share one request.
//
// SERVER-ONLY.

import { sharedFill } from "@/lib/sources/chain/shared-fill";
import { LLAMALEND_ADDRESSES } from "@/lib/llamalend/asset-catalog";
import { discoverLlamalendMarkets, type LlamalendMarketMap } from "@/lib/sources/chain/llamalend-markets";
import type { SsrHop } from "@/lib/shared/listing-ssr";

interface RosterToken {
  token: string;
  symbol: string;
  decimals: number;
}

interface RosterMarket {
  controller: string;
  version: number;
  factory: string;
  factoryIndex: number;
  amm: string;
  A: string;
  collateral: RosterToken;
  borrowed: RosterToken;
}

const ROSTER_TTL_MS = 5 * 60 * 1000;
let rosterCache: { at: number; map: LlamalendMarketMap } | null = null;

const isDecimals = (d: unknown): d is number => Number.isInteger(d) && (d as number) >= 0;
const FACTORIES = new Set(["oneway", "crvusd", "v2"]);

/** The roster as a market map keyed by lowercase controller. A row without
 *  integer decimals or a known factory is left out, so its controller falls
 *  back to the sweep. */
function rosterMarketMap(markets: RosterMarket[]): LlamalendMarketMap {
  const map: LlamalendMarketMap = new Map();
  for (const m of markets) {
    if (!isDecimals(m.collateral?.decimals) || !isDecimals(m.borrowed?.decimals) || !FACTORIES.has(m.factory)) {
      continue;
    }
    const controller = m.controller.toLowerCase();
    const borrowedToken = m.borrowed.token.toLowerCase();
    map.set(controller, {
      controller,
      amm: m.amm.toLowerCase(),
      version: m.version === 2 ? "v2" : "v1",
      factory: m.factory as "oneway" | "crvusd" | "v2",
      index: m.factoryIndex,
      collateralToken: m.collateral.token.toLowerCase(),
      collateralSymbol: m.collateral.symbol,
      collateralDecimals: m.collateral.decimals,
      borrowedToken,
      borrowedSymbol: m.borrowed.symbol,
      borrowedDecimals: m.borrowed.decimals,
      borrowedIsCrvusd: borrowedToken === LLAMALEND_ADDRESSES.CRVUSD,
      A: Number(m.A),
    });
  }
  return map;
}

/** Every market on rails-server's roster. Rejects when the read fails. */
function readLlamalendRoster(hop: SsrHop): Promise<LlamalendMarketMap> {
  if (rosterCache && Date.now() - rosterCache.at < ROSTER_TTL_MS) return Promise.resolve(rosterCache.map);
  return sharedFill("llamalend:roster", async () => {
    const response = await fetch(`${hop.baseUrl}/api/llamalend/markets`, { headers: hop.headers });
    if (!response.ok) throw new Error(`LlamaLend roster: ${response.status} ${response.statusText}`);
    const body = (await response.json()) as { markets?: RosterMarket[] };
    if (!Array.isArray(body.markets) || body.markets.length === 0) throw new Error("LlamaLend roster: no markets");
    const map = rosterMarketMap(body.markets);
    rosterCache = { at: Date.now(), map };
    return map;
  });
}

/**
 * The market map a timeline for `controller` reads its identity from: the
 * roster when it lists the controller. When the roster read fails or does not
 * list it, the chain sweep answers for this request, as before the roster.
 */
export async function llamalendTimelineMarkets(controller: string, hop: SsrHop): Promise<LlamalendMarketMap> {
  try {
    const roster = await readLlamalendRoster(hop);
    if (roster.has(controller.toLowerCase())) return roster;
  } catch (error) {
    console.error("LlamaLend roster read failed; reading the factories:", error);
  }
  return discoverLlamalendMarkets();
}
