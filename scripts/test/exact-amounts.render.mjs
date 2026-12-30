// Run by scripts/test/exact-amounts.test.mjs through tsx: the Aave V3 and
// SparkLend builders over saved rows. Prints JSON: each amount string beside
// its integer, and the balance before that a row opening a lane draws.
import * as React from "react";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

globalThis.React = React;
const require = createRequire(import.meta.url);
const { parseContent } = require("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const guard = require.resolve("server-only");
require.cache[guard] = Object.assign(new Module(guard), { filename: guard, loaded: true, exports: {} });
const saved = (name) => JSON.parse(readFileSync(new URL(`../verify/fixtures/${name}.json`, import.meta.url), "utf8"));

const { aaveV3RowsToEvents } = await import("@/lib/sources/api/aave-v3-timeline");
const { sparkRowsToEvents } = await import("@/lib/sources/api/spark-timeline");
const { useAaveV3EventBody } = await import("@/components/protocol/aave-v3/aave-v3-ct-event-detail");
const { reconstructTransition } = await import("@/components/shared/chain-truth-event");
const { PageFixtureProvider } = await import("@/components/shared/page-fixture");
const { opensLane } = await import("@/lib/aave-family/lane-rows");

const read = (use) => {
  let got;
  const Probe = () => {
    got = use();
    return null;
  };
  renderToStaticMarkup(
    React.createElement(PageFixtureProvider, { value: { name: "exact-amounts" } }, React.createElement(Probe)),
  );
  return got;
};

const LANES = ["supplyBefore", "supplyAfter", "debtBefore", "debtAfter"];
const amounts = [];
const opened = [];
for (const [family, build] of [
  ["aave-v3", aaveV3RowsToEvents],
  ["spark", sparkRowsToEvents],
]) {
  const f = saved(`${family}-flow-legs`);
  const metas = new Map(Object.entries(f.tokens).map(([address, t]) => [address, { address, ...t, lt: null }]));
  const decimals = (address) => f.tokens[address?.toLowerCase()]?.decimals;
  for (const c of f.cases)
    for (const e of build(c.rows, c.wallet, metas).events) {
      const d = e.context.data;
      const seized = d.eventType === "liquidation";
      const reserve = decimals(d.reserve ?? c.rows.find((r) => r.event_key === e.id)?.reserve);
      const coll = decimals(d.collateralAsset);
      const debt = seized ? decimals(d.reserve ?? c.rows.find((r) => r.event_key === e.id)?.debt_asset) : reserve;
      const put = (what, text, raw, places) => {
        if (text != null && raw != null && places != null) amounts.push({ family, id: e.id, what, text, raw, places });
      };
      put("amount", d.amount, d.raw?.amount, reserve);
      put("debtToCover", d.debtToCover, d.raw?.debtToCover, debt);
      put("seized", d.liquidatedCollateralAmount, d.raw?.liquidatedCollateralAmount, coll);
      for (const k of LANES) put(k, d[k], d.raw?.[k], seized && k.startsWith("supply") ? coll : (reserve ?? debt));
      const s = d.swap;
      if (s)
        for (const k of ["receivedAmount", "receivedSupplyAfter", "receivedDebtAfter"])
          put(k, s[k], s.raw[k], decimals(s.receivedAsset));
      if (family !== "aave-v3" || seized) continue;
      // What the row's cells draw for a balance the chain valued at zero before.
      const body = read(() =>
        useAaveV3EventBody({ ctx: d, txHash: e.txHash, blockNumber: e.blockNumber, wallet: c.wallet }),
      );
      const lanes = s
        ? [d.supplyBefore ?? d.debtBefore, s.receivedSupplyBefore ?? s.receivedDebtBefore]
        : [d.supplyBefore ?? d.debtBefore];
      const cells = (body?.cells ?? []).filter((x) => x.value?.before);
      lanes.forEach((before, i) => {
        if (opensLane(before) && cells[i])
          opened.push({
            id: e.id,
            basis: d.balanceBasis,
            before: cells[i].value.before.value,
            after: cells[i].value.after.value,
            change: cells[i].value.delta?.value,
            says: cells[i].value.before.info.summary,
          });
      });
    }
}

const prov = { kind: "chain", formula: "x" };
const unitOff = (more) =>
  reconstructTransition({
    after: "4.294423672946392165",
    change: "4.294423672946392164",
    changeProv: prov,
    beforeProv: prov,
    ...more,
  }).beforeExact;
console.log(
  JSON.stringify({
    amounts,
    opened,
    unit: { derived: unitOff({}), stated: unitOff({ before: "0" }), opening: unitOff({ opening: true }) },
  }),
);
