// The wallet page's two ENS reads (rails-ops ui-jobs 904): the page waits on
// the reverse record and not on the searched-name check, whose tag streams in
// (lib/wallet/searched-name-server.ts readWalletEns, components/shared/wallet-menu.tsx
// SearchedNameTagFrom); one `[wallet-ens-timing]` line per page, naming no
// wallet and no name. The tag is bundled with esbuild as
// makerdao-vault-gaps-render.test.mjs does. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { Writable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";

const { ensTimingLine, readWalletEns } = await import("../../lib/wallet/searched-name-server.ts");
const { withSearchedName } = await import("../../lib/wallet/searched-name.ts");

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const RUNE = "0x1111111111111111111111111111111111111111";
const OTHER = "0x2222222222222222222222222222222222222222";
const table = { "rune.eth": RUNE, "vitalik.eth": OTHER };
const resolve = async (name) => table[name] ?? null;
const never = () => new Promise(() => {});
const reverseOf = (name) => async (addrs) => Object.fromEntries(addrs.map((a) => [a, name]));
const pending = Symbol("pending");
const state = (p) => Promise.race([p, new Promise((r) => setImmediate(() => r(pending)))]);

/** `readWalletEns` with its timing line captured. */
function ens(raw, { names = reverseOf(null), forward = resolve, timeoutMs = 2000 } = {}) {
  const lines = [];
  let logged;
  const once = new Promise((r) => (logged = r));
  const out = readWalletEns(RUNE, raw, names, forward, {
    timeoutMs,
    log: (l) => (lines.push(l), logged()),
  });
  return { ...out, lines, once };
}

test("the reverse record answers while the searched check is still out", async () => {
  const r = ens("rune.eth", { names: reverseOf("someone.eth"), forward: never });
  assert.deepEqual(await r.names, { [RUNE]: "someone.eth" });
  assert.equal(await state(r.searched), pending, "the check does not settle with the names");
  assert.equal(r.lines.length, 0, "the line waits for both");
});

test("the page awaits the wallet read and the reverse record, not the searched check", () => {
  const page = readFileSync(join(ROOT, "app/(app)/wallet/[address]/page.tsx"), "utf8");
  const awaited = page.match(/await Promise\.all\(\[([^\]]*)\]\)/g) ?? [];
  assert.deepEqual(awaited, ["await Promise.all([wallet, ens.names])"]);
  assert.ok(!/await[^;]*(validSearchedName|ens\.searched)/.test(page));
  assert.match(page, /searchedName=\{ens\.searched\}/);
});

test("the tag's check keeps only a name that resolves here and the reverse record does not name", async () => {
  assert.equal(await ens("rune.eth").searched, "rune.eth");
  assert.equal(await ens("RUNE.eth").searched, "rune.eth");
  assert.equal(await ens("vitalik.eth").searched, null, "resolves elsewhere");
  assert.equal(await ens("nobody.eth").searched, null, "resolves to nothing");
  assert.equal(await ens("rune.eth", { names: reverseOf("Rune.eth") }).searched, null, "the reverse record names it");
  assert.equal(await ens("rune.eth", { names: async () => Promise.reject(new Error("down")) }).searched, "rune.eth");
  assert.equal(await ens("rune.eth", { forward: async () => Promise.reject(new Error("down")) }).searched, null);
  assert.equal(ens(null).searched, null, "no ?ens=, no check");
  assert.equal(ens("rune").searched, null, "no .eth name, no check");
});

test("one timing line once both settle, fixed words and numbers only", async (t) => {
  // A fake clock (ui-jobs 1014): the check's timer and Date.now move only when
  // the test ticks, so no case's outcome rests on how busy the machine is. A
  // timer can fire a millisecond short of its delay by Date.now, which read
  // a timed-out check as "none".
  t.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const valid = ens("rune.eth", { names: reverseOf("someone.eth") });
  await valid.once;
  assert.equal(valid.lines.length, 1);
  assert.match(valid.lines[0], /^\[wallet-ens-timing\] reverseMs=\d+ reverse=name searchedMs=\d+ searched=valid$/);

  const skip = ens(null);
  await skip.once;
  assert.match(skip.lines[0], /^\[wallet-ens-timing\] reverseMs=\d+ reverse=none searchedMs=- searched=skip$/);

  const late = ens("rune.eth", { forward: never, timeoutMs: 30 });
  assert.equal(await state(late.once), pending, "no timeout before the clock reaches it");
  t.mock.timers.tick(30);
  await late.once;
  assert.match(late.lines[0], / searchedMs=\d+ searched=timeout$/);
  assert.equal(Number(late.lines[0].match(/searchedMs=(\d+)/)[1]), 30);

  const elsewhere = ens("vitalik.eth");
  await elsewhere.once;
  assert.match(elsewhere.lines[0], /^\[wallet-ens-timing\] reverseMs=\d+ reverse=none searchedMs=\d+ searched=none$/);

  // The page's resolver throws where lookUpEnsAddress says the lookup failed.
  const down = ens("rune.eth", {
    forward: async () => {
      throw new Error("the ENS lookup did not answer");
    },
  });
  await down.once;
  assert.match(down.lines[0], / searchedMs=\d+ searched=failed$/);
  assert.equal(await down.searched, null);

  for (const l of [...valid.lines, ...skip.lines, ...late.lines, ...elsewhere.lines, ...down.lines]) {
    assert.ok(!/0x|\.eth/i.test(l), `names nothing: ${l}`);
  }
  assert.equal(
    ensTimingLine({ reverseMs: 5, reverse: "none", searchedMs: null, searched: "skip" }),
    "[wallet-ens-timing] reverseMs=5 reverse=none searchedMs=- searched=skip",
  );
});

