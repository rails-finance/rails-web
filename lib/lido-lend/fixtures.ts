// Fixture answers in the shape of rails-server's /api/lido-lend routes
// (lib/lido-lend/wire.ts), for building the pages before the server half
// serves them. Read only where LIDO_LEND_FIXTURES=1 outside production
// (lib/sources/api/lido-lend.ts); the pages then say the figures are fixtures.
//
// The market's totals are the chain's at block 26,562,491 (5 Dec 2026,
// rails-ops TO-DO-lido-lend-scoping.md, Verdict). The five accounts and their
// histories are made up: one of each kind of position the explorer draws. A
// fixture's shares are its assets × 1e6, Blue's opening rate, so the share
// maths gives the assets back exactly.

import { WETH_WSTETH_MARKET as M, LIDO_LEND_COMMITTEES, LIDO_LEND_CONTRACTS } from "./deployment";
import type {
  RawLidoLendControl,
  RawLidoLendFallbackExit,
  RawLidoLendMarketControls,
  RawLidoLendMarketState,
  RawLidoLendPositionRow,
  RawLidoLendSettle,
  RawLidoLendTimelineResponse,
  RawLidoLendTimelineRow,
} from "./wire";
import type { LidoLendEventType } from "../shared/types/event-shape";

const BARE = M.id.slice(2);
const HEAD_BLOCK = 26_562_491;
const HEAD_TS = 1_796_453_399;
const tsOf = (block: number) => HEAD_TS - (HEAD_BLOCK - block) * 12;
const E18 = BigInt("1000000000000000000");
const SHARE = BigInt(1_000_000);
const ZERO = BigInt(0);

/** "12.5" → raw 18-decimal integer. */
function w(v: string): bigint {
  const neg = v.startsWith("-");
  const [a, b = ""] = (neg ? v.slice(1) : v).split(".");
  const raw = BigInt(a) * E18 + BigInt((b + "0".repeat(18)).slice(0, 18));
  return neg ? -raw : raw;
}

const ACTIVATION = new Set<LidoLendEventType>([
  "collateral_activating",
  "collateral_activated",
  "collateral_dusted",
  "collateral_drained",
]);

const s = (b: bigint) => b.toString();
const hex = (n: number, len = 64) => n.toString(16).padStart(len, "0");
const txOf = (block: number) => `0x${hex(block * 7 + 0x1d0, 64)}`;

/** The fixture accounts. The vault is the market's lender vault. */
export const FIXTURE_ACCOUNTS = {
  borrower: "0x" + "a1".repeat(20),
  lender: "0x" + "b0".repeat(20),
  vault: M.vault.address,
  liquidated: "0x" + "c3".repeat(20),
  banned: "0x" + "d4".repeat(20),
} as const;

const STEWARD = LIDO_LEND_COMMITTEES.riskSteward.address;
const GUARDIAN_DELEGATE = "0xb3779664cee33df484d7e610ed600fe1a2983651";

/** One event of a fixture history: what it moved, and Lido's fields. */
interface Step {
  block: number;
  log?: number;
  src: LidoLendEventType;
  /** Signed decimal moves: collateral, debt (borrow +), supply (supply +). */
  coll?: string;
  debt?: string;
  supply?: string;
  /** The controller's split moves: into activating, active, dust. */
  activating?: string;
  active?: string;
  dust?: string;
  unlockAfter?: number;
  settle?: RawLidoLendSettle;
  fallbackExit?: RawLidoLendFallbackExit;
  control?: RawLidoLendControl;
  price?: string;
}

interface Built {
  rows: RawLidoLendTimelineRow[];
  final: { coll: bigint; debt: bigint; supply: bigint; active: bigint; activating: bigint; dust: bigint };
  unlock: number | null;
}

