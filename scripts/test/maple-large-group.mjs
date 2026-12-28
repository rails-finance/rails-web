// A made-up Maple history whose oldest rows are one group, and the answers its
// page's routes give for it, for maple-large-group.test.mjs. `registerAppResolver()`
// runs before this is imported.
const { buildMapleTimeline } = await import("../../lib/sources/api/maple-timeline.ts");
const { mapleServedFolder } = await import("../../lib/sources/api/lender-folder-wire.ts");
const { toTimelineWire } = await import("../../lib/shared/timeline-wire.ts");

export const WALLET = "0x" + "5a".repeat(20);
const DAY = 86_400;
const START = Date.UTC(2025, 2, 1) / 1000;
const POOL = "syrupusdc";
const EACH = 1_000_000_000n; // 1,000 USDC or shares

/** `kinds` in order, one event each: the lanes run as the index replays them,
 *  at a rate rising from 1.0 by a tenth over the history. `perTx` rows share a
 *  transaction. */
function rowsOf(kinds, perTx, lately) {
  let shares = 0n;
  let escrow = 0n;
  let principal = 0n;
  const gap = Math.max(60, Math.floor((300 * DAY) / kinds.length));
  const now = Math.floor(Date.now() / 1000);
  const at = (t) => (!lately ? START + t * gap : t === 0 ? now - 300 * DAY : now - 3 * DAY + t * 60);
  return kinds.map((action, i) => {
    const t = Math.floor(i / perTx);
    const hash = (t + 1).toString(16).padStart(64, "0");
    const rateAssets = 1_000_000n + BigInt(Math.floor((100_000 * i) / kinds.length));
    const assets = (EACH * rateAssets) / 1_000_000n;
    const before = [shares, escrow, principal];
    if (action === "deposit") [shares, principal] = [shares + EACH, principal + assets];
    if (action === "transfer_out") shares -= EACH;
    if (action === "request") [shares, escrow] = [shares - EACH, escrow + EACH];
    if (action === "request_fill") [escrow, principal] = [escrow - EACH, principal > assets ? principal - assets : 0n];
    const claim = (held) => String((held * rateAssets) / 1_000_000n);
    return {
      event_key: `${action}:${hash}:${i % perTx}`,
      block_timestamp: String(at(t)),
      block_number: String(22_000_000 + t * 10),
      tx_index: 1,
      log_index: i % perTx,
      tx_hash: `0x${hash}`,
      tx_from: WALLET,
      tx_gas_used: null,
      tx_gas_price: null,
      action,
      wallet: WALLET,
      caller: WALLET,
      pool: POOL,
      asset: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
      assets: action === "deposit" || action === "request_fill" ? String(assets) : null,
      shares: String(EACH),
      request_id: action.startsWith("request") ? "1" : null,
      shares_before: String(before[0]),
      shares_after: String(shares),
      escrow_before: String(before[1]),
      escrow_after: String(escrow),
      principal_before: String(before[2]),
      principal_after: String(principal),
      rate_assets: String(rateAssets),
      rate_shares: "1000000",
      rate_source: "deposit",
      value_before: claim(before[0] + before[1]),
      value_after: claim(shares + escrow),
    };
  });
}

/** The rows' header, as the index words it. */
function headerOf(rows, first) {
  const at = (r) => Number(r.block_timestamp);
  const last = rows.at(-1);
  const count = new Map();
  for (const r of rows) count.set(r.action, (count.get(r.action) ?? 0) + 1);
  const byDay = new Map();
  for (const r of rows) byDay.set(Math.floor(at(r) / DAY) * DAY, (byDay.get(Math.floor(at(r) / DAY) * DAY) ?? 0) + 1);
  const sum = (action, field) =>
    String(rows.filter((r) => r.action === action).reduce((s, r) => s + BigInt(r[field] ?? 0), 0n));
  const leg = (verb, asset, action, field) => ({
    verb,
    asset,
    assetKeyKind: "poolKey",
    amount: sum(action, field),
    count: count.get(action),
    provWhat: verb,
  });
  const fills = count.has("request_fill");
  const lanes = (r, side) => ({
    [`shares:${POOL}`]: r[`shares_${side}`],
    [`escrow:${POOL}`]: r[`escrow_${side}`],
    [`principal:${POOL}`]: r[`principal_${side}`],
  });
  return {
    id: `${fills ? "queue_fill" : "owner_run"}:${rows[0].event_key}`,
    kind: fills ? "queue_fill" : "owner_run",
    count: rows.length,
    txCount: new Set(rows.map((r) => r.tx_hash)).size,
    ordinalFirst: first,
    ordinalLast: first + rows.length - 1,
    firstAt: at(rows[0]),
    lastAt: at(last),
    firstBlock: Number(rows[0].block_number),
    lastBlock: Number(last.block_number),
    legs: [
      ...(count.has("deposit") ? [leg("Deposited", POOL, "deposit", "assets")] : []),
      ...(count.has("transfer_out") ? [leg("Sent", `shares:${POOL}`, "transfer_out", "shares")] : []),
      ...(fills ? [leg("Paid out", POOL, "request_fill", "assets")] : []),
    ],
    counts: [...count].map(([key, n]) => ({ key, count: n })),
    other: 0,
    stateBefore: lanes(rows[0], "before"),
    stateAfter: lanes(last, "after"),
    outlier: null,
    flows: [
      {
        key: POOL,
        decimals: 6,
        legs: { deposited: sum("deposit", "assets"), withdrawn: sum("request_fill", "assets") },
      },
    ],
    actors: { external: 0, actors: [] },
    byDay: [...byDay].map(([k, n]) => ({ key: String(k), count: n })),
    cells: null,
    ...(count.size > 1 ? { shape: [...count.keys()] } : {}),
  };
}

