// The receipts of the figures in ./life: each names its rule and lists what it
// adds up. `life` is null where the listed rows do not hold the side's newest
// life, and the figure is a dash there.

import type { Provenance, ProvInput, ReceiptNote } from "@/components/shared/provenance";
import { sumRowsOf } from "@/lib/shared/sum-receipt";
import { decimalSumText, formatExact, type DecimalSum } from "@/lib/utils/format";
import type { LidoLendSideLife } from "./life";
import { LIDO_LEND_LIFE_NOTES as LIFE } from "./receipt-notes";

type Life = LidoLendSideLife | null;

const prov = (
  words: ReceiptNote,
  summary: string,
  working: Pick<Provenance, "formula" | "rule">,
  inputs: ProvInput[],
): Provenance => ({
  kind: "derived",
  words,
  via: "from the events since the position last opened",
  summary,
  ...working,
  inputs,
});

const row = (label: string, value: string | null | undefined): ProvInput => ({
  label,
  value: value ?? "—",
  kind: "derived",
  step: true,
});
const num = (n: number | null | undefined, unit: string) => (n == null ? null : `${formatExact(n)} ${unit}`);
const sum = (d: DecimalSum | undefined, unit: string) => (d ? `${decimalSumText(d)} ${unit}` : null);
const added = (life: Life, key: keyof LidoLendSideLife["times"]) => (life ? sumRowsOf(life.times[key]) : []);

/** A peak's rows: the events it was picked from. */
function eventsRead(life: Life): ProvInput[] {
  const [count, ...dates] = added(life, "events");
  return count ? [{ ...count, label: "events read" }, ...dates] : [];
}

// A peak is one reading picked from the timeline, read as it is: a rule in words.
const peak = (words: ReceiptNote, summary: string, what: string) => (life: Life) =>
  prov(words, summary, { rule: `The highest of ${what} before and after each event.` }, eventsRead(life));

/** The overview's figures' receipts. */
export const LIDO_LIFE_PROV = {
  peakCollateral: peak(
    LIFE.peakCollateral,
    "Peak collateral. The most wstETH the position held at an event: active, activating and dust together.",
    "the collateral",
  ),
  peakDebt: peak(
    LIFE.peakOwed,
    "Peak debt. The most WETH the position owed at an event, interest included: its borrow shares at the market's totals then.",
    "the debt",
  ),
  peakSupplied: peak(
    LIFE.peakSupplied,
    "Peak supply. The most WETH the position's supply was worth at an event: its supply shares at the market's totals then.",
    "the supply",
  ),
  peakVault: peak(
    LIFE.peakVault,
    "Peak in the vault. The most WETH the account's vault shares were worth at an event, at the vault's rate then.",
    "the shares' worth",
  ),
  interestPaid: (life: Life) =>
    prov(
      LIFE.interestPaid,
      "Interest paid. What repayments, settlements and liquidations cleared beyond what was borrowed.",
      { formula: "Σ debt cleared − Σ borrowed" },
      [
        row("debt cleared", sum(life?.digits.debtCleared, "WETH")),
        row("borrowed", sum(life?.digits.borrowed, "WETH")),
        ...added(life, "debt"),
      ],
    ),
  /** `supplyNow`: an open side's supply, WETH; left out once it ended. */
  interestEarned: (life: Life, supplyNow?: number) =>
    prov(
      supplyNow == null ? LIFE.interestEarned : LIFE.interestSoFar,
      supplyNow == null
        ? "Interest earned. The WETH taken out less the WETH put in. A settlement counts at the debt it cancelled."
        : "Interest earned. The WETH taken out and the supply's worth now, less the WETH put in. A settlement counts at the debt it cancelled.",
      { formula: `max(0, Σ taken out${supplyNow == null ? "" : " + supply now"} − Σ put in)` },
      [
        row("taken out", num(life?.moved?.out, "WETH")),
        ...(supplyNow == null ? [] : [row("supply now", num(supplyNow, "WETH"))]),
        row("put in", num(life?.moved?.in, "WETH")),
        ...added(life, "supply"),
      ],
    ),
  taken: (life: Life) =>
    prov(
      LIFE.taken,
      "Collateral taken. The wstETH liquidators and settling lenders took from the position.",
      { formula: "Σ seizedAssets of its Liquidate and Settle logs" },
      added(life, "taken"),
    ),
  cleared: (life: Life) =>
    prov(
      LIFE.cleared,
      "Debt cleared. The debt liquidators repaid and settling lenders cancelled.",
      { formula: "Σ repaidAssets of its Liquidate logs + Σ borrowAssetsCanceled of its Settle logs" },
      added(life, "taken"),
    ),
  paidInCollateral: (life: Life) =>
    prov(
      LIFE.paidInCollateral,
      "Paid in wstETH. The collateral settlements paid out for this supply.",
      { formula: "Σ seizedAssets of its Settle logs, or collateralSeized of its vault exits" },
      added(life, "settled"),
    ),
};
