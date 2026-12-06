// Fixture answers in the shapes rails-server's /api/lido-lend routes send
// (rails-server api/src/routes/lido-lend.ts and its tests; lib/lido-lend/wire.ts),
// for building the pages before the server serves them. Read only where
// LIDO_LEND_FIXTURES=1 outside production (lib/sources/api/lido-lend.ts); the
// pages then say the figures are fixtures.
//
// The market's totals are the chain's at block 26,562,491 (5 Dec 2026,
// rails-ops TO-DO-lido-lend-scoping.md, Verdict). The accounts and their
// histories are made up, one of each kind of position the explorer draws. A
// fixture's shares are its assets × 1e6, Blue's opening rate, so the share
// maths gives the assets back without rounding.

import { WETH_WSTETH_MARKET as M, LIDO_LEND_COMMITTEES, LIDO_LEND_CONTRACTS, type LidoLendMarket } from "./deployment";
import { oraclePriceOf, toAssetsUp, type LidoLendAtBlockResponse, type LidoLendHeadRaw } from "./head";
import type { RawLidoLendMarketControls, RawLidoLendMarketState, RawLidoLendTimelineResponse } from "./wire";
import type {
  LidoLendEventType,
  LidoLendPositionRow,
  LidoLendPositionSide,
  LidoLendSide,
  LidoLendTimelineRow,
} from "../shared/types/event-shape";

const BARE = M.id.slice(2);
const HEAD_BLOCK = 26_562_491;
const HEAD_TS = 1_796_453_399;
const tsOf = (block: number) => HEAD_TS - (HEAD_BLOCK - block) * 12;
const E18 = BigInt("1000000000000000000");
const SHARE = BigInt(1_000_000);
const ZERO = BigInt(0);
const ZERO_ADDRESS = "0x" + "00".repeat(20);

/** "12.5" → raw 18-decimal integer. */
function w(v: string): bigint {
  const neg = v.startsWith("-");
  const [a, b = ""] = (neg ? v.slice(1) : v).split(".");
  const raw = BigInt(a) * E18 + BigInt((b + "0".repeat(18)).slice(0, 18));
  return neg ? -raw : raw;
}

const s = (b: bigint) => b.toString();
const txOf = (block: number) => `0x${(block * 7 + 0x1d0).toString(16).padStart(64, "0")}`;

/** The fixture accounts. The vault is the market's lender vault, whose core
 *  supply is its lend position; the depositor holds the vault's shares. */
export const FIXTURE_ACCOUNTS = {
  borrower: "0x" + "a1".repeat(20),
  lender: "0x" + "b0".repeat(20),
  vault: M.vault.address,
  depositor: "0x" + "e5".repeat(20),
  liquidated: "0x" + "c3".repeat(20),
  banned: "0x" + "d4".repeat(20),
} as const;
const A = FIXTURE_ACCOUNTS;

const STEWARD = LIDO_LEND_COMMITTEES.riskSteward.address;
const GUARDIAN = M.guardianSignals;
const LIQUIDATOR = "0x" + "f1".repeat(20);
const GUARDIAN_DELEGATE = "0xb3779664cee33df484d7e610ed600fe1a2983651";

/** One log of a fixture history. */
interface Step {
  block: number;
  log?: number;
  src: LidoLendEventType;
  side: LidoLendSide;
  role?: "borrower" | "lender";
  /** Signed decimal moves: collateral, debt, supply, vault shares, the loan token through the vault. */
  coll?: string;
  debt?: string;
  supply?: string;
  vsh?: string;
  vassets?: string;
  detail?: Record<string, unknown>;
  caller?: string;
  /** The transaction's sender where it is not the caller (a contract caller is never a sender). */
  txFrom?: string;
}

const activation = (amount: string, activating: string, dust: string, block: number) => ({
  amount: s(w(amount)),
  position: {
    dust: s(w(dust)),
    activating: s(w(activating)),
    activatingStart: String(tsOf(block)),
    activatingDelay: "7200",
  },
});

