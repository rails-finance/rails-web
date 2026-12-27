// A page drawn from a fixture, whichever way it became one (lib/shared/page-is-fixture.ts), sends no request from its
// server half: no name, no account kind, and no POST, which would store a made-up address. Every Ethereum position and
// event page is run or takes no fixture. The pages come from the browser check's list. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, globSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const APP = "app/(app)/ethereum";
const TSX = path.join(REPO, "node_modules/tsx/dist/cli.mjs");
const node = async (args, env = {}) => {
  const base = { ...process.env, NODE_ENV: "development" };
  for (const k of Object.keys(base)) if (/_FIXTURES?$|_FIXTURE_DIR$|^VERCEL_ENV$|^FIXTURES$/.test(k)) delete base[k];
  const { stdout } = await promisify(execFile)(process.execPath, [TSX, "--tsconfig", "tsconfig.json", ...args], {
    cwd: REPO,
    env: { ...base, ...env },
    maxBuffer: 1 << 26,
  });
  return stdout.trim().split("\n");
};
const run = async (pages, env) =>
  JSON.parse((await node(["scripts/test/position-reads-failed.render.mjs", "500", JSON.stringify(pages)], env)).at(-1));

// The routes that name a position, or an event of one.
const ROUTES = globSync(`${APP}/**/page.tsx`, { cwd: REPO })
  .map((f) => path.dirname(path.relative(APP, f)))
  .filter((r) => /\]$|\]\/\(views\)$/.test(r) && !/(^|\/)(markets|assets|map|ilks|pools|vaults)\/\[[^/]+\]$/.test(r))
  .filter((r) => !/(^|\/)(markets|assets|map)\//.test(r));

/** The route a path opens, its fixed parts before its named ones, and what the path names. */
function routeOf(pathname) {
  // A family's markets or assets page has a file of its name.
  if (existsSync(path.join(REPO, "app/(app)", pathname))) return null;
  const at = pathname.replace("/ethereum/", "").split("/").map(decodeURIComponent);
  const found = ROUTES.flatMap((route) => {
    const parts = route.split("/").filter((p) => !p.startsWith("("));
    if (parts.length !== at.length) return [];
    if (parts.some((p, i) => !p.startsWith("[") && p !== at[i])) return [];
    const named = parts.flatMap((p, i) => (p.startsWith("[") ? [[p.slice(1, -1), at[i]]] : []));
    return [[route, Object.fromEntries(named)]];
  }).sort((a, b) => Object.keys(a[1]).length - Object.keys(b[1]).length);
  return found[0] ?? null;
}

const listed = (
  await node(
    ["--import", "./scripts/verify/lib/server-only-hook.mjs", "scripts/verify/verify-fixture-no-live-reads.ts"],
    { DRY: "1", LIDO_LEND_FIXTURES: "1" },
  )
).flatMap((line) => {
  const url = new URL(line.split(" ")[1] ?? "", "http://localhost");
  const to = url.pathname.startsWith("/ethereum/") ? routeOf(url.pathname) : null;
  if (!to) return [];
  const [route, params] = to;
  const query = Object.fromEntries(url.searchParams);
  const event = `${route}/event/[eventId]`;
  return [[route, params, query], ...(ROUTES.includes(event) ? [[event, { ...params, eventId: "1-0" }, query]] : [])];
});
const byUrl = listed.filter(([, , q]) => q.fixture);
const byVariable = listed.filter(([, , q]) => !q.fixture);

/** The page and the files it draws from, two imports deep. */
function sources(route) {
  const seen = new Map();
  const visit = (file, depth) => {
    if (seen.has(file)) return;
    let text;
    try {
      text = readFileSync(path.join(REPO, file), "utf8");
    } catch {
      return;
    }
    seen.set(file, text);
    if (depth === 0) return;
    for (const [, to] of text.matchAll(/from "(@\/[^"]+|\.[^"]+)"/g)) {
      const at = to.startsWith("@/") ? to.slice(2) : path.join(path.dirname(file), to);
      visit(`${at}.tsx`, depth - 1);
    }
  };
  visit(`${APP}/${route}/page.tsx`, 2);
  return [...seen.values()];
}

test("every Ethereum position and event page is run below, or takes no fixture", () => {
  assert.ok(ROUTES.length > 75, `${ROUTES.length} routes`);
  assert.ok(byVariable.length >= 2);
  const ran = new Set(listed.map(([r]) => r));
  const missed = ROUTES.filter((r) => !ran.has(r)).filter((r) =>
    sources(r).some((s) => /<PageFixtureProvider\b/.test(s) && /HolderFactsGate/.test(s)),
  );
  assert.deepEqual(missed, []);
});

test("no map page or /dev page starts a holder's lookup", () => {
  const pages = globSync("app/**/*.tsx", { cwd: REPO }).filter((f) => /\/(map|dev)\//.test(f));
  assert.ok(pages.length > 10);
  assert.deepEqual(
    pages.filter((f) => /startHolderFacts/.test(readFileSync(path.join(REPO, f), "utf8"))),
    [],
  );
});

const quiet = (out, pages) => {
  assert.equal(out.length, pages.length);
  assert.deepEqual(
    out.filter(([, , requests]) => requests.length > 0),
    [],
  );
  assert.deepEqual(
    out.filter(([r, did]) => did !== "page" && !r.includes("/event/")),
    [],
  );
};

test("a page whose URL names its sample sends no request", async () => quiet(await run(byUrl), byUrl));

test("a page a variable makes a fixture sends no request", async () =>
  quiet(await run(byVariable, { LIDO_LEND_FIXTURES: "1" }), byVariable));

test("the same pages without the fixture ask for the name and the kind", async () => {
  const wallets = byUrl.filter(([r]) => r === "aave-v3/[wallet]").slice(0, 1);
  const lend = byVariable.filter(([r]) => r === "lido-lend/[positionId]").slice(0, 1);
  const live = [...wallets, ...lend].map(([r, p]) => [r, p]);
  assert.equal(live.length, 2);
  // A run each: the names' reader rests after a refusal.
  const outs = await Promise.all(live.map((page) => run([page])));
  for (const [route, , requests] of outs.flat()) {
    assert.ok(
      requests.some((r) => r.includes("/api/reference/address-kind")),
      `${route} asks for the kind`,
    );
    assert.ok(
      requests.some((r) => /\/names\?/.test(r)),
      `${route} asks for the name`,
    );
  }
});
