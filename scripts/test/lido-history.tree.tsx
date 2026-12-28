// The trees lido-history.render.mjs renders: the wallet's history from the
// sample fixture (scripts/fixtures/lido-history/sample.json) inside the app
// router's contexts the shared timeline reads, as lido-lend.tree.tsx does. A
// .tsx file, so the components read the module instances the pages do.
import { readFileSync } from "node:fs";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { ChainTruthTimeline } from "@/components/shared/chain-truth-timeline";
import { useLidoTimeline } from "@/components/protocol/lido/lido-history";
import { transferFigures } from "@/components/protocol/lido/lido-transfer-card";
import { lidoTransferBullets } from "@/lib/lido/explainer-clauses";
import { transferKinds, weiNumber, type LidoHistoryRead } from "@/lib/lido/history";
import { num } from "@/lib/lido/words";

const router = { back() {}, forward() {}, refresh() {}, hmrRefresh() {}, push() {}, replace() {}, prefetch() {} };

export const fixture = JSON.parse(readFileSync("scripts/fixtures/lido-history/sample.json", "utf8")) as {
  address: string;
  history: LidoHistoryRead;
};

function Rows() {
  return (
    <ChainTruthTimeline {...useLidoTimeline({ wallet: fixture.address, read: fixture.history, fixture: "sample" })} />
  );
}

export function HistoryTree() {
  return (
    <AppRouterContext.Provider value={router as never}>
      <PathnameContext.Provider value={`/ethereum/lido/${fixture.address}`}>
        <SearchParamsContext.Provider value={new URLSearchParams() as never}>
          <Rows />
        </SearchParamsContext.Provider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  );
}

/** Each fixture row's kind, head figures and explanation, by its place in the list. */
export function rowsRead() {
  const rows = fixture.history.rows;
  const kinds = transferKinds(rows);
  return rows.map((r, i) => ({
    kind: kinds[i],
    direction: r.direction,
    figures: transferFigures(r, kinds[i]),
    ...lidoTransferBullets(r, kinds[i], num(weiNumber(r.amount))),
  }));
}