const settleDetail = (lender: string, borrower: string, receiver: string, debt: string, seized: string) => ({
  lender,
  borrower,
  receiver,
  supplySharesBurned: s(w(debt) * SHARE),
  borrowAssetsCanceled: s(w(debt)),
  borrowSharesCanceled: s(w(debt) * SHARE),
  seizedAssets: s(w(seized)),
});

const SETTLE_A = settleDetail(A.lender, A.borrower, A.lender, "5", "4.1");
const SETTLE_C = settleDetail(A.vault, A.liquidated, A.depositor, "2.439", "2");
const EXIT = {
  caller: A.depositor,
  owner: A.depositor,
  receiver: A.depositor,
  sharesBurned: s(w("32.439")),
  sharesSettled: s(w("2.439")),
  assetsWithdrawn: s(w("30")),
  collateralSeized: s(w("2")),
  debtCanceled: s(w("2.439")),
};

/** The market's rows: every owner's timeline carries them from its first block. */
const MARKET_STEPS: Step[] = [
  {
    block: 26_406_600,
    src: "supply_cap_set",
    side: "market",
    caller: LIDO_LEND_CONTRACTS.owner,
    detail: { cap: s(w("5000")), account: LIDO_LEND_CONTRACTS.owner },
  },
  { block: 26_558_000, src: "frozen", side: "market", caller: STEWARD, detail: { frozen: true, account: STEWARD } },
  {
    block: 26_559_500,
    src: "unfrozen",
    side: "market",
    caller: LIDO_LEND_CONTRACTS.owner,
    detail: { frozen: false, account: LIDO_LEND_CONTRACTS.owner },
  },
  { block: 26_560_800, src: "paused", side: "market", detail: { duration: String(21 * 86_400) } },
  { block: 26_561_200, src: "resumed", side: "market", detail: {} },
];

