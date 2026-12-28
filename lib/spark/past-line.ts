// What a SparkLend account says past its liquidation line
// (lib/aave-family/past-line.ts): the V3.0 close rule, and no grace period.
//
// Client-safe.

import type { SparkPositionChainResponse } from "@/lib/api/fetch-spark-position";
import { pastLineSays } from "@/lib/aave-family/past-line";
import { SPARKLEND_RULES } from "@/lib/aave-v3/liquidation-terms";
import { listWords } from "@/lib/shared/flows-sum";
import { sayKey } from "@/lib/shared/liquidation-next";
import { positionWords } from "@/lib/spark/event-templates";

/** The sentences past the line. */
export function sparkPastSays(chain: SparkPositionChainResponse | null) {
  const emode = chain?.emode && chain.emode.id > 0 ? chain.emode : null;
  return pastLineSays(chain && { ...chain, emode }, SPARKLEND_RULES, (r) => ({
    symbol: r.symbol,
    collateral: r.isCollateral && r.supplyBalanceRaw !== "0",
    debt: r.debtBalanceRaw !== "0",
    liquidationBonusBps: r.liquidationBonusBps,
    inEmode: emode != null && r.inEmode === true,
    active: r.active,
    paused: r.paused,
  }));
}

/** The same as one text, for Learn more and the copy; null where there is none. */
export function sparkPastText(chain: SparkPositionChainResponse | null): string | null {
  const says = sparkPastSays(chain).map((say) =>
    positionWords(
      sayKey(say.id, [
        "next_anyone_close_factor",
        "next_anyone_all",
        "bonus_figure",
        "bonus_range",
        "bonus_unread",
        "pause_off",
        "pause_unread",
        "pause_on_one",
        "pause_on_some",
        "inactive_one",
        "inactive_some",
        "stopped_some",
      ]),
      {
        bonus: say.vars.bonus,
        bonus_min: say.vars.bonus_min,
        bonus_max: say.vars.bonus_max,
        paused_syms: listWords(say.syms),
      },
    ),
  );
  return says.length > 0 ? says.join(" ") : null;
}
