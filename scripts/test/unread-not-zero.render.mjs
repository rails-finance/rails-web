// Run by scripts/test/unread-not-zero.test.mjs through tsx: what each reader and
// page answers when one call in it fails. Prints them as JSON.
import { A, h, markup, n, stub } from "./market-loaders.mjs";

const text = (node) =>
  markup(node)
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;|&rsquo;|’/g, "'")
    .replace(/\s+/g, " ")
    .trim();
const fail = () => {
  throw new Error("no answer");
};
const out = {};

// ── SparkLend: a wallet holding only a reserve the catalog lacks ──
{
  const WALLET = A(1);
  const RLUSD = A(2);
  const zero = n(0);
  const reads = (list) => ({
    getReservesList: list,
    getUserAccountData: [zero, zero, zero, zero, zero, n(2) ** n(255)],
    getUserConfiguration: zero,
    getUserEMode: zero,
    getReserveData: (c) => ({
      configuration: zero,
      id: 1,
      aTokenAddress: c.args[0].toLowerCase() === RLUSD ? A(3) : A(5),
      variableDebtTokenAddress: A(4),
      currentLiquidityRate: zero,
      currentVariableBorrowRate: zero,
    }),
    balanceOf: (c) => (c.address === A(3) ? n(7) : zero),
    totalSupply: n(100),
  });
  const { readSparkPositionFromChain } = await import("@/lib/sources/chain/spark-position");
  const { sparkViewWithLiveRead } = await import("@/lib/spark/chain-position-view");
  const view = { status: "open", liquidationCount: 0, supplies: [{}], borrows: [] };
  const run = async (list) => {
    stub(reads(list));
    const r = await readSparkPositionFromChain(WALLET, [A(6)]);
    return { stale: r.chainStale, reserves: r.reserves.length, status: sparkViewWithLiveRead(view, r).status };
  };
  // The failure first: a list once read is kept for the hour.
  out.sparkUnread = await run(fail);
  out.sparkRead = await run(() => [RLUSD]);
}

// ── Liquity V1: the queue's sweep, and one Trove's ratio ──
{
  const base = {
    fetchPrice: n("2641651865286482714412"),
    lastGoodPrice: n("2641651865286482714412"),
    getEntireSystemColl: n("12345678901234567890123"),
    getEntireSystemDebt: n("9876543210987654321098765"),
    getTroveOwnersCount: n(1),
    getSize: n(1),
    getTCR: n("3301234567890123456"),
    checkRecoveryMode: false,
    getCurrentICR: n("1501234567890123456"),
    getMultipleSortedTroves: () => [{ owner: A(3), debt: n(10) ** n(21), coll: n(10) ** n(18), stake: n(1) }],
  };
  const { loadLiquityV1SystemFromChain } = await import("@/lib/sources/chain/liquity-v1-system");
  const { LiquityV1SystemView } = await import("@/components/protocol/liquity-v1/liquity-v1-system-view");
  for (const [name, broken] of [
    ["v1Read", {}],
    ["v1Sweep", { getMultipleSortedTroves: fail }],
    ["v1Ratio", { getCurrentICR: fail }],
  ]) {
    stub({ ...base, ...broken });
    const data = await loadLiquityV1SystemFromChain();
    out[name] = {
      stale: data.chainStale,
      queueDebt: data.queueDebtTotal,
      text: text(h(LiquityV1SystemView, { data })).match(/The queue right now.*/)?.[0],
    };
  }
}

// ── The Liquity V2 family: one branch of two unread, and a list unread ──
{
  const { emptyBranch, settleBranch, settleBranches } = await import("@/lib/sources/chain/liquity-fork-settle");
  const { LiquityForkBranchesStamp, LiquityForkBranchesView } = await import(
    "@/components/protocol/liquity-fork/liquity-fork-branches-view"
  );
  const b = { key: "susde", symbol: "sUSDe", decimals: 18, mcr: 1.15, ccr: 1.2, scr: 1.1, troveManager: A(1) };
  const E18 = n(10) ** n(18);
  const raw = {
    fetched: [E18, false],
    lastGood: null,
    branchDebtRaw: n(1000) * E18,
    branchCollRaw: n(2000) * E18,
    idsCount: n(1),
    listSize: n(1),
    listed: [n(7)],
    allIds: [n(7)],
    dataOf: () => ({ entireDebt: n(1000) * E18, entireColl: n(2000) * E18, annualInterestRate: n(1) }),
    statusOf: () => 1,
    lastZombieId: n(0),
  };
  const good = settleBranch(b, raw, 100);
  const cfg = { protocol: "ebisu", debtSymbol: "ebUSD" };
  const stamp = (branches) => {
    const data = settleBranches(cfg, 26_000_000, branches);
    return { debt: data.totalDebt, usd: data.totalCollUsd, text: text(h(LiquityForkBranchesStamp, { data })) };
  };
  out.forkRead = stamp([good, good]);
  out.forkUnread = stamp([good, emptyBranch(b)]);
  const none = { ...raw, listed: [], allIds: [] };
  out.forkListUnread = settleBranch(b, none, 100).queueUnread;
  const empty = { ...none, listSize: n(0), idsCount: n(0) };
  out.forkListEmpty = settleBranch(b, empty, 100).queueUnread;
  const { LIQUITY_FAMILY_TERMS } = await import("@/lib/liquity/ltv");
  const VIEW = {
    protocolName: "Ebisu",
    basePath: "/ethereum/ebisu",
    learnMore: {
      terms: LIQUITY_FAMILY_TERMS.ebisu,
      protocolName: "Ebisu",
      stablecoin: "ebUSD",
      docsLink: { label: "Ebisu", url: "https://ebisu.money" },
    },
  };
  const card = (r) =>
    text(h(LiquityForkBranchesView, { data: settleBranches(cfg, 26_000_000, [settleBranch(b, r, 100)]), ...VIEW }));
  out.forkSizeUnread = card({ ...none, listSize: null, branchDebtRaw: n(0) });
  out.forkSizeZero = card({ ...empty, branchDebtRaw: n(0) });
}

// ── Alchemix V2: collateral in the snapshot that did not answer ──
{
  const { v2CollateralHead } = await import("@/components/protocol/alchemix/v2-position-card");
  const row = (readStale) => ({
    yieldToken: { symbol: "yvDAI" },
    shares: { raw: "5" },
    readStale,
    underlying: { raw: "2000000000000000000", decimals: 18, formatted: 2, symbol: "DAI" },
  });
  const head = (collateral, readStale = false) => {
    const x = v2CollateralHead({ collateral, readStale });
    return [text(x.value), x.sub ?? null];
  };
  out.alchemix = { none: head([]), unread: head([row(true)]), part: head([row(false), row(true)]) };
}

// ── Frankencoin: a position whose isClosed() did not answer ──
{
  const { loadFrankencoinPositionFromChain } = await import("@/lib/sources/chain/frankencoin-position");
  const read = async (named) => {
    stub(named);
    const r = await loadFrankencoinPositionFromChain(A(1));
    return [r.chainStale, r.isClosed];
  };
  out.frankencoin = { closed: await read({ isClosed: true }), unread: await read({ isClosed: fail }) };
}

console.log(JSON.stringify(out));