const HISTORIES: Record<string, Step[]> = {
  [A.borrower]: [
    { block: 26_548_100, src: "supply_collateral", side: "borrow", coll: "100" },
    {
      block: 26_548_100,
      log: 1,
      src: "collateral_activating",
      side: "borrow",
      detail: activation("100", "100", "0", 26_548_100),
    },
    { block: 26_548_800, src: "collateral_activated", side: "borrow", detail: activation("100", "0", "0", 26_548_800) },
    { block: 26_548_800, log: 1, src: "borrow", side: "borrow", debt: "110", detail: { receiver: A.borrower } },
    {
      block: 26_556_000,
      src: "settle",
      side: "borrow",
      role: "borrower",
      coll: "-4.1",
      debt: "-5",
      caller: A.lender,
      detail: SETTLE_A,
    },
    { block: 26_562_000, src: "supply_collateral", side: "borrow", coll: "20" },
    {
      block: 26_562_000,
      log: 1,
      src: "collateral_activating",
      side: "borrow",
      detail: activation("20", "20", "0", 26_562_000),
    },
  ],
  [A.lender]: [
    { block: 26_547_000, src: "supply", side: "lend", supply: "200" },
    { block: 26_556_000, src: "settle", side: "lend", role: "lender", supply: "-5", detail: SETTLE_A },
    { block: 26_560_000, src: "withdraw", side: "lend", supply: "-50", detail: { receiver: A.lender } },
  ],
  [A.vault]: [
    { block: 26_546_500, src: "supply", side: "lend", supply: "800" },
    { block: 26_557_000, log: 2, src: "settle", side: "lend", role: "lender", supply: "-2.439", detail: SETTLE_C },
    { block: 26_557_000, log: 4, src: "withdraw", side: "lend", supply: "-30", detail: { receiver: M.vault.address } },
  ],
  [A.depositor]: [
    {
      block: 26_546_600,
      src: "vault_transfer_in",
      side: "vault",
      vsh: "32.439",
      detail: { from: ZERO_ADDRESS, value: s(w("32.439")) },
    },
    {
      block: 26_546_600,
      log: 1,
      src: "vault_deposit",
      side: "vault",
      vassets: "32.439",
      caller: A.depositor,
      detail: { shares: s(w("32.439")) },
    },
    {
      block: 26_557_000,
      log: 5,
      src: "vault_transfer_out",
      side: "vault",
      vsh: "-32.439",
      detail: { to: ZERO_ADDRESS, value: s(w("32.439")) },
    },
    {
      block: 26_557_000,
      log: 6,
      src: "vault_withdraw",
      side: "vault",
      vassets: "-30",
      caller: A.depositor,
      detail: { receiver: A.depositor, shares: s(w("30")) },
    },
    { block: 26_557_000, log: 7, src: "fallback_exit", side: "vault", caller: A.depositor, detail: EXIT },
  ],
  [A.liquidated]: [
    { block: 26_547_500, src: "supply_collateral", side: "borrow", coll: "15" },
    {
      block: 26_547_500,
      log: 1,
      src: "collateral_activating",
      side: "borrow",
      detail: activation("15", "15", "0", 26_547_500),
    },
    { block: 26_548_300, src: "collateral_activated", side: "borrow", detail: activation("15", "0", "0", 26_548_300) },
    { block: 26_548_300, log: 1, src: "borrow", side: "borrow", debt: "17.8", detail: { receiver: A.liquidated } },
    {
      block: 26_557_000,
      log: 2,
      src: "settle",
      side: "borrow",
      role: "borrower",
      coll: "-2",
      debt: "-2.439",
      caller: M.vault.address,
      txFrom: A.depositor,
      detail: SETTLE_C,
    },
    {
      block: 26_560_500,
      src: "liquidation",
      side: "borrow",
      coll: "-13",
      debt: "-15.361",
      caller: LIQUIDATOR,
      detail: {
        repaidAssets: s(w("15.361")),
        repaidShares: s(w("15.361") * SHARE),
        seizedAssets: s(w("13")),
        badDebtAssets: "0",
        badDebtShares: "0",
      },
    },
  ],
  [A.banned]: [
    { block: 26_553_000, src: "supply_collateral", side: "borrow", coll: "0.5" },
    {
      block: 26_553_000,
      log: 1,
      src: "collateral_dusted",
      side: "borrow",
      detail: activation("0.5", "0", "0.5", 26_553_000),
    },
    {
      block: 26_554_000,
      src: "banned",
      side: "account",
      detail: { marketId: M.id, account: A.banned, by: GUARDIAN_DELEGATE },
    },
    { block: 26_555_500, src: "withdraw_collateral", side: "borrow", coll: "-0.5", detail: { receiver: A.banned } },
    {
      block: 26_555_500,
      log: 1,
      src: "collateral_drained",
      side: "borrow",
      detail: activation("0.5", "0", "0", 26_555_500),
    },
    {
      block: 26_559_000,
      src: "unbanned",
      side: "account",
      detail: { marketId: M.id, account: A.banned, by: LIDO_LEND_CONTRACTS.owner },
    },
  ],
};

const contractOf = (st: Step) =>
  st.side === "vault"
    ? M.vault.address
    : st.side === "market" || st.src.startsWith("collateral_")
      ? M.controller
      : st.side === "account"
        ? GUARDIAN
        : LIDO_LEND_CONTRACTS.core;

interface Built {
  rows: LidoLendTimelineRow[];
  final: Record<LidoLendPositionSide, { coll: bigint; debt: bigint; supply: bigint; vsh: bigint }>;
}

/** The owner's rows with the running balances per side, and the market's
 *  rows from the owner's first block, in block order. */