function build(account: string, steps: Step[]): Built {
  let coll = ZERO;
  let debt = ZERO;
  let supply = ZERO;
  let active = ZERO;
  let activating = ZERO;
  let dust = ZERO;
  let unlock: number | null = null;
  const rows = steps.map((st, i): RawLidoLendTimelineRow => {
    const dc = st.coll ? w(st.coll) : ZERO;
    const dd = st.debt ? w(st.debt) : ZERO;
    const ds = st.supply ? w(st.supply) : ZERO;
    const debtBefore = debt;
    const supplyBefore = supply;
    // An activation step's `coll` is what it moved between the controller's
    // buckets; position.collateral stands still.
    if (!ACTIVATION.has(st.src)) coll += dc;
    debt += dd;
    supply += ds;
    if (st.activating) activating += w(st.activating);
    if (st.active) active += w(st.active);
    if (st.dust) dust += w(st.dust);
    if (st.unlockAfter != null) unlock = tsOf(st.block) + st.unlockAfter;
    if (activating === ZERO) unlock = null;
    const ts = tsOf(st.block);
    return {
      src: st.src,
      coll: s(dc),
      borr: s(dd),
      bsh: s(dd * SHARE),
      coll_after: s(coll),
      borr_after: s(debt),
      bsh_after: s(debt * SHARE),
      debt_before: s(debtBefore),
      debt_after: s(debt),
      interest_prev: null,
      tx: txOf(st.block),
      log_index: st.log ?? 0,
      block_number: String(st.block),
      block_timestamp: String(ts),
      tx_from: null,
      caller: null,
      price_raw: st.price ? s(w(st.price) * E18) : null,
      price_block: st.price ? String(st.block - 1) : null,
      tx_gas_used: st.log ? null : "182400",
      tx_gas_price: st.log ? null : "9100000000",
      is_open: i === 0,
      supply_delta: s(ds),
      supply_before: s(supplyBefore),
      supply_after: s(supply),
      active_after: s(active),
      activating_after: s(activating),
      dust_after: s(dust),
      unlock_time: unlock != null ? String(unlock) : null,
      settle: st.settle ?? null,
      fallback_exit: st.fallbackExit ?? null,
      control: st.control ?? null,
    };
  });
  void account;
  return { rows, final: { coll, debt, supply, active, activating, dust }, unlock };
}

const A = FIXTURE_ACCOUNTS;
const PRICE = "1.2195";

const SETTLE_A: RawLidoLendSettle = {
  role: "borrower",
  caller: A.lender,
  on_behalf: A.lender,
  borrower: A.borrower,
  receiver: A.lender,
  supply_shares_burned: s(w("5") * SHARE),
  borrow_assets_canceled: s(w("5")),
  borrow_shares_canceled: s(w("5") * SHARE),
  seized_assets: s(w("4.1")),
};

const EXIT: RawLidoLendFallbackExit = {
  caller: "0x" + "e5".repeat(20),
  owner: "0x" + "e5".repeat(20),
  receiver: "0x" + "e5".repeat(20),
  shares_burned: s(w("32.439")),
  shares_settled: s(w("2.439")),
  assets_withdrawn: s(w("30")),
  collateral_seized: s(w("2")),
  debt_canceled: s(w("2.439")),
};

const SETTLE_C: RawLidoLendSettle = {
  role: "borrower",
  caller: M.vault.address,
  on_behalf: M.vault.address,
  borrower: A.liquidated,
  receiver: EXIT.receiver,
  supply_shares_burned: s(w("2.439") * SHARE),
  borrow_assets_canceled: s(w("2.439")),
  borrow_shares_canceled: s(w("2.439") * SHARE),
  seized_assets: s(w("2")),
  via_vault: true,
};

const HISTORIES: Record<string, Step[]> = {
  [A.borrower]: [
    { block: 26_548_100, src: "supply_collateral", coll: "100" },
    { block: 26_548_100, log: 1, src: "collateral_activating", coll: "100", activating: "100", unlockAfter: 7200 },
    { block: 26_548_800, src: "collateral_activated", coll: "100", activating: "-100", active: "100" },
    { block: 26_548_800, log: 1, src: "borrow", debt: "110" },
    {
      block: 26_556_000,
      src: "settle",
      coll: "-4.1",
      debt: "-5",
      active: "-4.1",
      settle: SETTLE_A,
      price: PRICE,
    },
    { block: 26_558_000, src: "frozen", control: { by: STEWARD } },
    { block: 26_559_500, src: "unfrozen", control: { by: LIDO_LEND_CONTRACTS.owner } },
    { block: 26_560_800, src: "paused", control: { pause_seconds: String(21 * 86_400) } },
    { block: 26_561_200, src: "resumed", control: {} },
    { block: 26_562_000, src: "supply_collateral", coll: "20" },
    { block: 26_562_000, log: 1, src: "collateral_activating", coll: "20", activating: "20", unlockAfter: 7200 },
  ],
  [A.lender]: [
    { block: 26_547_000, src: "supply", supply: "200" },
    {
      block: 26_556_000,
      src: "settle",
      supply: "-5",
      settle: { ...SETTLE_A, role: "lender" },
      price: PRICE,
    },
    { block: 26_560_000, src: "withdraw", supply: "-50" },
  ],
  [A.vault]: [
    { block: 26_546_500, src: "supply", supply: "800" },
    { block: 26_557_000, src: "fallback_exit", supply: "-32.439", fallbackExit: EXIT },
  ],
  [A.liquidated]: [
    { block: 26_547_500, src: "supply_collateral", coll: "15" },
    { block: 26_547_500, log: 1, src: "collateral_activating", coll: "15", activating: "15", unlockAfter: 7200 },
    { block: 26_548_300, src: "collateral_activated", coll: "15", activating: "-15", active: "15" },
    { block: 26_548_300, log: 1, src: "borrow", debt: "17.8" },
    {
      block: 26_557_000,
      log: 1,
      src: "settle",
      coll: "-2",
      debt: "-2.439",
      active: "-2",
      settle: SETTLE_C,
      price: PRICE,
    },
    {
      block: 26_560_500,
      src: "liquidation",
      coll: "-13",
      debt: "-15.361",
      active: "-13",
      price: "1.2",
    },
  ],
  [A.banned]: [
    { block: 26_553_000, src: "supply_collateral", coll: "0.5" },
    { block: 26_553_000, log: 1, src: "collateral_dusted", coll: "0.5", dust: "0.5" },
    { block: 26_554_000, src: "banned", control: { account: A.banned, by: GUARDIAN_DELEGATE } },
    { block: 26_555_500, src: "withdraw_collateral", coll: "-0.5" },
    { block: 26_555_500, log: 1, src: "collateral_drained", coll: "-0.5", dust: "-0.5" },
    { block: 26_559_000, src: "unbanned", control: { account: A.banned, by: LIDO_LEND_CONTRACTS.owner } },
  ],
};

