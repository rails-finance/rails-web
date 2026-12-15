// DEV ONLY. Production's rails-server answers a V4 position with no token
// amounts until its UNISWAP_V4_AMOUNTS flag goes on. With
// NEXT_PUBLIC_UNISWAP_V4_AMOUNTS_FIXTURE=1 on a dev server,
// fetchUniswapPosition merges a made-up history in the server's shape
// (rails-server api/src/services/uniswap-v4-amounts.ts `historyFromAmounts`,
// ported below) into the V4 positions named here, so the page's reading of the
// new fields can be seen (rails-ops
// reference/uniswap-v4-token-amounts-proposal.md §3). The amounts are worked
// out from the answer's liquidity, range and price now; the tx hashes are
// placeholders. The caller imports this module only when NODE_ENV is not
// production, so a production build drops it. An answer that already holds a
// history, or says it is pending or failed, is left alone.
//
// The pages each case shows on:
//   /ethereum/uniswap-v4/position/50101   fees: "event" rows (events 1 and 2), a block of three events
//                                         with a "block" total on event 5 (events 3 and 4 link to it),
//                                         and two "unknown" events (6 and 7) with the readout's note
//   /ethereum/uniswap-v4/position/225457  a hook-delta pool: the hook note, "event" fee rows (the
//                                         fixture sets hookDelta whatever the hook's address bits are)
//   /ethereum/uniswap-v4/position/550163  pending: 7 events still being read
//   /ethereum/uniswap-v4/position/1       failed: the amounts could not be read after 3 attempts
// Base is left out: the server serves V4 amounts on Ethereum alone until Base's fill has run
// (UNISWAP_V4_AMOUNTS_CHAINS).

import { amountsFor, sqrtFromX96 } from "./position";
import type { UniHistoryCollect, UniHistoryFlow, UniPositionRead, V4FeesSplit, V4Receipt } from "./types";

const ZERO = BigInt(0);

interface Spec {
  /** Blocks after the first event's. */
  at: number;
  txIndex: number;
  logIndex: number;
  /** The liquidity change as a share of the position's liquidity now: 1, 0.5, 0, −0.5… */
  share: number;
  source: V4Receipt["price"]["source"];
  split: V4FeesSplit;
  /** Whether this event carries fees (the block's total on a "block" carrier). */
  fees: boolean;
}

const FEES_CASES: Spec[] = [
  { at: 0, txIndex: 3, logIndex: 5, share: 1, source: "initialize", split: "event", fees: false },
  { at: 50_000, txIndex: 7, logIndex: 11, share: 0.5, source: "slot0", split: "event", fees: true },
  { at: 100_000, txIndex: 2, logIndex: 4, share: 0, source: "swap", split: "block", fees: false },
  { at: 100_000, txIndex: 5, logIndex: 9, share: 0, source: "swap", split: "block", fees: false },
  { at: 100_000, txIndex: 9, logIndex: 3, share: -0.5, source: "swap", split: "block", fees: true },
  { at: 150_000, txIndex: 1, logIndex: 6, share: 0.25, source: "swap", split: "unknown", fees: false },
  { at: 150_000, txIndex: 4, logIndex: 2, share: -0.25, source: "swap", split: "unknown", fees: false },
];

const HOOK_CASES: Spec[] = [
  { at: 0, txIndex: 4, logIndex: 8, share: 1, source: "slot0", split: "event", fees: false },
  { at: 80_000, txIndex: 6, logIndex: 12, share: 0, source: "swap", split: "event", fees: true },
];

type Case =
  | { kind: "history"; specs: Spec[]; hookDelta: boolean }
  | { kind: "pending"; events: number }
  | { kind: "failed"; attempts: number; error: string };

function caseFor(r: UniPositionRead): Case | null {
  if (r.chainId !== 1) return null;
  if (r.id === "1") return { kind: "failed", attempts: 3, error: "getPositionInfo did not answer" };
  if (r.id === "50101") return { kind: "history", specs: FEES_CASES, hookDelta: false };
  if (r.id === "225457") return { kind: "history", specs: HOOK_CASES, hookDelta: true };
  if (r.id === "550163") return { kind: "pending", events: 7 };
  return null;
}

