// lib/wallet/families/aave.ts (spark.head): the Debt tile's SparkLend rate is
// each borrowed reserve's rate compounded, then weighted by debt dollars, the
// borrow APY the position page states (rails-ops ui-jobs 909). rails-server's
// head answer is stubbed. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const stub = `
export const serverMarketOf = () => "spark";
export async function serverAaveV3HeadFigures() { return globalThis.__sparkHead; }
const unused = async () => { throw new Error("not stubbed"); };
export const serverAaveV3Position = unused;
export const nameAaveV3Answer = unused;
export const serverSparkPosition = unused;
export const nameSparkAnswer = unused;
export const serverCollateralSplitInputs = unused;`;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
const stub = ${JSON.stringify("data:text/javascript," + encodeURIComponent(stub))};
export async function resolve(specifier, context, next) {
  if (specifier === "@/lib/sources/api/aave-v3-position-head") return { url: stub, shortCircuit: true };
  if (specifier.startsWith("@/")) {
    for (const ext of [".ts", ".tsx", "/index.ts"]) {
      const url = root + specifier.slice(2) + ext;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier.startsWith(".") && !/\\.[cm]?[jt]sx?$/.test(specifier) && context.parentURL?.startsWith("file:")) {
    for (const ext of [".ts", ".tsx"]) {
      const url = new URL(specifier + ext, context.parentURL).href;
      if (existsSync(fileURLToPath(url))) return { url, shortCircuit: true };
    }
  }
  if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (/^next\\/[a-z-]+$/.test(specifier)) return next(specifier + ".js", context);
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

process.env.RAILS_API_URL = "http://box.test";
process.env.ALCHEMY_URL = "http://rpc.test";
globalThis.fetch = async (input) => {
  throw new Error(`unexpected fetch ${typeof input === "string" ? input : input.url}`);
};

const { spark } = await import("../../lib/wallet/families/aave.ts");
const { aprToApy } = await import("../../lib/aave-family/apy.ts");

const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const DAI = "0x6b175474e89094c44da98b954eedeac495271d0f";
const W = "0x1111111111111111111111111111111111111111";

const position = {
  chain: 1,
  family: "spark",
  familyName: "SparkLend",
  positionId: "p1",
  href: "/ethereum/spark/p1",
  status: "open",
  card: {
    kind: "spark",
    row: {
      borrows: [
        { address: WETH, amount: 2 },
        { address: DAI, amount: 5000 },
      ],
      priceByAddress: { [WETH]: 3000, [DAI]: 1 },
    },
  },
  headRead: "none",
};

test("spark.head hands the tile the page's borrow APY, compounded per reserve", async () => {
  globalThis.__sparkHead = {
    blockNumber: 23_900_000,
    healthFactor: 2,
    totalCollateralUsd: 40_000,
    totalDebtUsd: 11_000,
    reserves: [
      { address: WETH, debtBalanceRaw: "2000000000000000000", borrowApr: 0.12 },
      { address: DAI, debtBalanceRaw: "5000000000000000000000", borrowApr: 0.3 },
    ],
    head: { blockTime: 1_764_400_000 },
  };
  const out = await spark.head([position], W, new AbortController().signal, 1000, {
    rows: [{ positionId: "p1", card: {} }],
  });
  const read = out.positions[0];
  assert.equal(read.headRead, "read");
  const page = (6000 * aprToApy(0.12) + 5000 * aprToApy(0.3)) / 11_000;
  assert.ok(Math.abs(read.debtRate - page) < 1e-12);
  // The raw APR average the tile took before.
  assert.ok(Math.abs(read.debtRate - (6000 * 0.12 + 5000 * 0.3) / 11_000) > 0.005);
});
