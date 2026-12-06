// The Aave V3 Arbitrum timeline answered from victoria's Sieve (rails-server
// routes/arbitrumFamily.ts, coverage.source "sieve", status "indexed"): the
// contract accepts the pair, the reader turns it into the index with the block
// its chain proof starts at and no confirmation line, and the whole-life gate
// takes it whole; a store answer keeps its confirmation and its swept span.
// The modules import through `@/`, so this file resolves `@/` and
// extensionless paths as arbitrum-over-budget.test.mjs does.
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
  // next build resolves \`server-only\` to its own guard; under plain node it is a no-op.
  if (spec === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

// fetch-with-auth reads the token when it loads.
process.env.API_BEARER_TOKEN = "test-token";
process.env.RAILS_API_URL = "https://api.example";

const { readTimelineAnswer } = await import(ROOT + "lib/aave-v3-arbitrum/api-contract.ts");
const { loadAaveV3ArbitrumTimeline } = await import(ROOT + "lib/sources/api/aave-v3-arbitrum-timeline.ts");
const { aaveV3ArbitrumWholeLife } = await import(ROOT + "lib/aave-v3-arbitrum/whole-life.ts");

const WALLET = "0x4b1e00000000000000000000000000000000d618";

/** The server's envelope with no rows (no token reads), from `source`. */
function answer(source, status, extra = {}) {
  return {
    wallet: WALLET,
    rows: [],
    totalEvents: 0,
    truncated: false,
    transfersCaptured: true,
    coverage: {
      source,
      status,
      bodyThroughBlock: 528_000_000,
      tailThroughBlock: null,
      confirmedThroughBlock: 528_000_000,
      arb1ThroughBlock: null,
      throughBlock: 528_000_000,
      validatedAt: null,
      droppedCount: 0,
      dropped: [],
      fromDeployment: true,
      gaps: [],
      ...extra,
    },
  };
}

function stubFetch(body) {
  test.mock.method(
    globalThis,
    "fetch",
    async () => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } }),
  );
}

test.afterEach(() => test.mock.restoreAll());

const SIEVE = { chainVerifiedFrom: 524_836_785, indexVerifiedThrough: 525_762_480, confirmedThroughBlock: null };

test("the contract accepts source 'sieve' with status 'indexed', and refuses 'indexed' from a store or an unknown source", () => {
  const c = readTimelineAnswer(answer("sieve", "indexed", SIEVE))?.coverage;
  assert.equal(c?.source, "sieve");
  assert.equal(c?.status, "indexed");
  assert.equal(c?.chainVerifiedFrom, 524_836_785, "the chain proof's first block is read");
  assert.equal(readTimelineAnswer(answer("tenderly", "indexed")), null, "a store answer is never 'indexed'");
  assert.equal(readTimelineAnswer(answer("hypersync", "confirmed")), null);
  assert.equal(
    readTimelineAnswer(answer("tenderly", "confirmed"))?.coverage.chainVerifiedFrom,
    undefined,
    "a store answer carries no chain proof",
  );
});

test("a Sieve answer reads as the index: the chain proof's block, no confirmation line, and whole", async () => {
  stubFetch(answer("sieve", "indexed", SIEVE));
  const t = await loadAaveV3ArbitrumTimeline(WALLET);
  assert.ok(t, "the answer is read");
  assert.equal(t.coverage.source, "index");
  assert.equal(t.coverage.confirmation, undefined, "the index carries no store verdict");
  assert.equal(t.coverage.throughBlock, 528_000_000);
  assert.equal(t.coverage.toBlock, 528_000_000, "the span reaches the block the Sieve is current to");
  assert.deepEqual(
    t.coverage.indexProof,
    { chainVerifiedFrom: 524_836_785 },
    "the footer's block, read from the answer",
  );
  assert.equal(aaveV3ArbitrumWholeLife(t.coverage), true);
});

test("a store answer's span ends where its body and tail swept, not at the block it is current to", async () => {
  stubFetch(
    answer("tenderly", "confirmed", {
      bodyThroughBlock: 520_000_000,
      tailThroughBlock: null,
      confirmedThroughBlock: 528_000_000,
      throughBlock: 528_000_000,
    }),
  );
  const t = await loadAaveV3ArbitrumTimeline(WALLET);
  assert.ok(t, "the answer is read");
  assert.equal(t.coverage.toBlock, 520_000_000, "the holes footer's 'swept to' block is the body's");
  assert.equal(
    t.coverage.throughBlock,
    528_000_000,
    "the through line still names the block the history is current to",
  );
  assert.equal(t.coverage.indexProof, undefined);
});

test("a store answer keeps its confirmation, and an unconfirmed one is not whole", async () => {
  stubFetch(answer("tenderly", "unconfirmed"));
  const t = await loadAaveV3ArbitrumTimeline(WALLET);
  assert.ok(t, "the answer is read");
  assert.equal(t.coverage.source, "tenderly");
  assert.equal(t.coverage.confirmation?.status, "unconfirmed");
  assert.equal(aaveV3ArbitrumWholeLife(t.coverage), false);
});
