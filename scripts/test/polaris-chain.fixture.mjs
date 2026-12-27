// Shared by polaris-wrong-chain.test.mjs and polaris-no-code.test.mjs (ui-jobs
// 932): resolves `@/` as arbitrum-over-budget.test.mjs does, points Sepolia at
// a stub host, and answers its JSON-RPC from a mocked fetch. Each case is a
// separate test file because the chain client, and its chain-id verdict, is cached
// per process.
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { decodeFunctionData, encodeFunctionResult, multicall3Abi, toFunctionSelector } from "viem";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ROOT = pathToFileURL(REPO + "/").href;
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

export const SEPOLIA_URL = "https://rpc.example/sepolia-var";
process.env.SEPOLIA_RPC_URL = SEPOLIA_URL;
process.env.API_BEARER_TOKEN = "test-token";
process.env.RAILS_API_URL = "https://api.example";

const HEAD = 26_530_516;
// Twelve words of 1: every getter the reads send decodes from it (a uint256 or
// int256 of 1, true, address 0x…01, the CDP struct).
const ONES = "0x" + ("0".repeat(63) + "1").repeat(12);
const AGGREGATE3 = toFunctionSelector("aggregate3((address,bool,bytes)[])");
const hex = (n) => "0x" + n.toString(16);
const block = {
  number: hex(HEAD),
  hash: "0x" + "11".repeat(32),
  parentHash: "0x" + "22".repeat(32),
  timestamp: hex(1_764_534_000),
  nonce: "0x0000000000000000",
  sha3Uncles: "0x" + "00".repeat(32),
  logsBloom: "0x" + "00".repeat(256),
  transactionsRoot: "0x" + "00".repeat(32),
  stateRoot: "0x" + "00".repeat(32),
  receiptsRoot: "0x" + "00".repeat(32),
  miner: "0x" + "00".repeat(20),
  difficulty: "0x0",
  totalDifficulty: "0x0",
  extraData: "0x",
  size: "0x0",
  gasLimit: "0x0",
  gasUsed: "0x0",
  baseFeePerGas: "0x0",
  transactions: [],
  uncles: [],
};

/** Mock the stub host as an endpoint answering `eth_chainId` with `chainId`.
 *  In a Multicall3 aggregate3, a call to an address `codeless` names (every
 *  address, by default) succeeds with empty return data, as an address with
 *  no code answers, one whose place in the aggregate `failed` names reverts,
 *  and any other call answers ONES. Any other eth_call
 *  answers empty data. Returns the methods
 *  the host was asked, in order. */
export function mockSepoliaHost(t, chainId, { codeless = () => true, failed = () => false } = {}) {
  const seen = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    if (String(url) !== SEPOLIA_URL) throw new Error(`unexpected fetch ${url}`);
    const body = JSON.parse(init.body);
    const one = (m) => {
      seen.push(m.method);
      let result;
      if (m.method === "eth_chainId") result = hex(chainId);
      else if (m.method === "eth_blockNumber") result = hex(HEAD);
      else if (m.method === "eth_getBlockByNumber") result = block;
      else if (m.method === "eth_call" && m.params[0].data.startsWith(AGGREGATE3)) {
        const { args } = decodeFunctionData({ abi: multicall3Abi, data: m.params[0].data });
        result = encodeFunctionResult({
          abi: multicall3Abi,
          functionName: "aggregate3",
          result: args[0].map(({ target }, i) => ({
            success: !failed(i),
            returnData: codeless(target.toLowerCase()) ? "0x" : ONES,
          })),
        });
      } else if (m.method === "eth_call") result = "0x";
      else throw new Error(`unexpected ${m.method}`);
      return { jsonrpc: "2.0", id: m.id, result };
    };
    const answer = Array.isArray(body) ? body.map(one) : one(body);
    return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
  });
  return seen;
}

/** What each of the four /api/chain/polaris routes answers. */
export async function polarisReads() {
  const { POLARIS_2026_08 } = await import(ROOT + "lib/polaris/deployments.ts");
  const ask = async (route, query = "") => {
    const { GET } = await import(ROOT + `app/api/chain/polaris/${route}/route.ts`);
    const url = new URL(`http://x/?deployment=${POLARIS_2026_08.apiId}${query}`);
    const res = await GET({ nextUrl: url });
    return { status: res.status, cache: res.headers.get("cache-control"), body: await res.json() };
  };
  return {
    markets: await ask("markets"),
    position: await ask("position", "&market=usdp&id=1"),
    deposit: await ask("stability-pool", "&market=usdp&id=1"),
    loan: await ask("reserve-loan", "&id=1"),
  };
}
