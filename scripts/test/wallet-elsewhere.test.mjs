// What the heading's panel lists beside the wallet's protocols
// (lib/wallet/elsewhere.ts): a row per explorer, a failed read named.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { namesElsewhere, walletElsewhere } from "../../lib/wallet/elsewhere.ts";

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

test("a link names one of the panel's explorers, or a protocol the page draws", () => {
  for (const slug of ["uniswap-v3", "uniswap-v4", "balancer-v3", "cow"]) assert.equal(namesElsewhere(slug), true, slug);
  for (const slug of ["aave-v3", "compound-v3", "bogus", "", null, undefined])
    assert.equal(namesElsewhere(slug), false, String(slug));
});
