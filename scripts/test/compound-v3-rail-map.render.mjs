// Run by scripts/test/compound-v3-rail-map.test.mjs through tsx (the page is
// .tsx and imports through `@/`): the Compound V3 map page from the fixtures
// (SYNTHETIC answers built to the contract), the route not served yet, an
// answer too heavy to serve, market maps, one transaction's map and an
// unread answer, rendered on the server and printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { CompoundV3RailPageTree } from "./compound-v3-rail-map.tree.tsx";
import { COMPOUND_V3_RAIL_UNSERVED, compoundV3FixtureRead } from "../../lib/compound-v3/rail-map-fixture.ts";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/compound-v3-rail-map/${name}.json`, import.meta.url), "utf8"));
const read = (name) => compoundV3FixtureRead(fixture(name));
const render = (name, opts = {}) =>
  renderToString(
    h(CompoundV3RailPageTree, {
      address:
        opts.address ??
        fixture(name === "unserved" ? "borrower" : name).address ??
        "0x963000000000000000000000000000000000c307",
      read: name === "unserved" ? COMPOUND_V3_RAIL_UNSERVED : read(name),
      tx: opts.tx,
      market: opts.market,
      fixture: opts.fixture ?? false,
    }),
  );
const absorb = fixture("borrower").rows.find((r) => r.signals.length > 0).tx_hash;
process.stdout.write(
  JSON.stringify({
    borrower: render("borrower", { fixture: true }),
    supplier: render("supplier"),
    acting: render("acting"),
    transfers: render("transfers"),
    crossing: render("crossing"),
    unserved: render("unserved"),
    tooHeavy: render("too-heavy"),
    unread: render("error"),
    marketBorrower: render("borrower", { market: "usdc" }),
    marketActing: render("acting", { market: "usdc" }),
    marketTransfers: render("transfers", { market: "usdc" }),
    txAbsorb: render("borrower", { tx: absorb }),
  }),
);
