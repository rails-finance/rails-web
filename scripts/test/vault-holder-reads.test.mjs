// A vault reader's holder where one of its calls fails: the figure is null, never 0.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { decodeFunctionData, encodeAbiParameters, encodeFunctionResult, multicall3Abi, toFunctionSelector } from "viem";
import { registerAppResolver } from "../lib/app-resolver.mjs";

registerAppResolver();
delete process.env.RAILS_API_URL;
process.env.ALCHEMY_URL = "https://rpc.example/v2/test";

const { loadAaveEthereumVault } = await import("../../lib/sources/chain/aave-ethereum-vault.ts");
const { loadMorphoBaseVault } = await import("../../lib/sources/chain/morpho-base-vault.ts");

const sel = (sig) => toFunctionSelector(`function ${sig}`);
const enc = (type, v) => encodeAbiParameters([{ type }], [v]);
const n = (v) => enc("uint256", v);
const SGHO = "0xe1753f2e00940cc31213dd92013cf019dfe4ca1d";
const GHO = "0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f";
const HOLDER = "0x00000000000000000000000000000000000000aa";
const ONE = 10n ** 18n;

/** Every eth_call answered by its function from `answers`; one not named reverts. */
function chain(answers) {
  const by = new Map(Object.entries(answers).map(([sig, v]) => [sel(sig), v]));
  const call = (data) => {
    const v = by.get(data.slice(0, 10));
    return typeof v === "function" ? v(BigInt(`0x${data.slice(10, 74)}`)) : (v ?? null);
  };
  const one = (req) => {
    const out = (result) => ({ jsonrpc: "2.0", id: req.id, result });
    if (req.method === "eth_blockNumber") return out("0x16e3600");
    if (req.method === "eth_chainId") return out("0x1");
    if (req.method === "eth_getCode") return out("0x");
    if (req.method === "eth_getBlockByNumber")
      return out({ number: "0x16e3600", timestamp: "0x6b000000", hash: `0x${"1".repeat(64)}`, transactions: [] });
    if (req.method !== "eth_call")
      return { jsonrpc: "2.0", id: req.id, error: { code: -32601, message: `no ${req.method}` } };
    const { data } = req.params[0];
    if (data.startsWith(sel("aggregate3((address,bool,bytes)[])"))) {
      const { args } = decodeFunctionData({ abi: multicall3Abi, data });
      const results = args[0].map((c) => {
        const got = call(c.callData);
        return { success: got != null, returnData: got ?? "0x" };
      });
      return out(encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result: results }));
    }
    const got = call(data);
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

const VAULT = {
  "getStataTokens()": enc("address[]", []),
  "getStkTokens()": enc("address[]", []),
  "getGsmList()": enc("address[]", []),
  "asset()": enc("address", GHO),
  "name()": enc("string", "sGho"),
  "symbol()": enc("string", "sGho"),
  "decimals()": n(18n),
  "totalAssets()": n(200n * ONE),
  "totalSupply()": n(100n * ONE),
  "balanceOf(address)": n(10n * ONE),
  "maxWithdraw(address)": n(20n * ONE),
  "maxRedeem(address)": n(10n * ONE),
  "convertToAssets(uint256)": (shares) => n(shares * 2n),
};
const without = (o, k) => Object.fromEntries(Object.entries(o).filter(([name]) => name !== k));

test("Aave: a balance that did not answer is null, and nothing is worked out from it", async () => {
  chain(VAULT);
  const { holder: whole } = await loadAaveEthereumVault(SGHO, HOLDER);
  assert.deepEqual([whole.shares.value, whole.claim.value, whole.fraction], [10, 20, 0.1]);
  chain(without(VAULT, "balanceOf(address)"));
  const { holder } = await loadAaveEthereumVault(SGHO, HOLDER);
  assert.deepEqual([holder.shares, holder.claim, holder.fraction, holder.dust], [null, null, null, false]);
});

test("Morpho: a worth and a share price that did not answer are null, and no shares are worth 0", async () => {
  const at = "0x00000000000000000000000000000000000000f1";
  const morpho = {
    ...VAULT,
    "curator()": enc("address", HOLDER),
    "owner()": enc("address", HOLDER),
    "MORPHO()": enc("address", HOLDER),
    "lastTotalAssets()": n(200n * ONE),
    "withdrawQueueLength()": n(0n),
    "DECIMALS_OFFSET()": n(0n),
  };
  const read = async (answers) => {
    chain(answers);
    return loadMorphoBaseVault(at, HOLDER, { chainId: 1 });
  };
  const whole = await read(morpho);
  assert.deepEqual([whole.holder.claim.value, whole.sharePrice.value], [20, 2]);
  const refused = await read(without(morpho, "convertToAssets(uint256)"));
  assert.deepEqual([refused.holder.shares.value, refused.holder.claim, refused.sharePrice], [10, null, null]);
  const none = await read({ ...without(morpho, "convertToAssets(uint256)"), "balanceOf(address)": n(0n) });
  assert.equal(none.holder.claim.raw, "0");
});
