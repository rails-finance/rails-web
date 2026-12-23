/* What an Alchemix V3 repay cleared and paid (lib/alchemix/repay-credit.ts),
 * a balance the routes round to 0 (lib/alchemix/amount.ts), and the vault
 * yield's row in a group's sheet. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const { repaysAsRun, repayTakenRaw, repayOverOffered } = await import(ROOT + "lib/alchemix/repay-credit.ts");
const { resolvedAtCaptureProv } = await import(ROOT + "lib/alchemix/event-provenance.ts");
const { amountOf } = await import(ROOT + "lib/alchemix/amount.ts");

const wad = (s) => {
  const [i, f = ""] = s.split(".");
  return BigInt(i + f.padEnd(18, "0")).toString();
};
const row = (block, index, eventType, data = {}, debt = null) => ({
  id: `0x${block}:${index}`,
  txHash: `0x${block}`,
  blockNumber: block,
  timestamp: block,
  flows: data.flows ?? [],
  protocol: "alchemix-v3",
  context: {
    protocol: "alchemix-v3",
    data: {
      eventType,
      scope: "position",
      positionKind: "alchemist",
      tokenId: "1",
      raw: data.raw ?? {},
      resolvedAtCapture: data.captured,
      debtClearedFromReadings: data.cleared,
      stateAtBlockFromReading: debt == null ? undefined : { status: "stated", blockNumber: block, debtRaw: wad(debt) },
    },
  },
});
const repay = (block, index, credit, debt) =>
  row(block, index, "repay", { raw: { amount: "1" }, captured: { debtCredit: wad(credit), collateralFee: "0" } }, debt);
const burn = (block, index, amount, debt) => row(block, index, "burn", { raw: { amount: wad(amount) } }, debt);
const creditOf = (events, id) => events.find((e) => e.id === id).context.data.resolvedAtCapture.debtCredit;

// eth-aleth/136's close: 45.1279 owed, 38.4912 burned, then shares worth 7.0284.
const close = (credit = "7.0284") => [
  repay(20, 9, credit, "0"),
  burn(20, 8, "38.4912", "0"),
  row(10, 1, "mint", {}, "45.1279"),
];

test("a repay clears no more than the burn before it left", () => {
  const out = repaysAsRun(close());
  assert.equal(creditOf(out, "0x20:9"), wad("6.6367"));
  assert.equal(out[0].context.data.resolvedAtCapture.offeredRaw, wad("7.0284"));
});

test("a figure already held, by the api or by a first pass, stays as it is", () => {
  const once = repaysAsRun(close());
  assert.deepEqual(repaysAsRun(once), once);
  const served = close("6.6367");
  assert.equal(repaysAsRun(served), served);
});

test("a figure the api held gains the reading it came from, and nothing else", () => {
  const served = close("6.6367");
  Object.assign(served[0].context.data.resolvedAtCapture, { offeredRaw: wad("7.0284") });
  const out = repaysAsRun(served);
  assert.deepEqual(out[0].context.data.resolvedAtCapture, {
    debtCredit: wad("6.6367"),
    collateralFee: "0",
    offeredRaw: wad("7.0284"),
    debtBefore: { raw: wad("45.1279"), blockNumber: 10 },
  });
  assert.deepEqual(out[0], repaysAsRun(close())[0], "the same row the page holds for itself");
  assert.equal(repaysAsRun(out), out);
});

test("logs run in their own order, whatever order the rows stand in", () => {
  const events = [burn(20, 10, "2", "0"), repay(20, 9, "9", "0"), row(10, 1, "mint", {}, "5")];
  assert.equal(creditOf(repaysAsRun(events), "0x20:9"), wad("5"));
});

test("two repays in a block share the debt left, and a mint between them adds to it", () => {
  const events = [
    repay(20, 9, "4", "0"),
    row(20, 8, "mint", { raw: { amount: wad("1") } }, "0"),
    repay(20, 7, "3", "0"),
    row(10, 1, "mint", {}, "5"),
  ];
  const out = repaysAsRun(events);
  assert.equal(creditOf(out, "0x20:7"), wad("3"));
  assert.equal(creditOf(out, "0x20:9"), wad("3"));
});

test("with no reading before the block, or a liquidation ahead of it, the figure stands", () => {
  const first = [repay(20, 9, "9", "0")];
  assert.equal(repaysAsRun(first), first);
  const after = [repay(20, 9, "9", "0"), row(20, 8, "liquidated", {}, "0"), row(10, 1, "mint", {}, "5")];
  assert.equal(repaysAsRun(after), after);
});

test("with an event between the reading and the block that has no reading, the figure stands", () => {
  const events = [
    repay(20, 9, "150", "0"),
    row(15, 1, "mint", { raw: { amount: wad("50") } }),
    row(10, 1, "mint", {}, "100"),
  ];
  assert.equal(repaysAsRun(events), events);
  // Read at 15, the same repay is held to the 150 owed there.
  const read = [repay(20, 9, "151", "0"), row(15, 1, "mint", { raw: { amount: wad("50") } }, "150"), events[2]];
  assert.equal(creditOf(repaysAsRun(read), "0x20:9"), wad("150"));
});

test("a repay whose credit is not stated ends the block's replay", () => {
  const unstated = row(
    20,
    7,
    "repay",
    { raw: { amount: "1" }, captured: { debtCredit: null, collateralFee: "0" } },
    "0",
  );
  const events = [repay(20, 9, "9", "0"), unstated, row(10, 1, "mint", {}, "5")];
  assert.equal(repaysAsRun(events), events);
});

test("a redemption ahead of the repay lowers the debt left by what the readings say it cleared", () => {
  const events = [
    repay(20, 9, "9", "0"),
    row(20, 8, "redemption", { cleared: { amountRaw: wad("2") } }, "0"),
    row(10, 1, "mint", {}, "5"),
  ];
  assert.equal(creditOf(repaysAsRun(events), "0x20:9"), wad("3"));
});

test("a held figure's receipt is derived, from the index's worth of the shares", () => {
  const coords = {
    chainId: 1,
    lineKey: "eth-aleth",
    tokenId: "136",
    blockNumber: 20,
    txHash: "0x20",
    alchemist: "0x1",
  };
  const held = resolvedAtCaptureProv("debt credit", "alETH", wad("6.6367"), coords, {
    offeredRaw: wad("7.0284"),
    debtBefore: { raw: wad("45.1279"), blockNumber: 10 },
  });
  assert.equal(held.kind, "derived");
  assert.match(held.formula, /earlier mints − its earlier burns, repays, forced repays and redemptions/);
  assert.equal(held.pclass, "indexed");
  const [before, offered] = held.inputs;
  assert.deepEqual([before.kind, before.pclass, before.value], ["chain", "state", "45.1279 alETH"]);
  assert.match(before.note, /at block 10$/);
  assert.equal(offered.pclass, "indexed");
  assert.match(held.verify.text, /getCDP\(136\) at block 19, then apply this block's earlier logs/);
  const plain = resolvedAtCaptureProv("debt credit", "alETH", wad("5"), coords, { offeredRaw: null });
  assert.equal(plain.kind, "chain-derived");
  assert.match(plain.verify.text, /transfers in this transaction/);
});

test("a repay's flow is the shares it took; a rounding apart is no larger offer", () => {
  const raw = { amount: wad("6.9522"), credit_to_yield: wad("6.5647") };
  const events = close();
  events[0].context.data.raw = raw;
  events[0].flows = [{ amount: raw.amount, amountFormatted: 6.9522, tokenDecimals: 18 }];
  events[0].flows.push({ ...events[0].flows[0] });
  assert.deepEqual(
    repaysAsRun(events)[0].flows.map((f) => f.amount),
    [raw.credit_to_yield, raw.amount],
  );
  assert.equal(repayTakenRaw(raw), raw.credit_to_yield);
  assert.ok(repayOverOffered(raw));
  assert.ok(!repayOverOffered({ amount: "1000000000000000000", credit_to_yield: "999999999999000000" }));
  assert.equal(repayTakenRaw({ amount: "5" }), "5");
});

test("a balance the route rounds to 0 is read from its raw", () => {
  assert.equal(amountOf({ raw: "37100000000", formatted: 0 }), 3.71e-8);
  assert.equal(amountOf({ raw: "0", formatted: 0 }), 0);
  assert.equal(amountOf({ raw: "1500000", formatted: 1.5, decimals: 6 }), 1.5);
});

test("the vault's yield names its unit and is not called interest", () => {
  const sheet = fs.readFileSync(path.join(REPO, "components/protocol/alchemix/alchemix-event-sheet.ts"), "utf8");
  assert.match(sheet, /key: "yield",\s+label: WORDS\.yield\(unit\.symbol\)/);
  assert.ok(!sheet.includes("SHEET_WORDS.interest"));
});
