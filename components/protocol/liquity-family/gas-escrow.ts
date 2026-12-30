// The gas compensation escrow of Liquity V2 and its forks (rails-ops
// TO-DO-ui-jobs 363, 366, 388): the fixed amount of WETH every open sends to
// the branch's GasPool beside the collateral, which the close returns and a
// liquidation pays to the liquidator. It is neither collateral nor in the
// collateral ratio. The card draws it as a header leg and a spine row on the
// open and the close, and the sheet as a footnote under Risk and Limits on
// every holder event from the open to the close or the liquidation.
//
// Each deployment states its constant (`LiquityGasEscrow`, lib/shared/
// liquity-gas-escrow.ts, with the receipt and the footnote's words) in its own
// lib/<family>/event-provenance.ts and its read-more in its own vocabulary;
// this module builds the footnote from them.

import type { Provenance } from "@/components/shared/provenance";
import type { SheetFootnote } from "@/components/shared/event-sheet";
import { FAMILY_NOTES } from "@/lib/liquity/family-notes";
import { priceCell } from "@/lib/shared/sheet-usd-rows";
import { gasEscrowFootnote, type GasEscrowMove, type LiquityGasEscrow } from "@/lib/shared/liquity-gas-escrow";

/** The escrow's footnote on the sheet: its amount, in dollars at this block's
 *  price where the page carries one for the token, and what the event did
 *  with it. */
export function gasEscrowNote(args: {
  escrow: LiquityGasEscrow;
  move: GasEscrowMove;
  /** The footnote's read-more, in the family's register. */
  tip: string;
  /** This block's price for the token the escrow is paid in, where the page
   *  carries it. */
  price: number | null;
  /** The receipt for the escrow at this event (gasEscrowProv). */
  info: Provenance;
  /** The amount as the sheet prints it. */
  fmt: (n: number) => string;
}): SheetFootnote {
  const { escrow: e, move, tip, info, fmt } = args;
  const price = args.price != null && args.price > 0 ? args.price : null;
  return gasEscrowFootnote({
    move,
    amount: e.amount,
    text: fmt(e.amount),
    symbol: e.symbol,
    info,
    // The amount × this block's price as shown, to the cent (ui-jobs 743).
    usd:
      price != null
        ? priceCell(
            `The ${(e.terms?.name ?? "Gas compensation escrow").toLowerCase()} in US dollars`,
            {
              symbol: e.symbol,
              amount: e.amount,
              price,
              priceNote: `the branch's price for ${e.symbol} at this event's block`,
            },
            {
              amountNote: e.label,
              via: "the branch price feed at the event's block",
              words: FAMILY_NOTES.reserveUsd,
            },
          )
        : undefined,
    tip,
    terms: e.terms,
  });
}
