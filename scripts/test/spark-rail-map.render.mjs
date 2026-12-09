// Run by scripts/test/spark-rail-map.test.mjs and rail-map.test.mjs through
// tsx (the page is .tsx and imports through `@/`): the SparkLend map page
// from the fixtures (SYNTHETIC answers built to the contract), the route not
// served yet, an answer too heavy to serve, a reserve's map, one
// transaction's map and an unread answer, rendered on the server and
// printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { SparkRailFamilyTree, SparkRailPageTree } from "./spark-rail-map.tree.tsx";
import { sparkFixtureRead } from "../../lib/spark/rail-map-fixture.ts";
import { AAVE_RAIL_UNSERVED } from "../../lib/aave-v3/rail-map.ts";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/spark-rail-map/${name}.json`, import.meta.url), "utf8"));
const json = fixture("borrower");
const read = (name) => sparkFixtureRead(fixture(name));
const borrower = read("borrower");
const unserved = { answer: AAVE_RAIL_UNSERVED, tokens: {}, roster: json._markets };
const liquidation = json.rows.find((r) => r.signals.length > 0).tx_hash;
const delegate = fixture("delegate");
const render = (r, tx, reserve, address = json.address) =>
  renderToString(h(SparkRailFamilyTree, { address, read: r, tx, reserve }));
// The map page: the one map (ui-jobs 998).
const page = (r, tx, address = json.address, fx = false) =>
  renderToString(h(SparkRailPageTree, { address, read: r, tx, fixture: fx }));
process.stdout.write(
  JSON.stringify({
    sample: render(borrower, undefined, undefined, json.address),
    supplier: render(read("supplier"), undefined, undefined, fixture("supplier").address),
    delegate: render(read("delegate"), undefined, undefined, delegate.address),
    settings: render(read("settings"), undefined, undefined, fixture("settings").address),
    transfers: render(read("transfers"), undefined, undefined, fixture("transfers").address),
    unserved: render(unserved),
    tooHeavy: render(read("too-heavy")),
    reserveSparkWeth: render(borrower, undefined, "spark-weth"),
    reserveSparkDai: render(borrower, undefined, "spark-dai"),
    reserveSparkUsdt: render(read("delegate"), undefined, "spark-usdt", delegate.address),
    gapReserveSparkWeth: render(unserved, undefined, "spark-weth"),
    txLiquidation: render(borrower, liquidation),
    txReserveSparkWeth: render(borrower, liquidation, "spark-weth"),
    txGateway: render(
      read("supplier"),
      fixture("supplier").rows.find((r) =>
        r.routes.some((x) => x.legs.some((l) => l.action === "withdraw_via_gateway")),
      ).tx_hash,
      undefined,
      fixture("supplier").address,
    ),
    unread: render(read("error")),
    pageSample: page(borrower, undefined, json.address, true),
    pageSupplier: page(read("supplier"), undefined, fixture("supplier").address),
    pageDelegate: page(read("delegate"), undefined, delegate.address),
    pageUnserved: page(unserved),
    pageTooHeavy: page(read("too-heavy")),
    pageUnread: page(read("error")),
  }),
);
