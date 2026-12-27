"use client";

// Polaris event head — the card's `head` slot (ui-jobs 309), drawn by the
// shared ChainTruthRow.
//
// The timeline's head is words (rails-ops decision 0045, TO-DO-ui-jobs 367):
// the past-participle kind, in Liquity V2's open and close pills, then the
// clauses for what the spine cannot show (`polarisT1Words`). The spine carries
// the figures: the holder's legs, the escrow and a liquidation's seizure. The
// head states one figure, a liquidation's claimable surplus, and a transfer's
// recipient. The liquidator stands in the card's notes. No rate pill: Polaris
// rates are algorithmic, the holder never chose one. No ratio chip (Miles,
// 18 Oct 2026): the sheet's Risk panel states the collateral ratio.

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import type { PolarisContext } from "@/lib/shared/types/event-shape";
import { PartyChip, type ChainTruthRowSpec } from "@/components/shared/chain-truth-event";
import { Prov } from "@/components/shared/provenance";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import {
  liquidationFieldProv,
  touchSenderProv,
  transferProv,
  type PolarisCoords,
} from "@/lib/polaris/event-provenance";
import { polarisT1Words, type PolarisT1Clause } from "@/lib/polaris/event-prose";
import { formatExact } from "@/lib/utils/format";

/** One clause of the head, drawn. */
function clauseNode(
  d: PolarisDeployment,
  c: PolarisT1Clause,
  ctx: PolarisContext,
  coords: PolarisCoords,
  holder?: string | null,
) {
  if ("surplus" in c)
    // The one figure the head states: the collateral the holder can claim.
    return (
      <>
        <Prov
          info={liquidationFieldProv(d, "collSurplus", coords, ctx.raw?.collSurplus)}
          value={formatExact(c.surplus)}
          symbol={c.symbol}
        >
          <span className="font-bold text-foreground">{c.surplus.toFixed(4)}</span>
        </Prov>
        <TokenChipIcon symbol={c.symbol} size={16} />
        <span className="text-green-700 dark:text-green-400">{c.word}</span>
      </>
    );
  const prov = c.sender && holder ? touchSenderProv(d, coords, holder) : transferProv(d, coords);
  return <PartyChip party={{ prefix: c.lead, address: c.address, prov, ens: true }} />;
}

/** The head's spec: the timeline's ("row") or the event page's ("title"),
 *  where the claimable surplus leaves the clauses for the chip the page draws
 *  beside its title, as Liquity V2's does. */
export function polarisHeadSpec(
  d: PolarisDeployment,
  ctx: PolarisContext,
  coords: PolarisCoords,
  mode: "row" | "title" = "row",
  holder?: string | null,
): ChainTruthRowSpec {
  const words = polarisT1Words(ctx, holder);
  const surplus = mode === "title" ? words.clauses.find((c) => "surplus" in c) : undefined;
  const clauses = surplus ? words.clauses.filter((c) => c !== surplus) : words.clauses;
  return {
    sameBlock: { off: "No same-block place is stated for this family's events yet.", standard: "S104" },
    label: words.kind,
    status: ctx.eventType === "open" ? "open" : ctx.eventType === "close" ? "close" : undefined,
    critical: ctx.eventType === "liquidate",
    clauses: clauses.map((c) => clauseNode(d, c, ctx, coords, holder)),
    deltas: [],
    surplus:
      surplus && "surplus" in surplus
        ? { amount: surplus.surplus, symbol: surplus.symbol, word: surplus.word }
        : undefined,
  };
}
