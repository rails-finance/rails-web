// Run by scripts/test/exact-prices.test.mjs through tsx: saved events drawn as
// their cards, with the price each row holds and every price its receipts give
// as an input. Prints JSON.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const require = createRequire(import.meta.url);
const h = React.createElement;
let made = [];
const runtime = require("react/jsx-runtime");
for (const k of ["jsx", "jsxs"]) {
  const make = runtime[k];
  runtime[k] = (...args) => {
    const el = make(...args);
    made.push(el);
    return el;
  };
}
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const guard = require.resolve("server-only");
require.cache[guard] = Object.assign(new Module(guard), { filename: guard, loaded: true, exports: {} });
const saved = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));
const data = (e) => e.context.data;

const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { shiftDecimal } = await import("@/lib/utils/format");

/** A node that holds what an opened card's hook gives. */
const held = [];
const Opened = ({ use }) => {
  held.push(use());
  return null;
};
/** The price inputs of every receipt that drawing `node` makes. */
const pricesOf = (node) => {
  made = [];
  held.length = 0;
  renderToStaticMarkup(h(PageFixtureProvider, { value: { name: "exact-prices" } }, node));
  const out = [];
  const seen = new Set();
  const walk = (x) => {
    if (x == null || typeof x !== "object" || seen.has(x)) return;
    seen.add(x);
    for (const [k, v] of Object.entries(x)) {
      if (k === "_owner") continue;
      if (k === "inputs" && Array.isArray(v))
        out.push(
          ...v
            .filter((i) => /price/i.test(String(i.label)) && /^\$?[\d,.]+( \S+)?$/.test(String(i.value)))
            .map((i) => ({
              label: i.label,
              dollars: String(i.value).startsWith("$"),
              value: i.value.replace(/[$,]/g, "").split(" ")[0],
              note: i.note ?? "",
            })),
        );
      else walk(v);
    }
  };
  for (const el of made) walk(el.props);
  held.forEach(walk);
  return out;
};
const out = {};
const PRICE_NOTE = /Spotter|Spot|OSM|Vat/;
// A "$" price is the one a dollar receipt multiplies by, as its card shows it.
// Maker's price input alone has every digit after its "$".
const add = (family, event, exact, node) =>
  (out[family] ??= []).push({
    event: event.id,
    exact,
    prices: pricesOf(node).filter((p) => !p.dollars || PRICE_NOTE.test(p.note)),
  });

// The saved Ebisu rows hold the index's own strings.
{
  const { buildEbisuTimeline } = await import("@/lib/sources/api/ebisu-timeline");
  const { EbisuEventCard } = await import("@/components/protocol/ebisu/ebisu-event-card");
  const f = saved("liquity-flows-ebisu-redist");
  for (const e of buildEbisuTimeline(f.rows, f.collateralType, f.troveId).events) {
    const row = f.rows.find((r) => r.tx_hash === e.txHash && r.price_usd != null);
    // A redemption states the price its log emitted.
    if (row)
      add(
        "ebisu",
        e,
        data(e).priceAtBlock.source === "redemption-event-price"
          ? shiftDecimal(row.redemption_branch_price, 18)
          : row.price_usd,
        h(EbisuEventCard, { event: e, isLast: false, eventNumber: 1 }),
      );
  }
}

/** A saved event whose price was kept as a number, given digits past a double's. */
const withDigits = (e, key, price) => {
  const exact =
    `${price}${String(price).includes(".") ? "" : "."}`.padEnd(String(Math.trunc(price)).length + 18, "0") + "7";
  const d = { ...data(e), [key]: { ...data(e)[key], exact } };
  return { exact, event: { ...e, context: { ...e.context, data: d } } };
};
const eventsOf = (name) => {
  const f = saved(name);
  return f.events ?? f.fixtures.flatMap((x) => x.events ?? x.timeline.events);
};
{
  const { useLiquityV1Opened } = await import("@/components/protocol/liquity-v1/liquity-v1-event-detail");
  const { useMakerOpened } = await import("@/components/protocol/makerdao/makerdao-cells");
  const v1 = (e) =>
    useLiquityV1Opened({ ctx: data(e), txHash: e.txHash, blockNumber: e.blockNumber, wallet: e.wallet });
  const maker = (e) => {
    const { urn, ilk, priceAtBlock } = data(e);
    const coords = { txHash: e.txHash, blockNumber: e.blockNumber, urn, ilk, priceExact: priceAtBlock.exact };
    return useMakerOpened(data(e), coords, e.id, undefined);
  };
  for (const [family, use, names] of [
    ["liquityV1", v1, ["liquity-flows-v1-redeemed", "liquity-flows-v1-liquidated"]],
    ["makerdao", maker, ["makerdao-flows"]],
  ])
    for (const e of names.flatMap(eventsOf)) {
      const price = data(e).priceAtBlock?.usd;
      if (price == null) continue;
      const w = withDigits(e, "priceAtBlock", price);
      add(family, e, w.exact, h(Opened, { use: () => use(w.event) }));
      add(`${family}Number`, e, null, h(Opened, { use: () => use(e) }));
    }
}
{
  const { fluidOraclePriceOf } = await import("@/lib/sources/api/fluid-timeline");
  const { FluidEventCard } = await import("@/components/protocol/fluid/fluid-event-card");
  const priceOf = (raw, col, debt) =>
    fluidOraclePriceOf(
      { price_raw: raw, oracle: "0x1", price_source: "fluid-oracle", liquidation_penalty: 100 },
      col,
      debt,
    );
  const raws = Object.values(saved("fluid-stored-prices").prices).map((p) => p.raw);
  out.fluidScale = raws.slice(0, 40).map((raw) => {
    const p = priceOf(raw, 18, 6);
    return { number: p.debtPerCol, exact: p.exact, want: shiftDecimal(raw, 15) };
  });
  const long = "2467626656462119213123456789";
  for (const e of eventsOf("fluid-flows")) {
    if (!data(e).supplySymbol || !data(e).borrowSymbol) continue;
    const at = priceOf(long, 18, 18);
    const event = { ...e, context: { ...e.context, data: { ...data(e), oraclePriceAtBlock: at } } };
    add("fluid", e, at.exact, h(FluidEventCard, { event, isLast: false, eventNumber: 1 }));
  }
}
{
  const { priceOperand } = await import("@/lib/shared/price-operand");
  const price = 2641.6518652864827;
  const exact = "2641.6518652864827144";
  out.operand = {
    exact: priceOperand(price, exact, { note: "at block", unit: "USDC" }),
    number: priceOperand(price, undefined, { note: "at block" }),
    other: priceOperand(2700.5, exact),
  };
}
console.log(JSON.stringify(out));
