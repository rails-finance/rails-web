// Run by scripts/test/after-lido-lend.test.mjs through tsx: a Lido Lend
// position after each event as the Chart draws it, beside what the event's
// Figures state.
import { readFileSync } from "node:fs";
import * as React from "react";

globalThis.React = React;
const { lidoLendAfter } = await import("@/components/protocol/lido-lend/read-after");
const { lidoLendSheet } = await import("@/components/protocol/lido-lend/lido-lend-sheet");
const { WETH_WSTETH_MARKET: M } = await import("@/lib/lido-lend/deployment");
const { lidoLendOtherSideHeld } = await import("@/lib/lido-lend/flows");
const { lidoLendPageParts } = await import("@/lib/lido-lend/rows");

const UNIT = { symbol: "WETH", scale: 2 };
const NONE = new Set();
const load = (name) => {
  const j = JSON.parse(readFileSync(`scripts/fixtures/lido-lend-position-page/${name}.json`, "utf8"));
  const { events } = lidoLendPageParts(j.positionId.split("-")[1], j.positions, j.timeline).timeline;
  return { events, at: (b) => (j.prices[b] ? { status: "ok", ...j.prices[b] } : { status: "miss" }) };
};
const receipts = [];
/** Every receipt of a sheet: whose words it opens with, or its summary where it has none. */
const collect = (name, sheet) =>
  JSON.stringify(sheet ?? {}, (_, v) => {
    if (v?.kind && v.summary) receipts.push({ at: `${name}: ${v.summary.slice(0, 70)}`, says: v.words?.says ?? null });
    return v;
  });
const beside = (name) => {
  const { events, at } = load(name);
  return events.map((e) => {
    const { data: row, riders = [], held } = e.context;
    const coords = { marketId: M.id, account: e.wallet, blockNumber: e.blockNumber, txHash: e.txHash };
    const args = { row, steps: riders.map((r) => r.data), held, m: M, coords, label: e.actionLabel };
    const sheet = lidoLendSheet(args, at(e.blockNumber));
    collect(name, sheet);
    const ltv = sheet?.panels.find((p) => p.panel === "risk")?.rows.find((r) => r.key === "ltv")?.value.value;
    return {
      src: row.src,
      block: e.blockNumber,
      amounts: sheet?.sides.map((s) => s.totalAmount?.value ?? null) ?? null,
      ltv: ltv ?? null,
      after: lidoLendAfter(e, at(e.blockNumber), UNIT, NONE),
      waiting: lidoLendAfter(e, { status: "loading" }, UNIT, NONE),
    };
  });
};
const rows = Object.fromEntries(["sample", "closed", "vault", "unpriced"].map((n) => [n, beside(n)]));

// The sample's account with a supply of its own, made between its loan and its
// settlement and withdrawn after it: the rows between leave both held.
const { events, at } = load("sample");
const flow = (e, row = e.context.data) => ({
  id: e.id,
  ts: e.timestamp,
  block: e.blockNumber,
  tx: e.txHash,
  owner: e.wallet,
  row,
});
const own = events.filter((e) => e.context.data.side === "borrow").map((e) => flow(e));
const lend = (block, shares) => ({
  id: `lend-${block}`,
  ts: 0,
  block,
  tx: `0x${block}`,
  owner: "",
  row: { ...events[0].context.data, side: "lend", src: "supply", ssh_after: shares, coll_after: "0", debt_after: null },
});
const others = lidoLendOtherSideHeld([...own, lend(26550000, "5"), lend(26557000, "0")]);
// The loan's row with the market's totals missing, so its debt is not known.
const borrow = events.find((e) => e.context.data.src === "borrow");
const unread = [undefined, {}].map((held) => {
  const row = { ...borrow.context.data, debt_before: null, debt_after: null };
  const coords = { marketId: M.id, account: borrow.wallet, blockNumber: borrow.blockNumber, txHash: borrow.txHash };
  const sheet = lidoLendSheet({ row, steps: [], held, m: M, coords, label: "Borrow" }, at(borrow.blockNumber));
  return {
    debt: sheet.sides.find((s) => s.side === "debt").total,
    risk: sheet.panels.find((p) => p.panel === "risk").rows.map((r) => [r.value, r.change]),
  };
});
const settled = events.find((e) => e.context.data.src === "settle");
process.stdout.write(
  JSON.stringify({
    rows,
    receipts,
    unread,
    others: [...own, { id: "lend-26550000" }, { id: "lend-26557000" }].map((f) => others.has(f.id)),
    both: lidoLendAfter(settled, at(settled.blockNumber), UNIT, others),
    foreign: lidoLendAfter({ context: {} }, { status: "loading" }, UNIT, NONE),
  }),
);