function build(owner: string): Built {
  const own = HISTORIES[owner];
  const from = Math.min(...own.map((st) => st.block));
  const steps = [...own, ...MARKET_STEPS.filter((st) => st.block >= from)].sort(
    (a, b) => a.block - b.block || (a.log ?? 0) - (b.log ?? 0),
  );
  const run = { coll: ZERO, debt: ZERO, supply: ZERO, vsh: ZERO };
  const final: Built["final"] = {
    borrow: { ...run },
    lend: { ...run },
    vault: { ...run },
  };
  const rows = steps.map((st): LidoLendTimelineRow => {
    const p = st.side === "borrow" || st.side === "lend" || st.side === "vault" ? final[st.side] : null;
    const dc = st.coll ? w(st.coll) : ZERO;
    const dd = st.debt ? w(st.debt) : ZERO;
    const ds = st.supply ? w(st.supply) : ZERO;
    const dv = st.vsh ? w(st.vsh) : ZERO;
    const debtBefore = p?.debt ?? ZERO;
    const supplyBefore = p?.supply ?? ZERO;
    if (p) {
      p.coll += dc;
      p.debt += dd;
      p.supply += ds;
      p.vsh += dv;
    }
    const after = p ?? run;
    return {
      src: st.src,
      side: st.side,
      role: st.role ?? null,
      contract: contractOf(st),
      coll: s(dc),
      borr: s(dd),
      bsh: s(dd * SHARE),
      coll_after: s(after.coll),
      borr_after: s(after.debt),
      bsh_after: s(after.debt * SHARE),
      supply: s(ds),
      ssh: s(ds * SHARE),
      supply_after: s(after.supply),
      ssh_after: s(after.supply * SHARE),
      vsh: s(dv),
      vsh_after: s(after.vsh),
      vassets: st.vassets ? s(w(st.vassets)) : "0",
      debt_before: st.side === "borrow" ? s(debtBefore) : null,
      debt_after: st.side === "borrow" ? s(after.debt) : null,
      interest_prev: st.side === "borrow" ? "0" : null,
      supply_value_before: st.side === "lend" ? s(supplyBefore) : null,
      supply_value_after: st.side === "lend" ? s(after.supply) : null,
      tx: txOf(st.block),
      log_index: st.log ?? 0,
      block_number: String(st.block),
      block_timestamp: String(tsOf(st.block)),
      tx_from: st.caller && st.caller !== owner ? (st.txFrom ?? st.caller) : null,
      caller: st.caller && st.caller !== owner ? st.caller : null,
      tx_gas_used: st.side === "market" || st.side === "account" ? null : "182400",
      tx_gas_price: st.side === "market" || st.side === "account" ? null : "9100000000",
      price_raw: null,
      price_source: null,
      price_block: null,
      detail: st.detail ?? null,
    };
  });
  return { rows, final };
}

const BUILT: Record<string, Built> = Object.fromEntries(Object.keys(HISTORIES).map((a) => [a, build(a)]));

// The market's totals (chain read, 5 Dec 2026), shares at Blue's opening rate.
const TSA = w("1020.30");
const TBA = w("560.51");
const FEE = w("0.1");

/** GET /market-state. */
export function fixtureMarketState(): RawLidoLendMarketState {
  return {
    chainId: 1,
    blockNumber: HEAD_BLOCK,
    columns: [
      "id",
      "totalSupplyAssets",
      "totalSupplyShares",
      "totalBorrowAssets",
      "totalBorrowShares",
      "lastUpdate",
      "fee",
    ],
    markets: [[BARE, s(TSA), s(TSA * SHARE), s(TBA), s(TBA * SHARE), String(HEAD_TS), s(FEE)]],
    unreplayed: [],
    source: "fixture",
    controls: {
      [BARE]: {
        controller: M.controller,
        settlementEnabled: true,
        frozen: false,
        supplyCap: s(w("5000")),
        pausedUntil: tsOf(26_560_800) + 21 * 86_400,
      },
    },
  };
}

