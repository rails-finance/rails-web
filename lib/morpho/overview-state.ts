// Which overview a Morpho position's page draws. The index files a position by
// its borrowing alone, so a supply left in the market is on the live read only;
// a position that holds anything there is open.

import type { MorphoChainPositionResponse } from "@/lib/api/fetch-morpho-position";
import type { MorphoPositionView } from "@/components/protocol/morpho/morpho-position-card";
import type { MorphoPositionStatus } from "@/lib/sources/api/morpho-positions";
import { marketLabel } from "./asset-catalog";
import type { MorphoLastLife } from "./flows";
import { morphoHasDebt, morphoHasSupply, morphoOpenRaw } from "./position-legs";

/** `borrow`: collateral or a debt, with any supply in its note. `supply`: a
 *  supply alone. `closed`: nothing held. */
export type MorphoOverview = "borrow" | "supply" | "closed";

type LiveHoldings = Pick<
  MorphoChainPositionResponse,
  "blockNumber" | "collateralRaw" | "borrowSharesRaw" | "supplySharesRaw" | "chainStale"
>;

/** The overview for the index's status and the live read; null where neither
 *  finds a position. `newestBlock` is the newest indexed event's block: a live
 *  read from before it says nothing against the index. */
export function morphoOverviewOf(o: {
  status: MorphoPositionStatus | null;
  live: LiveHoldings | null;
  newestBlock: number | null;
  /** The index's row is open with no collateral and no debt: it is open for
   *  its supply. */
  rowEmpty?: boolean;
}): MorphoOverview | null {
  const ended = o.status === "closed" || o.status === "liquidated";
  const indexed = o.status == null ? null : ended ? "closed" : "borrow";
  const live = o.live && !o.live.chainStale ? o.live : null;
  if (!live) return indexed;
  if (o.newestBlock == null || live.blockNumber >= o.newestBlock) {
    if (morphoOpenRaw(live.collateralRaw, live.borrowSharesRaw)) return "borrow";
  } else if (indexed === "borrow" && !o.rowEmpty) return "borrow";
  return morphoHasSupply(live.supplySharesRaw) ? "supply" : indexed;
}

/** Whether a live read finds no collateral, debt or supply. */
const morphoReadEmpty = (live: Pick<LiveHoldings, "collateralRaw" | "borrowSharesRaw" | "supplySharesRaw">): boolean =>
  !morphoOpenRaw(live.collateralRaw, live.borrowSharesRaw) && !morphoHasSupply(live.supplySharesRaw);

/** Whether the live read finds nothing left where the index's row is open: the
 *  event that emptied the position is not listed yet, so its date is unknown. */
export function morphoLiveEmpty(o: Parameters<typeof morphoOverviewOf>[0]): boolean {
  const { live } = o;
  return (
    o.status === "open" &&
    live != null &&
    !live.chainStale &&
    o.newestBlock != null &&
    live.blockNumber >= o.newestBlock &&
    morphoReadEmpty(live)
  );
}

/** Whether an open view has no collateral and no debt: the index files it open
 *  for its supply, or the live read found it so (`morphoViewFromLive`). */
export const morphoViewEmpty = (v: MorphoPositionView): boolean =>
  v.status === "open" && v.collateral === 0 && !morphoHasDebt(v.borrowSharesRaw);

/** The view of a position by the live read's holdings, where that read is
 *  ahead of the index: borrowing where the row is closed or missing, or
 *  empty where it is open. */
export function morphoViewFromLive(
  chain: MorphoChainPositionResponse,
  positionId: string,
  view: MorphoPositionView | null,
): MorphoPositionView {
  const base: MorphoPositionView = view ?? {
    positionId,
    marketId: chain.marketId,
    marketLabel: marketLabel(chain.loanSymbol, chain.collateralSymbol, chain.lltv === 0),
    loanSymbol: chain.loanSymbol,
    collateralSymbol: chain.collateralSymbol,
    loanToken: chain.loanToken,
    collateralToken: chain.collateralToken,
    isIdle: chain.lltv === 0,
    owner: chain.user,
    status: "open",
    collateral: 0,
    borrowed: 0,
    peakCollateral: 0,
    peakBorrowed: 0,
    borrowSharesRaw: "0",
    currentDebt: null,
    lltv: chain.lltv,
    eventCount: 0,
    txCount: 0,
    lastTs: null,
    everLiquidated: false,
    badDebt: 0,
  };
  return {
    ...base,
    status: "open",
    collateral: chain.collateral,
    borrowed: chain.currentDebt,
    borrowSharesRaw: chain.borrowSharesRaw,
    borrowApr: chain.borrowApr,
    currentDebt: morphoHasDebt(chain.borrowSharesRaw)
      ? {
          amount: chain.currentDebt,
          accruedAmount: 0,
          totalBorrowAssets: chain.totalBorrowAssetsRaw,
          totalBorrowShares: chain.totalBorrowSharesRaw,
        }
      : null,
  };
}

/** The borrowing side of a position open for its supply alone, as an ended
 *  position's view. */
export const morphoEndedBorrowing = (v: MorphoPositionView, life: MorphoLastLife | null): MorphoPositionView =>
  morphoViewEmpty(v) ? morphoLastLifeView({ ...v, status: v.everLiquidated ? "liquidated" : "closed" }, life) : v;

/** An ended position's view where it had closed before and was opened again:
 *  its outcome and its peaks are the last life's. */
export function morphoLastLifeView(view: MorphoPositionView, life: MorphoLastLife | null): MorphoPositionView {
  if (view.status === "open" || view.status === "unread" || !life?.reopened || life.to == null) return view;
  const status = life.seizures > 0 ? "liquidated" : "closed";
  if (life.peakDebt == null) return { ...view, status };
  return {
    ...view,
    status,
    peakCollateral: life.peakCollateral,
    peakBorrowed: life.peakDebt,
    peakDebtOwed: life.peakDebt > 0 ? life.peakDebt : undefined,
    peaksFrom: life.from,
  };
}
