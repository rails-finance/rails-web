// The CoW wallet page's `?at=` landing: the trade a link opens the page at.
// Two forms. A trade's own id (`<block>-<txIndex>-<logIndex>`, its row's
// `event-<id>`), or `<block>-<orderUid>` for a link that knows the order and
// its block but not the Trade log's place in the block (an Aave swap's record
// holds the order UID). The trades route's `before` cursor is exclusive, so
// the read starts just past the target: the trade itself is the page's first
// row, or for the order form among the block's trades at its top.

// Twelve digits a part keeps the +1 below 2^53, so the cursor stays digits.
const TRADE_ID = /^(\d{1,12})-(\d{1,12})-(\d{1,12})$/;
const ORDER = /^(\d{1,12})-(0x[0-9a-f]{112})$/;
/** The trades route's cursor shape (lib/sources/api/cow.ts): a cursor that
 *  fails it is dropped there, and the read would start at the newest trade. */
const CURSOR = /^\d+-\d+-\d+$/;

export interface CowLanding {
  /** The read's `before`: the first page holds the target. */
  cursor: string;
  /** The target's trade id, or its block and order UID. */
  match: { id: string } | { block: number; orderUid: string };
}

export function parseCowLanding(at: string | undefined | null): CowLanding | null {
  if (!at) return null;
  const v = at.trim().toLowerCase();
  const t = TRADE_ID.exec(v);
  const o = t ? null : ORDER.exec(v);
  const landing: CowLanding | null = t
    ? { cursor: `${t[1]}-${t[2]}-${Number(t[3]) + 1}`, match: { id: v } }
    : o
      ? { cursor: `${Number(o[1]) + 1}-0-0`, match: { block: Number(o[1]), orderUid: o[2] } }
      : null;
  return landing && CURSOR.test(landing.cursor) ? landing : null;
}

/** Whether a trade is the landing's target. */
export function isCowLandingTrade(
  landing: CowLanding,
  t: { id: string; blockNumber: number; orderUid: string },
): boolean {
  const m = landing.match;
  return "id" in m ? t.id === m.id : t.blockNumber === m.block && t.orderUid.toLowerCase() === m.orderUid;
}

/** The CoW wallet page opened at one order's trade in a block. */
export function cowTradeHref(wallet: string, block: number, orderUid: string): string {
  return `/ethereum/cow/${wallet.toLowerCase()}?at=${block}-${orderUid.toLowerCase()}`;
}

/** Where an Aave position swap's CoW trade opens on the wallet's CoW page, on
 *  Ethereum, the page's one chain. On the permit route the trade's owner is the
 *  wallet. On the adapter route (a collateral swap, a debt swap, a repay with
 *  collateral) the owner is the adapter's per-order proxy, and the trades route
 *  lists the trade for the wallet it was placed for. ParaSwap has no trade:
 *  undefined. */
export function aaveSwapCowTradeHref(
  swap: { route: string; orderUid?: string; tradeOwner?: string } | null | undefined,
  wallet: string | undefined,
  block: number | undefined,
  chainId: number | null | undefined,
): string | undefined {
  if (!swap?.orderUid || !wallet || block == null || chainId !== 1) return undefined;
  const placedForWallet =
    swap.route === "cow_adapter" ||
    (swap.route === "cow_permit" && swap.tradeOwner?.toLowerCase() === wallet.toLowerCase());
  return placedForWallet ? cowTradeHref(wallet, block, swap.orderUid) : undefined;
}

/** A trade's event page (ui-jobs 988): `/ethereum/cow/<wallet>/event/<block>-<txIndex>-<logIndex>`. */
export function cowTradeEventPath(wallet: string, tradeId: string): string {
  return `/ethereum/cow/${wallet.toLowerCase()}/event/${tradeId}`;
}

/** A trade id's shape, `<block>-<txIndex>-<logIndex>`; the event page reads nothing for any other. */
export const isCowTradeId = (id: string): boolean => TRADE_ID.test(id);

/** The trades route's `before` cursor that reads the trade itself as the page's first row: the route's cursor is
 *  exclusive, so one past the trade's log. */
export function cowTradeCursor(tradeId: string): string | null {
  const t = TRADE_ID.exec(tradeId);
  return t ? `${t[1]}-${t[2]}-${Number(t[3]) + 1}` : null;
}

/** The wallet's timeline opened at a trade (`?at=<id>`). */
export function cowTradeTimelinePath(wallet: string, tradeId: string): string {
  return `/ethereum/cow/${wallet.toLowerCase()}?at=${tradeId}`;
}
