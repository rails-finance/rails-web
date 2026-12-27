// The wallet read's families with no store, read at visit (rails-ops decision 0071, group 4, and
// 0073; lib/wallet/families/visit.ts): Fluid on Base and Lido, each on while its explorer is
// launched and the module is not held off (VISIT_HELD_OFF); and Euler V2 on Arbitrum beside Base
// (lib/wallet/families/euler.ts). A failed read, no position, a module whose explorer is
// unlaunched making no call and drawing nothing, the shared limiter, the reads starting only once
// the summary and listing reads have settled, and a narrowed read keeping every launched module's
// pill. Each module's shape is wallet-visit-fluid-lido.test.mjs's. The launch flags are flipped in
// memory on the roster's entries (protocolForSession), never in lib/shared/protocols.ts, and the
// held-off set is emptied for the tests that read a module and restored after. The backend is a
// stubbed fetch and every presence check answers "held" from a stubbed multicall; the modules
// import through `@/`, resolved as wallet-listing-reads.test.mjs does.
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const root = new URL("../../", import.meta.url).href;
const hooks = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
const root = ${JSON.stringify(root)};
export async function resolve(specifier, context, next) {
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

const W = "0xb32cb14f2a5b17d1f1343749e302316be5133321";
const HEAD = { block: 38_000_000, time: 1_764_000_000 };

// ── Fixtures: each explorer's wallet read, cut to one position ─────────────

const WETH = { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", decimals: 18 };
const USDC = { address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", symbol: "USDC", decimals: 6 };
const fluidAnswer = (positions) => ({
  chainId: 8453,
  head: HEAD,
  resolver: "0xA5C3E16523eeeDDcC34706b0E6bE88b4c6EA95cC",
  positions,
  empty: 0,
  truncated: false,
});
const FLUID = fluidAnswer([
  {
    id: "4021",
    vault: "0x0000000000000000000000000000000000000f01",
    vaultId: 3,
    vaultType: 10000,
    supplyLeg: { kind: "token", token: WETH, token1: null, priceAsset: WETH.address },
    borrowLeg: { kind: "token", token: USDC, token1: null, priceAsset: USDC.address },
    supply: "2000000000000000000",
    borrow: "1500000000",
    isLiquidated: false,
  },
]);
const lidoAnswer = (wstethBalance) => ({
  chainId: 1,
  steth: "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84",
  wsteth: "0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0",
  queue: "0x889edC2eDab5f40e902b864aD4d7AdE8E412F9B1",
  wallet: W,
  windowState: "ok",
  head: HEAD,
  then: { block: 37_784_000, time: 1_761_408_000 },
  provider: "test",
  now: {
    stethShares: "0",
    wstethBalance,
    rate: "1210000000000000000",
    stethBalance: "0",
    wstethEth: "0",
    totalEth: "0",
  },
  past: { stethShares: "0", wstethBalance, rate: "1200000000000000000" },
  requests: { count: 0, lastFinalizedRequestId: "0", lastCheckpointIndex: "0", rows: [], truncated: false },
});
const LIDO = lidoAnswer("3000000000000000000");

/** A stored Aave V3 account, whose page reads the chain. */
const storedRow = {
  chain: "ethereum",
  family: "aave-v3",
  positionId: W,
  owner: W,
  market: null,
  status: "open",
  collateral: null,
  debt: null,
  collateralUsd: null,
  debtUsd: null,
  usdSource: null,
  peakCollateral: null,
  peakDebt: null,
  openedAt: null,
  closedAt: null,
  lastActivityAt: null,
  txCount: 1,
  liquidationCount: 0,
  readBlock: 1,
  readAt: null,
  href: `/ethereum/aave-v3/${W}`,
  card: {
    wallet: W,
    market: "core",
    status: "open",
    reserves: [],
    peakReserves: [],
    lastActivityAt: 0,
    liquidationCount: 0,
  },
  writtenAt: "2026-11-24T00:00:00Z",
};

// ── The backend, by route ────────────────────────────────────────────────

const FLUID_ROUTE = "/api/at-block/fluid-base/positions";
const LIDO_ROUTE = "/api/at-block/lido/stake";
const AT_BLOCK = {
  [FLUID_ROUTE]: () => answers.fluid,
  [LIDO_ROUTE]: () => answers.lido,
  "/api/at-block/euler/positions": () => answers.euler,
};
let answers;
const SESSIONS = ["fluid-base", "lido"];
/** `launched`: the sessions launched for a test, both unless named; `held`: the modules held off
 *  for a test, none unless named. */
// Launching an explorer for a test also unpauses its chain (PAUSED_CHAINS, chains.ts).
const reset = (opts = {}) => {
  const launched = opts.launched ?? SESSIONS;
  PAUSED_CHAINS.splice(0, PAUSED_CHAINS.length, ...PAUSED);
  for (const s of SESSIONS) {
    const e = protocolForSession(s);
    if (launched.includes(s)) {
      delete e.unlaunched;
      if (PAUSED_CHAINS.includes(e.chainId)) PAUSED_CHAINS.splice(PAUSED_CHAINS.indexOf(e.chainId), 1);
    } else e.unlaunched = true;
  }
  VISIT_HELD_OFF.clear();
  for (const s of opts.held ?? []) VISIT_HELD_OFF.add(s);
  answers = { fluid: FLUID, lido: LIDO, euler: 502 };
  summaryDelay = 0;
  visitDelay = 0;
  summaryRows = [];
};
let summaryDelay = 0;
/** How long a read at visit takes, and the stored rows the summary answers. */
let visitDelay = 0;
let summaryRows = [];
/** Each request's start and end, in order, with its path. */
let events = [];
let urls = [];
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

globalThis.fetch = async (input) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  const path = url.pathname;
  urls.push(url);
  events.push({ at: "start", path });
  const end = (res) => {
    events.push({ at: "end", path });
    return res;
  };
  if (/^\/api\/wallet\/[^/]+\/positions$/.test(path)) {
    await pause(summaryDelay);
    return end(json({ address: W, rows: summaryRows, total: 0, open: 0, closed: 0, limit: 500, offset: 0 }));
  }
  if (path === "/api/liquity-v1/positions") {
    await pause(summaryDelay);
    return end(json({ rows: [], total: 0, limit: 100, offset: 0 }));
  }
  if (/^\/api\/[a-z0-9-]+\/(stability-pool|staking)$/.test(path)) {
    await pause(summaryDelay);
    return end(json({ rows: [], pagination: { total: 0 } }));
  }
  const at = AT_BLOCK[path];
  if (at) {
    await pause(visitDelay);
    const a = at();
    return end(typeof a === "number" ? json({ error: "read_failed" }, a) : json(a));
  }
  return end(json({ error: `no stub for ${path}` }, 404));
};

const { protocolForSession } = await import("../../lib/shared/protocols.ts");
const { isShownChain, PAUSED_CHAINS } = await import("../../lib/shared/chains.ts");
const PAUSED = [...PAUSED_CHAINS];
const { VISIT_HELD_OFF } = await import("../../lib/wallet/families/visit.ts");
/** The flags as protocols.ts has them today. */
const FLAGS = Object.fromEntries(SESSIONS.map((s) => [s, protocolForSession(s)?.unlaunched === true]));
/** The modules visit.ts holds off today. */
const HELD = [...VISIT_HELD_OFF];
test.after(() => {
  for (const s of SESSIONS) {
    const e = protocolForSession(s);
    if (FLAGS[s]) e.unlaunched = true;
    else delete e.unlaunched;
  }
  VISIT_HELD_OFF.clear();
  for (const s of HELD) VISIT_HELD_OFF.add(s);
  PAUSED_CHAINS.splice(0, PAUSED_CHAINS.length, ...PAUSED);
});

const { readWallet, readWalletUncached, walletFamiliesLine, walletVisitLine, WALLET_VISIT_FAMILIES, presenceDeps } =
  await import("../../lib/wallet/read-wallet.ts");
const { readVisitFamilies } = await import("../../lib/wallet/families/visit.ts");
const { fluidBase } = await import("../../lib/wallet/families/fluid-base.ts");
const { lido } = await import("../../lib/wallet/families/lido.ts");
const { eulerV2Arbitrum, eulerV2Base } = await import("../../lib/wallet/families/euler.ts");
const { apiHop, API_CONCURRENCY } = await import("../../lib/wallet/api-hop.ts");

// Every presence check holds, so each module that is on reads its route; no chain is called.
presenceDeps.multicall = async (_chain, contracts) => contracts.map(() => ({ status: "success", result: BigInt(1) }));

const atBlockCalls = () => urls.filter((u) => u.pathname.startsWith("/api/at-block/")).map((u) => u.pathname);

// ── A failed read, and no position ───────────────────────────────────────

test("a read that fails is named as a listing read is, and draws nothing", async () => {
  reset();
  answers.lido = 502;
  const r = await readVisitFamilies([fluidBase, lido], W, 2000);
  assert.deepEqual(r.failed, ["Lido on Ethereum"]);
  assert.deepEqual(
    r.positions.map((p) => p.family),
    ["fluid"],
  );
  const f = r.families.find((x) => x.id === "lido");
  assert.equal(f.headRead, "failed");
  assert.deepEqual(f.unanswered, { family: "lido", what: "Lido on Ethereum" });
  assert.match(f.error, /answered 502/);
});

test("an answer outside the route's shape fails the read", async () => {
  reset();
  answers.fluid = { nothing: true };
  const r = await readVisitFamilies([fluidBase], W, 2000);
  assert.deepEqual(r.failed, ["Fluid on Base"]);
});

test("a wallet holding nothing on a family draws no section and names no failure", async () => {
  reset();
  answers.fluid = fluidAnswer([]);
  answers.lido = lidoAnswer("0");
  const r = await readVisitFamilies([fluidBase, lido], W, 2000);
  assert.deepEqual(r, { positions: [], families: [], failed: [] });
});

// ── Each module behind its explorer's launch flag ────────────────────────

test("today: both explorers are unlaunched, so no module is on and a wallet read calls no route", async () => {
  for (const s of SESSIONS) assert.equal(FLAGS[s], true, `${s} is unlaunched in protocols.ts`);
  assert.deepEqual(HELD, []);
  reset({ launched: [] });
  assert.deepEqual(
    WALLET_VISIT_FAMILIES.map((m) => [m.id, m.on]),
    SESSIONS.map((s) => [s, false]),
  );
  urls = [];
  const read = await readWalletUncached(W);
  assert.deepEqual(atBlockCalls(), []);
  assert.deepEqual(read.positions, []);
});

test("a held-off module stays off while launched, and comes on when it leaves the held-off set", () => {
  for (const s of SESSIONS) {
    reset({ held: SESSIONS });
    assert.equal(WALLET_VISIT_FAMILIES.find((m) => m.id === s).on, false, `${s} held off`);
    reset({ held: SESSIONS.filter((x) => x !== s) });
    assert.deepEqual(
      WALLET_VISIT_FAMILIES.filter((m) => m.on).map((m) => m.id),
      [s],
    );
  }
});

test("each module turns on when its explorer's flag flips, and no other does", () => {
  for (const s of SESSIONS) {
    reset({ launched: [s] });
    assert.deepEqual(
      WALLET_VISIT_FAMILIES.filter((m) => m.on).map((m) => m.id),
      [s],
    );
  }
  assert.deepEqual([fluidBase.id, lido.id], SESSIONS);
});

test("a module that is off makes no call and leaves the page: totals, sections, counts, pills", async () => {
  reset({ launched: [] });
  urls = [];
  const read = await readWalletUncached(W);
  assert.deepEqual(atBlockCalls(), []);
  assert.deepEqual(read.positions, []);
  assert.deepEqual(read.families, []);
  assert.deepEqual(read.held, []);
  assert.equal(read.total, 0);
  assert.equal(read.partial, undefined);
  // One launched: that family alone joins the page.
  reset({ launched: ["lido"] });
  urls = [];
  const one = await readWalletUncached(W);
  assert.deepEqual(atBlockCalls(), [LIDO_ROUTE]);
  assert.deepEqual(
    one.positions.map((p) => p.family),
    ["lido"],
  );
  assert.deepEqual(
    one.held.map((h) => h.slug),
    ["lido"],
  );
  assert.equal(one.total, 1);
});

test("the wallet read calls each launched route once per visit", async () => {
  reset();
  urls = [];
  await readWalletUncached(W);
  const calls = atBlockCalls();
  for (const p of [FLUID_ROUTE, LIDO_ROUTE])
    assert.equal(calls.filter((c) => c === p).length, 1, `${p} once per visit`);
});

// ── The limiter and the ordering ─────────────────────────────────────────

test("the reads queue behind the wallet read's limiter (apiHop)", async () => {
  reset();
  urls = [];
  const held = [];
  const holds = Array.from({ length: API_CONCURRENCY }, () =>
    apiHop(() => new Promise((resolve) => held.push(resolve))),
  );
  const read = readVisitFamilies([lido], W, 2000);
  await pause(20);
  assert.deepEqual(atBlockCalls(), [], "no slot, no call");
  held.forEach((r) => r());
  await Promise.all(holds);
  const r = await read;
  assert.deepEqual(atBlockCalls(), [LIDO_ROUTE]);
  assert.equal(r.positions.length, 1);
});

test("the reads start only once the summary and the listing reads have settled", async () => {
  reset();
  summaryDelay = 40;
  events = [];
  await readWalletUncached(W);
  const firstVisit = events.findIndex((e) => e.at === "start" && e.path.startsWith("/api/at-block/"));
  assert.ok(firstVisit > 0, "a read at visit was made");
  const lastSummaryEnd = events.findLastIndex((e) => e.at === "end" && !e.path.startsWith("/api/at-block/"));
  assert.ok(lastSummaryEnd >= 0);
  assert.ok(firstVisit > lastSummaryEnd, "every summary and listing request ended before the first read at visit");
});

test("a link naming no protocol reads the stored first's chain beside the reads at visit", async () => {
  reset();
  summaryRows = [storedRow];
  visitDelay = 60;
  events = [];
  const read = await readWalletUncached(W, undefined, { first: true });
  assert.equal(read.protocol, "aave-v3");
  const visitEnd = events.findIndex((e) => e.at === "end" && e.path === LIDO_ROUTE);
  const head = events.findIndex((e) => e.at === "start" && /aave/.test(e.path));
  assert.ok(head >= 0, "the first protocol's own read was made");
  assert.ok(head < visitEnd, "it started before the reads at visit answered");
});

test("a link naming no protocol leaves its answer for the link it becomes", async () => {
  reset({ launched: ["lido"] });
  const first = await readWallet(W, undefined, { first: true });
  assert.equal(first.protocol, "lido");
  assert.ok(first.chosen);
  urls = [];
  const named = await readWallet(W, undefined, { protocol: "lido" });
  assert.deepEqual(urls, [], "no second read");
  assert.equal(named.chosen, undefined);
  assert.deepEqual(named.positions, first.positions);
});

// ── The page's answer ────────────────────────────────────────────────────

test("the wallet read: the positions join the page's, count in its total and name their protocols", async () => {
  reset();
  const read = await readWalletUncached(W);
  assert.equal(read.error, undefined);
  assert.equal(read.partial, undefined);
  assert.deepEqual(read.positions.map((p) => `${p.family}:${p.chain}`).sort(), ["fluid:8453", "lido:1"]);
  assert.equal(read.total, 2);
  assert.deepEqual(read.held.map((h) => [h.slug, h.positions]).sort(), [
    ["fluid", 1],
    ["lido", 1],
  ]);
});

test("the wallet read: a failed read leaves the answer partial and names its family", async () => {
  reset();
  answers.fluid = 503;
  const read = await readWalletUncached(W);
  assert.deepEqual(read.partial, ["Fluid on Base"]);
  const f = read.families.find((x) => x.id === "fluid-base");
  assert.deepEqual(f.unanswered, { family: "fluid", what: "Fluid on Base" });
  assert.equal(read.total, 1);
});

test("one protocol chosen: every launched module is read for the pills, and only its positions are drawn", async () => {
  reset();
  urls = [];
  const read = await readWalletUncached(W, undefined, { protocol: "lido" });
  assert.deepEqual(atBlockCalls().sort(), [FLUID_ROUTE, LIDO_ROUTE]);
  assert.deepEqual(
    read.held.map((h) => [h.slug, h.positions]).sort(),
    [
      ["fluid", 1],
      ["lido", 1],
    ],
    "the other launched module keeps its pill",
  );
  assert.deepEqual(
    read.positions.map((p) => p.family),
    ["lido"],
  );
  assert.deepEqual(
    read.families.map((f) => f.id),
    ["lido"],
  );
  assert.equal(read.total, 1);
  assert.equal(read.protocol, "lido");
});

// ── The empty state's lines ──────────────────────────────────────────────

test("the empty state names the launched families read at visit by chain, and none while none is (shown chains)", () => {
  assert.deepEqual(
    WALLET_VISIT_FAMILIES.map((m) => m.id),
    SESSIONS,
  );
  reset({ launched: [] });
  assert.equal(walletVisitLine(), "");
  reset({ launched: ["lido"] });
  assert.equal(walletVisitLine(), "Lido on Ethereum");
  reset();
  assert.equal(walletVisitLine(), "Fluid on Base; Lido on Ethereum");
  // The families line is read with PAUSED_CHAINS as chains.ts has it.
  reset({ launched: ["lido"] });
  const line = walletFamiliesLine();
  // A chain in PAUSED_CHAINS (chains.ts) is named nowhere in the line.
  if (isShownChain(42161)) {
    assert.match(line, /Aave V3, Compound V3 and Morpho Blue on Arbitrum once the wallet has been opened there/);
    assert.match(line, /; Euler V2 on Arbitrum(;|$)/);
  } else assert.doesNotMatch(line, /Arbitrum/);
  // An unlaunched explorer is left out (Euler V2 on Base; the eight of decision 0076).
  assert.doesNotMatch(line, /Euler V2[^;]* on Base/);
  assert.doesNotMatch(line, /Ebisu|Asymmetry|Basedollar|Frankencoin|PWN|Seamless/);
  if (isShownChain(8453)) assert.match(line, /Moonwell and [^;]* on Base/);
  else assert.doesNotMatch(line, / on Base/);
  assert.match(line, /Alchemix[^;]* on Ethereum/);
  const ethereum = line.split("; ").find((g) => g.endsWith(" on Ethereum"));
  const base = line.split("; ").find((g) => g.endsWith(" on Base"));
  assert.doesNotMatch(ethereum, /Moonwell/);
  if (isShownChain(8453)) assert.doesNotMatch(base, /Alchemix/);
});

// ── Euler V2 on Arbitrum ─────────────────────────────────────────────────

const eulerRow = (chain) => ({
  chain,
  family: "euler-v2",
  positionId: `${W}-0xvault`,
  owner: W,
  market: "0xvault",
  status: "open",
  collateral: null,
  debt: null,
  collateralUsd: null,
  debtUsd: null,
  usdSource: null,
  peakCollateral: null,
  peakDebt: null,
  openedAt: null,
  closedAt: null,
  lastActivityAt: null,
  txCount: 1,
  liquidationCount: 0,
  readBlock: 1,
  readAt: null,
  href: `/${chain}/euler-v2/${W}`,
  card: { account: W, index: 0, vault: "0xvault", shares: "1", collateral: false, controller: false },
  writtenAt: "2026-11-24T00:00:00Z",
});

test("Euler V2: the Arbitrum module takes Arbitrum's rows, reads chain 42161, and Base keeps 8453", async () => {
  reset();
  assert.equal(eulerV2Arbitrum.summaryChain, "arbitrum");
  assert.equal(eulerV2Arbitrum.id, "euler-v2-arbitrum");
  assert.equal(eulerV2Base.id, "euler-v2-base");
  const [p] = await eulerV2Arbitrum.shape([eulerRow("arbitrum")]);
  assert.equal(p.chain, 42161);
  assert.equal(p.card.kind, "euler-v2");
  for (const [m, chain] of [
    [eulerV2Arbitrum, "42161"],
    [eulerV2Base, "8453"],
  ]) {
    urls = [];
    await assert.rejects(m.head([p], W, new AbortController().signal, 1000, { rows: [] }), /answered with no read/);
    const u = urls.find((x) => x.pathname === "/api/at-block/euler/positions");
    assert.equal(u.searchParams.get("chain"), chain);
  }
});

test("Euler V2 on Arbitrum is safe with no rows: no read, no family", async () => {
  reset();
  urls = [];
  const read = await readWalletUncached(W);
  assert.equal(
    urls.some((u) => u.pathname === "/api/at-block/euler/positions"),
    false,
  );
  assert.equal(
    read.families.some((f) => f.id.startsWith("euler")),
    false,
  );
});
