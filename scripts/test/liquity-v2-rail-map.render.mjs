// Run by scripts/test/liquity-v2-rail-map.test.mjs and rail-map.test.mjs
// through tsx (the page is .tsx and imports through `@/`): the Liquity V2
// family's rail map (the overview and branch views an event page's map
// draws) and, under `page*`, the map page's one map, for 0xaf87…a30e from the localhost fixture (SYNTHETIC rows in
// rails-server 2afdf042's shape), the route not served yet, an answer with
// an ownership gap, a branch's map, one transaction's map, an unread answer
// and an answer with the rate now (rate-now.json, ui-jobs 956), rendered on
// the server and printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { LiquityOneSheetTree, LiquityRailFamilyTree, LiquityRailPageTree } from "./liquity-v2-rail-map.tree.tsx";
import { LIQUITY_RAIL_UNSERVED, liquityRailAnswer, liquityRailTxJson } from "../../lib/liquity-v2/rail-map.ts";
import { liquityMapMark, liquityMapTx } from "../../lib/liquity-v2/rail-map-page.ts";

const ADDRESS = "0xaf87a69642e9c66cae994e2a85f26498a76aa30e";
const json = JSON.parse(readFileSync(new URL("../fixtures/liquity-v2-rail-map/sample.json", import.meta.url), "utf8"));
const sample = liquityRailAnswer(json);
const ownership = liquityRailAnswer({
  ...json,
  status: "incomplete",
  ownership_gaps: ["WETH:1"],
  route_totals: null,
  signal_totals: null,
  flows: null,
  total_rows: null,
  rows: null,
});
// A Trove handed to an interest rate delegate (ui-jobs 964): the sample with
// a newer row joining a batch.
const delegated = liquityRailAnswer({
  ...json,
  route_totals: undefined,
  signal_totals: undefined,
  total_rows: json.rows.length + 1,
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
          trove_id: json.rows.flatMap((r) => r.routes).find((x) => x.route === "borrow:WETH").trove_id,
          operations: ["setInterestBatchManager"],
          upfront_fee_raw: "0",
          legs: [],
        },
      ],
    },
    ...json.rows,
  ],
});
// The answer in rails-server f0a9360d's shape (ui-jobs 956): rate now,
// the WETH Trove with a batch manager, the rETH Trove owner-set.
const rateNow = liquityRailAnswer(
  JSON.parse(readFileSync(new URL("../fixtures/liquity-v2-rail-map/rate-now.json", import.meta.url), "utf8")),
);
// The rETH Trove in a batch whose manager has no stored rate: a state line
// and no state, with no change counted.
const rateJson = JSON.parse(
  readFileSync(new URL("../fixtures/liquity-v2-rail-map/rate-now.json", import.meta.url), "utf8"),
);
const rateUnstored = liquityRailAnswer({
  ...rateJson,
  marks: {
    rate: rateJson.marks.rate.map((m) =>
      m.branch === "rETH" ? { ...m, rate_raw: null, set_by: "batch_manager", delegate: "0x" + "cd".repeat(20) } : m,
    ),
  },
});
// Two WETH Troves: the second owner-set.
const rateTwo = liquityRailAnswer({
  ...rateJson,
  marks: {
    rate: [
      ...rateJson.marks.rate,
      {
        ...rateJson.marks.rate[0],
        trove_id: "987654321",
        rate_raw: "52000000000000000",
        set_by: "owner",
        delegate: null,
        management_fee_raw: null,
      },
    ],
  },
});
// The batch manager with no BatchUpdated on file: no fee.
const rateNoFee = liquityRailAnswer({
  ...rateJson,
  marks: { rate: rateJson.marks.rate.map((m) => ({ ...m, management_fee_raw: null })) },
});
const sheet = (answer, sel) => renderToString(h(LiquityOneSheetTree, { address: ADDRESS, answer, sel }));
const borrowTx = json.rows.find((r) => r.routes.some((x) => x.route === "borrow:WETH")).tx_hash;
const render = (answer, tx, branch) =>
  renderToString(h(LiquityRailFamilyTree, { address: ADDRESS, answer, tx, branch }));
const page = (answer, tx, mark) => renderToString(h(LiquityRailPageTree, { address: ADDRESS, answer, tx, mark }));
// The map page's second read for a `?tx=` outside its rows: counted, and
// answered as the route answers `?tx=` from the whole sample.
let reads = 0;
const readTx = async (_a, t) => {
  reads++;
  return liquityRailAnswer(liquityRailTxJson(json, t));
};
const markOf = async (answer, tx, focus) => {
  reads = 0;
  const m = await liquityMapMark(ADDRESS, answer, tx, focus, readTx);
  return { m, reads };
};
// A busy address's rows: the newest of more, without the Borrow transaction.
const older = liquityRailAnswer({
  ...json,
  total_rows: json.rows.length + 400,
  rows: json.rows.filter((r) => r.tx_hash !== borrowTx),
});
const hit = await markOf(sample, borrowTx, null);
const outside = await markOf(older, borrowTx, "weth");
const nowhere = await markOf(older, `0x${"ab".repeat(32)}`, "weth");
process.stdout.write(
  JSON.stringify({
    sample: render(sample),
    unserved: render(LIQUITY_RAIL_UNSERVED),
    ownership: render(ownership),
    branchWeth: render(sample, undefined, "weth"),
    gapBranchWeth: render(LIQUITY_RAIL_UNSERVED, undefined, "weth"),
    txBorrow: render(sample, borrowTx),
    txBranchWeth: render(sample, borrowTx, "weth"),
    page: page(sample),
    pageTxBorrow: page(sample, borrowTx, hit.m),
    pageTxOutside: page(older, borrowTx, outside.m),
    pageTxNowhere: page(older, `0x${"ab".repeat(32)}`, nowhere.m),
    second: { hit, outside, nowhere },
    pageUnserved: page(LIQUITY_RAIL_UNSERVED),
    pageOwnership: page(ownership),
    pageUnread: page(null),
    pageRateNow: page(rateNow),
    sheetBatch: sheet(rateNow, "party:delegate:weth"),
    sheetBatchNoFee: sheet(rateNoFee, "party:delegate:weth"),
    sheetRate: sheet(rateNow, "mark:rate:weth"),
    pageFocusReth: page(sample, undefined, { focus: "reth", marked: [], tx: null, notice: null }),
    mark: {
      txBorrow: liquityMapTx(ADDRESS, sample, borrowTx),
      unknown: liquityMapTx(ADDRESS, sample, `0x${"ab".repeat(32)}`, "wsteth"),
      none: liquityMapTx(ADDRESS, sample, null),
      unread: liquityMapTx(ADDRESS, null, borrowTx),
      badFocus: liquityMapTx(ADDRESS, sample, null, "nope"),
    },
    delegated: render(delegated),
    delegatedBranchWeth: render(delegated, undefined, "weth"),
    rateNow: render(rateNow),
    rateNowBranchWeth: render(rateNow, undefined, "weth"),
    rateNowBranchReth: render(rateNow, undefined, "reth"),
    rateUnstoredBranchReth: render(rateUnstored, undefined, "reth"),
    rateTwoBranchWeth: render(rateTwo, undefined, "weth"),
  }),
);
