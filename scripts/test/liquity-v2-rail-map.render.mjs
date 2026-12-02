// Run by scripts/test/liquity-v2-rail-map.test.mjs and rail-map.test.mjs
// through tsx (the page is .tsx and imports through `@/`): the Liquity V2
// map page for 0xaf87…a30e from the localhost fixture (SYNTHETIC rows in
// rails-server 2afdf042's shape), the route not served yet, an answer with
// an ownership gap, a branch's map, one transaction's map and an unread answer,
// rendered on the server and printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { LiquityRailPageTree } from "./liquity-v2-rail-map.tree.tsx";
import { LIQUITY_RAIL_UNSERVED, liquityRailAnswer } from "../../lib/liquity-v2/rail-map.ts";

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
const borrowTx = json.rows.find((r) => r.routes.some((x) => x.route === "borrow:WETH")).tx_hash;
const render = (answer, tx, branch) => renderToString(h(LiquityRailPageTree, { address: ADDRESS, answer, tx, branch }));
process.stdout.write(
  JSON.stringify({
    sample: render(sample),
    unserved: render(LIQUITY_RAIL_UNSERVED),
    ownership: render(ownership),
    branchWeth: render(sample, undefined, "weth"),
    gapBranchWeth: render(LIQUITY_RAIL_UNSERVED, undefined, "weth"),
    txBorrow: render(sample, borrowTx),
    txBranchWeth: render(sample, borrowTx, "weth"),
    unread: render(null),
  }),
);
