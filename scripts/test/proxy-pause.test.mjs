// The paused-chain rewrite in proxy.ts (PAUSED_CHAINS, lib/shared/chains.ts): a paused chain's
// routes and its /coverage and /status pages rewrite to /paused/<path>; every other path passes
// through, a registered chain with no explorers (Robinhood) included. The modules import through
// `@/`, so this file resolves `@/` and extensionless paths as chain-launch.test.mjs does.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  if (spec === "next/server") return next("next/server.js", ctx);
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
  return next(spec, ctx);
}
`;
register("data:text/javascript," + encodeURIComponent(hook));

const { NextRequest } = await import("next/server.js");
const { proxy, config } = await import("../../proxy.ts");
const { createRequire } = await import("node:module");
const { pathToRegexp } = createRequire(import.meta.url)("next/dist/compiled/path-to-regexp");
const { PAUSED_CHAINS, CHAINS } = await import("../../lib/shared/chains.ts");

const ORIGIN = "http://localhost:3000";
/** The path a request is rewritten to, or null when it passes through. */
const rewriteOf = (path) => {
  const to = proxy(new NextRequest(ORIGIN + path)).headers.get("x-middleware-rewrite");
  return to ? to.replace(ORIGIN, "") : null;
};

test("a paused chain's routes and chain-keyed pages rewrite to the paused page", () => {
  assert.ok(PAUSED_CHAINS.length > 0, "a chain is paused");
  for (const id of PAUSED_CHAINS) {
    const slug = CHAINS[id].slug;
    for (const path of [
      `/${slug}`,
      `/${slug}/aave-v3`,
      `/${slug}/aave-v3/markets`,
      `/coverage/${slug}`,
      `/status/${slug}`,
    ])
      assert.equal(rewriteOf(path), `/paused${path}`, path);
  }
});

test("the proxy's matcher reaches every paused chain's routes, so the rewrite runs on them", () => {
  const matchers = config.matcher.map((m) => pathToRegexp(m, [], { strict: true, sensitive: false, delimiter: "/" }));
  for (const id of PAUSED_CHAINS) {
    const slug = CHAINS[id].slug;
    for (const path of [
      `/${slug}`,
      `/${slug}/aave-v3`,
      `/${slug}/aave-v3/markets/0xabc`,
      `/coverage/${slug}`,
      `/status/${slug}`,
    ])
      assert.ok(
        matchers.some((re) => re.test(path)),
        `${path} is outside config.matcher`,
      );
  }
});

test("every other path passes through: Ethereum, Robinhood, /status/prices and /paused itself", () => {
  for (const path of [
    "/ethereum/aave-v3",
    "/sepolia/polaris",
    "/coverage/ethereum",
    "/status/ethereum",
    "/status/prices",
    "/status/robinhood",
    "/coverage/robinhood",
    "/paused/base/aave-v3",
  ])
    assert.equal(rewriteOf(path), null, path);
});
