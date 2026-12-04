// The browser entry rail-map-popup.test.mjs bundles for the key's modal
// (ui-jobs 961): one map per case, each in a `[data-case]` box, drawn on the
// client so each key opens from its (i) button. Polaris: 0xc513…acc2's
// overview and a Swap router transaction's map (rails-server c0e458ff's
// zap_splits); Liquity V2: the fixture's overview, and an Earn
// transaction's event map with the summary (a sheet) and without it; and
// the fixture with a newer row handing a WETH Trove to a rate delegate.
import { createElement as h } from "react";
import { createRoot } from "react-dom/client";
import { RailPageTree } from "./polaris-rail-map.tree";
import { LiquityRailPageTree } from "./liquity-v2-rail-map.tree";
import { LiquityEventMapTree } from "./rail-event-map.tree";
import { composeHubAnswer } from "./polaris-map-hub.fixture.mjs";
import { liquityRailAnswer, liquityRailTxJson } from "@/lib/liquity-v2/rail-map";
import map from "../fixtures/polaris-peth/map-c513.shape2-synthetic.json";
import moves from "../fixtures/polaris-peth/moves-server-1ba3b480.json";
import hub from "../fixtures/polaris-peth/hub-server-f7280c4e.json";
import splits from "../fixtures/polaris-peth/zap-splits-c0e458ff.json";
import json from "../fixtures/liquity-v2-rail-map/sample.json";

type Row = { tx_hash: string; zap_splits?: unknown };
const C513 = "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2";
const LQ = "0xaf87a69642e9c66cae994e2a85f26498a76aa30e";
const ZAP_TX = "0x27f53feba2d9e4a5f4e063e422f0e046f5c739d1d333937619adf0cf07652b99";
const s = splits as { rows: { tx_hash: string; zap_splits: unknown }[]; protocol_rows?: typeof s.rows };
const splitOf = new Map([...s.rows, ...(s.protocol_rows ?? [])].map((r) => [r.tx_hash, r.zap_splits]));
const base = composeHubAnswer(map, moves, hub, "map-c513") as { rows: Row[]; protocol_rows?: Row[] };
const c513 = {
  ...base,
  rows: base.rows.map((r) => ({ ...r, zap_splits: splitOf.get(r.tx_hash) ?? [] })),
  protocol_rows: (base.protocol_rows ?? []).map((r) => ({ ...r, zap_splits: splitOf.get(r.tx_hash) ?? [] })),
} as never;
const rows = (json as { rows: { tx_hash: string; routes: { route: string }[] }[] }).rows;
const earnTx = rows.find((r) => r.routes.some((x) => x.route === "earn:wstETH"))!.tx_hash;

type LqRow = { routes: { route: string; trove_id?: string }[] };
const lqRows = (json as { rows: LqRow[] }).rows;
const delegated = liquityRailAnswer({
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

const cases: [string, React.ReactNode][] = [
  ["c513", h(RailPageTree, { address: C513, answer: c513 })],
  ["txZap", h(RailPageTree, { address: C513, answer: c513, tx: ZAP_TX })],
  ["sample", h(LiquityRailPageTree, { address: LQ, answer: liquityRailAnswer(json) })],
  ["delegated", h(LiquityRailPageTree, { address: LQ, answer: delegated })],
  [
    "earnSheet",
    h(LiquityEventMapTree, {
      address: LQ,
      answer: liquityRailAnswer(liquityRailTxJson(json, earnTx)),
      tx: earnTx,
      branch: "wsteth",
    }),
  ],
  [
    "earnNoSummary",
    h(LiquityEventMapTree, {
      address: LQ,
      answer: liquityRailAnswer(liquityRailTxJson(json, earnTx, "none")),
      tx: earnTx,
      branch: "wsteth",
    }),
  ],
];
createRoot(document.getElementById("root")!).render(
  cases.map(([name, el]) => h("div", { key: name, "data-case": name }, el)),
);
