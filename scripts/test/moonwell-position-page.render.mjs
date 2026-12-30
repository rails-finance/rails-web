// Run by scripts/test/moonwell-position-page.test.mjs through tsx (the notice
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
const { MoonwellAccountNotice } = await import("../../components/protocol/moonwell/moonwell-account-notice.tsx");

const { position: view, chain } = JSON.parse(
  readFileSync(new URL("../fixtures/moonwell-position-page/sample.json", import.meta.url), "utf8"),
);
// React splits a text node at each inserted value with a comment.
const render = (live, v = view) =>
  renderToString(h(MoonwellAccountNotice, { view: v, live })).replaceAll("<!-- -->", "");
/** The live read with each market changed. */
const each = (change, rest = {}) => ({
  ...chain,
  ...rest,
  markets: chain.markets.map((m) => ({ ...m, ...change(m) })),
});
const noDebt = () => ({ borrowUnderlying: 0, borrowBalanceRaw: "0" });
const symbolAt = Object.fromEntries([...view.supplies, ...view.borrows].map((r) => [r.address, r.symbol]));
const unpriced = (...symbols) => ({
  ...view,
  priceByAddress: Object.fromEntries(
    Object.entries(view.priceByAddress).filter(([a]) => !symbols.includes(symbolAt[a])),
  ),
});
const noPriceAt = (...symbols) => each((m) => (symbols.includes(m.symbol) ? { priceUsd: null } : {}));
const past = JSON.parse(
  readFileSync(new URL("../fixtures/moonwell-position-page/shortfall.json", import.meta.url), "utf8"),
);
process.stdout.write(
  JSON.stringify({
    healthy: render(chain),
    waiting: render(null),
    failed: render("failed"),
    failedNoDebt: render("failed", { ...view, borrows: [] }),
    stale: render({ ...chain, chainStale: true }),
    past: render(past.chain, past.position),
    idle: render(each(noDebt, { liquidityUsd: chain.collateralCapacityUsd })),
    supplyOnly: render(each(() => ({ ...noDebt(), entered: false }), { liquidityUsd: 0 })),
    unentered: render(each((m) => (m.market === "cbbtc" ? { entered: false } : {}))),
    noFactor: render(each((m) => (m.market === "cbbtc" ? { collateralFactor: 0 } : {}))),
    earnsNothing: render(each(() => ({ supplyApr: 0 }))),
    oneUnpriced: render(noPriceAt("WETH"), unpriced("WETH")),
    twoUnpriced: render(noPriceAt("WETH", "USDC"), unpriced("WETH", "USDC")),
    // The account's read has the price the listing's read lacks.
    priceElsewhere: render(chain, unpriced("WETH")),
    closed: render("failed", { ...view, status: "liquidated" }),
  }),
);
