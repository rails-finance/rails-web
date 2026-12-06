// Run by scripts/test/compound-v3-base-rail-map.test.mjs through tsx (the
// page is .tsx and imports through `@/`): the Compound V3 Base map page from
// the fixtures (SYNTHETIC answers built to the contract), the route not
// served yet, an answer too heavy to serve, market maps, one transaction's
// map, the coverage unread and absent, and an unread answer, rendered on the
// server inside Base's chain and printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { CompoundV3RailPageTree } from "./compound-v3-rail-map.tree.tsx";
import { COMPOUND_V3_RAIL_UNSERVED, compoundV3FixtureRead } from "../../lib/compound-v3/rail-map-fixture.ts";
import { COMPOUND_V3_BASE_RAIL } from "../../lib/compound-v3/rail-map-family.ts";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/compound-v3-base-rail-map/${name}.json`, import.meta.url), "utf8"));
const read = (name) => compoundV3FixtureRead(fixture(name), COMPOUND_V3_BASE_RAIL);
const render = (name, opts = {}) =>
  renderToString(
    h(CompoundV3RailPageTree, {
      address: fixture(name === "unserved" ? "borrower" : name).address ?? "0x982c000000000000000000000000000000000007",
      read: name === "unserved" ? COMPOUND_V3_RAIL_UNSERVED : opts.read ? { ...read(name), ...opts.read } : read(name),
      tx: opts.tx,
      market: opts.market,
      fixture: opts.fixture ?? false,
      chain: "base",
    }),
  );
const absorb = fixture("borrower").rows.find((r) => r.signals.length > 0).tx_hash;
process.stdout.write(
  JSON.stringify({
    borrower: render("borrower", { fixture: true }),
    supplier: render("supplier"),
    funded: render("funded"),
    transfers: render("transfers"),
    crossing: render("crossing"),
    unserved: render("unserved"),
    tooHeavy: render("too-heavy"),
    unread: render("error"),
    coverageNone: render("borrower", { read: { coverage: undefined } }),
    marketBorrower: render("borrower", { market: "usdc" }),
    marketSupplier: render("supplier", { market: "aero" }),
    marketFunded: render("funded", { market: "weth" }),
    txAbsorb: render("borrower", { tx: absorb }),
  }),
);
