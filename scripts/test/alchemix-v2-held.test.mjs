/* The collateral in V2's snapshot (lib/alchemix/v2-economics.ts): one vault's
 * worth carries the read of its rate, two vaults over one token add up under a
 * receipt that names both, and a share count worth nothing draws no line. */
import test from "node:test";
import assert from "node:assert/strict";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
const { v2Held, v2VaultsUnread } = await import("../../lib/alchemix/v2-economics.ts");

const coords = { chainId: 1, lineKey: "eth-alusd-v2", account: `0x${"1".repeat(40)}` };
const DAI = `0x${"d".repeat(40)}`;
const vault = (symbol, n, raw, underlying = DAI) => ({
  yieldToken: { symbol, address: `0x${String(n).repeat(40)}`, decimals: 18 },
  shares: { raw, formatted: Number(raw) / 1e18 },
  underlying: { symbol: "DAI", address: underlying, decimals: 18, raw, perShareRaw: "1000000000000000000" },
  readStale: false,
});
const E18 = "0".repeat(18);
const held = (collateral) => v2Held({ frozenAtBlock: 24700000, collateral }, coords);

test("one vault's worth carries the read of its own rate", () => {
  const [line, ...rest] = held([vault("yvDAI", 2, `5${E18}`)]);
  assert.equal(rest.length, 0);
  assert.equal(line.amount, 5);
  assert.match(line.prov.via, /getUnderlyingTokensPerShare = /);
  assert.equal(line.prov.scaling.raw, `5${E18}`);
});

test("two vaults over one token add up, under a receipt that states the sum and each part", () => {
  const [line, ...rest] = held([vault("yvDAI", 2, `5${E18}`), vault("aDAI", 3, `7${E18}`)]);
  assert.equal(rest.length, 0);
  assert.equal(line.amount, 12);
  assert.equal(line.prov.scaling.raw, `12${E18}`);
  assert.match(line.prov.formula, /^5(\.0+)? \(yvDAI\) \+ 7(\.0+)? \(aDAI\)$/);
});

test("shares worth nothing, or whose worth was not read, draw no line", () => {
  assert.deepEqual(held([vault("yvDAI", 2, "0"), { ...vault("aDAI", 3, `7${E18}`), readStale: true }]), []);
});

test("a vault whose worth was not read is named, one that held nothing is not", () => {
  const stale = { ...vault("aDAI", 3, `7${E18}`), readStale: true };
  const noRate = { ...vault("yvDAI", 2, `5${E18}`), underlying: null };
  const empty = { ...vault("wstETH", 4, "0"), underlying: null };
  assert.deepEqual(v2VaultsUnread({ collateral: [stale, noRate, empty, { ...empty, readStale: true }] }), [
    "aDAI",
    "yvDAI",
  ]);
});
