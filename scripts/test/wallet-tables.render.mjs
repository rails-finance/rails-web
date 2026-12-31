// Run by scripts/test/wallet-tables.test.mjs through tsx: each protocol of the
// wallet page's `protocols` sample, drawn alone as its page draws it. Prints the
// markup by protocol.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { WalletView } = await import("@/components/wallet/wallet-view");
const h = React.createElement;

const read = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/wallet-page/${name}.json`, import.meta.url), "utf8"));
const sample = read("protocols");
const troves = read("troves");
const router = { back() {}, forward() {}, refresh() {}, push() {}, replace() {}, prefetch() {} };

function page(protocol, positions, from = sample) {
  const read = { ...from.read, protocol, positions };
  const props = { ...from, read, cow: null, liquidity: null, notRead: [], back: null };
  return renderToStaticMarkup(
    h(
      AppRouterContext.Provider,
      { value: router },
      h(
        PathnameContext.Provider,
        { value: `/wallet/${from.address}` },
        h(SearchParamsContext.Provider, { value: new URLSearchParams({ protocol }) }, h(WalletView, props)),
      ),
    ),
  );
}

const of = (slug) => sample.read.positions.filter((p) => p.family === slug);
const aave = of("aave-v3");
// The ended vault with these highest amounts.
const [ended] = of("makerdao").filter((p) => p.status === "closed");
const peaked = (peak) => page("makerdao", [{ ...ended, card: { ...ended.card, row: { ...ended.card.row, peak } } }]);
process.stdout.write(
  JSON.stringify({
    pages: Object.fromEntries(sample.read.held.map(({ slug }) => [slug, page(slug, of(slug))])),
    // The same account on Ethereum, held to nothing by a later read, and on Base.
    emptied: page("aave-v3", [{ ...aave[0], headRead: "stored", closedSince: { block: 26_723_900 } }]),
    base: page("aave-v3", [{ ...aave[0], chain: 8453, card: { ...aave[0].card, lane: "base" } }]),
    noDebt: peaked({ collateral: 3.1, debtDai: 0 }),
    debtUnread: peaked({ collateral: 3.1, debtDai: null }),
    noPeaks: peaked({ collateral: 0, debtDai: null }),
    passedOn: page("makerdao", [{ ...ended, status: "moved" }]),
    troves: page("liquity-v2", troves.read.positions, troves),
    noPage: page("aave-v3", [{ ...aave[0], href: null }]),
  }),
);