test("links carry ?ens= only for a checked name, as before", () => {
  assert.equal(withSearchedName(`/wallet/${RUNE}?protocol=makerdao`, null), `/wallet/${RUNE}?protocol=makerdao`);
  assert.equal(withSearchedName(`/wallet/${RUNE}`, "rune.eth"), `/wallet/${RUNE}?ens=rune.eth`);
});

// The streamed tag and the links' settled name, rendered by React's server renderer.
const esbuild = createRequire(createRequire(import.meta.url).resolve("tsx"))("esbuild");
mkdirSync(join(ROOT, "node_modules/.cache"), { recursive: true });
const dir = mkdtempSync(join(ROOT, "node_modules/.cache/wallet-ens-"));
let mod;
try {
  const out = join(dir, "tag.mjs");
  await esbuild.build({
    stdin: {
      contents:
        'export { SearchedNameTagFrom } from "@/components/shared/wallet-menu"; export { useSettledSearchedName } from "@/components/wallet/searched-name-context";',
      resolveDir: ROOT,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    outfile: out,
    tsconfig: join(ROOT, "tsconfig.json"),
    packages: "external",
    loader: { ".yaml": "text" },
    plugins: [
      {
        name: "next-subpaths",
        setup: (b) => b.onResolve({ filter: /^next\/[a-z-]+$/ }, (a) => ({ path: `${a.path}.js`, external: true })),
      },
    ],
    logLevel: "silent",
  });
  mod = await import(pathToFileURL(out).href);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
const { createElement: h, Suspense } = await import("react");
const { renderToPipeableStream } = await import("react-dom/server");

/** Renders `node`: the first chunk written, and the whole document at the end. */
function render(node) {
  let text = "";
  let shellDone;
  let endDone;
  const shell = new Promise((r) => (shellDone = r));
  const done = new Promise((r) => (endDone = r));
  const sink = new Writable({
    write(chunk, _enc, cb) {
      if (!text) shellDone(chunk.toString());
      text += chunk.toString();
      cb();
    },
    final(cb) {
      endDone(text);
      cb();
    },
  });
  const stream = renderToPipeableStream(node, {
    onShellReady: () => stream.pipe(sink),
    onShellError: (e) => {
      throw e;
    },
  });
  return { shell, done };
}

const heading = (check, reverse) =>
  h(
    "div",
    null,
    h("h1", { "data-h1": "" }, reverse ?? RUNE),
    h(Suspense, { fallback: null }, h(mod.SearchedNameTagFrom, { check, reverse })),
  );

test("the heading's first chunk carries the h1 and no tag; the tag streams in for a checked name", async () => {
  let answer;
  const check = new Promise((r) => (answer = r));
  const { shell, done } = render(heading(check, null));
  const first = await shell;
  assert.match(first, /data-h1/);
  assert.ok(!first.includes("data-wallet-searched-name"), "no tag before the check settles");
  answer("rune.eth");
  const all = await done;
  assert.match(all, /data-wallet-searched-name="rune\.eth"/);
  assert.match(all, /Searched rune\.eth/);
  assert.ok(!/<h1[^>]*>[^<]*rune\.eth/.test(all), "the searched name is never the h1");
});

test("no tag where the check kept no name or the reverse record names it", async () => {
  assert.ok(!(await render(heading(Promise.resolve(null), null)).done).includes("data-wallet-searched-name"));
  assert.ok(
    !(await render(heading(Promise.resolve("rune.eth"), "Rune.eth")).done).includes("data-wallet-searched-name"),
  );
});

test("the server render's links carry no ?ens= before the check settles", async () => {
  function Link({ check }) {
    return h("a", { href: withSearchedName(`/wallet/${RUNE}`, mod.useSettledSearchedName(check)) });
  }
  const html = await render(h("div", null, h(Link, { check: Promise.resolve("rune.eth") }))).done;
  assert.match(html, new RegExp(`href="/wallet/${RUNE}"`));
});
