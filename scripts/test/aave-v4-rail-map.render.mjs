// Run by scripts/test/aave-v4-rail-map.test.mjs through tsx (the page is
// .tsx and imports through `@/`): the Aave V4 map page from the fixtures
// (SYNTHETIC answers built to the contract), the route not served yet, an
// answer too heavy to serve, reserve maps, one transaction's map and an
// unread answer, rendered on the server and printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { AaveV4RailPageTree } from "./aave-v4-rail-map.tree.tsx";
import { AAVE_V4_RAIL_UNSERVED, aaveV4FixtureRead } from "../../lib/aave-v4/rail-map-fixture.ts";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/aave-v4-rail-map/${name}.json`, import.meta.url), "utf8"));
const read = (name) => aaveV4FixtureRead(fixture(name));
const render = (name, opts = {}) =>
  renderToString(
    h(AaveV4RailPageTree, {
      address:
        opts.address ??
        fixture(name === "unserved" ? "borrower" : name).address ??
        "0x9630000000000000000000000000000000000006",
      read: name === "unserved" ? AAVE_V4_RAIL_UNSERVED : read(name),
      tx: opts.tx,
      reserve: opts.reserve,
      fixture: opts.fixture ?? false,
    }),
  );
const liquidation = fixture("borrower").rows.find((r) => r.signals.length > 0).tx_hash;
process.stdout.write(
  JSON.stringify({
    borrower: render("borrower", { fixture: true }),
    supplier: render("supplier"),
    acting: render("acting"),
    settings: render("settings"),
    twins: render("twins"),
    unserved: render("unserved"),
    tooHeavy: render("too-heavy"),
    unread: render("error"),
    reserveMainUsdc: render("borrower", { reserve: "main-usdc" }),
    reserveActingUsdc: render("acting", { reserve: "main-usdc" }),
    reserveActingWsteth: render("acting", { reserve: "main-wsteth" }),
    reserveSettingsWsteth: render("settings", { reserve: "main-wsteth" }),
    reserveTwin: render("twins", { reserve: "bluechip-usdc-r7" }),
    txLiquidation: render("borrower", { tx: liquidation }),
  }),
);
