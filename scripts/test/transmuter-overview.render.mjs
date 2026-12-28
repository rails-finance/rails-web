// Run by scripts/test/transmuter-overview.test.mjs through tsx (the parts are
// .tsx and import through `@/`): a Transmuter position's overview figures while
// it vests, once matured, claimed early and claimed with no payout read,
// printed as JSON.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";
import { renderToString } from "react-dom/server";

globalThis.React = React;
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
const { transmuterPositionSlots, transmuterMaturityEstimate } = await import(
  "../../components/protocol/alchemix/transmuter-position-card.tsx"
);
const { computeTransmuterEconomics } = await import("../../lib/alchemix/transmuter-economics.ts");
const { transmuterMaturityProv } = await import("../../lib/alchemix/transmuter-provenance.ts");

const file = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/transmuter-position-page/${name}.json`, import.meta.url), "utf8"));
const NOW = Date.UTC(2026, 11, 28);
const open = file("sample").position;
const done = file("position").position;
const matured = {
  ...open,
  maturity: { ...open.maturity, matured: true, blocksRemaining: 0, referenceBlock: open.maturity.maturationBlock + 7 },
};
const unread = { ...done, claim: { ...done.claim, claimed: null } };

const text = (node) =>
  renderToString(React.createElement(React.Fragment, null, node))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const figures = (p) => {
  const coords = { chainId: 1, lineKey: p.lineKey, tokenId: p.nftId };
  const estimate = transmuterMaturityEstimate(p, NOW);
  const s = transmuterPositionSlots({
    p,
    deposit: {
      key: "deposited",
      symbol: "alUSD",
      amount: 1,
      exact: "1",
      usd: null,
      prov: { kind: "chain", summary: "" },
    },
    lines: computeTransmuterEconomics(p, { stake: coords, claim: p.claim ? coords : null }),
    vested: p.claim
      ? null
      : { key: "vested", symbol: "alUSD", amount: 1, exact: "1", usd: null, prov: { kind: "chain", summary: "" } },
    maturity: {
      estimate,
      prov: transmuterMaturityProv(p.maturity.startBlock, p.maturity.maturationBlock, coords, estimate),
    },
    worth: null,
    term: null,
    depositedOn: "20 Sep 2026",
  });
  return Object.fromEntries(
    [...s.heads, ...s.panel.flat()].map((r) => [
      r.id,
      { label: r.label, ...(r.unavailable ? { unread: r.unavailable } : { text: text(r.value) }) },
    ]),
  );
};

console.log(
  JSON.stringify({ vesting: figures(open), matured: figures(matured), early: figures(done), unread: figures(unread) }),
);
