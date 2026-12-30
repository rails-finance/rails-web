// Run by scripts/test/held-unread.test.mjs through tsx: the totals' line of a saved
// deposit, read and in each unread case. Prints them as JSON.
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { FlowsTotalsBullets, flowsTotals } from "@/components/shared/lifetime-flows-busy";
import { spDepositFlows } from "@/lib/liquity-v2/sp-flow-timelines";
import { depositLifetime, depositNow } from "@/lib/liquity-v2/sp-math";
import { buildFlowModel } from "@/lib/shared/flows-timeline";

const f = JSON.parse(readFileSync("scripts/fixtures/liquity-v2-sp-page/open.json", "utf8"));
const rows = [...f.timeline.rows].reverse();
const said = (over, of = rows) => {
  const now = depositNow(depositLifetime(f.timeline.position), f.chain);
  const o = { open: true, now, nowSec: f.capturedAt, liquidations: f.liquidations, ...over };
  const model = buildFlowModel(spDepositFlows(f.collateralType, of, o).timeline);
  return renderToStaticMarkup(h("ul", null, h(FlowsTotalsBullets, { t: flowsTotals(model, null) })))
    .replace(/<[^>]+>/g, "")
    .replace(/^•/, "")
    .replace(/Turned over.*$/, "");
};

console.log(
  JSON.stringify({
    read: said({}),
    unread: said({ now: null, liquidations: null }),
    yield: said({ now: null }),
    none: said({ now: null, liquidations: null }, rows.slice(0, 1)),
  }),
);
