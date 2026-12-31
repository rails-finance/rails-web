// Prints, for group-worths.test.mjs, the dollar rows of groups in which one
// event has no worth: Aave V4 and Polaris from their saved pages, Aave V3's and
// SparkLend's from the balances their rows hand up.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import * as React from "react";

globalThis.React = React;
const require = createRequire(import.meta.url);
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = { __esModule: true, default: parseContent(readFileSync(filename, "utf8"), filename) };
};
const guard = require.resolve("server-only");
require.cache[guard] = Object.assign(new Module(guard), { filename: guard, loaded: true, exports: {} });

const { mergeGroupSheet, mergeLaneSheet } = await import("@/components/shared/group-sheet");
const { aaveV4Sheet } = await import("@/components/protocol/aave-v4/aave-v4-event-sheet");
const { aaveGroupLanes } = await import("@/components/protocol/aave-v3/aave-family-sheet");
const { polarisSheet } = await import("@/components/protocol/polaris/polaris-sheet");
const { POLARIS_2026_08 } = await import("@/lib/polaris/deployments");
const { buildPolarisTimeline } = await import("@/lib/sources/api/polaris-timeline");

const FIXTURES = new URL("../fixtures/", import.meta.url);
const saved = (name) => JSON.parse(readFileSync(new URL(name, FIXTURES), "utf8"));
const row = (r) => ({
  key: r.key,
  amount: r.amount?.text ?? null,
  usd: r.usd?.text ?? null,
  ...(r.usd?.text === "—" ? { why: r.usd.info.summary } : {}),
});
const said = (sheet) =>
  sheet &&
  sheet.sides.map((s) => ({
    side: s.side,
    before: s.before ? row(s.before) : null,
    rows: s.rows.map(row),
    breakdown: (s.assets ?? []).map(row),
    total: s.total.text ?? s.total.none,
  }));
const carried = (sheet) => sheet.sides.map((s) => s.carry.filter((r) => r.key !== "last").map(row));
const merged = (sheets) =>
  mergeGroupSheet(
    sheets.map((sheet, i) => ({ id: `e${i}`, number: i + 1, timestamp: i, sheet })),
    "Group",
  );
const grouped = (sheets) => said(merged(sheets));

const v4 = (events) =>
  events.map((ctx, i) =>
    aaveV4Sheet({
      ctx,
      prev: events[i - 1],
      prevBlock: i,
      coord: { spokeName: "Main", blockNumber: i + 1 },
      label: "Supply",
      hf: { status: "miss" },
    }),
  );
const usd = (n) => ({ usd: n, source: "iaave-oracle" });
/** A supply of 500 USDC beside what else the account held: `other` before and after it. */
const supply = (before, after, other) => ({
  eventType: "supply",
  reserveSymbol: "USDC",
  supplyBefore: before,
  supplyAfter: after,
  price: usd(1),
  allSupplies: [{ symbol: "USDC", amount: after, price: usd(1) }, ...other],
  allDebts: [],
});
const weth = [{ symbol: "WETH", amount: "2", price: usd(2000) }];
const aaveV4 = [
  v4([supply("1000", "1500", []), supply("1510", "2010", []), supply("2020", "2520", [])]),
  // WETH is held from the third event on, with no event that brought it.
  v4([supply("1000", "1500", []), supply("1510", "2010", []), supply("2020", "2520", weth)]),
].map((sheets) => ({ carry: carried(sheets[2]), group: grouped(sheets) }));

const polaris = (events) =>
  events.map((e, i) =>
    polarisSheet(
      POLARIS_2026_08,
      e.context.data,
      { market: e.context.data.market, cdpId: e.context.data.cdpId, txHash: e.txHash, blockNumber: e.blockNumber },
      events[i - 1]?.context.data,
      events[i - 1]?.blockNumber,
    ),
  );
const gold = saved("polaris-position-page/gold.json");
const { events } = buildPolarisTimeline(POLARIS_2026_08, gold.rows, gold.market, gold.id, gold.totalEvents);
const touches = [...events].sort((a, b) => a.blockNumber - b.blockNumber).slice(9, 14);
const unpriced = (at) =>
  touches.map((e, i) => {
    if (i !== at) return e;
    const { xauUsd: _, curve: __, ...priceAtBlock } = e.context.data.priceAtBlock;
    return { ...e, context: { ...e.context, data: { ...e.context.data, priceAtBlock } } };
  });
