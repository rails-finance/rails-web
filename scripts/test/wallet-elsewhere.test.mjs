// What the heading's panel lists beside the wallet's protocols
// (lib/wallet/elsewhere.ts): a row per explorer, a failed read named.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { namesElsewhere, onlyTrades, pendleRow, walletElsewhere } from "../../lib/wallet/elsewhere.ts";

const A = "0x2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a2a";
const src = (o) => ({
  key: "uniswap:1",
  what: "Uniswap V3 and V4 on Ethereum",
  chainId: 1,
  name: "Uniswap V3 and V4",
  chainName: "Ethereum",
  href: `/ethereum/uniswap-v3/${A}`,
  state: "ok",
  truncated: false,
  held: 0,
  drawn: 0,
  failed: 0,
  headRows: 25,
  ms: 1,
  ...o,
});
const balancer = (o) =>
  src({
    key: "balancer:1",
    what: "Balancer V3 on Ethereum",
    name: "Balancer V3",
    href: `/ethereum/balancer-v3/${A}`,
    ...o,
  });
const pos = (family, familyName, id) => ({
  chain: 1,
  family,
  familyName,
  positionId: id,
  href: `/ethereum/${family}/position/${id}`,
});
const none = { entry: null, failed: false };

test("one read of Uniswap gives V3 and V4 a row each, at their own pages", () => {
  const liquidity = {
    ms: 1,
    positions: [
      pos("uniswap-v3", "Uniswap V3", "1"),
      pos("uniswap-v3", "Uniswap V3", "2"),
      pos("uniswap-v4", "Uniswap V4", "3"),
      pos("balancer-v3", "Balancer V3", "0xaa"),
    ],
    sources: [src({ held: 3, drawn: 3 }), balancer({ held: 1, drawn: 1 })],
  };
  assert.deepEqual(
    walletElsewhere(A, liquidity, none, []).rows.map((r) => [r.name, r.words, r.href]),
    [
      ["Uniswap V3", "2 open positions", `/ethereum/uniswap-v3/${A}`],
      ["Uniswap V4", "1 open position", `/ethereum/uniswap-v4/${A}`],
      ["Balancer V3", "1 open position", `/ethereum/balancer-v3/${A}`],
    ],
  );
});

test("a position the read names and cannot draw keeps its row", () => {
  const e = walletElsewhere(A, { ms: 1, positions: [], sources: [src({ held: 1, failed: 1 })] }, none, []);
  assert.deepEqual(
    e.rows.map((r) => [r.id, r.name, r.words]),
    [["uniswap-v3", "Uniswap V3 and V4", "1 open position"]],
  );
});

test("a read that did not answer is named, whatever stopped it", () => {
  const sources = [src({ state: "ceiling" }), balancer({ state: "failed" })];
  const e = walletElsewhere(A, { ms: 1, positions: [], sources }, { entry: null, failed: true }, []);
  assert.deepEqual(e.rows, []);
  assert.deepEqual(e.unread, [
    "Uniswap V3 and V4 on Ethereum",
    "Balancer V3 on Ethereum",
    "CoW Protocol trades on Ethereum",
  ]);
});

test("an answer cut short with nothing in it is named apart from the failures", () => {
  const of = (...sources) => walletElsewhere(A, { ms: 1, positions: [], sources }, none, []);
  const short = of(src({ truncated: true }), balancer({ foundThrough: 5 }));
  assert.deepEqual(short.cut, ["Uniswap V3 and V4 on Ethereum", "Balancer V3 on Ethereum"]);
  assert.deepEqual(short.unread, []);
  for (const whole of [of(src(), balancer()), of(balancer({ foundThrough: 5, held: 1 }))])
    assert.equal(whole.cut, undefined);
});

test("Pendle has a row where the wallet holds a position there, and none otherwise", () => {
  const row = (o) => pendleRow(A.toUpperCase().replace("0X", "0x"), { open: 0, failed: false, ...o });
  assert.deepEqual(row({ open: 2 }), {
    id: "pendle",
    name: "Pendle",
    href: `/ethereum/pendle/${A}`,
    words: "2 open positions",
    open: true,
  });
  assert.equal(row({ open: 1 }).words, "1 open position");
  // An answer cut short states no count.
  assert.equal(row({ open: 3, more: true }).words, "open positions");
  assert.equal(row({}), null);
  assert.equal(row({ failed: true }), null);
});

test("a link names one of the panel's explorers, or a protocol the page draws", () => {
  for (const slug of ["uniswap-v3", "uniswap-v4", "balancer-v3", "cow", "pendle"])
    assert.equal(namesElsewhere(slug), true, slug);
  for (const slug of ["aave-v3", "compound-v3", "bogus", "", null, undefined])
    assert.equal(namesElsewhere(slug), false, String(slug));
});

test("trades are all a wallet has only where every read answered whole and found no position (ui-jobs 1358)", () => {
  const cow = { entry: { summary: { trades: 3 } }, failed: false };
  const of = (sources, trades = cow) => walletElsewhere(A, { ms: 1, positions: [], sources }, trades, []);
  const no = { open: 0, failed: false };
  assert.equal(onlyTrades(of([src(), balancer()]), no), true);
  assert.equal(onlyTrades(of([src()], none), no), false, "nothing found");
  assert.equal(onlyTrades(of([src({ held: 1, failed: 1 })]), no), false, "a liquidity position");
  assert.equal(onlyTrades(of([src()]), { open: 1, failed: false }), false, "a Pendle position");
  assert.equal(onlyTrades(of([src(), balancer({ state: "failed" })]), no), false, "a read that failed");
  assert.equal(onlyTrades(of([src(), balancer({ foundThrough: 5 })]), no), false, "an answer cut short");
  assert.equal(onlyTrades(of([src()]), { open: 0, failed: true }), false, "Pendle's read failed");
  for (const out of [undefined, null]) {
    assert.equal(onlyTrades(out, no), false);
    assert.equal(onlyTrades(of([src()]), out), false);
  }
});
