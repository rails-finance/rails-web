// Run by scripts/test/compound-v3-arbitrum-rail-map.test.mjs through tsx (the
// page is .tsx and imports through `@/`): the Compound V3 Arbitrum map page
// from the fixtures (SYNTHETIC answers the route gave for made-up logs), an
// address Rails has not read, an answer too heavy to serve, an unconfirmed
// history, market maps, one transaction's map and an unread answer, rendered
// on the server inside Arbitrum's chain and printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { CompoundV3RailPageTree } from "./compound-v3-rail-map.tree.tsx";
import { compoundV3FixtureRead } from "../../lib/compound-v3/rail-map-fixture.ts";
import { COMPOUND_V3_ARBITRUM_RAIL } from "../../lib/compound-v3/rail-map-family.ts";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/compound-v3-arbitrum-rail-map/${name}.json`, import.meta.url), "utf8"));
const read = (name) => compoundV3FixtureRead(fixture(name), COMPOUND_V3_ARBITRUM_RAIL);
const render = (name, opts = {}) =>
  renderToString(
    h(CompoundV3RailPageTree, {
      address: fixture(name).address ?? "0x963a000000000000000000000000000000000007",
      read: opts.read ?? read(name),
      tx: opts.tx,
      market: opts.market,
      fixture: opts.fixture ?? false,
      chain: "arbitrum",
    }),
  );
const absorb = fixture("borrower").rows.find((r) => r.signals.length > 0).tx_hash;
const noNote = () => {
  const j = fixture("borrower");
  const { events_note, ...served } = j.served_thru_block;
  return compoundV3FixtureRead({ ...j, served_thru_block: served }, COMPOUND_V3_ARBITRUM_RAIL);
};
process.stdout.write(
  JSON.stringify({
    borrower: render("borrower", { fixture: true }),
    supplier: render("supplier"),
    funded: render("funded"),
    crossing: render("crossing"),
    notStored: render("not-stored"),
    tooHeavy: render("too-heavy"),
    unconfirmed: render("unconfirmed"),
    unread: render("error"),
    noNote: render("borrower", { read: noNote() }),
    marketBorrower: render("borrower", { market: "usdc" }),
    marketSupplier: render("supplier", { market: "usdce" }),
    marketFunded: render("funded", { market: "weth" }),
    txAbsorb: render("borrower", { tx: absorb }),
  }),
);
