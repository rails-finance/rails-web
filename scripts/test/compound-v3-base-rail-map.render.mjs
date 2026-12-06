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
// The balances unread right now: the server lists balances-unavailable.
const UNAVAILABLE =
  "Rails could not read the balances right now, so how each base event splits between repaying, supplying, withdrawing and borrowing is worked from the amounts alone.";
const unavailable = (note = true) => {
  const j = fixture("crossing");
  const { events_note, ...served } = j.served_thru_block;
  const ids = j.not_counted.filter((x) => x !== "unread-balance");
  const { "unread-balance": _, ...reasons } = j.not_counted_reason;
  return compoundV3FixtureRead(
    {
      ...j,
      served_thru_block: {
        ...served,
        // The server's note drops the balances clause.
        ...(note ? { events_note: `The map reads the Comets' events on Base through block ${served.events}.` } : {}),
        unread_balance_rows: null,
      },
      not_counted: [...ids, "balances-unavailable"],
      not_counted_reason: { ...reasons, "balances-unavailable": UNAVAILABLE },
    },
    COMPOUND_V3_BASE_RAIL,
  );
};
process.stdout.write(
  JSON.stringify({
    borrower: render("borrower", { fixture: true }),
    supplier: render("supplier"),
    funded: render("funded"),
    transfers: render("transfers"),
    crossing: render("crossing"),
    unserved: render("unserved"),
    tooHeavy: render("too-heavy"),
    // Past the gate a transaction's answer is too heavy too, with no rows.
    tooHeavyTx: render("too-heavy", {
      tx: fixture("borrower").rows[0].tx_hash,
      read: compoundV3FixtureRead(
        { ...fixture("too-heavy"), tx: fixture("borrower").rows[0].tx_hash },
        COMPOUND_V3_BASE_RAIL,
      ),
    }),
    unread: render("error"),
    coverageNone: render("borrower", { read: { coverage: undefined } }),
    unavailable: render("crossing", { read: unavailable() }),
    unavailableNoNote: render("crossing", { read: unavailable(false) }),
    marketBorrower: render("borrower", { market: "usdc" }),
    marketSupplier: render("supplier", { market: "aero" }),
    marketFunded: render("funded", { market: "weth" }),
    txAbsorb: render("borrower", { tx: absorb }),
  }),
);
