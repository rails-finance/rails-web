// The sale route (app/api/chain/tx-legs) where the chain does not answer for the
// decimals of the token paid back: the answer guesses no scale, is not cached
// anywhere, and the next request reads the token again. Driven against a mocked
// fetch; no request leaves the process.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const ROOT = ${JSON.stringify(ROOT)};
export async function resolve(spec, ctx, next) {
  let url = null;
  if (spec.startsWith("@/")) url = ROOT + spec.slice(2);
  else if (spec.startsWith("./") || spec.startsWith("../")) url = new URL(spec, ctx.parentURL).href;
  if (url) {
    if (!/\\.[a-z]+$/.test(url)) {
      for (const ext of [".ts", ".tsx", "/index.ts"]) {
        if (existsSync(fileURLToPath(url + ext))) { url += ext; break; }
      }
    }
    return next(url, ctx);
  }
  if (spec === "next/server") return next("next/server.js", ctx);
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

process.env.API_BEARER_TOKEN = "test-token";
process.env.RAILS_API_URL = "https://api.example";
process.env.ALCHEMY_URL = "https://alchemy.example/eth-mainnet";
delete process.env.ETHEREUM_TRANSFERS_RPC_URL;

const { GET } = await import(ROOT + "app/api/chain/tx-legs/route.ts");
const { saleReading } = await import(ROOT + "lib/shared/tx-legs.ts");
const { resolveErc20Meta } = await import(ROOT + "lib/sources/chain/erc20-meta.ts");
const { decimalsWhy, unreadTokensOf } = await import(ROOT + "lib/shared/decimals-unread.ts");
const { NextRequest } = await import("next/server.js");
const { encodeFunctionResult, multicall3Abi, encodeAbiParameters, decodeFunctionData, erc20Abi } = await import("viem");

const WALLET = "0x1111111111111111111111111111111111111111";
const ROUTER = "0x9da8b48441583a2b93e2ef8213aad0ec0b392c69";
const SOLD = "0x3333333333333333333333333333333333333333";
const PAID = "0x4444444444444444444444444444444444444444";
const HASH = "0x" + "7".padStart(64, "0");
const TRANSFER = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const word = (a) => "0x" + a.slice(2).padStart(64, "0");
const log = (address, from, to, value, i) => ({
  address,
  topics: [TRANSFER, word(from), word(to)],
  data: "0x" + value.toString(16).padStart(64, "0"),
  blockHash: "0x" + "9".padStart(64, "0"),
  blockNumber: "0x10",
  logIndex: "0x" + i.toString(16),
  removed: false,
  transactionHash: HASH,
  transactionIndex: "0x0",
});

/** The token paid back, and the calls each request makes of the chain. */
let paid = PAID;
let calls = 0;
/** Puts the clock past the hold on a failed read. */
const clock = Date.now;
const passHold = () => {
  const at = Date.now() + 30_001 - clock();
  Date.now = () => clock() + at;
};
/** The chain: 2,500 of a six-decimal token paid back for one sold. `answers`:
 *  whether it answers a call at all. */
let answers = false;
/** A token whose contract has no decimals call. */
const NONE = "0x6666666666666666666666666666666666666666";
globalThis.fetch = async (url, init) => {
  if (String(url).startsWith("https://api.example")) return new Response("{}", { status: 503 });
  const one = (body) => {
    const reply = (result) => ({ jsonrpc: "2.0", id: body.id, result });
    if (body.method === "eth_chainId") return reply("0x1");
    if (body.method === "alchemy_getAssetTransfers") return reply({ transfers: [] });
    if (body.method === "eth_getTransactionReceipt")
      return reply({
        blockHash: "0x" + "9".padStart(64, "0"),
        blockNumber: "0x10",
        contractAddress: null,
        cumulativeGasUsed: "0x0",
        effectiveGasPrice: "0x0",
        from: WALLET,
        gasUsed: "0x0",
        logs: [log(SOLD, WALLET, ROUTER, 5, 1), log(paid, ROUTER, WALLET, 2_500_000_000, 2)],
        logsBloom: "0x" + "0".repeat(512),
        status: "0x1",
        to: ROUTER,
        transactionHash: HASH,
        transactionIndex: "0x0",
        type: "0x2",
      });
    if (body.method === "eth_call") calls++;
    if (body.method === "eth_call" && !answers)
      return { jsonrpc: "2.0", id: body.id, error: { code: -32000, message: "upstream unavailable" } };
    if (body.method === "eth_call") {
      const { args } = decodeFunctionData({ abi: multicall3Abi, data: body.params[0].data });
      const result = args[0].map(({ target, callData }) => {
        const none = { success: false, returnData: "0x" };
        try {
          const { functionName } = decodeFunctionData({ abi: erc20Abi, data: callData });
          if (functionName === "decimals" && target.toLowerCase() === NONE) return none;
          if (functionName === "decimals")
            return { success: true, returnData: encodeAbiParameters([{ type: "uint8" }], [6]) };
          return { success: true, returnData: encodeAbiParameters([{ type: "string" }], ["USDX"]) };
        } catch {
          return none;
        }
      });
      return reply(encodeFunctionResult({ abi: multicall3Abi, functionName: "aggregate3", result }));
    }
    throw new Error(`unexpected ${body.method}`);
  };
  const body = JSON.parse(init.body);
  return new Response(JSON.stringify(Array.isArray(body) ? body.map(one) : one(body)), { status: 200 });
};
const ask = async (hash = HASH) => {
  const r = await GET(
    new NextRequest(`https://x.example/api/chain/tx-legs?chain=1&hash=${hash}&wallet=${WALLET}&via=${ROUTER}`),
  );
  return { status: r.status, cache: r.headers.get("cache-control"), legs: await r.json() };
};

test("a token the chain did not answer for: no scale, no cache, no sale, and a request after the hold reads it", async () => {
  const unread = await ask();
  assert.equal(unread.status, 200);
  assert.equal(unread.cache, "no-store");
  assert.equal(unread.legs.decimalsUnread, true);
  assert.equal(unread.legs.back[0].decimals, null);
  assert.deepEqual(saleReading(unread.legs, ROUTER), { sold: false, why: "decimals-unread" });
  // The chain is down, so the contract is not asked for its name as well; the
  // next request finds the failure held and asks nothing.
  const down = calls;
  assert.equal((await ask()).legs.decimalsUnread, true);
  assert.equal(calls, down);

  answers = true;
  passHold();
  const read = await ask();
  assert.equal(read.legs.cached, false);
  assert.match(read.cache, /immutable/);
  assert.equal("decimalsUnread" in read.legs, false);
  assert.equal(read.legs.back[0].decimals, 6);
  assert.equal(saleReading(read.legs, ROUTER).sold, true);
});

const leg = (token, decimals, raw, usd) => ({
  token,
  symbol: token,
  decimals,
  raw,
  counterparty: ROUTER,
  source: "log",
  logIndex: 1,
  ...(usd != null ? { usd } : {}),
});
test("legs back in two tokens are not ranked while one has no scale", () => {
  const back = [leg(PAID, 6, "2500000000", 1), leg("0x55", null, "10", 3000)];
  assert.deepEqual(saleReading({ sent: [leg(SOLD, null, "5")], back }, ROUTER), {
    sold: false,
    why: "decimals-unread",
  });
});
test("a part that came back in a token with no scale states no sale", () => {
  const back = [leg(SOLD, null, "2"), leg(PAID, 6, "2500000000")];
  assert.deepEqual(saleReading({ sent: [leg(SOLD, null, "5")], back }, ROUTER), {
    sold: false,
    why: "decimals-unread",
  });
});

test("a contract that states no decimals is told apart from a chain that did not answer", async () => {
  const words = async () => {
    const meta = (await resolveErc20Meta([NONE], 1)).get(NONE);
    return { meta, why: decimalsWhy(unreadTokensOf([{ address: NONE, meta }])) };
  };
  answers = false;
  const out = await words();
  assert.equal(out.meta.noDecimals, undefined);
  assert.equal(out.why, "Not stated: the decimals of 0x6666…6666 were not read. Reload to try again.");
  answers = true;
  passHold();
  const refused = await words();
  assert.deepEqual([refused.meta.unresolved, refused.meta.noDecimals], [true, true]);
  assert.equal(refused.why, "Not stated: the contract of USDX states no decimals.");
  // The refusal is an answer, so it is kept: no further call.
  answers = false;
  assert.equal((await words()).meta.noDecimals, true);
});

test("a sale into a token whose contract states no decimals is kept, with no scale", async () => {
  answers = true;
  paid = NONE;
  const hash = "0x" + "8".padStart(64, "0");
  const first = await ask(hash);
  assert.deepEqual([first.legs.back[0].decimals, first.legs.back[0].noDecimals], [null, true]);
  assert.equal("decimalsUnread" in first.legs, false);
  assert.match(first.cache, /immutable/);
  assert.deepEqual(saleReading(first.legs, ROUTER), { sold: false, why: "decimals-unread" });
  assert.equal((await ask(hash)).legs.cached, true);
});
