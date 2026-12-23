// Run by scripts/test/compound-v2-position-page.test.mjs through tsx (the notice
// is .tsx and imports through `@/`): the notice over one account under each
// live read, rendered on the server and printed as JSON.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";

// The strings files (content/<protocol>/*.yaml), parsed as the app's loader
// parses them (scripts/yaml-loader.cjs); tsx requires them.
const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { CompoundV2AccountNotice } = await import(
  "../../components/protocol/compound-v2/compound-v2-account-notice.tsx"
);

const { position: view, chain } = JSON.parse(
  readFileSync(new URL("../fixtures/compound-v2-position-page/sample.json", import.meta.url), "utf8"),
);
// React splits a text node at each inserted value with a comment.
const render = (live, v = view) =>
  renderToString(h(CompoundV2AccountNotice, { view: v, live })).replaceAll("<!-- -->", "");
/** The live read with each market changed. */
const each = (change, rest = {}) => ({
  ...chain,
  ...rest,
  markets: chain.markets.map((m) => ({ ...m, ...change(m) })),
});
const noDebt = () => ({ borrowUnderlying: 0, borrowBalanceRaw: "0" });
const unpriced = (...markets) => ({
  ...view,
  priceByMarket: Object.fromEntries(Object.entries(view.priceByMarket).filter(([m]) => !markets.includes(m))),
});
process.stdout.write(
  JSON.stringify({
    healthy: render(chain),
    waiting: render(null),
    failed: render("failed"),
    failedNoDebt: render("failed", { ...view, borrows: [] }),
    stale: render({ ...chain, chainStale: true }),
    past: render({ ...chain, liquidityUsd: 0, shortfallUsd: 1234, healthReplica: 0.9 }),
    deprecated: render(each((m) => (m.market === "usdc" ? { market: "usdt", symbol: "USDT" } : {}))),
    idle: render(each(noDebt)),
    supplyOnly: render(each(() => ({ ...noDebt(), entered: false }), { liquidityUsd: 0 })),
    unentered: render(each((m) => (m.market === "wbtc" ? { entered: false } : {}))),
    disabled: render(each((m) => (m.market === "wbtc" ? { collateralDisabled: true, collateralFactor: 0 } : {}))),
    earnsNothing: render(each(() => ({ supplyApr: 0 }))),
    earnsNothingDeprecated: render(
      each((m) => ({ supplyApr: 0, ...(m.supplyUnderlying > 0 ? { market: "zrx" } : {}) })),
    ),
    oneUnpriced: render(chain, unpriced("dai")),
    twoUnpriced: render(chain, unpriced("dai", "eth")),
    closed: render("failed", { ...view, status: "liquidated" }),
  }),
);
