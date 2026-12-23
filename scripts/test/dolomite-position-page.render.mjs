// Run by scripts/test/dolomite-position-page.test.mjs through tsx (the notice
// and the overview are .tsx and import through `@/`): the notice over one
// account under each live read, and the overview over the same account,
// rendered on the server and printed as JSON.
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";

const { DolomiteAccountNotice } = await import("../../components/protocol/dolomite/dolomite-account-notice.tsx");
const { viewFromSummary } = await import("../../components/protocol/dolomite/dolomite-position-card.tsx");
const { dolomiteRiskRows } = await import("../../components/protocol/dolomite/dolomite-risk-slot.tsx");

const { position, chain } = JSON.parse(
  readFileSync(new URL("../fixtures/dolomite-position-page/sample.json", import.meta.url), "utf8"),
);
const view = viewFromSummary(position);
// React splits a text node at each inserted value with a comment.
const render = (live, v = view, actedByOther = false) =>
  renderToString(h(DolomiteAccountNotice, { view: v, live, actedByOther })).replaceAll("<!-- -->", "");
const lends = (c) => ({
  ...c,
  balances: c.balances.filter((b) => b.wei > 0),
  adjBorrowValueUsd: 0,
  collateralization: null,
});
const plain = { ...chain, balances: chain.balances.map((b) => ({ ...b, marginPremium: 0 })) };
const under = (c) => ({ ...c, collateralization: c.requiredCollateralization - 0.01 });
const override = (required) => ({
  ...plain,
  requiredCollateralization: required,
  override: { active: true, marginRatio: required - 1, liquidationSpread: 0.04 },
});
const unpriced = (...ids) => ({
  ...view,
  priceByMarket: Object.fromEntries(Object.entries(view.priceByMarket).filter(([m]) => !ids.includes(Number(m)))),
});
process.stdout.write(
  JSON.stringify({
    sample: render(chain),
    plain: render(plain),
    waiting: render(null),
    failed: render("failed"),
    failedNoDebt: render("failed", { ...view, borrows: [] }),
    stale: render({ ...chain, chainStale: true }),
    past: render(under(plain)),
    pastOverride: render(under(override(1.1111))),
    override: render(override(1.1111)),
    overrideSameLine: render(override(1 + chain.marginRatio)),
    lends: render(lends(plain), { ...view, borrows: [] }),
    status: render({ ...plain, accountStatus: 1, accountStatusLabel: "Liquid" }),
    vapor: render({ ...plain, accountStatus: 2, accountStatusLabel: "Vapor" }),
    operated: render(plain, view, true),
    oneUnpriced: render(plain, unpriced(view.supplies[0].marketId)),
    closed: render("failed", { ...view, status: "liquidated" }),
    rows: dolomiteRiskRows(chain).map((r) => ({ id: r.id, tip: r.tip })),
    chain,
  }),
);
