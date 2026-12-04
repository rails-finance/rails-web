// The Liquity V2 fixture with a newer row handing a WETH Trove to an
// interest rate delegate (ui-jobs 964): for the browser tests' overview
// (rail-map-key.dom.tsx) and branch map panel (rail-map-panel.dom.tsx).
import { liquityRailAnswer } from "@/lib/liquity-v2/rail-map";
import json from "../fixtures/liquity-v2-rail-map/sample.json";

type LqRow = { routes: { route: string; trove_id?: string }[] };
const lqRows = (json as { rows: LqRow[] }).rows;
export const delegated = liquityRailAnswer({
  ...json,
  route_totals: undefined,
  signal_totals: undefined,
  total_rows: lqRows.length + 1,
  rows: [
    {
      tx_hash: `0x${"de".repeat(32)}`,
      block_number: "99999999",
      block_timestamp: null,
      transaction_index: 0,
      signals: [],
      routes: [
        {
          route: "borrow:WETH",
          branch: "WETH",
          trove_id: lqRows.flatMap((r) => r.routes).find((x) => x.route === "borrow:WETH")!.trove_id,
          operations: ["setInterestBatchManager"],
          upfront_fee_raw: "0",
          legs: [],
        },
      ],
    },
    ...lqRows,
  ],
} as never);

export const LQ = "0xaf87a69642e9c66cae994e2a85f26498a76aa30e";
