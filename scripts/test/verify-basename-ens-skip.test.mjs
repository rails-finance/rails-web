// scripts/verify/verify-morpho-base-holder-basename.mjs (ui-jobs 884): its
// mainnet ENS read uses ENS_RPC_URL and nothing else. Unset, the plain-.eth
// checks are skipped with a SKIP line, no ENS host is fetched, and the run exits
// 2 under an INCOMPLETE line, so a skip never reads as a pass. Set, the ENS
// read goes to that URL alone. The script runs with every fetch stubbed and
// .env.local read as empty.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import { namehash, normalize } from "viem/ens";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCRIPT = path.join(REPO, "scripts/verify/verify-morpho-base-holder-basename.mjs");
const OWNER = "0x2211d1d0020daea8039e46cf1367962070d77da9";
const UNREGISTERED_NODE = namehash(normalize("this-name-should-not-exist-zzz-9182736.base.eth")).slice(2);

// The preload: .env.local reads as empty, the Base RPC and the API answer from
// fixtures, and every other fetch is recorded and refused.
const preload = `
import fs from "node:fs";
const read = fs.readFileSync;
fs.readFileSync = (p, ...rest) => (String(p).endsWith(".env.local") ? "" : read(p, ...rest));
const OWNER = ${JSON.stringify(OWNER)};
const MISS = ${JSON.stringify(UNREGISTERED_NODE)};
const word = (hex) => "0x" + hex.replace(/^0x/, "").padStart(64, "0");
const json = (v) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } });
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input instanceof Request ? input.url : input));
  process.stderr.write("FETCH " + url.origin + "\\n");
  if (url.origin === "http://base.stub") {
    const body = JSON.parse(init.body);
    const one = (r) => {
      const data = r.params?.[0]?.data ?? "";
      const miss = data.toLowerCase().includes(MISS);
      return { jsonrpc: "2.0", id: r.id, result: word(miss ? "0" : OWNER) };
    };
    return json(Array.isArray(body) ? body.map(one) : one(body));
  }
  if (url.origin === "http://api.stub") {
    const holder = url.searchParams.get("holder");
    if (holder.startsWith("this-name")) return json({ holder: null, holderError: "unresolved-basename" });
    if (url.pathname.endsWith("/vault")) return json({ holder: { address: OWNER }, holderError: null });
    return json({ holder: OWNER, holderEnsName: holder, holderError: null });
  }
  throw new TypeError("fetch failed (test stub)");
};
`;

function run(extraEnv) {
  const dir = mkdtempSync(path.join(tmpdir(), "verify-basename-"));
  const file = path.join(dir, "preload.mjs");
  writeFileSync(file, preload);
  try {
    const env = { ...process.env, BASE_RPC_URL: "http://base.stub", BASE: "http://api.stub", ...extraEnv };
    if (!extraEnv.ENS_RPC_URL) delete env.ENS_RPC_URL;
    const r = spawnSync(process.execPath, ["--import", pathToFileURL(file).href, SCRIPT], { env, encoding: "utf8" });
    const origins = [...new Set([...r.stderr.matchAll(/^FETCH (\S+)$/gm)].map((m) => m[1]))];
    return { code: r.status, out: r.stdout, origins };
  } finally {
    rmSync(file);
    rmdirSync(dir);
  }
}

test("with ENS_RPC_URL unset the ENS checks are skipped, nothing else is fetched, and the run is not a pass", () => {
  const { code, out, origins } = run({});
  assert.match(out, /^SKIP {2}3\/3a\/3b — ENS_RPC_URL is not set/m);
  assert.match(out, /^7 passed · 0 failed · 3 skipped$/m);
  assert.match(out, /^INCOMPLETE — 3\/3a\/3b skipped; set ENS_RPC_URL for a full run$/m);
  assert.doesNotMatch(out, /ALL CHECKS PASS/);
  assert.equal(code, 2);
  assert.deepEqual(origins.sort(), ["http://api.stub", "http://base.stub"]);
});

test("with ENS_RPC_URL set the ENS read goes to it alone", () => {
  const { code, out, origins } = run({ ENS_RPC_URL: "http://ens.stub" });
  // The stub refuses the ENS host, so the read errors there; no public host is tried.
  assert.ok(origins.includes("http://ens.stub"));
  assert.deepEqual(
    origins.filter((o) => !["http://api.stub", "http://base.stub", "http://ens.stub"].includes(o)),
    [],
  );
  assert.notEqual(code, 0);
  assert.doesNotMatch(out, /ALL CHECKS PASS/);
});
