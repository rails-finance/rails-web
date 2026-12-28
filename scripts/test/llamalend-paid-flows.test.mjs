// The token moves a LlamaLend liquidation row states where the page's wallet
// acted: a self-liquidation, or someone else's position liquidated. The CSV
// and an event's share image read them. The amounts are the self-liquidation
// of 0x9c28…9112 (scripts/verify/fixtures/llamalend-flows.json).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { buildLlamalendTimeline } = await import("../../lib/sources/api/llamalend-timeline.ts");
const { llamalendSpineLegs } = await import("../../lib/llamalend/event-figures.ts");
const { llamalendFlowEvents } = await import("../../lib/llamalend/flows.ts");
const { eventsToCsv } = await import("../../lib/shared/events-to-csv.ts");
const { eventCardModel } = await import("../../lib/share/event-model.ts");
const { flowAmountIn } = await import("../../lib/shared/timeline-size.ts");

const CONTROLLER = "0x652aea6b22310c89dcc506710cad24d2dba56b11";
const USER = "0x9c283aa6b1e6676b5ded6c2a6242a80589c59112";
const CRVUSD = "0xf939e0a03fb07f59a73314e73794be0e57ac1b4e";
const WEETH = "0xcd5fe23c85820f7b72d0926fc9b05b43e359b7ee";
const DEBT = "16485475412705428553830";
const CONVERTED = "20631162142974762856942";
const LEFT = "4145686730269334303112";
const MARKETS = new Map([
  [
    CONTROLLER,
    {
      collateralToken: WEETH,
      collateralSymbol: "weETH",
      collateralDecimals: 18,
      borrowedToken: CRVUSD,
      borrowedSymbol: "crvUSD",
      borrowedDecimals: 18,
      borrowedIsCrvusd: true,
    },
  ],
]);

const eventOf = (more = {}) =>
  buildLlamalendTimeline(
    [
      {
        tx_hash: `0x${"d2".repeat(32)}`,
        log_index: 137,
        block_number: "25540439",
        block_timestamp: "1784147243",
        action: "liquidation",
        leg: "self",
        self_liquidation: true,
        controller: CONTROLLER,
        collateral_amount: "0",
        borrowed_amount: CONVERTED,
        debt_repaid: DEBT,
        ...more,
      },
    ],
    CONTROLLER,
    USER,
    MARKETS,
  ).events[0];
/** The row's Token Flows cell. */
const cell = (event) => {
  const [header, row] = eventsToCsv([event]).split("\r\n");
  return row.split(",")[header.split(",").indexOf("Token Flows (+ to the wallet)")];
};
/** The share image's amounts, as it spells them. */
const image = (event) =>
  eventCardModel(event, { session: "llamalend", subject: "0x9c28…9112" }).flows.map(
    (f) => `${f.sign}${f.amount} ${f.symbol}`,
  );

test("the fixture's row is the one these amounts come from", () => {
  const { fixtures } = JSON.parse(readFileSync("scripts/verify/fixtures/llamalend-flows.json", "utf8"));
  const raws = Object.values(fixtures).flatMap((f) => f.events.map((e) => e.context.data.raw));
  assert.ok(raws.some((r) => r.debtDelta === `-${DEBT}` && r.convertedTaken === CONVERTED));
});

test("converted token left above the debt comes in, and nothing goes out", () => {
  const event = eventOf();
  assert.deepEqual(
    event.flows.map((f) => [f.token, f.amount, f.direction]),
    [[CRVUSD, LEFT, "in"]],
  );
  assert.match(cell(event), /^crvUSD \+4145\.68673\d*$/);
  assert.deepEqual(image(event), ["+4.1K crvUSD"]);
  assert.equal(Math.round(flowAmountIn(event, ["crvUSD"])), 4146);
});

test("a shortfall goes out as what was paid beside the converted token", () => {
  const event = eventOf({ borrowed_amount: "10000000000000000000000", collateral_amount: "2000000000000000000" });
  assert.match(cell(event), /^weETH \+2; crvUSD -6485\.47541\d*$/);
  assert.equal(image(event).at(-1), "−6.5K crvUSD");
  assert.equal(Math.round(flowAmountIn(event, ["crvUSD"])), 6485);
});

test("with nothing converted the whole debt was paid in", () => {
  for (const borrowed_amount of ["0", "5"])
    assert.deepEqual(
      eventOf({ borrowed_amount }).flows.map((f) => [f.amount, f.direction]),
      [[DEBT, "out"]],
    );
});

test("full cover, or an amount the row is missing, states no borrowed token", () => {
  for (const more of [{ borrowed_amount: DEBT }, { borrowed_amount: null }, { debt_repaid: null }]) {
    const event = eventOf(more);
    assert.equal(cell(event), "", JSON.stringify(more));
    assert.deepEqual(image(event), []);
    assert.equal(flowAmountIn(event, ["crvUSD"]), null);
    assert.equal(event.context.data.borrowedToken, CRVUSD);
    const beside = eventOf({ ...more, collateral_amount: "2000000000000000000" });
    assert.equal(cell(beside), "weETH +2");
    assert.equal(flowAmountIn(beside, ["weETH"]), 2);
  }
});

test("the liquidator's own row states the same amounts, and the borrower's none", () => {
  const acted = { leg: "liquidator", self_liquidation: false, collateral_amount: "2000000000000000000" };
  assert.match(cell(eventOf(acted)), /^weETH \+2; crvUSD \+4145\.68673\d*$/);
  assert.deepEqual(eventOf({ ...acted, leg: "borrower" }).flows, []);
});

test("each row's borrowed flow is its spine leg", () => {
  for (const borrowed_amount of ["0", "5", "10000000000000000000000", DEBT, CONVERTED, null]) {
    const event = eventOf({ borrowed_amount });
    const legs = llamalendSpineLegs(event.context.data);
    assert.deepEqual(
      event.flows.map((f) => f.direction),
      legs.map((l) => (l.to === "wallet" ? "in" : "out")),
    );
    event.flows.forEach((f, i) => assert.ok(Math.abs(f.amountFormatted - legs[i].value) < 1e-6));
  }
});

test("collateral takes the wallet's sign: a deposit goes out, a withdrawal comes in", () => {
  const plain = { leg: "borrower", self_liquidation: null, debt_repaid: null, borrowed_amount: null };
  const amount = "2000000000000000000";
  const deposit = eventOf({ ...plain, action: "borrow", collateral_amount: amount });
  assert.equal(cell(deposit), "weETH -2");
  assert.deepEqual(image(deposit), ["−2.00 weETH"]);
  const back = eventOf({ ...plain, action: "remove_collateral", collateral_amount: amount });
  assert.equal(cell(back), "weETH +2");
  assert.deepEqual(image(back), ["+2.00 weETH"]);
});

test("a borrow and a repay keep their amounts", () => {
  const plain = { leg: "borrower", self_liquidation: null, debt_repaid: null, borrowed_amount: DEBT };
  assert.match(cell(eventOf({ ...plain, action: "borrow" })), /^crvUSD \+16485\.4754/);
  assert.match(cell(eventOf({ ...plain, action: "repay" })), /^crvUSD -16485\.4754/);
});

test("Lifetime flows reads the row's own amounts, not its token moves", () => {
  const event = eventOf();
  assert.deepEqual(llamalendFlowEvents([{ ...event, flows: [] }]), llamalendFlowEvents([event]));
  assert.equal(llamalendFlowEvents([event])[0].debtDelta, -BigInt(DEBT));
});
