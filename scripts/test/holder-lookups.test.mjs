// A page reads what its holder is on chain beside its own reads, and stores the answer only where it found a position
// (rails-ops ui-jobs 1219). The server half of real pages is run against a backend that holds nothing about the address
// and a chain where it has no code. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const wallet = (n) => `0x1${n.toString(16).padStart(39, "0")}`;
const run = async (status, pages, env = {}) => {
  const { stdout } = await promisify(execFile)(
    process.execPath,
    [
      path.join(REPO, "node_modules/tsx/dist/cli.mjs"),
      "--tsconfig",
      "tsconfig.json",
      "scripts/test/position-reads-failed.render.mjs",
      String(status),
      JSON.stringify(pages),
    ],
    { cwd: REPO, env: { ...process.env, CHAIN_ANSWERS: "1", ...env }, maxBuffer: 1 << 26 },
  );
  return JSON.parse(stdout.trim().split("\n").at(-1));
};
const STAKE = "liquity-v1/staking/[wallet]";
const count = (requests, what) => requests.filter((r) => what.test(r)).length;
const CODE = /^rpc eth_getCode$/;
const STORED = /^POST \S+\/api\/reference\/address-kind /;
const ASKED = /^GET \S+\/api\/reference\/address-kind\?/;

test("a first visit to a found position reads the chain once, shows the kind, and stores it once", async () => {
  const [[, did, requests, kind]] = await run(200, [[STAKE, { wallet: wallet(1) }]]);
  assert.deepEqual([did, kind], ["page", "account"]);
  assert.deepEqual([count(requests, ASKED), count(requests, CODE), count(requests, STORED)], [1, 1, 1]);
  // The name's one round: the one endpoint, asked once.
  assert.equal(count(requests, /^rpc eth_call$/), 1);
});

test("a page that ends in 'not found', or holds no event of the wallet, stores nothing", async () => {
  const none = await Promise.all([
    run(404, [[STAKE, { wallet: wallet(1) }]]),
    run(200, [["aave-v3/[wallet]", { wallet: wallet(1) }]]),
    run(500, [[STAKE, { wallet: wallet(1) }]]),
  ]);
  assert.deepEqual(
    none.map(([[, did]]) => did),
    ["not found", "page", "page"],
  );
  for (const [[route, , requests]] of none) {
    assert.equal(count(requests, ASKED), 1, route);
    assert.deepEqual([count(requests, CODE), count(requests, STORED)], [1, 0], route);
  }
});

test("past the ceiling a found position's holder is neither read nor stored", async () => {
  // Each page takes two of the 500: a name and a kind.
  const pages = Array.from({ length: 252 }, (_, i) => [STAKE, { wallet: wallet(i + 1) }]);
  const out = await run(200, pages);
  const read = out.filter(([, , requests]) => count(requests, CODE) > 0).length;
  const stored = out.filter(([, , requests]) => count(requests, STORED) > 0).length;
  assert.deepEqual([read, stored], [250, 250]);
  assert.ok(out.every(([, did]) => did === "page"));
});

test("an Ethereum page's lookups are the name and the kind, and nothing else", async () => {
  const w = wallet(1);
  const [[, , requests]] = await run(200, [[STAKE, { wallet: w }]]);
  const api = (p) => `GET http://127.0.0.1:1/api/${p}`;
  // The chain's id is asked once or twice, by how the two lookups overlap.
  assert.deepEqual(
    requests.filter((q, i) => q !== "rpc eth_chainId" || requests.indexOf(q) === i).toSorted(),
    [
      api(`at-block/names?chain=1&addresses=${w}`),
      api(`liquity-v1/staking/timeline?wallet=${w}&limit=500&order=desc`),
      api(`reference/address-kind?chain=1&address=${w}`),
      `POST http://127.0.0.1:1/api/reference/address-kind {"chain":1,"address":"${w}","kind":"account","shape":{},"block":100}`,
      "rpc eth_blockNumber",
      "rpc eth_call",
      "rpc eth_chainId",
      "rpc eth_getCode",
    ].toSorted(),
  );
});

test("a Polaris page asks for its holder's name, and never for the kind", async () => {
  const w = wallet(1);
  // Every read's answer in one body: the CDP's row, and the deposit's and the loan's.
  const API_BODY = JSON.stringify({
    data: [{ market: "usdp", cdpId: "12", owner: w }],
    events: [],
    rows: [],
    position: { holder: w },
  });
  const at = "/sepolia/polaris";
  // One process each: a name is kept for the next page of the same one.
  const pages = await Promise.all(
    [
      [`${at}/[market]/[id]`, { market: "usdp", id: "12" }],
      [`${at}/stability-pool/[market]/[id]`, { market: "usdp", id: "12" }],
      [`${at}/reserve-loans/[id]`, { id: "12" }],
      [`${at}/peth/[address]`, { address: w }],
    ].map((page) => run(200, [page], { API_BODY })),
  );
  for (const [[route, did, requests]] of pages) {
    assert.equal(did, "page", route);
    assert.equal(count(requests, new RegExp(`/at-block/names\\?chain=1&addresses=${w}$`)), 1, route);
    assert.deepEqual([count(requests, /address-kind/), count(requests, CODE)], [0, 0], route);
  }
});
