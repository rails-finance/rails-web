// The trees lido-claimable.render.mjs renders: the Lido overview and requests
// of the sample wallet, given finalized requests whose payment was or was not read.
import { readFileSync } from "node:fs";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { LidoFirstView } from "@/components/protocol/lido/lido-first-view";
import { LidoRequests } from "@/components/protocol/lido/lido-requests";
import type { LidoStakeRead } from "@/lib/lido/types";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };
const { stake } = JSON.parse(readFileSync("scripts/fixtures/lido-history/sample.json", "utf8")) as {
  stake: LidoStakeRead;
};

/** One finalized request per entry, paying that many ETH, or null where the read failed. */
const withRequests = (pays: (number | null)[]): LidoStakeRead => ({
  ...stake,
  requests: {
    ...stake.requests,
    count: pays.length,
    rows: pays.map((eth, i) => ({
      id: String(80_000 + i),
      amountOfStETH: "4000000000000000000",
      amountOfShares: "3000000000000000000",
      timestamp: 1_790_000_000,
      isFinalized: true,
      isClaimed: false,
      claimableEth: eth == null ? null : `${eth}000000000000000000`,
      hint: "1",
    })),
  },
});

export function ClaimableTree({ pays }: { pays: (number | null)[] }) {
  const r = withRequests(pays);
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={`/ethereum/lido/${r.wallet}`}>
        <SearchParamsContext.Provider value={new URLSearchParams() as never}>
          <LidoFirstView r={r} earned={null} transfers={null} menu={null} />
          <LidoRequests r={r} />
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}
