// Run by scripts/test/pool-receipts.test.mjs through tsx: the receipts of the
// Stability Pool pages of Liquity V2 and its forks, of Polaris's deposits and
// loans, of the sBOLD vault's sums and of the pool depth table, over saved rows,
// with the operands each formula names and no row lists. Prints them as JSON.
import { createRequire, Module } from "node:module";
import { readdirSync, readFileSync } from "node:fs";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
globalThis.React = React;

const { POLARIS_2026_08, renderOnPolaris } = await import("./polaris.providers.tsx");
const { receiptsIn } = await import("./receipts-in.mjs");
const { liquityV2DepositSlots } = await import("@/components/protocol/liquity/sp-deposit-card");
const { SpDepthStrip } = await import("@/components/protocol/liquity/sp-depth-strip");
const { SpLiquidationsTable } = await import("@/components/protocol/liquity/sp-liquidations");
const { spDepositSheet } = await import("@/components/protocol/liquity/sp-sheet");
const { LiquityV2DepositSinceTouchRow } = await import("@/components/protocol/liquity/sp-since-touch");
const { polarisDepositSlots } = await import("@/components/protocol/polaris/polaris-deposit-card");
const { polarisLoanSlots } = await import("@/components/protocol/polaris/polaris-loan-card");
const { polarisDepositSheet, polarisLoanSheet } = await import("@/components/protocol/polaris/polaris-sp-loan-sheet");
const { PolarisDepositSinceTouchRow, PolarisLoanSinceTouchRow } = await import(
  "@/components/protocol/polaris/polaris-sp-loan-since-touch"
);
const { sboldHolderDiffProv, sboldReconcileProv, sboldYieldProv } = await import("@/lib/liquity-v2/sbold-provenance");
const { SP_DEPLOYMENTS } = await import("@/lib/liquity-v2/sp-deployment");
const { spLiquidationNotes } = await import("@/lib/liquity-v2/sp-liquidations");
const { depositLifetime, depositNowFromChain } = await import("@/lib/liquity-v2/sp-math");
const { spLiquidationsNoteProv } = await import("@/lib/liquity-v2/sp-provenance");
const { atFloor, big, loanLifetime } = await import("@/lib/polaris/sp-loan-math");

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
/** What a component returns, called inside a render so its hooks answer. */
const drawn = (Component, props, render = renderToStaticMarkup) => {
  let tree;
  render(
    React.createElement(() => {
      tree = Component(props);
      return null;
    }),
  );
  return tree;
};
const out = [];
const add = (page, tree) => out.push({ page, receipts: receiptsIn(tree) });

const DIR = "../fixtures/liquity-v2-sp-page/";
const DEPLOYMENT = { asymmetry: "asymmetry", ebisu: "ebisu" };
for (const file of readdirSync(new URL(DIR, import.meta.url))) {
  const name = file.replace(".json", "");
  const dep = SP_DEPLOYMENTS[DEPLOYMENT[name] ?? "liquity-v2"];
  const { collateralType: branch, timeline, liquidations: answered, chain } = read(DIR + file);
  const liquidations = answered ?? { stretches: [] };
  const row = timeline.position;
  for (const e of timeline.rows) add(`${name} event ${e.event_key}`, spDepositSheet(e, dep));
  for (const s of [
    ...liquidations.stretches,
    ...(liquidations.since_last_touch ? [liquidations.since_last_touch] : []),
  ])
    if (s.liquidations.length)
      add(`${name} liquidations`, drawn(SpLiquidationsTable, { dep, branch, stretch: s, check: null, foot: null }));
  for (const note of spLiquidationNotes(branch, "0x0", liquidations, dep))
    add(`${name} note`, spLiquidationsNoteProv(note));
  if (!chain || row.status !== "open") continue;
  const now = depositNowFromChain(chain);
  add(
    `${name} card`,
    liquityV2DepositSlots({
      row,
      dep,
      surface: "detail",
      lifetime: depositLifetime(row),
      now,
      nowBlock: chain.blockNumber,
    }),
  );
  add(
    `${name} since the last event`,
    drawn(LiquityV2DepositSinceTouchRow, {
      dep,
      branch,
      recorded: now.recorded,
      burned: now.pendingLoss,
      now: now.now,
      gain: now.pendingYield,
      stash: now.stash,
      paidIn: now.collSinceTouch,
      price: Number(chain.priceRaw) / 1e18,
      priceStale: chain.priceStale,
      fromBlock: Number(row.last_block),
      fromAt: Number(row.last_timestamp),
      toAt: chain.blockTimestamp,
      headBlock: chain.blockNumber,
      sinceOpen: false,
    }),
  );
}