const hash = (n: number) => `0x${n.toString(16).padStart(64, "0")}`;

/** The history the server would build from these events (`historyFromAmounts`). */
function historyOf(r: UniPositionRead, specs: Spec[], hookDelta: boolean): NonNullable<UniPositionRead["history"]> {
  const L = BigInt(r.liquidity) > ZERO ? BigInt(r.liquidity) : BigInt(10) ** BigInt(18);
  const first = Math.max(1, r.opened?.block ?? r.then.block);
  // The events spread inside the position's life, in order; events with one `at` share a block.
  const last = Math.max(...specs.map((s) => s.at));
  const scale = Math.min(1, (r.head.block - first - 1) / Math.max(1, last));
  const sqrt = sqrtFromX96(r.now.sqrtPriceX96);
  const h = { increase: [] as UniHistoryFlow[], decrease: [] as UniHistoryFlow[], collect: [] as UniHistoryCollect[] };
  specs.forEach((s) => {
    const block = first + Math.floor(s.at * Math.max(0, scale));
    const delta = (L * BigInt(Math.round(Math.abs(s.share) * 100))) / BigInt(100);
    const [a0, a1] = delta > ZERO ? amountsFor(delta, sqrt, r.tickLower, r.tickUpper) : [0, 0];
    const amount0 = BigInt(Math.floor(a0));
    const amount1 = BigInt(Math.floor(a1));
    // Fees about a fifth of a percent of the position's tokens.
    const [p0, p1] = amountsFor(L, sqrt, r.tickLower, r.tickUpper);
    const fees0 = s.split === "unknown" ? null : s.fees ? BigInt(Math.floor(p0 / 500)) : ZERO;
    const fees1 = s.split === "unknown" ? null : s.fees ? BigInt(Math.floor(p1 / 500)) : ZERO;
    const sign = s.share > 0 ? BigInt(-1) : BigInt(1);
    const tx = hash(block * 100 + s.txIndex);
    const v4: V4Receipt = {
      txHash: tx,
      txIndex: s.txIndex,
      logIndex: s.logIndex,
      price: {
        sqrtPriceX96: r.now.sqrtPriceX96,
        tick: r.now.tick,
        source: s.source,
        block: s.source === "slot0" ? block - 1 : block,
        ...(s.source === "slot0"
          ? {}
          : { txHash: s.source === "initialize" ? tx : hash(block * 100 + 1), logIndex: 1 }),
      },
      fees0: fees0?.toString() ?? null,
      fees1: fees1?.toString() ?? null,
      callerDelta0: fees0 === null ? null : (sign * amount0 + fees0).toString(),
      callerDelta1: fees1 === null ? null : (sign * amount1 + fees1).toString(),
      feesSplit: s.split,
      hookDelta,
    };
    const f0 = fees0 ?? ZERO;
    const f1 = fees1 ?? ZERO;
    const flow = { block, liquidity: delta.toString(), amount0: amount0.toString(), amount1: amount1.toString(), v4 };
    if (s.share > 0) {
      h.increase.push(flow);
      if (f0 > ZERO || f1 > ZERO) h.collect.push({ block, amount0: f0.toString(), amount1: f1.toString(), v4 });
    } else {
      if (s.share < 0) h.decrease.push(flow);
      h.collect.push({ block, amount0: (amount0 + f0).toString(), amount1: (amount1 + f1).toString(), v4 });
    }
  });
  return h;
}

/** The answer with the fixture's case merged in, or as it came. */
export function applyDevV4AmountsFixture(r: UniPositionRead): UniPositionRead {
  if (r.version !== "v4" || r.history !== null || r.historyPending || r.historyFailed) return r;
  const c = caseFor(r);
  if (!c) return r;
  if (c.kind === "pending") return { ...r, historyPending: c.events };
  if (c.kind === "failed") return { ...r, historyFailed: { attempts: c.attempts, error: c.error } };
  const history = historyOf(r, c.specs, c.hookDelta);
  const feesUnknown = c.specs.filter((s) => s.split === "unknown").length;
  return { ...r, history, historyFeesUnknown: feesUnknown };
}