// The first is there for the second's sheet to read its prices from.
const goldp = {
  whole: grouped(polaris(touches).slice(1)),
  one: grouped(polaris(unpriced(3)).slice(1)),
  // The event itself, and the one after it.
  alone: polaris(unpriced(3))
    .slice(3)
    .map((s) => [...said(s).flatMap((x) => x.rows), ...carried(s).flat()]),
  // Its feed was not read at all.
  noFeed: said(
    polaris(
      touches.map((e, i) =>
        i === 3 ? { ...e, context: { ...e.context, data: { ...e.context.data, priceAtBlock: undefined } } } : e,
      ),
    )[3],
  ).flatMap((x) => x.rows),
};
// The second of these charged under a millionth of a GOLDp.
const early = [...events].sort((a, b) => a.blockNumber - b.blockNumber).slice(1, 5);
const tinySheet = merged(polaris(early).slice(1));
const tiny = {
  interest: early.slice(1).map((e) => e.context.data.accruedInterest),
  group: said(tinySheet),
  exact: tinySheet?.sides.flatMap((s) => s.rows).find((r) => r.key === "group-interest")?.amount.value,
};

const prov = { kind: "chain", summary: "A saved figure." };
const lane = (side, change, before, after, price) => ({
  side,
  symbol: side === "supply" ? "WETH" : "USDC",
  change,
  changeProv: prov,
  before,
  after,
  chain: true,
  beforeProv: prov,
  afterProv: prov,
  price,
  priceField: "price_usd",
  block: 100,
});
const lanes = (rows, edit = (l) => l) =>
  said(
    mergeLaneSheet(
      rows.map((r, i) => ({ id: `e${i}`, number: i + 1, timestamp: i, lanes: edit(aaveGroupLanes(r, "Supply")) })),
      "Supplies",
    ),
  );
const [a, b] = [lane("supply", "1", "1", "2", 2000), lane("supply", "2", "2.1", "4.1", 2100)];
const aave = {
  whole: lanes([[a], [b]]),
  // The second's price was not read; then the oracle gave none.
  one: lanes([[a], [{ ...b, price: undefined }]]),
  zero: lanes([[a], [{ ...b, price: 0 }]]),
  none: lanes([[{ ...a, price: undefined }], [{ ...b, price: undefined }]]),
  // One more event that states the balance and moves none of it.
  still: lanes([[a], [b], [lane("supply", "0", "4.1", "4.1", 2100)]]),
  // A family that prices no row names no price.
  tokensOnly: lanes([[a], [b]], (ls) => ls.map(({ price: _, ...l }) => l)),
};

/** With `--runs`, every run of 2, 3 and 5 events of the saved pages: drawn on two branches, it
 *  counts the rows a change turns to "—". */
const runs = {};
const pages = !process.argv.includes("--runs")
  ? []
  : [
      ...["acting", "closed", "one-hub-repaid", "past-line", "sample", "two-hubs", "uncounted", "windowed"].map(
        (name) => [
          `aave-v4 ${name}`,
          v4(saved(`aave-v4-position-page/${name}.json`).timeline.events.map((e) => e.context.data)),
        ],
      ),
      ...["gold", "sample", "owed", "settled", "repaid", "liquidated"].map((name) => {
        const f = saved(`polaris-position-page/${name}.json`);
        const built = buildPolarisTimeline(POLARIS_2026_08, f.rows, f.market, f.id, f.totalEvents).events;
        return [`polaris ${name}`, polaris([...built].sort((x, y) => x.blockNumber - y.blockNumber))];
      }),
    ];
for (const [name, sheets] of pages) {
  runs[name] = { events: sheets.map((s) => s && said(s)), carry: sheets.map((s) => s && carried(s)), groups: [] };
  for (const n of [2, 3, 5])
    for (let i = 0; i + n <= sheets.length; i++) {
      const got = grouped(sheets.slice(i, i + n));
      if (got) runs[name].groups.push(got);
    }
}
const out = { aaveV4, goldp, tiny, aave };
process.stdout.write(JSON.stringify(process.argv.includes("--runs") ? { ...out, runs } : out));
