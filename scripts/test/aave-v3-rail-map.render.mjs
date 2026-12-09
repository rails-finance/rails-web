// Run by scripts/test/aave-v3-rail-map.test.mjs and rail-map.test.mjs
// through tsx (the page is .tsx and imports through `@/`): the Aave V3 map
// page from the fixtures (SYNTHETIC answers built to the contract), the
// route not served yet, an answer too heavy to serve, a reserve's map, one
// transaction's map and an unread answer, rendered on the server and
// printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { AaveRailFamilyTree, AaveRailPageTree } from "./aave-v3-rail-map.tree.tsx";
import { AAVE_RAIL_UNSERVED, aaveRailAnswer } from "../../lib/aave-v3/rail-map.ts";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/aave-v3-rail-map/${name}.json`, import.meta.url), "utf8"));
const json = fixture("sample");
const read = (j) => ({ answer: aaveRailAnswer(j), tokens: j._tokens ?? {}, roster: j._markets ?? null });
const sample = read(json);
const heavy = read(fixture("too-heavy"));
const unserved = { answer: AAVE_RAIL_UNSERVED, tokens: {}, roster: json._markets };
const liquidation = json.rows.find((r) => r.signals.length > 0).tx_hash;
const render = (r, tx, reserve) =>
  renderToString(h(AaveRailFamilyTree, { address: json.address, read: r, tx, reserve }));
// The map page: the one map (ui-jobs 998).
const page = (r, tx, fixture) => renderToString(h(AaveRailPageTree, { address: json.address, read: r, tx, fixture }));
process.stdout.write(
  JSON.stringify({
    sample: render(sample),
    unserved: render(unserved),
    tooHeavy: render(heavy),
    reserveCoreWeth: render(sample, undefined, "core-weth"),
    reserveCoreUsdc: render(sample, undefined, "core-usdc"),
    reserveCoreWsteth: render(sample, undefined, "core-wsteth"),
    gapReserveCoreWeth: render(unserved, undefined, "core-weth"),
    txLiquidation: render(sample, liquidation),
    txReserveCoreWeth: render(sample, liquidation, "core-weth"),
    txTransfer: render(sample, json.rows.find((r) => r.routes.some((x) => x.id === "transfers")).tx_hash),
    txDelegate: render(sample, json.rows.find((r) => r.footpath).tx_hash),
    unread: render(null),
    pageSample: page(sample, undefined, "sample"),
    pageUnserved: page(unserved),
    pageTooHeavy: page(heavy),
    pageTxLiquidation: page(sample, liquidation),
    pageUnread: page(null),
  }),
);
