// The balances a Frankencoin row that logs none is drawn with (lib/frankencoin/held.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { frankencoinHeld } = await import("../../lib/frankencoin/held.ts");

const { inChainOrder } = await import("../../lib/shared/event-order.ts");
const { timeline } = JSON.parse(
  readFileSync(new URL("../fixtures/frankencoin-position-page/sample.json", import.meta.url), "utf8"),
);
const events = timeline.events ?? timeline;
const held = frankencoinHeld(events);
const of = (type) => events.filter((e) => e.context.data.eventType === type).map((e) => held[e.id]);

test("a challenge holds what the last ledger row left, moved by nothing", () => {
  const [first] = of("challenge_started");
  assert.deepEqual(
    [first.ctx.collateralBefore, first.ctx.collateral, first.ctx.mintedBefore, first.ctx.minted, first.sold],
    ["20", "20", "40000", "40000", false],
  );
  assert.equal(first.ctx.raw.mintedBefore, first.ctx.raw.minted);
  const repaid = events.find((e) => e.context.data.minted === "40000");
  assert.equal(first.txHash, repaid.txHash, "its receipts name the log the figures come from");
});

test("a sale takes its own transaction's settlement, logged before it or after", () => {
  const [sale] = of("challenge_succeeded");
  assert.deepEqual(
    [sale.ctx.collateralBefore, sale.ctx.collateral, sale.ctx.mintedBefore, sale.ctx.minted, sale.sold],
    ["20", "15", "40000", "30000", true],
  );
  const swapped = events.map((e) =>
    e.context.data.eventType === "auction_settlement" ? { ...e, id: e.id.replace(/:\d+$/, ":109") } : e,
  );
  const id = events.find((e) => e.context.data.eventType === "challenge_succeeded").id;
  assert.equal(frankencoinHeld(swapped)[id].ctx.collateral, "15");
});

test("a sale whose settlement is not among the rows holds nothing, nor do the rows after it", () => {
  const cut = frankencoinHeld(events.filter((e) => e.context.data.eventType !== "auction_settlement"));
  const rows = inChainOrder(events);
  const at = rows.findIndex((e) => e.context.data.eventType === "challenge_succeeded");
  assert.equal(cut[rows[at].id], undefined);
  const next = rows.findIndex(
    (e, i) => i > at && e.context.data.eventType !== "auction_settlement" && e.context.data.collateral != null,
  );
  for (const e of rows.slice(at, next < 0 ? undefined : next)) assert.equal(cut[e.id], undefined);
  assert.ok(cut[rows.find((e) => e.context.data.eventType === "challenge_started").id], "the rows before it stand");
});

test("a new contract's first rows hold nothing, and a ledger row keeps its figures", () => {
  assert.deepEqual([...of("ownership_transferred"), ...of("clone")], [undefined, undefined]);
  assert.deepEqual(of("mint").filter(Boolean), []);
});
