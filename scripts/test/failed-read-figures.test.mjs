// A call that fails inside a chain read never becomes a figure: an escrow's
// value and share are withheld where one of the pool's totals did not answer,
// and an Aave V3 account whose e-mode did not answer is not read at all.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, encodeAbiParameters, encodeFunctionResult, multicall3Abi, toFunctionSelector } from "viem";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
delete process.env.RAILS_API_URL;
process.env.ALCHEMY_URL = "https://rpc.example/v2/test";

const { resolveMapleCustodyHoldings } = await import("../../lib/sources/chain/maple-custody.ts");
const { readAaveV3PositionFromChain } = await import("../../lib/sources/chain/aave-v3-position.ts");

const sel = (sig) => toFunctionSelector(`function ${sig}`);
const word = (...v) =>
  encodeAbiParameters(
    v.map(() => ({ type: "uint256" })),
    v,
  );

/** Every eth_call answered by selector from `answers`; one not named there reverts,
 *  and `{ failed }` is the endpoint's own error. */
function chain(answers) {
  const by = new Map(Object.entries(answers).map(([sig, v]) => [sel(sig), v]));
  const call = (data) => by.get(data.slice(0, 10)) ?? null;
  const one = (req) => {
    const out = (result) => ({ jsonrpc: "2.0", id: req.id, result });
    if (req.method === "eth_blockNumber") return out("0x16e3600");
    if (req.method === "eth_chainId") return out("0x1");
    if (req.method !== "eth_call") throw new Error(`unexpected ${req.method}`);
    const { data } = req.params[0];
    if (data.startsWith(sel("aggregate3((address,bool,bytes)[])"))) {
      const { args } = decodeFunctionData({ abi: multicall3Abi, data });
      const results = args[0].map((c) => ({ success: call(c.callData) != null, returnData: call(c.callData) ?? "0x" }));
      return out(encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result: results }));
    }
    const got = call(data);
    if (got?.failed) return { jsonrpc: "2.0", id: req.id, error: got.failed };
    return got != null
      ? out(got)
      : { jsonrpc: "2.0", id: req.id, error: { code: 3, message: "execution reverted", data: "0x" } };
  };
  test.mock.method(globalThis, "fetch", async (_url, init) => {
    const body = JSON.parse(init.body);
    return new Response(JSON.stringify(Array.isArray(body) ? body.map(one) : one(body)), {
      headers: { "content-type": "application/json" },
    });
  });
}
test.afterEach(() => test.mock.restoreAll());

const HOLDER = "0x00000000000000000000000000000000000000aa";
const POOL = {
  "balanceOf(address)": word(50_000_000n),
  "totalAssets()": word(220_000_000n),
  "totalSupply()": word(200_000_000n),
  "unrealizedLosses()": word(0n),
  "convertToExitAssets(uint256)": word(1_100_000n),
};
const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([n]) => n !== k));

test("an escrow's value needs all three of the pool's totals", async () => {
  chain(POOL);
  const { holdings, unread } = await resolveMapleCustodyHoldings(HOLDER);
  const [whole] = holdings;
  assert.deepEqual(unread, []);
  assert.deepEqual([whole.shares, whole.exitValue, whole.supplyShare, whole.exitRate], [50, 55, 0.25, 1.1]);
  for (const k of ["totalAssets()", "unrealizedLosses()", "totalSupply()"]) {
    chain(without(POOL, k));
    const [h] = (await resolveMapleCustodyHoldings(HOLDER)).holdings;
    assert.equal(h.shares, 50, k);
    assert.equal(h.exitValue, null, k);
    assert.equal(h.supplyShare, k === "totalSupply()" ? null : 0.25, k);
    assert.equal(h.raw[k.slice(0, -2)], null, k);
  }
});

test("shares stay stated where the exit rate was not read", async () => {
  chain(without(POOL, "convertToExitAssets(uint256)"));
  const [h] = (await resolveMapleCustodyHoldings(HOLDER)).holdings;
  assert.deepEqual([h.shares, h.exitValue, h.exitRate, h.raw.exitRate], [50, 55, null, null]);
});

