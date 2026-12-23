// A rate note's row states the time of the log that set its later rate, where
// the note has that log; every other note states its later end. On MakerDAO
// vault 16745 the 10.50% row read 20 Nov, the vault's next event, while the
// fee changed on 8 Oct (lib/shared/market-note.ts, noteStatedTime). Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { noteStatedTime } from "../../lib/shared/market-note.ts";

const OCT_8 = Date.UTC(2025, 9, 8, 12) / 1000;
const NOV_20 = Date.UTC(2025, 10, 20, 9) / 1000;
const point = (block, timestamp) => ({
  block,
  timestamp,
  value: 0.105,
  txHash: "0x1",
  logIndex: 0,
  wallet: "",
  kind: "frob",
});
const set = (block, timestamp) => ({ block, logIndex: 3, txHash: "0x2", txFrom: "", timestamp, ordinal: 9 });
const step = (observedTo) => ({
  id: "rate-step:makerdao-eth-c:1-2",
  kind: "rate-step",
  protocol: "makerdao",
  marketSymbol: "ETH",
  marketAddress: "0xjug",
  unitLabel: "% per year",
  from: point(1, OCT_8 - 86_400 * 40),
  to: point(2, NOV_20),
  deltaPp: 0.5,
  setsBetween: 1,
  observed: { from: null, to: observedTo },
});

test("a MakerDAO fee step states the day the fee changed", () => {
  assert.equal(noteStatedTime(step(set(23_500_000, OCT_8))), OCT_8);
});

test("a step whose later log is not observed, or is undated, states its later end", () => {
  assert.equal(noteStatedTime(step(null)), NOV_20);
  assert.equal(noteStatedTime(step(set(23_500_000, 0))), NOV_20);
});

test("a vault's terms note states its own event", () => {
  const terms = { ...step(null), kind: "vault-terms", observed: undefined };
  assert.equal(noteStatedTime(terms), NOV_20);
});
