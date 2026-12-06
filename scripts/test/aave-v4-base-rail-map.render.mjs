// Run by scripts/test/aave-v4-base-rail-map.test.mjs through tsx (the page
// is .tsx and imports through `@/`): the Aave V4 Base map page from the
// fixtures (SYNTHETIC answers built to the contract), the route not served
// yet, an answer too heavy to serve, reserve maps, one transaction's map and
// an unread answer, rendered on the server and printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { AaveV4RailPageTree } from "./aave-v4-rail-map.tree.tsx";
import { AAVE_V4_RAIL_UNSERVED, aaveV4FixtureRead } from "../../lib/aave-v4/rail-map-fixture.ts";
import { AAVE_V4_BASE_RAIL } from "../../lib/aave-v4/rail-map-family.ts";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/aave-v4-base-rail-map/${name}.json`, import.meta.url), "utf8"));
const read = (name) => aaveV4FixtureRead(fixture(name), AAVE_V4_BASE_RAIL);
const render = (name, opts = {}) =>
  renderToString(
    h(AaveV4RailPageTree, {
      address: fixture(name === "unserved" ? "borrower" : name).address ?? "0x9820000000000000000000000000000000000006",
      read: name === "unserved" ? AAVE_V4_RAIL_UNSERVED : opts.read ? { ...read(name), ...opts.read } : read(name),
      tx: opts.tx,
      reserve: opts.reserve,
      fixture: opts.fixture ?? false,
      chain: "base",
    }),
  );
const liquidation = fixture("borrower").rows.find((r) => r.signals.length > 0).tx_hash;
process.stdout.write(
  JSON.stringify({
    borrower: render("borrower", { fixture: true }),
    supplier: render("supplier"),
    acting: render("acting"),
    settings: render("settings"),
    unserved: render("unserved"),
    tooHeavy: render("too-heavy"),
    unread: render("error"),
    coverageNull: render("borrower", { read: { coverage: null } }),
    coverageNone: render("borrower", { read: { coverage: undefined } }),
    reserveUsdc: render("borrower", { reserve: "mag7-usdc" }),
    reserveActingUsdc: render("acting", { reserve: "mag7-usdc" }),
    reserveActingNvda: render("acting", { reserve: "mag7-nvdac" }),
    reserveSettingsAapl: render("settings", { reserve: "mag7-aaplc" }),
    txLiquidation: render("borrower", { tx: liquidation }),
  }),
);
