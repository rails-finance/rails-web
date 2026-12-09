// The owner routes the wallet page's Liquidity section reads at visit (W9; rails-ops
// decisions/0071): one per explorer and chain, each answering the wallet's positions that hold
// liquidity with the head-only fields its listing card draws (rails-server api/src/routes/uniswap.ts,
// aerodrome.ts, balancer.ts). Paths only; lib/wallet/liquidity/read-liquidity.ts reads them.
//
// Pure, importing only the chain registry: scripts/test/wallet-liquidity.test.mjs reads it.

import { isChainOffSite } from "@/lib/shared/chains";

export type LiquidityKind = "uniswap" | "slipstream" | "balancer";

export interface LiquiditySource {
  /** `<protocol>:<chainId>`. */
  key: string;
  kind: LiquidityKind;
  /** The route's protocol segment: /api/at-block/<protocol>/… */
  protocol: "uniswap" | "pancakeswap" | "aerodrome" | "velodrome" | "balancer";
  chainId: 1 | 8453 | 42161 | 10 | 5042;
  chainName: string;
  /** The explorers it covers, as the page names them ("Uniswap V3 and V4"). */
  name: string;
  /** The explorer's wallet page under the chain ("/base/uniswap-v3"); `<route>/<wallet>` lists every position. */
  route: string;
  /** The roster ids of the explorers it reads (lib/shared/protocols.ts), so the empty state names
   *  the launched explorers no read takes (decision 0073 point 4). */
  explorers: readonly string[];
  /** Base's Uniswap (ui-jobs 1011): the route answers V4 only when asked, `versions=v3,v4`, and an
   *  answer may say its V4 was not read (`v4Unread`, sent no-store), so the read is not cached. */
  asksV4?: true;
}

const src = (
  kind: LiquidityKind,
  protocol: LiquiditySource["protocol"],
  chainId: LiquiditySource["chainId"],
  chainName: string,
  name: string,
  route: string,
  explorers: readonly string[],
  asksV4?: true,
): LiquiditySource => ({
  key: `${protocol}:${chainId}`,
  kind,
  protocol,
  chainId,
  chainName,
  name,
  route,
  explorers,
  ...(asksV4 ? { asksV4 } : {}),
});

/** In the page's order: Uniswap's chains, PancakeSwap's, the two Slipstream sites, Balancer's. A
 *  source on a chain off the site (lib/shared/chains.ts `CHAINS_OFF_SITE`) is left out of
 *  `LIQUIDITY_SOURCES`, so the page makes no read there and its empty state does not name it. */
const ALL_SOURCES: readonly LiquiditySource[] = [
  src("uniswap", "uniswap", 1, "Ethereum", "Uniswap V3 and V4", "/ethereum/uniswap-v3", ["uniswap-v3", "uniswap-v4"]),
  src(
    "uniswap",
    "uniswap",
    8453,
    "Base",
    "Uniswap V3 and V4",
    "/base/uniswap-v3",
    ["uniswap-v3-base", "uniswap-v4-base"],
    true,
  ),
  src("uniswap", "uniswap", 42161, "Arbitrum", "Uniswap V3 and V4", "/arbitrum/uniswap-v3", [
    "uniswap-v3-arbitrum",
    "uniswap-v4-arbitrum",
  ]),
  src("uniswap", "uniswap", 10, "Optimism", "Uniswap V3 and V4", "/optimism/uniswap-v3", [
    "uniswap-v3-optimism",
    "uniswap-v4-optimism",
  ]),
  src("uniswap", "uniswap", 5042, "Arc", "Uniswap V3 and V4", "/arc/uniswap-v3", ["uniswap-v3-arc", "uniswap-v4-arc"]),
  src("uniswap", "pancakeswap", 8453, "Base", "PancakeSwap V3", "/base/pancakeswap-v3", ["pancakeswap-v3-base"]),
  src("uniswap", "pancakeswap", 42161, "Arbitrum", "PancakeSwap V3", "/arbitrum/pancakeswap-v3", [
    "pancakeswap-v3-arbitrum",
  ]),
  src("slipstream", "aerodrome", 8453, "Base", "Aerodrome", "/base/aerodrome", ["aerodrome"]),
  src("slipstream", "velodrome", 10, "Optimism", "Velodrome", "/optimism/velodrome", ["velodrome"]),
  src("balancer", "balancer", 1, "Ethereum", "Balancer V3", "/ethereum/balancer-v3", ["balancer-v3"]),
  src("balancer", "balancer", 42161, "Arbitrum", "Balancer V3", "/arbitrum/balancer-v3", ["balancer-v3-arbitrum"]),
];

/** The sources the wallet page reads. */
export const LIQUIDITY_SOURCES: readonly LiquiditySource[] = ALL_SOURCES.filter((s) => !isChainOffSite(s.chainId));

/** How many of an answer's rows the Uniswap-family and Slipstream routes read at the head (the
 *  server's HEAD_ROWS): the rows past it carry no head fields, and the section draws none of them. */
export const LIQUIDITY_HEAD_ROWS = 25;

const qs = (q: Record<string, string>) => new URLSearchParams(q).toString();

/** The route's `chain` parameter: Ethereum's Uniswap and Base's Aerodrome take none (their default). */
const chainQ = (s: LiquiditySource): Record<string, string> =>
  (s.protocol === "uniswap" && s.chainId === 1) || (s.protocol === "aerodrome" && s.chainId === 8453)
    ? {}
    : { chain: String(s.chainId) };

/** The owner route: the wallet's positions holding liquidity. */
export function ownerPath(s: LiquiditySource, owner: string): string {
  const o = owner.toLowerCase();
  if (s.kind === "balancer") return `/api/at-block/balancer/positions?${qs({ chainId: String(s.chainId), owner: o })}`;
  return `/api/at-block/${s.protocol}/positions?${qs({ ...chainQ(s), owner: o, ...(s.asksV4 ? { versions: "v3,v4" } : {}) })}`;
}

const andList = (xs: string[]) =>
  xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** The explorers read at visit, for the empty state: "Uniswap V3 and V4 on Ethereum, Base,
 *  Arbitrum and Arc; PancakeSwap V3 on Base and Arbitrum; …". */
export function walletLiquidityLine(): string {
  const byName = new Map<string, string[]>();
  for (const s of LIQUIDITY_SOURCES) byName.set(s.name, [...(byName.get(s.name) ?? []), s.chainName]);
  return [...byName].map(([name, chains]) => `${name} on ${andList(chains)}`).join("; ");
}
