// The Stability Pool deposit card's tips and its "Since its last touch"
// sheet's (components/protocol/liquity/sp-deposit-card.tsx, sp-since-touch.tsx),
// from the strings file's trove_words in a branch's symbols, as the Trove
// card's come from lib/liquity/trove-card-tips.ts. Liquity V2 and its forks
// share the deposit card.

import { troveWords } from "@/lib/liquity/event-templates";

export function spCardTips(collSymbol: string, debtSymbol: string) {
  return {
    depositListing: troveWords("sp_tip_deposit_listing"),
    pendingColl: troveWords("sp_tip_pending_coll", { coll_symbol: collSymbol }),
    stash: troveWords("sp_tip_stash", { coll_symbol: collSymbol }),
    pendingYield: troveWords("sp_tip_pending_yield"),
    recorded: troveWords("sp_tip_recorded", { debt_symbol: debtSymbol }),
    yieldKept: troveWords("sp_tip_yield_kept", { debt_symbol: debtSymbol }),
    poolShare: troveWords("sp_tip_pool_share", { coll_symbol: collSymbol, debt_symbol: debtSymbol }),
    burnedSince: troveWords("sp_tip_burned_since", { coll_symbol: collSymbol, debt_symbol: debtSymbol }),
    sheet: {
      deposit: troveWords("sp_tip_sheet_deposit", { debt_symbol: debtSymbol }),
      burned: troveWords("sp_tip_sheet_burned", { coll_symbol: collSymbol, debt_symbol: debtSymbol }),
      yield: troveWords("sp_tip_sheet_yield"),
      depositTotal: troveWords("sp_tip_sheet_deposit_total"),
      coll: troveWords("sp_tip_sheet_coll", { coll_symbol: collSymbol }),
      stash: troveWords("sp_tip_sheet_stash", { coll_symbol: collSymbol }),
      paid: troveWords("sp_tip_sheet_paid", { coll_symbol: collSymbol }),
      collTotal: troveWords("sp_tip_sheet_coll_total", { coll_symbol: collSymbol }),
    },
  };
}