const ACCOUNT = {
  "getReservesList()": encodeAbiParameters([{ type: "address[]" }], [[]]),
  "getUserAccountData(address)": word(100n, 50n, 0n, 8000n, 7500n, 2n * 10n ** 18n),
  "getUserConfiguration(address)": word(0n),
};

test("a pool whose balance did not answer is named, and one read at zero is not", async () => {
  chain(without(POOL, "balanceOf(address)"));
  assert.deepEqual(await resolveMapleCustodyHoldings(HOLDER), { holdings: [], unread: ["syrupUSDC", "syrupUSDT"] });
  chain({ ...POOL, "balanceOf(address)": word(0n) });
  assert.deepEqual(await resolveMapleCustodyHoldings(HOLDER), { holdings: [], unread: [] });
  test.mock.method(globalThis, "fetch", async () => new Response("", { status: 503 }));
  assert.deepEqual((await resolveMapleCustodyHoldings(HOLDER)).unread, ["syrupUSDC", "syrupUSDT"]);
});

test("an Aave V3 account whose e-mode was not read is a failed read", async () => {
  chain({ ...ACCOUNT, "getUserEMode(address)": word(0n) });
  const none = await readAaveV3PositionFromChain(HOLDER);
  assert.deepEqual([none.chainStale, none.emode], [false, null]);
  chain(ACCOUNT);
  assert.equal((await readAaveV3PositionFromChain(HOLDER)).chainStale, true);
  // A category the Pool names but whose parameters do not answer.
  chain({ ...ACCOUNT, "getUserEMode(address)": word(1n) });
  assert.equal((await readAaveV3PositionFromChain(HOLDER)).chainStale, true);
});

test("only a revert on the bitmap getter reads an account by the pre-3.2 rule", async () => {
  const legacy = encodeAbiParameters(
    [
      {
        type: "tuple",
        components: [
          { type: "uint16" },
          { type: "uint16" },
          { type: "uint16" },
          { type: "address" },
          { type: "string" },
        ],
      },
    ],
    [[9000, 9300, 10100, HOLDER, "Stable"]],
  );
  const inMode = { ...ACCOUNT, "getUserEMode(address)": word(1n), "getEModeCategoryData(uint8)": legacy };
  chain(inMode);
  const old = await readAaveV3PositionFromChain(HOLDER);
  assert.deepEqual([old.chainStale, old.emode?.lt], [false, 0.93]);
  // Some endpoints answer a revert with their own code and no data.
  chain({
    ...inMode,
    "getEModeCategoryCollateralBitmap(uint8)": { failed: { code: -32000, message: "execution reverted" } },
  });
  assert.equal((await readAaveV3PositionFromChain(HOLDER)).emode?.lt, 0.93);
  // The endpoint failed on a Pool that has the getter: the account is not read.
  for (const failed of [
    { code: -32603, message: "Internal error" },
    { code: -32000, message: "request timed out" },
  ]) {
    chain({ ...inMode, "getEModeCategoryCollateralBitmap(uint8)": { failed } });
    assert.equal((await readAaveV3PositionFromChain(HOLDER)).chainStale, true, failed.message);
  }
});

test("an e-mode whose label was not read keeps its parameters under its number", async () => {
  chain({
    ...ACCOUNT,
    "getUserEMode(address)": word(1n),
    "getEModeCategoryCollateralBitmap(uint8)": word(1n),
    "getEModeCategoryCollateralConfig(uint8)": word(9000n, 9300n, 10100n),
    "getEModeCategoryLabel(uint8)": { failed: { code: -32000, message: "request timed out" } },
  });
  const p = await readAaveV3PositionFromChain(HOLDER);
  assert.deepEqual([p.chainStale, p.emode?.label, p.emode?.lt], [false, "eMode 1", 0.93]);
});
