// The protocol a CoW trade served, as the trades timeline's disc draws it (P3.1.1,
// ui-jobs 988): a trade the server paired with an Aave position swap
// (`trade.aave`) stands in that family's hue, and a trade Aave V3's adapter
// placed (`placedBy`) in Aave V3's. Only what the chain names: no other
// protocol is guessed from a trade's tokens or its settlement.

import type { Provenance } from "@/components/shared/provenance";
import type { BarSubject } from "@/lib/shared/known-infrastructure";
import { protocolBrand } from "@/lib/shared/protocols";
import { COW_AAVE_FAMILY_NAME, swapKindText, type CowAaveFamily } from "@/lib/cow/aave-totals";
import { GPV2_SETTLEMENT } from "@/lib/cow/trade";
import { COW_TERMS } from "@/lib/cow/terms";
import type { CowTrade } from "@/lib/cow/types";
import { COW_TRADE_NOTES } from "@/lib/cow/receipt-notes";

/** The Aave family a trade served, or null for a plain trade. */
export function cowTradeAaveFamily(t: CowTrade): CowAaveFamily | null {
  return t.aave?.family ?? (t.placedBy === "aave-v3-adapter" ? "aave-v3" : null);
}

const SUBJECTS = new Map<CowAaveFamily, BarSubject>();

/** The bar subject for a family, one object per family so row declarations stay stable. */
export function cowAaveBarSubject(family: CowAaveFamily): BarSubject {
  let s = SUBJECTS.get(family);
  if (!s) {
    s = { name: COW_AAVE_FAMILY_NAME[family], icon: family, hue: protocolBrand(family)?.hue ?? null };
    SUBJECTS.set(family, s);
  }
  return s;
}

/** The receipt on the stretch's mark: how Rails knows the trade served Aave. */
export function cowAaveSubjectProv(t: CowTrade, family: CowAaveFamily): Provenance {
  const name = COW_AAVE_FAMILY_NAME[family];
  return {
    kind: "chain-derived",
    pclass: "indexed",
    words: t.aave ? COW_TRADE_NOTES.aaveSwap : COW_TRADE_NOTES.aaveAdapter,
    summary: t.aave
      ? `${name} — this trade served a ${swapKindText(t.aave.kind).toLowerCase()} on ${name}: Rails paired its Trade log with the swap in the same transaction.`
      : `${name} — the owner this Trade log names is a one-order contract Aave V3's adapter made for this wallet: the adapter placed the order.`,
    contract: { name: `${COW_TERMS.settlement} (${COW_TERMS.settlementContract})`, address: GPV2_SETTLEMENT },
    via: t.aave ? "Trade log · paired with the Aave swap" : "Trade log · owner = the adapter's order contract",
    source: { block: t.blockNumber, txHash: t.txHash },
  };
}