const d = POLARIS_2026_08;
const deposits = read("../verify/fixtures/polaris-sp-deposit-35.json").rows;
for (const e of deposits) add(`polaris deposit event ${e.event_key}`, polarisDepositSheet(d, e));
const E16 = BigInt("10000000000000000");
const recorded = big(deposits.at(-1).new_deposit);
const pool = {
  recorded,
  now: recorded - E16,
  pendingLoss: E16,
  pendingPeth: E16,
  bcSinceTouch: E16,
  pendingStable: E16,
};
add(
  "polaris deposit card",
  polarisDepositSlots(d, { row: { market: "usdp", status: "open", deposit_id: "35", holder: null }, now: pool }),
);
add(
  "polaris deposit since the last event",
  drawn(
    PolarisDepositSinceTouchRow,
    {
      market: "usdp",
      recorded,
      burned: E16,
      now: pool.now,
      gain: E16,
      stashed: E16,
      paidIn: E16,
      feed: 1800,
      fromBlock: 1,
      fromAt: 1788631344,
      toAt: 1788731344,
      headBlock: 2,
      sinceOpen: false,
      act: "deposit",
    },
    renderOnPolaris,
  ),
);

const loans = read("../verify/fixtures/polaris-loan-63.json").rows;
loans.forEach((e, i) => add(`polaris loan event ${e.event_key}`, polarisLoanSheet(d, e, loans[i - 1] ?? null)));
const last = loans.at(-1);
const debt = big(last.debt_after) + E16;
const floor = big(last.floor_price) + E16;
const { netBorrowed } = loanLifetime(loans);
add(
  "polaris loan card",
  polarisLoanSlots(d, {
    row: { loan_id: "63", status: "open", holder: null },
    lifetime: loanLifetime(loans),
    now: {
      coll: big(last.coll_after),
      debt,
      cost: debt - netBorrowed,
      netBorrowed,
      floor,
      atFloor: atFloor(last.coll_after, String(floor)),
    },
  }),
);
add(
  "polaris loan since the last event",
  drawn(
    PolarisLoanSinceTouchRow,
    {
      last,
      chain: {
        blockNumber: Number(last.block_number) + 10,
        blockTimestamp: Number(last.block_timestamp) + 1000,
        collRaw: last.coll_after,
        sharesRaw: last.shares_after,
        debtRaw: String(debt),
        floorPriceRaw: String(floor),
      },
    },
    renderOnPolaris,
  ),
);

const c = { blockNumber: 24_000_000 };
const pools = ["WETH", "wstETH", "rETH"].map((branch) => ({ branch, pool: "0x0", raw: "2", yieldRaw: "1" }));
add("sbold yield", sboldYieldProv(c, { pools, sumRaw: "6" }));
add(
  "sbold against total assets",
  sboldReconcileProv(c, { deposits: pools, idleRaw: "1", totalRaw: "10", sumRaw: "10", diffRaw: "0" }),
);
add("sbold holder", sboldHolderDiffProv(c, { holder: "0x0", proRataRaw: "3", claimRaw: "2", diffRaw: "1" }));

const branches = pools.map((p, i) => ({
  symbol: p.branch,
  pool: "0x0",
  troveManager: "0x0",
  depositsRaw: `${i + 1}000000000000000000`,
  debtRaw: `${i + 5}000000000000000000`,
}));
add("pool depth", drawn(SpDepthStrip, { depth: { blockNumber: 24_000_000, blockTimestamp: 1, branches } }));

console.log(JSON.stringify(out));
