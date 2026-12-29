// The receipt of a health factor rails-server works out for an Aave V4 row on
// Base (Ethereum's is the spoke's own): each balance, price and collateral
// factor the row lists, and what it does not. The rule its rows follow is
// check:operands.

import type { Provenance, ProvInput } from "@/components/shared/provenance";
import type { AaveV4SpokeReserveSummary } from "@/lib/api/fetch-aave-v4-spoke-positions";
import { scaleChainBalance } from "@/lib/api/fetch-aave-v4-spoke-position";
import { isOnChainPriceSource } from "@/lib/aave-v4/position-provenance";
import { aaveV4PriceNote, type AaveV4PriceSource } from "@/lib/aave-v4/price-notes";
import { aaveV4DisplaySymbol } from "@/lib/aave-v4/pt-tokens";
import { factorText } from "@/lib/shared/format-compact";
import { amountText, priceText } from "@/lib/shared/shown-usd";

type Reserve = AaveV4SpokeReserveSummary;

const symbolOf = (r: Reserve) => aaveV4DisplaySymbol(r.symbol);
const balance = (raw: string, r: Reserve) => `${amountText(scaleChainBalance(raw, r.decimals))} ${symbolOf(r)}`;
const read: Pick<ProvInput, "kind" | "pclass" | "note"> = {
  kind: "chain",
  pclass: "state",
  note: "last read from the spoke",
};
const notListed: Pick<ProvInput, "kind" | "note"> = { kind: "derived", note: "not in this list" };

const priceOf = (r: Reserve): Omit<ProvInput, "label"> => {
  if (r.usdPrice == null) return notListed;
  const onChain = isOnChainPriceSource(r.priceSource);
  return {
    value: priceText(r.usdPrice),
    kind: onChain ? "chain" : "offchain",
    ...(onChain ? { pclass: "oracle" as const } : {}),
    note: onChain
      ? aaveV4PriceNote(r.priceSource as AaveV4PriceSource, r.symbol, r.priceBlock)
      : "the price rails-server uses where the oracle's is missing",
  };
};

export function listedHealthReceipt(reserves: readonly Reserve[], stored = ""): Provenance {
  const collateral = reserves.filter(
    (r) => r.isCollateral && r.lt !== 0 && scaleChainBalance(r.supplyBalanceRaw, r.decimals) > 0,
  );
  const debt = reserves.filter((r) => scaleChainBalance(r.debtBalanceRaw, r.decimals) > 0);
  const priced = [...new Map([...collateral, ...debt].map((r) => [symbolOf(r), r])).values()];
  const inputs: ProvInput[] = [
    ...collateral.map((r) => ({
      label: `${symbolOf(r)} collateral`,
      value: balance(r.supplyBalanceRaw, r),
      ...read,
    })),
    ...collateral.map((r) => ({
      label: `${symbolOf(r)} collateral factor`,
      ...(r.lt == null ? notListed : { ...read, value: factorText(r.lt) }),
    })),
    ...debt.map((r) => ({ label: `${symbolOf(r)} debt`, value: balance(r.debtBalanceRaw, r), ...read })),
    ...priced.map((r) => ({ label: `${symbolOf(r)} price`, ...priceOf(r) })),
  ];
  return {
    kind: "derived",
    pclass: "indexed",
    summary: `Health factor. Each collateral's dollars times its collateral factor, added up and divided by the debt's dollars, at the balances last read from the spoke and the latest oracle prices Rails has.${stored}`,
    contract: { name: "Aave V4 spoke" },
    formula: "Σ(collateral × price × collateral factor) ÷ Σ(debt × price)",
    inputs,
    via: "Rails' Aave V4 spoke-positions row",
  };
}
