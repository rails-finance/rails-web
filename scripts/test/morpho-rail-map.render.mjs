// Run by scripts/test/morpho-rail-map.test.mjs and rail-map.test.mjs through
// tsx (the page is .tsx and imports through `@/`): the Morpho map page from
// the fixtures (SYNTHETIC answers built to the contract), the route not
// served yet, an answer too heavy to serve, a market's and a vault's map,
// the 24-vault bound (the liquidator's fixture),
// one transaction's map, the Lido Lend slots turned on and an unread answer,
// rendered on the server and printed as JSON.
import { createElement as h } from "react";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { MorphoRailPageTree } from "./morpho-rail-map.tree.tsx";
import { MORPHO_RAIL_UNSERVED, morphoRailAnswer } from "../../lib/morpho/rail-map-answer.ts";

const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/morpho-rail-map/${name}.json`, import.meta.url), "utf8"));
const borrower = fixture("borrower");
const vault = fixture("vault");
const read = (j) => morphoRailAnswer(j);
const render = (j, answer, tx, market) =>
  renderToString(h(MorphoRailPageTree, { address: j.address, answer, tx, market }));
const B = read(borrower);
const liquidation = borrower.rows.find((r) => r.signals.length > 0).tx_hash;
const delegated = borrower.rows.find((r) => r.footpath).tx_hash;
const slots = fixture("slots");
// Every vault's history not stored: its routes not counted, no rows on them.
const isVault = (id) => /^(deposit|withdraw):/.test(id);
const vaultUnserved = {
  ...vault,
  vaults: vault.vaults.map((v) => ({ ...v, counts: "not stored", deposits: null, withdraws: null })),
  route_totals: Object.fromEntries(Object.entries(vault.route_totals).filter(([k]) => !isVault(k))),
  rows: vault.rows.filter((r) => !r.routes.some((x) => isVault(x.id))),
  total_rows: vault.rows.filter((r) => !r.routes.some((x) => isVault(x.id))).length,
};
const liquidator = fixture("liquidator");
// The borrower's markets and the holder's vault on one map: the shared
// tests' overview (rail-map.test.mjs's Morpho family holds both).
const both = {
  ...borrower,
  markets: [...borrower.markets, ...vault.markets],
  vaults: vault.vaults,
  rows: [...borrower.rows, ...vault.rows],
  route_totals: { ...borrower.route_totals, ...vault.route_totals },
  total_rows: borrower.rows.length + vault.rows.length,
};
process.stdout.write(
  JSON.stringify({
    sample: render(both, read(both)),
    txSampleVault: render(both, read(both), vault.rows[0].tx_hash),
    borrower: render(borrower, B),
    supplier: render(fixture("supplier"), read(fixture("supplier"))),
    vault: render(vault, read(vault)),
    vaultUnserved: render(vault, read(vaultUnserved)),
    unserved: render(borrower, MORPHO_RAIL_UNSERVED),
    tooHeavy: render(fixture("too-heavy"), read(fixture("too-heavy"))),
    marketWsteth: render(borrower, B, undefined, "usdc-wsteth-86"),
    marketWbtc: render(borrower, B, undefined, "usdc-wbtc-86"),
    groupVaultSteak: render(vault, read(vault), undefined, "vault-steakusdc"),
    gapMarketWsteth: render(
      borrower,
      { ...MORPHO_RAIL_UNSERVED, markets: B.markets, routeTotals: B.routeTotals },
      undefined,
      "usdc-wsteth-86",
    ),
    txLiquidation: render(borrower, B, liquidation),
    txMarketWsteth: render(borrower, B, liquidation, "usdc-wsteth-86"),
    txDelegate: render(borrower, B, delegated),
    txVaultLiquidator: render(
      vault,
      read(vault),
      vault.rows.find((r) => r.routes.some((x) => x.id.startsWith("liquidator:"))).tx_hash,
    ),
    slots: render(slots, read(slots)),
    slotsMarket: render(slots, read(slots), undefined, "usdc-wsteth-86"),
    fixtureBanner: renderToString(h(MorphoRailPageTree, { address: borrower.address, answer: B, fixture: true })),
    fixtureOff: render(borrower, B),
    unread: render(borrower, null),
    liquidator: render(liquidator, read(liquidator)),
    liquidatorOnly: render(liquidator, read({ ...liquidator, vaults: [] })),
    // An answer with no row at all, and one whose status the map does not
    // know (still reading).
    nothing: render(
      borrower,
      read({
        ...borrower,
        markets: [],
        rows: [],
        route_totals: {},
        route_ways: {},
        signal_totals: {},
        footpaths: [],
        total_rows: 0,
      }),
    ),
    reading: render(borrower, read({ ...borrower, status: "reading", markets: [], rows: null })),
  }),
);
