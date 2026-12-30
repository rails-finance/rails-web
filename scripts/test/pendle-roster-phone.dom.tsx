// The Pendle markets table with a market that matured years ago and one that
// has not, for pendle-roster-phone.test.mjs.
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PendleRosterTable } from "@/components/protocol/pendle/pendle-roster";
import type { PendleRosterEntry } from "@/lib/pendle/types";

const DAY = 86_400;
const AT = 1_798_588_800;
const token = (digit: string, symbol: string) => ({ address: `0x${digit.repeat(40)}`, symbol, decimals: 18 });

const market = (digit: string, name: string, expiry: number): PendleRosterEntry => ({
  tokens: {
    market: token(digit, "PENDLE-LPT"),
    sy: token("a", "SY-weETHs"),
    pt: token("b", `PT-${name}`),
    yt: token("c", `YT-${name}`),
    yieldToken: token("d", "weETHs"),
    asset: { ...token("e", "weETHs"), type: "token", syDecimals: 18 },
    expiry,
  },
  router: {} as PendleRosterEntry["router"],
  expired: expiry <= AT,
  impliedApy: expiry <= AT ? null : 0.081,
  tvl: { sy: "1234567890000000000000000", asset: "1234567890000000000000000" },
  ptToSy: "1000000000000000000",
  syToAsset: "1000000000000000000",
});

const router = { push() {}, replace() {}, refresh() {}, back() {}, forward() {}, prefetch() {} };

createRoot(document.getElementById("root")!).render(
  createElement(
    AppRouterContext.Provider,
    { value: router as never },
    <PendleRosterTable
      roster={{
        chainId: 1,
        block: 24_000_000,
        markets: [market("1", "weETHs-28SEP2023", AT - 1_188 * DAY), market("2", "weETHs-28DEC2028", AT + 730 * DAY)],
        notMarkets: [],
        provenance: {} as never,
      }}
      at={AT}
      initialSearch="?maturity=all"
    />,
  ),
);
