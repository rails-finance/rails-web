// The Trove card's heading read-mores (rails-ops decision 0038), from the
// strings file's trove_words, in a branch's symbols. Liquity V2 and its forks
// share the card and the mechanics; the ratio's and the liquidation price's
// tips take each deployment's terms (decision 0065). A shut-down branch's
// Trove takes the `_shutdown` set.

import { troveWords } from "@/lib/liquity/event-templates";
import type { LiquityFamilyTerms } from "@/lib/liquity/ltv";

export function troveCardTips(
  collSymbol: string,
  debtSymbol: string,
  terms: LiquityFamilyTerms,
  /** The branch is shut down, and whether its Troves can be liquidated
   *  (`liquidatesAfterShutdown`). */
  shut: { liquidates: boolean } | null = null,
) {
  // A collateral-ratio deployment (Ebisu) names its docs' terms.
  const { ltv } = terms;
  const live = {
    heads: {
      collateral: troveWords("card_tip_collateral", { coll_symbol: collSymbol }),
      debt: troveWords("card_tip_debt", { debt_symbol: debtSymbol }),
      "collateral-ratio": ltv
        ? troveWords("card_tip_ltv", { coll_symbol: collSymbol })
        : troveWords("card_tip_cr", {
            coll_symbol: collSymbol,
            ratio_text: terms.ratioText,
            limit_text: terms.limitText,
          }),
      "interest-rate": troveWords("card_tip_rate"),
    } as Record<string, string>,
    rows: {
      "debt-in-front": troveWords("card_tip_debt_in_front", { coll_symbol: collSymbol, debt_symbol: debtSymbol }),
      "troves-in-front": troveWords("card_tip_troves_in_front", { coll_symbol: collSymbol }),
      costs: troveWords("card_tip_costs"),
      "liquidates-at": ltv
        ? troveWords("card_tip_liquidates_at_ltv", { coll_symbol: collSymbol })
        : troveWords("card_tip_liquidates_at", {
            coll_symbol: collSymbol,
            ratio_text: terms.ratioText,
            limit_text: terms.limitText,
            limit_short: terms.limitShort,
          }),
    } as Record<string, string>,
  };
  if (!shut) return live;
  // An open Trove on a shut-down branch keeps these four heads, each tip saying
  // what holds in that state, and Liquidates at where it can be liquidated.
  return {
    heads: {
      collateral: troveWords("card_tip_collateral_shutdown", { coll_symbol: collSymbol }),
      debt: troveWords("card_tip_debt_shutdown", { debt_symbol: debtSymbol }),
      "collateral-ratio": shut.liquidates
        ? live.heads["collateral-ratio"]
        : ltv
          ? troveWords("card_tip_ltv_shutdown")
          : troveWords("card_tip_cr_shutdown", { ratio_text: terms.ratioText }),
      "interest-rate": troveWords("card_tip_rate_shutdown"),
    } as Record<string, string>,
    rows: (shut.liquidates ? { "liquidates-at": live.rows["liquidates-at"] } : {}) as Record<string, string>,
  };
}

export const ROOM_LABEL = troveWords("first_view_room");

/** A fork's yearly cost's tip: `fee` null where a delegate charges one the page
 *  has not read, undefined where none sets the rate. */
export const delegateCostTip = (fee: { pct: number } | null | undefined): string =>
  fee && fee.pct > 0
    ? troveWords("card_tip_costs_fee")
    : `${troveWords("card_tip_costs")}${fee === null ? ` ${troveWords("card_tip_costs_fee_unread")}` : ""}`;
