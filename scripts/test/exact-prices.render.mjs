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
    prices: pricesOf(node).filter((p) => !p.dollars || (family !== "makerdaoRead" && PRICE_NOTE.test(p.note))),
  });

// The saved Ebisu rows hold the index's strings.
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
// A vault row that holds no price takes the at-block read's.
{
  const { useMakerOpened } = await import("@/components/protocol/makerdao/makerdao-cells");
  const { MakerVaultHistoryProvider, useMakerVaultHistory } = await import("@/lib/makerdao/vault-history");
  const exact = "2641.651865286482714412345678";
  const AtBlock = ({ block, children }) => {
    const ilkAt = new Map([[block, { block, priceUsd: Number(exact), priceExact: exact, mat: 1.5, dustDai: 7500 }]]);
    return h(MakerVaultHistoryProvider, { value: { ...useMakerVaultHistory(), ilkAt } }, children);
  };
  for (const e of eventsOf("makerdao-flows")
    .filter((x) => data(x).eventType === "frob")
    .slice(0, 20)) {
    const { urn, ilk } = data(e);
    const coords = { txHash: e.txHash, blockNumber: e.blockNumber, urn, ilk };
    const use = () => useMakerOpened(data(e), coords, e.id, undefined);
    // Its dollar receipts multiply by the price as shown; the price's receipt has every digit.
    add("makerdaoRead", e, exact, h(AtBlock, { block: e.blockNumber }, h(Opened, { use })));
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
// Lido Lend's oracle read, and the two families' at-block reads for a row that holds no price.
{
  const { useLidoLendOpened } = await import("@/components/protocol/lido-lend/lido-lend-event-card");
  const { lidoLendSheet } = await import("@/components/protocol/lido-lend/lido-lend-sheet");
  const { LidoLendPricesContext } = await import("@/lib/lido-lend/use-at-block");
  const { buildLidoLendTimeline } = await import("@/lib/lido-lend/rows");
  const { FIXTURE_ACCOUNTS, fixtureTimeline } = await import("@/lib/lido-lend/fixtures");
  const { WETH_WSTETH_MARKET: m } = await import("@/lib/lido-lend/deployment");
  const { lidoLendView } = await import("@/lib/lido-lend/view");
  const raw = "1204567891234567891234567891234567891";
  for (const e of buildLidoLendTimeline(fixtureTimeline(FIXTURE_ACCOUNTS.borrower)).events) {
    const c = lidoLendView(data(e), m);
    if (!(Number(c.debtAfter) > 0) || !(Number(c.collateralAfter) > 0)) continue;
    const block = e.blockNumber;
    const coords = { txHash: e.txHash, blockNumber: block, marketId: m.id, account: e.wallet };
    const read = { marketId: m.id, block, priceBlock: block - 1, priceRaw: raw, price: Number(raw) / 1e36 };
    let chip;
    const use = () => {
      const opened = useLidoLendOpened(m, coords, (at) =>
        lidoLendSheet({ row: data(e), steps: [], m, coords, label: e.actionLabel }, at),
      );
      chip = opened.price.prices[0].value;
      return opened;
    };
    const exact = shiftDecimal(raw, 36);
    add("lidoLend", e, exact, h(LidoLendPricesContext, { value: { [block]: read } }, h(Opened, { use })));
    (out.lidoChips ??= []).push([chip, exact]);
  }
}
{
  const { liquityV1EventPriceExact: exactOf } = await import(
    "@/components/protocol/liquity-v1/liquity-v1-event-detail"
  );
  const read = { priceUsd: 2641.6518652864827, priceExact: "2641.6518652864827144" };
  out.v1Read = {
    read: exactOf({}, read),
    row: exactOf({ priceAtBlock: { usd: 2700.5, exact: "2700.5" } }, read),
    rowNumber: exactOf({ priceAtBlock: { usd: 2700.5 } }, read) ?? null,
    kept: exactOf({}, { priceUsd: 2641.6 }) ?? null,
  };
}
{
  const { priceOperand } = await import("@/lib/shared/price-operand");
  const price = 2641.6518652864827;
  const exact = "2641.6518652864827144";
  out.operand = {
    exact: priceOperand(price, exact, { note: "at block", unit: "USDC" }),
    number: priceOperand(price, undefined, { note: "at block" }),
    other: priceOperand(2700.5, exact),
    short: priceOperand(12.5, null, { note: "at block" }),
    zero: priceOperand(0),
  };
}
{
  // A Trove's panel inputs, from integers whose doubles print fewer digits.
  const { settleTrove } = await import("@/lib/sources/chain/liquity-fork-settle");
  const { forkRoomToBorrow, liquityForkPanelColumns } = await import(
    "@/components/protocol/liquity-fork/liquity-fork-risk-slot"
  );
  const n = BigInt;
  const b = { key: "susde", symbol: "sUSDe", decimals: 18, mcr: 1.15, ccr: 1.2, scr: 1.1 };
  const chain = settleTrove({ protocol: "ebisu", debtSymbol: "ebUSD", branches: { susde: b } }, b, "7", {
    blockNumber: 1,
    fetched: [n("1218500000000000001"), false],
    lastGood: null,
    data: {
      entireDebt: n("1234567890123450000123"),
      entireColl: n("2000000000000000000001"),
      redistBoldDebtGain: n(0),
      redistCollGain: n(0),
      accruedInterest: n(0),
      recordedDebt: n("1230000000000000000001"),
      annualInterestRate: n("41000000000000001"),
      accruedBatchManagementFee: n(0),
    },
    statusNum: 1,
    branchDebtRaw: null,
    branchCollRaw: null,
    icrRaw: n("2000000000000000000"),
    walk: null,
    entireDebtOf: () => null,
    lastZombieId: null,
  });
  const inputs = {};
  const walk = (x) => {
    if (x == null || typeof x !== "object") return;
    if (Array.isArray(x.info?.inputs)) for (const i of x.info.inputs) inputs[i.label] = [i.value, i.note ?? ""];
    if (Array.isArray(x)) x.forEach(walk);
    else for (const k of ["props", "children", "value"]) walk(x[k]);
  };
  walk([liquityForkPanelColumns(chain), forkRoomToBorrow(chain)]);
  out.trovePanel = inputs;
}
console.log(JSON.stringify(out));
