// Aave V3 Arbitrum's account switches through rails-server
// (lib/api/aave-family-account-switches.ts, lane aave-v3-arbitrum, from
// app/api/chain/aave-v3-arbitrum/account-switches/route.ts): a good server
// answer is served with the route's Cache-Control; a 5xx or a refused
// connection takes the Pool-log read, and the route gate then reads the chain
// without asking for its down window. Each case imports a fresh copy of the
// module so the gate starts up.
// The modules import through `@/`, so this file resolves `@/` and
// extensionless paths as aave-v3-arbitrum-sieve-source.test.mjs does.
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

const { NextRequest, NextResponse } = await import("next/server.js");

const WALLET = "0x4b1e00000000000000000000000000000000d618";
const SERVED = {
  wallet: WALLET,
  emode: [],
  collateralEnabled: ["0xaf88d065e77c8cc2239327c5edb3a432268e5831"],
  toBlock: 530_000_000,
  checkpoint: 529_999_000,
};

let fresh = 0;
async function proxy() {
  fresh += 1;
  const m = await import(ROOT + `lib/api/aave-family-account-switches.ts?case=${fresh}`);
  return m.proxyAccountSwitches;
}

function chainRead() {
  const asked = [];
  return {
    asked,
    read: async (wallet) => {
      asked.push(wallet);
      return NextResponse.json({ wallet, emode: [], collateralEnabled: [], from: "chain" });
    },
  };
}

const request = () =>
  new NextRequest(`https://rails.example/api/chain/aave-v3-arbitrum/account-switches?wallet=${WALLET}`);

function stubFetch(answer) {
  const urls = [];
  test.mock.method(globalThis, "fetch", async (url) => {
    urls.push(String(url));
    return answer();
  });
  return urls;
}

test.afterEach(() => test.mock.restoreAll());

test("a good server answer is served, lane aave-v3-arbitrum, and the chain is not read", async () => {
  const proxyAccountSwitches = await proxy();
  const urls = stubFetch(
    () => new Response(JSON.stringify(SERVED), { status: 200, headers: { "content-type": "application/json" } }),
  );
  const chain = chainRead();
  const res = await proxyAccountSwitches(request(), "aave-v3-arbitrum", chain.read);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), SERVED);
  assert.equal(res.headers.get("cache-control"), "public, max-age=60, s-maxage=300");
  assert.equal(urls.length, 1);
  assert.match(urls[0], /\/api\/at-block\/aave-v3\/account-switches\?lane=aave-v3-arbitrum&wallet=0x4b1e/);
  assert.equal(chain.asked.length, 0, "no Pool-log read");
});

test("a 5xx takes the Pool-log read, and the down window then skips the server", async () => {
  const proxyAccountSwitches = await proxy();
  const urls = stubFetch(
    () => new Response(JSON.stringify({ error: "Arbitrum Sieve not configured" }), { status: 503 }),
  );
  const chain = chainRead();
  const first = await proxyAccountSwitches(request(), "aave-v3-arbitrum", chain.read);
  assert.equal((await first.json()).from, "chain", "the 503 falls back to the chain");
  const second = await proxyAccountSwitches(request(), "aave-v3-arbitrum", chain.read);
  assert.equal((await second.json()).from, "chain");
  assert.equal(urls.length, 1, "inside the down window the server is not asked");
  assert.deepEqual(chain.asked, [WALLET, WALLET]);
});

test("a refused connection takes the Pool-log read", async () => {
  const proxyAccountSwitches = await proxy();
  test.mock.method(globalThis, "fetch", async () => {
    throw new TypeError("fetch failed: connect ECONNREFUSED");
  });
  const chain = chainRead();
  const res = await proxyAccountSwitches(request(), "aave-v3-arbitrum", chain.read);
  assert.equal((await res.json()).from, "chain");
  assert.deepEqual(chain.asked, [WALLET]);
});