function positionRows(owner: string): LidoLendPositionRow[] {
  const b = BUILT[owner];
  const steps = HISTORIES[owner];
  const sides = (["borrow", "lend", "vault"] as const).filter((sd) => steps.some((st) => st.side === sd));
  const banned = (() => {
    const last = [...steps].reverse().find((st) => st.src === "banned" || st.src === "unbanned");
    return last?.src === "banned";
  })();
  return sides.map((side) => {
    const own = b.rows.filter((r) => r.side === side);
    const f = b.final[side];
    const first = own[0];
    const last = own[own.length - 1];
    const liquidated = own.some((r) => r.src === "liquidation");
    const settled = own.some((r) => r.src === "settle" || r.src === "vault_settle" || r.src === "fallback_exit");
    const open = side === "borrow" ? f.coll > ZERO || f.debt > ZERO : side === "lend" ? f.supply > ZERO : f.vsh > ZERO;
    const status: LidoLendPositionRow["status"] = open
      ? "open"
      : liquidated
        ? "liquidated"
        : settled
          ? "settled"
          : "closed";
    const txs = new Set(own.map((r) => r.tx)).size;
    return {
      market: BARE,
      owner,
      borrower: owner,
      side,
      contract: side === "vault" ? M.vault.address : LIDO_LEND_CONTRACTS.core,
      coll_raw: s(f.coll),
      borr_raw: s(f.debt),
      bsh_raw: s(f.debt * SHARE),
      supplied_raw: s(f.supply),
      ssh_raw: s(f.supply * SHARE),
      vsh_raw: s(f.vsh),
      status,
      liquidated,
      settled,
      banned,
      market_params: "",
      event_count: String(own.length),
      first_block: first.block_number,
      last_block: last.block_number,
      last_ts: last.block_timestamp,
      last_tx_hash: last.tx,
      peak_coll_raw: s(f.coll),
      peak_borr_raw: s(f.debt),
      timeline_tx_count: txs,
      total_borrow_assets: s(TBA),
      total_borrow_shares: s(TBA * SHARE),
      total_supply_assets: s(TSA),
      total_supply_shares: s(TSA * SHARE),
      state_block: String(HEAD_BLOCK),
      state_read_at: null,
      state_in_refresh_set: true,
      state_stale: false,
      tx_count: txs,
      bad_debt_raw: null,
    };
  });
}

/** GET /positions, filtered and sorted as the route does (status, user,
 *  side, sort by last activity, events or first block). */
export function fixturePositions(q: {
  status?: string[];
  user?: string;
  side?: LidoLendPositionSide[];
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  limit?: number;
  offset?: number;
}): { rows: LidoLendPositionRow[]; total: number; limit: number; offset: number } {
  let rows = Object.keys(HISTORIES).flatMap(positionRows);
  if (q.user) rows = rows.filter((r) => r.owner === q.user!.toLowerCase());
  if (q.side?.length) rows = rows.filter((r) => q.side!.includes(r.side));
  if (q.status?.length) rows = rows.filter((r) => q.status!.includes(r.status));
  const key = (r: LidoLendPositionRow) =>
    q.sortBy === "events"
      ? Number(r.event_count)
      : q.sortBy === "created"
        ? Number(r.first_block)
        : Number(r.last_block);
  rows.sort((a, b) => (q.sortOrder === "asc" ? key(a) - key(b) : key(b) - key(a)));
  const limit = q.limit ?? 50;
  const offset = q.offset ?? 0;
  return { rows: rows.slice(offset, offset + limit), total: rows.length, limit, offset };
}

/** GET /position/:positionId/timeline, or null for an account with no history. */
export function fixtureTimeline(account: string): RawLidoLendTimelineResponse | null {
  const owner = account.toLowerCase();
  const b = BUILT[owner];
  if (!b) return null;
  const st = fixtureMarketState();
  return {
    positionId: `${BARE}-${owner}`,
    marketId: M.id,
    owner,
    marketParams: null,
    rows: b.rows,
    grouped: false,
    sides: ["borrow", "lend", "vault"],
    totalEvents: b.rows.length,
    truncated: false,
    cutoffBlock: null,
    span: null,
    controls: st.controls?.[BARE] ?? null,
    indexedTo: HEAD_BLOCK,
  };
}

