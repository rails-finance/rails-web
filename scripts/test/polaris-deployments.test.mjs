// lib/polaris/{deployments,reads}.ts: every Polaris read names its deployment,
// this site's own routes refuse a request that names none, and an answer for
// another deployment is not taken.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { register } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import "../verify/lib/server-only-hook.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = pathToFileURL(REPO + "/").href;
const hook = `
import { existsSync, readFileSync } from "node:fs";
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
    if (url.endsWith(".tsx")) {
      const src = readFileSync(fileURLToPath(url), "utf8");
      const names = [...src.matchAll(/^export (?:async )?(?:function|const) (\\w+)/gm)].map((m) => m[1]);
      const body = names.map((n) => "export const " + n + " = () => null;").join("\\n");
      return { url: "data:text/javascript," + encodeURIComponent(body), shortCircuit: true };
    }
    return next(url, ctx);
  }
  return next(spec, ctx);
}`;
register("data:text/javascript," + encodeURIComponent(hook));

const { POLARIS_2026_08: AUGUST, POLARIS_DEPLOYMENTS } = await import(ROOT + "lib/polaris/deployments.ts");
const { ofPolarisDeployment, PolarisDeploymentMismatch, requestedPolarisDeployment } = await import(
  ROOT + "lib/polaris/reads.ts"
);
const { readPolarisPeth } = await import(ROOT + "lib/api/fetch-polaris-peth.ts");
const { fetchPolarisChainPosition } = await import(ROOT + "lib/api/fetch-polaris-position.ts");
const { fetchPolarisPositions } = await import(ROOT + "lib/api/fetch-polaris-positions.ts");
const { fetchPolarisTimeline } = await import(ROOT + "lib/api/fetch-polaris-timeline.ts");
const { fetchPolarisDepositChain, fetchPolarisLoanChain } = await import(
  ROOT + "lib/api/fetch-polaris-sp-loans-chain.ts"
);
const { readPolarisSpLoans } = await import(ROOT + "lib/sources/api/polaris-sp-loans.ts");
const { loadPolarisBook } = await import(ROOT + "lib/sources/api/polaris-book.ts");

/** A second testnet, as a record would state it. */
const OTHER = { ...AUGUST, apiId: "other-testnet", basePath: "/sepolia/other" };
const ADDRESS = "0xc513fb4b979f1cefc43682ca7ab4a19cee1cacc2";

/** Runs `fn` with every fetch answered by `body`, and returns the URLs asked. */
async function asked(fn, body = {}) {
  const urls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    urls.push(new URL(String(url), "http://site"));
    return new Response(JSON.stringify(body), { status: 200 });
  };
  try {
    await fn();
  } finally {
    globalThis.fetch = real;
  }
  return urls;
}

test("every read names the deployment it was given", async () => {
  const urls = await asked(async () => {
    await readPolarisPeth(OTHER, ADDRESS, { limit: "100" });
    await readPolarisPeth(OTHER, ADDRESS, { limit: "500", offset: "100" });
    await readPolarisPeth(OTHER, ADDRESS, { tx: "0x" + "ab".repeat(32) }, { baseUrl: "https://box.example" });
    await fetchPolarisChainPosition(OTHER, { market: "usdp", cdpId: "8" });
    await fetchPolarisPositions(OTHER, { wallet: ADDRESS, limit: 5 });
    await fetchPolarisTimeline(OTHER, "usdp", "8").catch(() => null);
    await fetchPolarisDepositChain(OTHER, "goldp", "3");
    await fetchPolarisLoanChain(OTHER, "4");
    await readPolarisSpLoans(OTHER, "reserve-loans/floor/daily", {});
  });
  assert.equal(urls.length, 9);
  for (const u of urls) assert.deepEqual(u.searchParams.getAll("deployment"), ["other-testnet"], u.href);
  for (const u of urls.slice(0, 3)) assert.equal(u.searchParams.get("shape"), "2", u.href);
  assert.equal(urls[2].origin, "https://box.example");
  assert.equal(
    urls[3].pathname + urls[3].search,
    "/api/chain/polaris/position?market=usdp&id=8&deployment=other-testnet",
  );
});

test("a request to this site's routes names a deployment it serves, or none is taken", () => {
  const of = (q) => requestedPolarisDeployment(new URLSearchParams(q));
  assert.equal(of(`market=usdp&deployment=${AUGUST.apiId}`), AUGUST);
  assert.equal(of("market=usdp"), null);
  assert.equal(of("deployment=other-testnet"), null);
});

test("an answer that names another deployment is refused, and one that names none is taken", () => {
  for (const answer of [{ deployment: { id: AUGUST.apiId } }, { deployment_id: AUGUST.apiId, days: [] }])
    assert.throws(() => ofPolarisDeployment(OTHER, answer), PolarisDeploymentMismatch);
  for (const answer of [{ deployment: { id: OTHER.apiId } }, { deployment_id: OTHER.apiId }, { rows: [] }, null])
    assert.equal(ofPolarisDeployment(OTHER, answer), answer);
});

test("a market book answered for another deployment reads as not read", async () => {
  const env = process.env.RAILS_API_URL;
  const log = console.error;
  process.env.RAILS_API_URL = "https://box.example";
  console.error = () => {};
  try {
    let book;
    const [url] = await asked(
      async () => {
        book = await loadPolarisBook(OTHER);
      },
      { markets: [{ market: "usdp" }], deployment: { id: AUGUST.apiId, chain_id: 1, deploy_block: 1, addresses: {} } },
    );
    assert.equal(url.searchParams.get("deployment"), "other-testnet");
    assert.deepEqual(book, { markets: [], deployment: null, bookStale: true });
  } finally {
    console.error = log;
    if (env == null) delete process.env.RAILS_API_URL;
    else process.env.RAILS_API_URL = env;
  }
});

test("each record has its own api id, address and daily price series", () => {
  for (const key of [(d) => d.apiId, (d) => d.basePath, (d) => d.dailyPrices.usdp, (d) => d.dailyPrices.goldp])
    assert.equal(new Set(POLARIS_DEPLOYMENTS.map(key)).size, POLARIS_DEPLOYMENTS.length);
});

test("no other file spells a Polaris api path", () => {
  execFileSync(process.execPath, ["scripts/check-polaris-reads.mjs"], { cwd: REPO });
});
