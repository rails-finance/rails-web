// pETH at four decimals on the Polaris row head, spine flank, T2 sheet and card
// headline: a pETH is worth thousands of USDp, so the house three decimals
// leave several USDp of collateral unstated. Under 0.01 it has
// formatNumber's three significant digits.

import { fmtSpine } from "@/lib/shared/spine-format";
import { numberText, orTiny } from "@/lib/utils/format";

export const formatPeth = (value: number): string => orTiny(value, numberText(value, { maximumFractionDigits: 4 }));

/** The spine's words for an amount under four decimals: its digits would push
 *  the row's words off their column, and the row's sheet states them. */
export const spineTiny = (value: number): { display?: string } =>
  Math.abs(value) < 0.0001 ? { display: "<0.0001" } : {};

/** An amount's link on the spine. A tiny amount, or one leaving the position
 *  with six characters or more, fills its flank to the row's frame, so its link
 *  draws no border. */
export const spineLink = <L extends { marked?: boolean }>(link: L | undefined, moved: number): { amountLink?: L } =>
  !link
    ? {}
    : {
        amountLink:
          spineTiny(moved).display || (moved < 0 && fmtSpine(-moved).length >= 6) ? { ...link, marked: false } : link,
      };