/** GET /market-controls, newest change first. */
export function fixtureMarketControls(): RawLidoLendMarketControls {
  const changes = [...MARKET_STEPS]
    .sort((a, b) => b.block - a.block)
    .map((st) => ({
      kind: st.src as RawLidoLendMarketControls["changes"][number]["kind"],
      block_number: String(st.block),
      block_timestamp: String(tsOf(st.block)),
      tx: txOf(st.block),
      ...(st.caller ? { by: st.caller } : {}),
      ...(st.src === "paused" ? { pause_seconds: String(st.detail?.duration) } : {}),
      ...(st.src === "supply_cap_set" ? { supply_cap: String(st.detail?.cap) } : {}),
    }));
  return {
    marketId: M.id,
    blockNumber: HEAD_BLOCK,
    blockTimestamp: null,
    controller: M.controller,
    supply_cap: s(w("5000")),
    frozen: false,
    paused_until: null,
    settlement_enabled: true,
    banned_accounts: 0,
    changes,
  };
}

// ── Chain reads (lib/sources/chain/lido-lend-head.ts) ───────────────────────

/** The oracle's price in the fixtures: 1.2234 WETH per wstETH, at its 1e36 scale. */
const PRICE_RAW = w("1.2234") * E18;
/** A borrow rate of about 3% a year, per second at WAD. */
const RATE_PER_SECOND = BigInt(951_293_759);
/** The controller's minActivationAmount: 10 wstETH (docs.lido.fi/lend/markets/weth-wsteth). */
const MIN_ACTIVATION = w("10");
/** The borrower's collateral still activating. */
const ACTIVATING = w("12");

/** A head read: the market at the fixtures' head block, and for an account
 *  its core position and the controller's view of it. The borrower has 12
 *  wstETH activating for two more hours; the banned account carries two
 *  strikes and the ban. */
export function fixtureHeadRaw(user: string | null): LidoLendHeadRaw {
  const raw: LidoLendHeadRaw = {
    blockNumber: HEAD_BLOCK,
    timestamp: HEAD_TS,
    market: [s(TSA), s(TSA * SHARE), s(TBA), s(TBA * SHARE), String(HEAD_TS), s(FEE)],
    price: s(PRICE_RAW),
    ratePerSecond: s(RATE_PER_SECOND),
  };
  if (!user) return raw;
  const owner = user.toLowerCase();
  const f = BUILT[owner]?.final;
  const coll = f?.borrow.coll ?? ZERO;
  const debt = f?.borrow.debt ?? ZERO;
  const activating = owner === A.borrower && coll > ACTIVATING ? ACTIVATING : ZERO;
  raw.position = [s((f?.lend.supply ?? ZERO) * SHARE), s(debt * SHARE), s(coll)];
  raw.borrower = {
    active: s(coll - activating),
    activating: s(activating),
    dust: "0",
    unlockTime: activating > ZERO ? String(HEAD_TS + 2 * 3600) : "0",
    flagCount: owner === A.banned ? "2" : "0",
    banned: owner === A.banned,
    debtAssets: s(debt > ZERO ? toAssetsUp(debt * SHARE, TBA, TBA * SHARE) : ZERO),
    settlementLtv: owner === A.borrower ? s(w("0.9")) : "0",
    isNextToSettle: owner === A.borrower,
    personalSliceAssets: "0",
    queueRootSliceAssets: owner === A.borrower ? s(w("4.5")) : "0",
  };
  raw.minActivationAmount = s(MIN_ACTIVATION);
  return raw;
}

/** The oracle's price at an event: the fixtures' one price. */
export function fixtureAtBlock(m: LidoLendMarket, block: number): LidoLendAtBlockResponse {
  return {
    marketId: m.id,
    block,
    priceBlock: block - 1,
    priceRaw: s(PRICE_RAW),
    price: oraclePriceOf(s(PRICE_RAW), m),
    fixture: true,
  };
}