/** The history: `kinds`, the rows of `groups` (`[from, to)` pairs) served as
 *  one folder each and the rest as events; `lately`: the first row is 300 days
 *  old and the others are of the last 3 days; `held` false is a contract the
 *  listing leaves out, which has no position. */
export function sample({ kinds, perTx = 1, groups, held = true, ceiling, lately }) {
  const rows = rowsOf(kinds, perTx, lately);
  const last = rows.at(-1);
  const plan = [];
  const loose = [];
  for (let i = 0; i < rows.length; ) {
    const g = groups.find(([from]) => from === i);
    if (g) plan.push({ kind: "folder", folder: mapleServedFolder(headerOf(rows.slice(...g), i + 1)) });
    else {
      plan.push({ kind: "event" });
      loose.push(rows[i]);
    }
    i = g ? g[1] : i + 1;
  }
  const wire = (body) => JSON.stringify(toTimelineWire(body, 1));
  const built = (part) => buildMapleTimeline(part, WALLET);
  const rate = 1.12;
  const shares = Number(BigInt(last.shares_after)) / 1e6;
  const escrowed = Number(BigInt(last.escrow_after)) / 1e6;
  const row = {
    wallet: WALLET,
    status: "open",
    inQueue: escrowed > 0,
    pools: [
      {
        pool: POOL,
        symbol: "syrupUSDC",
        assetSymbol: "USDC",
        assetAddress: last.asset,
        decimals: 6,
        shares,
        sharesRaw: last.shares_after,
        escrowedShares: escrowed,
        escrowedSharesRaw: last.escrow_after,
        depositedPrincipal: Number(last.principal_after) / 1e6,
        lifetimeDeposited: Number(last.principal_after) / 1e6,
        lifetimeWithdrawn: 0,
        requestCount: 0,
        currentValue: (shares + escrowed) * rate,
      },
    ],
    peakPools: [],
    requestCount: 0,
    firstActivityAt: START,
    lastActivityAt: Number(last.block_timestamp),
    lastBlockNumber: Number(last.block_number),
    lastTxHash: last.tx_hash,
    txCount: new Set(rows.map((r) => r.tx_hash)).size,
  };
  const none = { totalAssets: null, totalSupply: null, unrealizedLosses: null, cash: null, queueShares: null };
  const legs = { fixedTermAum: null, openTermAum: null, strategiesAum: null };
  const poolState = {
    [POOL]: {
      pool: POOL,
      blockNumber: 25_000_000,
      navRate: rate,
      exitRate: rate,
      ...none,
      ...legs,
      loansAum: null,
      poolDelegate: null,
      raw: { navRate: "1120000", exitRate: "1120000", ...none, ...legs },
    },
  };
  return {
    rows,
    /** What a route answers, by its path under /api/maple and its query. */
    answer(path, query) {
      if (path === "positions")
        return JSON.stringify(held ? { data: [{ ...row, poolState }], poolState } : { data: [], poolState: {} });
      if (path === "timeline/folder") {
        const folder = plan.find((p) => p.folder?.responseId === query.get("folder"))?.folder;
        return wire({ ...built(rows.slice(folder.ordinalFirst - 1, folder.ordinalLast)), folder });
      }
      const whole = { cutoffBlock: null, span: null, totalEvents: rows.length };
      if (query.get("group") !== "1") {
        // The newest `ceiling` rows, as the index serves a history past its own row ceiling.
        const served = ceiling ? rows.slice(-ceiling) : rows;
        const rowCeiling = ceiling ? { rowCeiling: { shown: ceiling, total: rows.length } } : {};
        return wire({ ...built(served), ...whole, ...rowCeiling });
      }
      return wire({
        ...built(loose),
        ...whole,
        grouped: true,
        rowPlan: plan,
        eventsServed: rows.length,
        boundBy: "whole",
      });
    },
  };
}

const run = (n, ...kinds) => Array.from({ length: n * kinds.length }, (_, i) => kinds[i % kinds.length]);

export const SAMPLES = {
  /** A lender: `n` deposits in a row, nothing after them. */
  lender: (n, how) => sample({ kinds: run(n, "deposit"), groups: [[0, n]], ...how }),
  /** A lender for 300 days, then `n` transactions of the last 3 days, each a deposit and shares sent. */
  late: (n) =>
    sample({
      kinds: ["deposit", "deposit", ...run(n, "deposit", "transfer_out")],
      perTx: 2,
      groups: [[2, 2 + 2 * n]],
      lately: true,
    }),
  /** Maple's deposit router: `n` transactions, each a deposit and the shares sent on. */
  router: (n) => sample({ kinds: run(n, "deposit", "transfer_out"), perTx: 2, groups: [[0, 2 * n]], held: false }),
  /** Deposits and requests as their own rows, then `n` fills in a row that leave one request waiting. */
  queue: (n) =>
    sample({
      kinds: ["deposit", "request", ...run(n, "deposit", "request"), ...run(n, "request_fill")],
      groups: [[2 + 2 * n, 2 + 3 * n]],
    }),
};