const BUILT = Object.fromEntries(Object.entries(HISTORIES).map(([a, steps]) => [a, build(a, steps)]));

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
  };
}

function statusOf(account: string, b: Built): RawLidoLendPositionRow["status"] {
  if (HISTORIES[account].some((st) => st.src === "liquidation")) return "liquidated";
  return b.final.coll > ZERO || b.final.debt > ZERO || b.final.supply > ZERO ? "open" : "closed";
}

function positionRow(account: string): RawLidoLendPositionRow {
  const b = BUILT[account];
  const last = b.rows[b.rows.length - 1];
  const first = b.rows[0];
  return {
    market: BARE,
    borrower: account,
    coll_raw: s(b.final.coll),
    borr_raw: s(b.final.debt),
    bsh_raw: s(b.final.debt * SHARE),
    status: statusOf(account, b),
    liquidated: statusOf(account, b) === "liquidated",
    market_params: "",
    event_count: String(b.rows.length),
    first_block: first.block_number,
    last_block: last.block_number,
    last_ts: last.block_timestamp,
    last_tx_hash: last.tx,
    total_borrow_assets: s(TBA),
    total_borrow_shares: s(TBA * SHARE),
    state_block: String(HEAD_BLOCK),
    state_read_at: null,
    state_stale: false,
    tx_count: new Set(b.rows.map((r) => r.tx)).size,
    timeline_tx_count: new Set(b.rows.map((r) => r.tx)).size,
    bad_debt_raw: null,
    ssh_raw: s(b.final.supply * SHARE),
    total_supply_assets: s(TSA),
    total_supply_shares: s(TSA * SHARE),
    active_raw: s(b.final.active),
    activating_raw: s(b.final.activating),
    dust_raw: s(b.final.dust),
    unlock_time: b.unlock != null ? String(b.unlock) : null,
    split_block: String(HEAD_BLOCK),
    banned: false,
  };
}

/** GET /positions, filtered and sorted as the route does (status, account,
 *  sort by last activity, events or first block). */
export function fixturePositions(q: {
  status?: string[];
  user?: string;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  limit?: number;
  offset?: number;
}): { rows: RawLidoLendPositionRow[]; total: number; limit: number; offset: number } {
  let rows = Object.keys(HISTORIES).map(positionRow);
  if (q.user) rows = rows.filter((r) => r.borrower === q.user!.toLowerCase());
  if (q.status?.length) rows = rows.filter((r) => q.status!.includes(r.status));
  const key = (r: RawLidoLendPositionRow) =>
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
  const b = BUILT[account.toLowerCase()];
  if (!b) return null;
  return {
    positionId: `${BARE}-${account.toLowerCase()}`,
    marketId: M.id,
    owner: account.toLowerCase(),
    marketParams: null,
    rows: b.rows,
    totalEvents: b.rows.length,
    cutoffBlock: null,
  };
}

/** GET /market-controls. */
export function fixtureMarketControls(): RawLidoLendMarketControls {
  const at = (block: number) => ({
    block_number: String(block),
    block_timestamp: String(tsOf(block)),
    tx: txOf(block),
  });
  return {
    marketId: M.id,
    blockNumber: HEAD_BLOCK,
    blockTimestamp: HEAD_TS,
    controller: M.controller,
    supply_cap: s(w("5000")),
    frozen: false,
    paused_until: null,
    settlement_enabled: true,
    banned_accounts: 0,
    changes: [
      { kind: "supply_cap_set", ...at(26_406_600), supply_cap: s(w("5000")), by: LIDO_LEND_CONTRACTS.owner },
      { kind: "frozen", ...at(26_558_000), by: STEWARD },
      { kind: "unfrozen", ...at(26_559_500), by: LIDO_LEND_CONTRACTS.owner },
      { kind: "paused", ...at(26_560_800), pause_seconds: String(21 * 86_400) },
      { kind: "resumed", ...at(26_561_200) },
    ],
  };
}
