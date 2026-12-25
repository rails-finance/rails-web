// The pass's two read caps: RPC_LIMIT in the RPC proxy (calls sent upstream)
// and FETCH_LIMIT on hostFetch (reads of our hosts, logged in LOAD_LOG).
// Run against a local stub; no provider or host of ours is called.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const VERIFY = join(HERE, "..", "verify");

const stubServer = async () => {
  let asked = 0;
  const s = http.createServer((req, res) => {
    let b = "";
    req.on("data", (c) => (b += c));
    req.on("end", () => {
      asked += 1;
      const body = JSON.parse(b || "{}");
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id ?? 1, result: "0x1" }));
    });
  });
  await new Promise((r) => s.listen(0, "127.0.0.1", r));
  return { s, port: s.address().port, asked: () => asked };
};

test("RPC_LIMIT: the call past the limit is not sent, and /__count says limited", async (t) => {
  const stub = await stubServer();
  const dir = mkdtempSync(join(tmpdir(), "rpc-limit-test-"));
  const port = 19600 + Math.floor(Math.random() * 300);
  const proxy = spawn(process.execPath, [join(VERIFY, "rpc-counting-proxy.mjs")], {
    env: {
      PATH: process.env.PATH,
      PORT: String(port),
      RPC_CACHE_DIR: dir,
      RPC_QUIET: "1",
      RPC_LIMIT: "2",
      UPSTREAM: `http://127.0.0.1:${stub.port}/secret-key-abc123`,
    },
    stdio: "ignore",
  });
  t.after(() => {
    proxy.kill("SIGKILL");
    stub.s.close();
    rmSync(dir, { recursive: true, force: true });
  });
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(`http://127.0.0.1:${port}/__pins`);
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  // Distinct params each time, at an explicit block: each is a cache miss.
  const call = (n) =>
    fetch(`http://127.0.0.1:${port}/upstream`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: n,
        method: "eth_getBalance",
        params: [`0x${"0".repeat(39)}${n}`, "0x10"],
      }),
    });
  assert.equal((await call(1)).status, 200);
  assert.equal((await call(2)).status, 200);
  const third = await call(3);
  assert.equal(third.status, 503);
  assert.match((await third.json()).error, /^RPC_LIMIT: the 2 upstream calls/);
  assert.equal(stub.asked(), 2, "the third call never reached the upstream");
  assert.equal((await call(1)).status, 200, "a cached answer is still served");
  const count = await (await fetch(`http://127.0.0.1:${port}/__count`)).json();
  assert.equal(count.limit, 2);
  assert.equal(count.limited, true);
  assert.equal(count.overLimit, 1);
  assert.doesNotMatch(JSON.stringify(count), /secret-key/);
});

test("FETCH_LIMIT: each hostFetch to BASE is logged; the read past the limit ends the run INCOMPLETE", async (t) => {
  const stub = await stubServer();
  const dir = mkdtempSync(join(tmpdir(), "fetch-limit-test-"));
  t.after(() => {
    stub.s.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const log = join(dir, "load.jsonl");
  const script = join(dir, "reads.mjs");
  writeFileSync(
    script,
    `import { hostFetch, BASE } from ${JSON.stringify(join(VERIFY, "lib", "host.mjs"))};
for (const p of ["/api/a", "/api/b?x=1", "/api/c"]) { await hostFetch(BASE + p); console.log("read " + p); }
await fetch("http://127.0.0.1:1/").catch(() => {});
console.log("ALL READ");`,
  );
  const run = (env) =>
    new Promise((resolve) => {
      const c = spawn(process.execPath, [script], {
        env: { PATH: process.env.PATH, BASE: `http://127.0.0.1:${stub.port}`, LOAD_LOG: log, ...env },
      });
      let out = "";
      c.stdout.on("data", (d) => (out += d));
      c.stderr.on("data", (d) => (out += d));
      c.on("close", (code) => resolve({ code, out }));
    });
  const capped = await run({ FETCH_LIMIT: "2" });
  assert.equal(capped.code, 2);
  assert.match(capped.out, /read \/api\/b\?x=1/);
  assert.match(capped.out, /^INCOMPLETE — the run's 2 hostFetch reads are spent; \/api\/c was not read$/m);
  assert.equal(stub.asked(), 2);
  const lines = readFileSync(log, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.deepEqual(
    lines.filter((l) => l.fetch).map((l) => [l.script, l.fetch]),
    [
      ["reads.mjs", "/api/a"],
      ["reads.mjs", "/api/b?x=1"],
      ["reads.mjs", "/api/c"],
    ],
  );
  assert.equal(lines.filter((l) => l.refused).length, 1);
  // The log is shared: a second run under the same limit reads nothing.
  const next = await run({ FETCH_LIMIT: "2" });
  assert.equal(next.code, 2);
  assert.equal(stub.asked(), 2);
  // No limit: every read is logged and sent.
  const open = await run({});
  assert.equal(open.code, 0);
  assert.match(open.out, /ALL READ/);
  assert.equal(stub.asked(), 5);
});

test("FETCH_LIMIT=0 allows no read", async () => {
  const dir = mkdtempSync(join(tmpdir(), "fetch-zero-test-"));
  try {
    const r = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { hostFetch } from ${JSON.stringify(join(VERIFY, "lib", "host.mjs"))};
await hostFetch("http://127.0.0.1:1/x").then(() => console.log("SENT"), () => console.log("SENT"));`,
      ],
      {
        env: { PATH: process.env.PATH, BASE: "http://127.0.0.1:1", LOAD_LOG: join(dir, "l.jsonl"), FETCH_LIMIT: "0" },
        encoding: "utf8",
      },
    );
    assert.equal(r.status, 2);
    assert.match(r.stdout, /the run's 0 hostFetch reads are spent/);
    assert.doesNotMatch(r.stdout, /SENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("FETCH_LIMIT without LOAD_LOG is refused", () => {
  const r = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { hostFetch } from ${JSON.stringify(join(VERIFY, "lib", "host.mjs"))};
await hostFetch("http://127.0.0.1:1/x").then(() => console.log("SENT"), (e) => console.log(e.message));`,
    ],
    { env: { PATH: process.env.PATH, FETCH_LIMIT: "3" }, encoding: "utf8" },
  );
  assert.match(r.stdout, /FETCH_LIMIT counts the reads in LOAD_LOG: set both/);
});
