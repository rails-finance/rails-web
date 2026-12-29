// What an Aave V3 account on Ethereum says past its liquidation line
// (lib/aave-family/past-line.ts). Its three Pools run revision 11
// (rails-ops reference/official-docs/aave-v3.md, "Pool revisions").
//
// Client-safe.

import { scaleV3ChainBalance, type AaveV3PositionChainResponse } from "@/lib/api/fetch-aave-v3-position";
import { pastLineSays } from "@/lib/aave-family/past-line";
import { positionWords } from "@/lib/aave-v3/event-templates";
import { aaveV3OriginRules } from "@/lib/aave-v3/liquidation-terms";
import { aaveV3PriceOf } from "@/lib/aave-v3/usd-receipt";
import { listWords } from "@/lib/shared/flows-sum";
import { sayKey } from "@/lib/shared/liquidation-next";

const RULES = aaveV3OriginRules(11);

/** The sentences past the line, at the card's oracle prices. */
export const aaveV3PastSays = (chain: AaveV3PositionChainResponse | null, prices?: Record<string, number>) =>
  pastLineSays(chain, RULES, (r) => {
    const price = aaveV3PriceOf(prices, r.address);
    const usd = (raw: string) => (price == null ? null : scaleV3ChainBalance(raw, r.decimals) * price);
    return {
      symbol: r.symbol,
      collateral: r.isCollateral && r.supplyBalanceRaw !== "0",
      debt: r.debtBalanceRaw !== "0",
      liquidationBonusBps: r.liquidationBonusBps,
      inEmode: chain?.emode != null && r.emodeCollateral === true,
      active: r.active,
      paused: r.paused,
      collateralUsd: usd(r.supplyBalanceRaw),
      debtUsd: usd(r.debtBalanceRaw),
    };
  });

/** The same as one text, for Learn more and the copy; null where there is none. */
export function aaveV3PastText(chain: AaveV3PositionChainResponse | null, prices?: Record<string, number>) {
  const says = aaveV3PastSays(chain, prices).map((say) =>
    positionWords(
      sayKey(say.id, [
        "next_not_borrower_close_factor",
        "next_not_borrower_all",
        "next_not_borrower_all_one",
        "next_not_borrower_part",
        "bonus_figure",
        "bonus_range",
        "bonus_unread",
        "small_debt_one",
        "small_debt_some",
        "small_coll_one",
        "small_coll_some",
        "pause_off_grace",
        "pause_unread_grace",
        "pause_on_one",
        "pause_on_some",
        "inactive_one",
        "inactive_some",
        "stopped_some",
        "grace_unread",
      ]),
      {
        bonus: say.vars.bonus,
        bonus_min: say.vars.bonus_min,
        bonus_max: say.vars.bonus_max,
        paused_syms: listWords(say.syms),
        small_syms: listWords(say.syms),
      },
    ),
  );
  return says.length > 0 ? says.join(" ") : null;
}
