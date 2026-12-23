// Run by scripts/test/compound-v3-position-page.test.mjs through tsx (the notice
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
const { CompoundAccountNotice } = await import("../../components/protocol/compound/compound-account-notice.tsx");

const { position, chain } = JSON.parse(
  readFileSync(new URL("../fixtures/compound-v3-position-page/sample.json", import.meta.url), "utf8"),
);
const priceByAddress = { [position.base.address]: chain.basePrice };
for (const c of chain.collateral) priceByAddress[c.address] = c.price;
const view = { ...position, priceByAddress, priceBlock: chain.blockNumber };
const render = (live, v = view) => renderToString(h(CompoundAccountNotice, { view: v, live }));
const unpriced = (n) => {
  const left = { ...priceByAddress };
  for (const c of chain.collateral.slice(0, n)) delete left[c.address];
  return { ...view, priceByAddress: left };
};
process.stdout.write(
  JSON.stringify({
    healthy: render(chain),
    waiting: render(null),
    failed: render("failed"),
    past: render({ ...chain, isLiquidatable: true, isBorrowCollateralized: false }),
    over: render({ ...chain, isBorrowCollateralized: false }),
    idle: render({ ...chain, borrowBalanceRaw: "0", debtValue: 0, healthFactor: null }),
    deprecated: render({
      ...chain,
      collateral: chain.collateral.map((c, i) => (i === 0 ? { ...c, borrowCollateralFactor: 0 } : c)),
    }),
    oneUnpriced: render(chain, unpriced(1)),
    twoUnpriced: render(chain, unpriced(2)),
    closed: render("failed", { ...view, status: "closed" }),
  }),
);
