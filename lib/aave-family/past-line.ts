// What the Aave family's position pages say of an account past its liquidation
// line (ui-jobs 1286). The figures already read "liquidatable now", so the page
// shows only what stops a liquidation; who can repay, how much and the bonus
// are in Learn more and the copy. The rules are lib/aave-v3/liquidation-terms.ts's
// and the words each family's `position_words`.
//
// Client-safe.

import { noCollateralLeft } from "@/lib/aave-family/liquidation-read";
import {
  aaveV3LiquidationTerms,
  aaveV3PastLine,
  type AaveV3HeldReserve,
  type AaveV3LiquidationRules,
  type AaveV3PastLineSay,
} from "@/lib/aave-v3/liquidation-terms";
import { pastLiquidationLine } from "@/lib/shared/liquidation-next";

interface PastLineReserve {
  isCollateral: boolean;
  supplyBalanceRaw: string;
  debtBalanceRaw: string;
}

/** The Pool's answer, as far as the sentences need it. */
export interface PastLineRead<R extends PastLineReserve> {
  healthFactor: number | null;
  totalCollateralUsd: number;
  totalDebtUsd: number;
  chainStale?: boolean;
  emode?: { liquidationBonusBps?: number | null } | null;
  reserves: readonly R[];
}

/** Every sentence past the line; none on an account that is not past it, or
 *  with no collateral to take. */
export function pastLineSays<R extends PastLineReserve>(
  chain: PastLineRead<R> | null,
  rules: AaveV3LiquidationRules,
  held: (reserve: R) => AaveV3HeldReserve,
): AaveV3PastLineSay[] {
  if (!chain || chain.chainStale || !(chain.totalDebtUsd > 0)) return [];
  if (noCollateralLeft(chain) || !pastLiquidationLine(chain.healthFactor)) return [];
  const terms = aaveV3LiquidationTerms(chain.reserves.map(held), chain.emode?.liquidationBonusBps, chain.healthFactor!);
  return aaveV3PastLine(terms, rules, Infinity);
}

/** The sentence says a paused or inactive reserve stops a liquidation. */
export const saysStopped = (say: AaveV3PastLineSay): boolean => /^(pause_on|inactive|stopped)_/.test(say.id);

export const PAST_LINE_TITLE = "Past the liquidation line";

/** Learn more's entry on the line, from its sentences. */
export const pastLineDetail = (text: string | null | undefined, title = PAST_LINE_TITLE) =>
  text ? [{ bold: title, text: text[0].toLowerCase() + text.slice(1) }] : [];

/** The copy's line, from the same sentences. */
export const pastLineCopy = (text: string | null | undefined, title = PAST_LINE_TITLE): string[] =>
  text ? [`- **${title}:** ${text}`] : [];
