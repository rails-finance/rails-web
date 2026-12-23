// The states llamalend-last-loan.test.mjs reads: the Explanation and the
// export over composed rows. Run through tsx, because the components import
// through `@/`.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

// The app's .tsx compiles to `React.createElement` under tsx.
globalThis.React = React;
const { llamalendLastLoan, llamalendLoans } = await import("@/lib/llamalend/event-figures");
const { llamalendPositionToMarkdown } = await import("@/lib/llamalend/position-to-markdown");
const { LlamalendPositionExplanation } = await import("@/components/protocol/llamalend/llamalend-position-explanation");

const DAY = 86_400;
const T0 = 1_750_000_000;
const row = (day, eventType, data) => ({
  id: `${eventType}-${day}`,
  txHash: `0x${day}`,
  blockNumber: 1000 + day,
  timestamp: T0 + day * DAY,
  actionType: eventType,
  actionLabel: eventType,
  flows: [],
  context: { protocol: "llamalend", data: { eventType, ...data } },
});
const borrow = (day) =>
  row(day, "borrow", { collateralDelta: "10", debtDelta: "1000", collateralAfter: "10", debtAfter: "1000" });
const repay = (day) =>
  row(day, "repay", { collateralDelta: "-10", debtDelta: "-1000", collateralAfter: "0", debtAfter: "0" });
const taken = (day, data) => row(day, "liquidation", { role: "borrower", ...data });
const seize = (day) => taken(day, { collateralDelta: "-10", debtDelta: "-1000", collateralAfter: "0", debtAfter: "0" });
/** A partial liquidation states no balances after it. */
const part = (day) => taken(day, { collateralDelta: "-4", debtDelta: "-400" });
const self = (day) =>
  row(day, "liquidation", {
    role: "self",
    selfLiquidation: true,
    collateralDelta: "-10",
    debtDelta: "-1000",
    collateralAfter: "0",
    debtAfter: "0",
  });

const chain = {
  chainStale: false,
  hasLoan: true,
  collateral: 10,
  debt: 1000,
  converted: 0,
  collateralSymbol: "WETH",
  borrowedSymbol: "crvUSD",
  borrowedIsCrvusd: true,
};
const read = (events, status, { whole = true, liquidationCount } = {}) => {
  const open = status === "open";
  const lastLoan = whole ? llamalendLastLoan(events, open) : null;
  const count =
    liquidationCount ??
    events.filter((e) => e.context.data.eventType === "liquidation" && e.context.data.role === "borrower").length;
  const view = {
    status,
    collateralSymbol: "WETH",
    borrowedSymbol: "crvUSD",
    borrowedIsCrvusd: true,
    marketLabel: "WETH / crvUSD",
    version: "v1",
    liquidationCount: count,
    everLiquidated: count > 0,
    eventCount: events.length,
    collateral: 0,
    debt: 0,
  };
  const says = renderToStaticMarkup(
    React.createElement(LlamalendPositionExplanation, {
      chain: open ? chain : null,
      closed: !open && whole ? { view, events } : null,
      lastLoan,
      liquidationCount: count,
    }),
  )
    .replace(/<\/(p|li)>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/•/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, " ");
  return {
    says,
    lastLoan: lastLoan && {
      rows: lastLoan.rows.length,
      liquidations: lastLoan.liquidations.length,
      before: lastLoan.before,
      several: lastLoan.several,
    },
    loans: llamalendLoans(events),
    export: llamalendPositionToMarkdown({
      controller: "0xc",
      user: "0xu",
      view,
      chain: null,
      events,
      lastLoan,
      generatedAt: new Date(0),
    }),
  };
};

/** A row whose block time is missing. */
const undated = (e) => ({ ...e, timestamp: 0 });
const reopened = [borrow(0), seize(10), borrow(20), repay(30)];
process.stdout.write(
  JSON.stringify({
    // The index's word before and after it reads the latest loan alone.
    reopenedBefore: read(reopened, "liquidated"),
    reopenedAfter: read(reopened, "closed"),
    reopenedOpen: read([borrow(0), seize(10), borrow(20)], "open"),
    severalEarlier: read([borrow(0), seize(10), borrow(20), seize(30), borrow(40), repay(50)], "closed"),
    partEarlier: read([borrow(0), part(5), part(6), repay(10), borrow(20), repay(30)], "closed"),
    liquidatedLast: read([borrow(0), seize(10), borrow(20), seize(30)], "liquidated"),
    partThenRepaid: read([borrow(0), part(5), part(6), repay(10)], "liquidated"),
    partThenRest: read([borrow(0), part(5), seize(10)], "liquidated"),
    partOpen: read([borrow(0), part(5)], "open"),
    neverLiquidated: read([borrow(0), repay(10), borrow(20), self(30)], "closed"),
    single: read([borrow(0), seize(10)], "liquidated"),
    // The new loan is on the live read and not in the rows yet.
    unlisted: read([borrow(0), seize(10)], "open"),
    undatedOne: read([borrow(0), undated(seize(10)), borrow(20)], "open"),
    undatedSeveral: read([borrow(0), part(5), undated(seize(10)), borrow(20), repay(30)], "closed"),
    undatedLatest: read([borrow(0), undated(part(5)), seize(10)], "liquidated"),
    windowed: read([borrow(20)], "open", { whole: false, liquidationCount: 1 }),
    // The liquidation is counted and its rows are not here.
    missing: read([borrow(20), repay(30)], "liquidated", { liquidationCount: 1 }),
  }),
);
