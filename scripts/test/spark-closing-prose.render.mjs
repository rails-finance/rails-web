// SparkLend's explanation of the act that empties an account, for
// spark-closing-prose.test.mjs. Run through tsx, because the generator imports
// through `@/`.
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";

const { parseContent } = createRequire(import.meta.url)("../yaml-loader.cjs");
Module._extensions[".yaml"] = (m, filename) => {
  m.exports = parseContent(readFileSync(filename, "utf8"));
};
const { sparkEventProse } = await import("@/lib/spark/event-prose");
const { sparkEventState } = await import("@/lib/spark/event-state");

const { SPARK_WETH_GATEWAY: GATEWAY } = await import("@/lib/spark/flows-timeline");

const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const side = (collateral, debt, healthFactor) => ({
  totalCollateralBase: collateral,
  totalDebtBase: debt,
  ltvBps: 8000,
  liquidationThresholdBps: 8250,
  healthFactor,
});
/** The account around a transaction: what is left of the supply and the debt. */
const read = (supplyAfter, debtAfter, owedBefore = debtAfter) => ({
  txHash: "0x1",
  emode: { before: 0, after: 0, categories: {} },
  account: {
    before: side(
      "400000000000",
      owedBefore === "0" ? "0" : "100000000000",
      owedBefore === "0" ? null : "3300000000000000000",
    ),
    after: side(
      supplyAfter === "0" ? "0" : "400000000000",
      debtAfter === "0" ? "0" : "100000000000",
      debtAfter === "0" ? null : "3300000000000000000",
    ),
  },
  reserves: [
    {
      reserve: WETH,
      symbol: "WETH",
      decimals: 18,
      supply: { before: "1", after: supplyAfter },
      debt: { before: "0", after: "0" },
    },
    {
      reserve: "0x2",
      symbol: "DAI",
      decimals: 18,
      supply: { before: "0", after: "0" },
      debt: { before: owedBefore, after: debtAfter },
    },
  ],
});
const said = (ctx, state) =>
  sparkEventProse({ ctx, state: sparkEventState(ctx, WETH, state, undefined) }).L4.map((s) => s.sentence_id);
const ctx = (eventType, more = {}) => ({ eventType, reserveSymbol: "WETH", assetsDelta: "-1.5", ...more });
const gateway = ctx("transfer_out", { counterparty: GATEWAY });
const row = (id, eventType, reserveSymbol) => ({ id, context: { data: { eventType, reserveSymbol } } });
const beside = (eventType, siblings, more = {}) =>
  sparkEventProse({ ctx: ctx(eventType, more), id: "me", owner: "0xa", siblings }).L4.map((s) => s.text);
const mine = row("me", "supply", "WETH");
/** The room around a repayment that took the health factor from `from` to `to`. */
const room = (from, to) => {
  const state = read("7", "5", "9");
  state.account.before.healthFactor = String(BigInt(Math.round(from * 1e6)) * 10n ** 12n);
  state.account.after.healthFactor = String(BigInt(Math.round(to * 1e6)) * 10n ** 12n);
  const repay = ctx("repay", { debtAfter: "5" });
  return sparkEventProse({ ctx: repay, state: sparkEventState(repay, WETH, state, undefined) }).L4.at(-1).text;
};
process.stdout.write(
  JSON.stringify({
    fall: room(1.5, 3),
    exactFall: room(1.25, 2),
    alone: beside("supply", [mine]),
    besideBorrow: beside("supply", [mine, row("b", "borrow", "USDS"), row("t", "transfer_in", "DAI")]),
    byOther: beside("supply", [mine, row("b", "borrow", "USDS")], { poolCaller: "0xb", txFrom: "0xb" }),
    withdrawn: beside("withdraw", [row("r", "repay", "USDS"), row("me", "withdraw", "WETH")]),
    withdraw: said(ctx("withdraw", { supplyAfter: "0" }), read("0", "0")),
    gateway: said(gateway, read("0", "0")),
    transfer: said(ctx("transfer_out"), read("0", "0")),
    repay: said(ctx("repay", { debtAfter: "0" }), read("0", "0", "5")),
    liquidation: said(ctx("liquidation"), read("0", "0", "5")),
    stillSupplies: said(gateway, read("7", "0")),
    debtCleared: said(ctx("repay", { debtAfter: "0" }), read("7", "0", "5")),
    supply: said(ctx("supply"), read("0", "0")),
    unread: sparkEventProse({ ctx: gateway }).L4.map((s) => s.sentence_id),
    words: sparkEventProse({ ctx: gateway, state: sparkEventState(gateway, WETH, read("0", "0"), undefined) }).L4.at(
      -1,
    ),
  }),
);
