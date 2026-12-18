// The wallet read's listing reads (rails-ops ui-jobs 794, 738): beside the
// summary route, the Liquity V1 Trove and the V1, V2 and fork deposit listings. A read that
// fails, hangs past its own wait or answers part of the wallet is named and
// leaves the answer partial; a partial counts answer is never kept; the page
// and the counts read take the same rows. The backend is a stubbed fetch.
// The modules import through `@/`, resolved here as wallet-sections.test.mjs
// does. Run: npm test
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
  // server-only throws outside Next; next's subpath entries are files
  // without an exports map.
  if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (/^next\\/[a-z-]+$/.test(specifier)) return next(specifier + ".js", context);
  return next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hooks)}`);

process.env.RAILS_API_URL = "http://box.test";

const W = "0x2291f52bddc937b5b840d15e551e1da8c80c2b3c";
const W2 = "0x9999999999999999999999999999999999999999";
const W3 = "0x3333333333333333333333333333333333333333";
const E18 = "000000000000000000";
// A summary row with no page (href null), as a Morpho Vault V2 holding is stored,
// and the same row under a family a wallet module takes.
const noPageRow = (family) => ({
  chain: "ethereum",
  family,
  positionId: `${family}:1`,
  owner: W2,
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
  txCount: null,
  liquidationCount: null,
  readBlock: null,
  readAt: null,
  href: null,
  card: {},
  writtenAt: "2026-11-24T00:00:00Z",
});
const noPageRows = [
  noPageRow("morpho-vault-v2"),
  noPageRow("aave-v3"),
  { ...noPageRow("aave-v3"), chain: "arc", positionId: "arc:1" },
  { ...noPageRow("aave-v3"), chain: "sepolia", positionId: "sepolia:1" },
];

// The backend, by route. `v2sp` sets how the V2 deposit listing answers;
// `ebisuSp` the rows Ebisu's deposit listing answers (the other forks' none).
let v2sp = "ok";
let ebisuSp = [];
let calls = [];
let hangSignals = [];
let summaryUrls = [];
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  calls.push(url.pathname);
  if (/^\/api\/wallet\/[^/]+\/positions$/.test(url.pathname)) summaryUrls.push(url);
  // W3's summary fails once the listing reads have their slots.
  if (url.pathname === `/api/wallet/${W3}/positions`) {
    await new Promise((r) => setTimeout(r, 30));
    return json({ error: "down" }, 500);
  }
  if (url.pathname === `/api/wallet/${W2}/positions`)
    return json({
      address: W2,
      rows: noPageRows,
      total: noPageRows.length,
      open: noPageRows.length,
      closed: 0,
      limit: 500,
      offset: 0,
    });
  if (/^\/api\/wallet\/[^/]+\/positions$/.test(url.pathname))
    return json({ address: W, rows: [], total: 0, open: 0, closed: 0, limit: 500, offset: 0 });
  if (url.pathname === "/api/liquity-v1/positions")
    return json({
      rows: [
        {
          wallet: W,
          epoch: 2,
          status: "open",
          collBalanceRaw: `4${E18}`,
          debtBalanceRaw: `2000${E18}`,
          peakCollRaw: `4${E18}`,
          peakDebtRaw: `2000${E18}`,
          lastActivityAt: 1725440591,
          lastBlockNumber: 20676195,
          lastTxHash: "0x",
          txCount: 5,
          liquidationCount: 0,
          redemptionCount: 0,
          closedByRedemption: false,
        },
      ],
      total: 1,
      limit: 100,
      offset: 0,
    });
  if (url.pathname === "/api/liquity-v1/staking")
    return json({
      rows: [{ staker: W, status: "open", stake_raw: `7${E18}`, staked_raw: `7${E18}`, tx_count: 1 }],
      pagination: { total: 1 },
    });
  if (url.pathname === "/api/liquity-v1/stability-pool")
    return json({
      rows: [{ depositor: W, status: "open", deposit_raw: `5${E18}`, deposited_raw: `5${E18}`, tx_count: 1 }],
      pagination: { total: 1 },
    });
  if (url.pathname === "/api/liquity-v2/stability-pool") {
    if (v2sp === "fail") return json({ error: "down" }, 500);
    if (v2sp === "hang") {
      hangSignals.push(init.signal);
      return new Promise((_, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted"))));
    }
    if (v2sp === "truncated")
      return json({ rows: [{ collateral_type: "WETH", depositor: W, status: "open" }], pagination: { total: 4 } });
    return json({
      rows: [{ collateral_type: "WETH", depositor: W, status: "open", deposit_raw: `3${E18}`, tx_count: 1 }],
      pagination: { total: 1 },
    });
  }
  if (url.pathname === "/api/ebisu/stability-pool")
    return ebisuSp === "fail"
      ? json({ error: "down" }, 500)
      : json({ rows: ebisuSp, pagination: { total: ebisuSp.length } });
  if (url.pathname === "/api/asymmetry/stability-pool" || url.pathname === "/api/basedollar/stability-pool")
    return json({ rows: [], pagination: { total: 0 } });
  return json({ error: `no stub for ${url.pathname}` }, 404);
};

const { readListingRows, readSummary, readWalletCounts, readWalletUncached } = await import(
  "../../lib/wallet/read-wallet.ts"
);

const signal = () => new AbortController().signal;

// The three forks are off the site (decision 0076): their deposits are read only while launched,
// so these tests launch them in memory, and the test after them checks the read while they are off.
const { protocolForSession } = await import("../../lib/shared/protocols.ts");
const { CHAINS, isShownChain } = await import("../../lib/shared/chains.ts");
// Whether a chain slug names a chain not in PAUSED_CHAINS (chains.ts).
const shownSlug = (slug) => Object.values(CHAINS).some((c) => c.slug === slug && isShownChain(c.id));
const FORKS = ["ebisu", "asymmetry", "basedollar"];
for (const f of FORKS) delete protocolForSession(f).unlaunched;
test.after(() => {
  for (const f of FORKS) protocolForSession(f).unlaunched = true;
});

test("every listing answers: the rows of each kind, nothing failed", async () => {
  v2sp = "ok";
  const r = await readListingRows(W, signal());
  assert.deepEqual(r.failed, []);
  assert.deepEqual(
    r.rows.map((x) => `${x.family}:${x.kind ?? "troves"}`),
    ["liquity-v1:troves", "liquity-v1:deposits", "liquity-v1:stakes", "liquity-v2:deposits"],
  );
});

test("a fork's deposits read from its deposit listing, under the fork's slug", async () => {
  v2sp = "ok";
  ebisuSp = [
    {
      collateral_type: "WBTC",
      depositor: W,
      status: "closed",
      deposit_raw: "0",
      deposited_raw: `9${E18}`,
      tx_count: 2,
    },
  ];
  const r = await readListingRows(W, signal());
  ebisuSp = [];
  assert.deepEqual(r.failed, []);
  const fork = r.rows.find((x) => x.family === "ebisu");
  assert.equal(fork.kind, "deposits");
  assert.equal(fork.chain, "ethereum");
  assert.equal(fork.positionId, `WBTC:${W}`);
  assert.equal(fork.href, `/ethereum/ebisu/stability-pool/WBTC/${W}`);
  assert.equal(fork.collateral.symbol, "ebUSD");
});

test("an unlaunched fork's deposits are not read", async () => {
  v2sp = "ok";
  ebisuSp = "fail";
  for (const f of FORKS) protocolForSession(f).unlaunched = true;
  try {
    const r = await readListingRows(W, signal());
    assert.deepEqual(r.failed, []);
    assert.ok(r.rows.every((x) => !FORKS.includes(x.family)));
  } finally {
    ebisuSp = [];
    for (const f of FORKS) delete protocolForSession(f).unlaunched;
  }
});

test("the page hides the stored rows of the eight explorers off the site, by chain and family (shown chains)", async () => {
  const { rowOnWallet } = await import("../../lib/wallet/read-wallet.ts");
  const row = (chain, family, kind) => ({ ...noPageRow(family), chain, ...(kind ? { kind } : {}) });
  const off = [
    ["ethereum", "pwn"],
    ["ethereum", "frankencoin"],
    ["ethereum", "ebisu"],
    ["ethereum", "ebisu", "deposits"],
    ["ethereum", "asymmetry"],
    ["ethereum", "moonwell"],
    ["base", "basedollar"],
    ["base", "alchemix"],
    ["base", "seamless"],
  ];
  const onSite = [
    ["base", "moonwell"],
    ["ethereum", "alchemix"],
    ["ethereum", "lido-lend"],
    ["ethereum", "aave-v3"],
  ];
  // A row on a chain in PAUSED_CHAINS (chains.ts) is left out too.
  const on = onSite.filter(([c]) => shownSlug(c));
  off.push(...onSite.filter(([c]) => !shownSlug(c)));
  const saved = FORKS.map((f) => [f, protocolForSession(f).unlaunched]);
  for (const f of FORKS) protocolForSession(f).unlaunched = true;
  try {
    for (const [c, f, k] of off) assert.equal(rowOnWallet(row(c, f, k)), false, `${c} ${f}`);
    for (const [c, f, k] of on) assert.equal(rowOnWallet(row(c, f, k)), true, `${c} ${f}`);
    // Arc and Optimism rows: chains the page does not read (decision 0078); rails-server still stores Arc's.
    assert.equal(rowOnWallet(row("arc", "aave-v4")), false);
    assert.equal(rowOnWallet(row("optimism", "aave-v3")), false);
  } finally {
    for (const [f, u] of saved) {
      if (u) protocolForSession(f).unlaunched = u;
      else delete protocolForSession(f).unlaunched;
    }
  }
});

test("a fork's failed deposit read is marked to stop only a wallet holding on that fork", async () => {
  v2sp = "ok";
  ebisuSp = "fail";
  const r = await readListingRows(W, signal());
  ebisuSp = [];
  assert.deepEqual(
    r.failed.map((f) => [f.what, f.heldOnly]),
    [["Ebisu Stability Pool deposits", true]],
  );
});

test("a listing that fails is named; the others' rows stand", async () => {
  v2sp = "fail";
  const r = await readListingRows(W, signal());
  assert.deepEqual(
    r.failed.map((f) => f.what),
    ["Liquity V2 Stability Pool deposits"],
  );
  assert.equal(r.rows.length, 3);
});

test("a listing that hangs fails alone at its own wait", async () => {
  v2sp = "hang";
  const t0 = Date.now();
  const r = await readListingRows(W, signal(), undefined, 50);
  assert.ok(Date.now() - t0 < 2000);
  assert.deepEqual(
    r.failed.map((f) => f.what),
    ["Liquity V2 Stability Pool deposits"],
  );
  assert.match(r.failed[0].error, /no answer/);
  assert.equal(r.rows.length, 3);
});

test("a listing that answers part of the wallet counts as failed", async () => {
  v2sp = "truncated";
  const r = await readListingRows(W, signal());
  assert.deepEqual(
    r.failed.map((f) => f.what),
    ["Liquity V2 Stability Pool deposits"],
  );
  assert.match(r.failed[0].error, /1 of 4/);
});

test("the summary carries the listing rows and their failures", async () => {
  v2sp = "fail";
  const s = await readSummary(W, signal());
  assert.equal(s.total, 3);
  assert.equal(s.open, 3);
  assert.deepEqual(
    s.listingFailed.map((f) => f.what),
    ["Liquity V2 Stability Pool deposits"],
  );
});

// ui-jobs 903: the listing stops at a deadline inside the read's budget.
const NAMES = [
  "Liquity V1 Troves",
  "Liquity V1 Stability Pool deposits",
  "Liquity V1 LQTY stakes",
  "Liquity V2 Stability Pool deposits",
  "Ebisu Stability Pool deposits",
  "Asymmetry Stability Pool deposits",
  // Basedollar reads Base: named while Base is not in PAUSED_CHAINS (chains.ts).
  ...(shownSlug("base") ? ["Basedollar Stability Pool deposits"] : []),
];

test("a listing past its deadline: the reads that answered keep their rows, the hung one is named and stopped", async () => {
  v2sp = "hang";
  hangSignals = [];
  const ac = new AbortController();
  const t0 = Date.now();
  const s = await readSummary(W2, ac.signal, undefined, 100);
  v2sp = "ok";
  assert.ok(Date.now() - t0 < 2000);
  assert.equal(hangSignals.length, 1);
  assert.equal(hangSignals[0].aborted, true, "the hung listing read is stopped");
  assert.equal(ac.signal.aborted, false);
  assert.ok(
    s.rows.some((r) => r.family === "morpho-vault-v2"),
    "the summary rows stand",
  );
  assert.deepEqual(
    s.rows.filter((r) => r.family === "liquity-v1").map((r) => r.kind ?? "troves"),
    ["troves", "deposits", "stakes"],
  );
  assert.deepEqual(
    s.listingFailed.map((f) => [f.what, f.error]),
    [["Liquity V2 Stability Pool deposits", "no answer within 0.1 s of the wallet read"]],
  );
});

test("a deadline already past: the summary rows stand and every listing read is named", async () => {
  v2sp = "ok";
  const s = await readSummary(W2, signal(), undefined, -1);
  assert.ok(s.rows.some((r) => r.family === "morpho-vault-v2"));
  assert.ok(s.rows.every((r) => r.family !== "liquity-v1"));
  assert.deepEqual(
    s.listingFailed.map((f) => f.what),
    NAMES,
  );
  assert.ok(s.listingFailed.every((f) => /^no answer within .* s of the wallet read$/.test(f.error)));
});

test("a summary that fails stops the listing", async () => {
  v2sp = "hang";
  hangSignals = [];
  await assert.rejects(readSummary(W3, signal(), undefined, 5000), /answered 500/);
  v2sp = "ok";
  assert.equal(hangSignals.length, 1);
  assert.equal(hangSignals[0].aborted, true);
});

test("a listing inside its deadline still merges its rows", async () => {
  v2sp = "ok";
  const s = await readSummary(W, signal(), undefined, 2000);
  assert.deepEqual(s.listingFailed, []);
  assert.equal(s.total, 4);
});

test("a listing read that fails before the deadline is the only one named", async () => {
  v2sp = "fail";
  const s = await readSummary(W, signal(), undefined, 2000);
  assert.deepEqual(
    s.listingFailed.map((f) => f.what),
    ["Liquity V2 Stability Pool deposits"],
  );
  assert.equal(s.total, 3);
});

test("counts: partial while a listing failed, and not kept; whole and kept after", async () => {
  v2sp = "fail";
  const first = await readWalletCounts(W);
  assert.deepEqual(first.partial, ["Liquity V2 Stability Pool deposits"]);
  assert.equal(first.total, 3);
  await new Promise((r) => setTimeout(r, 0));
  v2sp = "ok";
  calls = [];
  const second = await readWalletCounts(W);
  assert.ok(calls.length > 0, "a partial answer is read again");
  assert.equal(second.partial, undefined);
  assert.equal(second.total, 4);
  assert.deepEqual(
    second.families.map((f) => `${f.family}:${f.positions}`),
    ["liquity-v1:3", "liquity-v2:1"],
  );
  await new Promise((r) => setTimeout(r, 0));
  calls = [];
  await readWalletCounts(W);
  assert.equal(calls.length, 0, "a whole answer is kept");
});

test("counts: a row with a null href counts and passes through without throwing", async () => {
  v2sp = "ok";
  const c = await readWalletCounts(W2);
  assert.equal(c.error, undefined);
  // The listings add their own rows. The Sepolia row is a testnet and is not
  // counted; the Arc row is on a chain the page does not read (decision 0078).
  const noPage = c.positions.filter((p) => p.href === null);
  assert.deepEqual(noPage.map((p) => p.chain).sort(), ["ethereum", "ethereum"]);
});

test("summary: Sepolia rows stay in the rows and leave the totals", async () => {
  v2sp = "ok";
  const s = await readSummary(W2, signal());
  const counted = s.rows.filter((r) => r.chain !== "sepolia");
  assert.equal(
    s.rows.some((r) => r.chain === "sepolia"),
    true,
  );
  assert.equal(s.total, counted.length);
  assert.equal(s.open, counted.filter((r) => r.status === "open").length);
  assert.equal(s.closed, 0);
});

test("the wallet read's total leaves a Sepolia row out once", async () => {
  v2sp = "ok";
  const s = await readSummary(W2, signal());
  const counted = s.rows.filter((r) => r.chain !== "sepolia").length;
  const read = await readWalletUncached(W2);
  assert.equal(read.total, counted);
  assert.equal(read.total, s.total);
});

test("menu: a null-href row resolves its protocol by chain and family, through the real roster", async () => {
  const { protocolEntryOf, menuProtocolOf } = await import("../../lib/wallet/position-protocol.ts");
  const { walletProtocolMenu } = await import("../../lib/wallet/summary-counts.ts");
  const withPage = {
    chain: "ethereum",
    family: "aave-v3",
    positionId: "1",
    status: "open",
    href: "/ethereum/aave-v3/1",
  };
  const noPage = { ...withPage, positionId: "2", href: null };
  const entry = protocolEntryOf(withPage);
  assert.ok(entry);
  assert.equal(protocolEntryOf(noPage), entry);
  const m = walletProtocolMenu(
    [noPage, withPage],
    () => false,
    (p) => menuProtocolOf(p, W),
    `/wallet/${W}`,
  );
  assert.equal(m.rows.length, 1);
  assert.equal(m.rows[0].name, entry.label);
  const alone = walletProtocolMenu(
    [noPage, { ...noPage, family: "liquity-v2", positionId: "3" }],
    () => false,
    (p) => menuProtocolOf(p, W),
    `/wallet/${W}`,
  );
  assert.ok(alone.rows.every((r) => r.name !== r.first.family));
  assert.equal(protocolEntryOf({ ...noPage, family: "no-such-family" }), undefined);
});

// The deposit modules' head reads, the pool reader stubbed.
const { liquityV1DepositHead, liquityV2DepositHead } = await import("../../lib/wallet/families/liquity-listing.ts");

const depositPos = (kind, row) => ({
  chain: 1,
  family: kind === "liquity-v1-deposit" ? "liquity-v1" : "liquity-v2",
  familyName: "x",
  positionId: "d",
  href: "/x",
  status: "open",
  kind: "deposits",
  card: { kind, row },
  headRead: "none",
});
const v1Chain = (extra = {}) => ({
  depositor: W,
  blockNumber: 26462239,
  blockTimestamp: 0,
  compoundedRaw: `1000${E18}`,
  recordedRaw: `1100${E18}`,
  frontEnd: "0x0",
  ethGainRaw: `5${E18.slice(1)}`, // 0.5 ETH
  lqtyGainRaw: `2${E18}`,
  priceRaw: `3000${E18}`,
  priceStale: false,
  totalDepositsRaw: null,
  ...extra,
});
const v2Chain = (extra = {}) => ({
  branch: "WETH",
  depositor: W,
  blockNumber: 26462240,
  blockTimestamp: 0,
  compoundedRaw: `300${E18}`,
  recordedRaw: `310${E18}`,
  collGainRaw: `1${E18.slice(1)}`, // 0.1 WETH
  stashRaw: `2${E18.slice(1)}`, // 0.2 WETH
  yieldGainRaw: "0",
  priceRaw: `2000${E18}`,
  priceStale: false,
  totalDepositsRaw: null,
  ...extra,
});

test("V1 head: the deposit plus the ETH owed at the read's PriceFeed price, scaled; LQTY not valued", async () => {
  const head = liquityV1DepositHead(async () => v1Chain());
  const { positions } = await head([depositPos("liquity-v1-deposit", { depositor: W })]);
  const p = positions[0];
  assert.equal(p.headRead, "read");
  assert.equal(p.collateralUsd, 2500);
  assert.equal(p.readAtBlock, 26462239);
  assert.equal(p.card.head.blockNumber, 26462239);
  assert.deepEqual(
    p.usdParts.map((x) => [x.label, x.usd, x.source]),
    [
      ["deposit", 1000, "LUSD's $1 face"],
      ["ETH gain", 1500, "the Liquity V1 PriceFeed's fetchPrice at block 26,462,239"],
      ["LQTY", null, "not valued"],
    ],
  );
  assert.equal(p.usdSource, "LUSD's $1 face and the Liquity V1 PriceFeed's fetchPrice at block 26,462,239");
});

test("V2 head: the collateral gain and the stash at the branch PriceFeed price of the same read", async () => {
  const head = liquityV2DepositHead(async () => v2Chain());
  const { positions } = await head([depositPos("liquity-v2-deposit", { collateral_type: "WETH", depositor: W })]);
  const p = positions[0];
  // 300 BOLD + (0.1 + 0.2) WETH × 2000.
  assert.equal(Math.round(p.collateralUsd * 100) / 100, 900);
  assert.equal(p.usdParts[1].source, "the Liquity V2 WETH PriceFeed's fetchPrice at block 26,462,240");
});

test("a stale price is named as lastGoodPrice", async () => {
  const v1 = await liquityV1DepositHead(async () => v1Chain({ priceStale: true }))([
    depositPos("liquity-v1-deposit", { depositor: W }),
  ]);
  assert.match(v1.positions[0].usdParts[1].source, /lastGoodPrice at block/);
  const v2 = await liquityV2DepositHead(async () => v2Chain({ priceStale: true }))([
    depositPos("liquity-v2-deposit", { collateral_type: "WETH", depositor: W }),
  ]);
  assert.match(v2.positions[0].usdParts[1].source, /lastGoodPrice at block/);
});

test("a gain with no price, or a stale chain read, fails the deposit's head read", async () => {
  const noPrice = await liquityV2DepositHead(async () => v2Chain({ priceRaw: null }))([
    depositPos("liquity-v2-deposit", { collateral_type: "WETH", depositor: W }),
  ]);
  assert.equal(noPrice.positions[0].headRead, "failed");
  assert.equal(noPrice.positions[0].collateralUsd, undefined);
  const stale = await liquityV1DepositHead(async () => v1Chain({ chainStale: true }))([
    depositPos("liquity-v1-deposit", { depositor: W }),
  ]);
  assert.equal(stale.positions[0].headRead, "failed");
});

const { liquityV1StakeHead } = await import("../../lib/wallet/families/liquity-listing.ts");

test("V1 stake head: the LUSD fees at $1 and the ETH fees at the read's PriceFeed price; the LQTY not valued", async () => {
  const chain = (extra = {}) => ({
    staker: W,
    blockNumber: 26463047,
    blockTimestamp: 0,
    stakeRaw: `100${E18}`,
    lusdGainRaw: `2${E18}`,
    ethGainRaw: `1${E18.slice(3)}`, // 0.001 ETH
    totalStakedRaw: null,
    priceRaw: `3000${E18}`,
    priceStale: false,
    ...extra,
  });
  const pos = {
    chain: 1,
    family: "liquity-v1",
    familyName: "x",
    positionId: `stake:${W}`,
    href: "/x",
    status: "open",
    kind: "stakes",
    card: { kind: "liquity-v1-stake", row: { staker: W } },
    headRead: "none",
  };
  const { positions } = await liquityV1StakeHead(async () => chain())([pos]);
  const p = positions[0];
  assert.equal(p.headRead, "read");
  assert.equal(p.collateralUsd, 5);
  assert.deepEqual(
    p.usdParts.map((x) => [x.label, x.usd, x.source]),
    [
      ["LUSD fees", 2, "LUSD's $1 face"],
      ["ETH fees", 3, "the Liquity V1 PriceFeed's fetchPrice at block 26,463,047"],
      ["LQTY", null, "not valued"],
    ],
  );
  assert.equal(p.usdSource, "LUSD's $1 face and the Liquity V1 PriceFeed's fetchPrice at block 26,463,047");
  assert.equal(p.card.head.stakeRaw, `100${E18}`);
  const noPrice = await liquityV1StakeHead(async () => chain({ priceRaw: null }))([pos]);
  assert.equal(noPrice.positions[0].headRead, "failed");
});

test("the summary request opts in to every family and chain (shown chains)", async () => {
  summaryUrls = [];
  await readSummary(W, signal());
  await readWalletCounts("0x00000000000000000000000000000000000a11ce");
  assert.ok(summaryUrls.length >= 1);
  for (const u of summaryUrls) {
    assert.equal(u.searchParams.get("families"), "all");
    // The chains not in PAUSED_CHAINS (chains.ts), in the page's order.
    assert.equal(u.searchParams.get("chains"), ["ethereum", "base", "arbitrum", "sepolia"].filter(shownSlug).join(","));
    assert.ok(u.searchParams.get("limit"));
    assert.ok(u.searchParams.get("former"));
  }
});
