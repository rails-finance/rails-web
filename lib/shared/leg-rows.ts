// The rows of a receipt whose figure is built from a handful of holdings: a
// dollar total (each balance × its price) and an average weighted by what each
// is worth. One pair of rows per asset, so the figure rebuilds from them. Every
// digit held is stated; a part under a cent sits behind the receipt's dust
// control.

import type { Provenance, ProvInput } from "@/components/shared/provenance";
import { formatExactDecimal, numberText } from "../utils/format";

type Working = Required<Pick<Provenance, "formula" | "inputs">>;

/** A price or a rate at every digit the float holds. */
export const allDigits = (v: number): string => numberText(v, { maximumSignificantDigits: 15 });
const CENT = 0.01;

/** A balance's row, at every digit held. */
export const amountRow = (label: string, amount: number | string, symbol: string, note?: string): ProvInput => ({
  label,
  value: `${typeof amount === "string" ? formatExactDecimal(amount) : allDigits(amount)} ${symbol}`,
  kind: "chain-derived",
  ...(note ? { note } : {}),
});

/** A dollar figure's row, at every digit held; `step` for one the page works
 *  out from other reads. */
export const usdRow = (label: string, usd: number, note: string, step?: boolean): ProvInput => ({
  label,
  value: `$${allDigits(usd)}`,
  kind: "chain-derived",
  pclass: "oracle",
  note,
  ...(step ? { step: true as const } : {}),
});

/** The balances either side of an event, which its change is the difference of. */
export function changeRows(of: { after: string; before: string }, symbol: string): ProvInput[] {
  return [amountRow("after", of.after, symbol), amountRow("before", of.before, symbol)];
}

export interface PricedLeg {
  symbol: string;
  /** The balance's decimal string where the caller holds one. */
  amount: number | string;
  /** USD per token. */
  price: number;
  /** Where this balance comes from, where that is not where the rest do. */
  read?: { note: string };
}

/** "balance × oracle price", over one asset or the sum of several. */
export function pricedLegs(
  legs: readonly PricedLeg[],
  note: { amount: string; price: string; amountClass?: ProvInput["pclass"] },
): Working {
  const many = legs.length > 1;
  return {
    formula: many ? "Σ balance × oracle price" : "balance × oracle price",
    inputs: legs.flatMap((l): ProvInput[] => {
      const of = many ? `${l.symbol} ` : "";
      const dust = many && Number(l.amount) * l.price < CENT ? { dust: true as const } : {};
      return [
        {
          label: `${of}balance`,
          value: `${typeof l.amount === "string" ? formatExactDecimal(l.amount) : allDigits(l.amount)} ${l.symbol}`,
          kind: "chain",
          ...(note.amountClass ? { pclass: note.amountClass } : {}),
          note: l.read?.note ?? note.amount,
          ...dust,
        },
        {
          label: `${of}oracle price`,
          value: `$${allDigits(l.price)}`,
          kind: "chain",
          pclass: "oracle",
          note: note.price,
          ...dust,
        },
      ];
    }),
  };
}

/** One asset of a weighted average: its rate in percent and the dollars it is
 *  weighted by. */
export interface WeightedLeg {
  symbol: string;
  pct: number;
  usd: number;
}

/** The average rate over the debts held, each weighted by its dollars. */
export function weightedRates(
  legs: readonly WeightedLeg[],
  word: "rate" | "APY",
  note: { rate: string; usd: string },
): Working {
  return {
    formula: `Σ (${word} × debt USD) ÷ Σ debt USD`,
    inputs: legs.flatMap((l): ProvInput[] => [
      {
        label: `${l.symbol} ${word}`,
        value: `${allDigits(l.pct)}%`,
        kind: "chain-derived",
        pclass: "state",
        note: note.rate,
      },
      {
        label: `${l.symbol} debt USD`,
        value: `$${allDigits(l.usd)}`,
        kind: "chain-derived",
        pclass: "oracle",
        note: note.usd,
      },
    ]),
  };
}
