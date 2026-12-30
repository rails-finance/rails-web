// The gas compensation escrow of Liquity V2 and its forks: the constant each
// deployment states (lib/<family>/event-provenance.ts), what an event does to
// it, its receipt, and the sheet's footnote line, which Polaris states too.
// The card's parts are components/protocol/liquity-family/gas-escrow.ts
// (rails-ops TO-DO-ui-jobs 363, 366, 388).

import { FAMILY_NOTES } from "@/lib/liquity/family-notes";
import type { Provenance, ReceiptNote, ProvInput, ProvVerify } from "@/components/shared/provenance";
import type { SheetFigure, SheetFootnote } from "@/components/shared/event-sheet";
import { explorerUrl, type ChainId } from "@/lib/shared/chains";

/** One deployment's escrow constant and where it was read. */
export interface LiquityGasEscrow {
  /** The protocol's name in the receipts ("Liquity V2"). */
  protocol: string;
  amount: number;
  /** The token it is paid in, the same on every branch (WETH). */
  symbol: string;
  address: string;
  /** Where the constant was established, for the receipt's via and its
   *  input's note ("Constants.sol ETH_GAS_COMPENSATION"). */
  source: string;
  /** The amount as the receipt prints it ("0.0375 WETH"). */
  label: string;
  /** The deployment's own name for the amount and the footnote's words, where
   *  its documentation names it (Liquity V2: "Liquidation reserve", decision
   *  0065). Absent, the receipts and the footnote say "Gas compensation
   *  escrow". */
  terms?: GasEscrowTerms;
}

/** A deployment's name for the escrow and the footnote's words after the
 *  figures, one per move. */
export type GasEscrowTerms = Record<GasEscrowMove, string> & {
  name: string;
  /** The Trove ratio the escrow stays outside of, in the docs' term ("LTV");
   *  absent, "collateral ratio". */
  ratio?: string;
};

/** What an event does to the escrow: sends it (the open), holds it (every
 *  event between), returns it (the close), pays it to the liquidator. */
export type GasEscrowMove = "sent" | "held" | "returned" | "paid";

/** The escrow's move at a holder event of an open Trove. */
export function gasEscrowMove(kind: { open: boolean; close: boolean; liquidation: boolean }): GasEscrowMove {
  return kind.open ? "sent" : kind.close ? "returned" : kind.liquidation ? "paid" : "held";
}

/** The liquidation reserve's words, for a deployment whose docs call the
 *  escrow its "liquidation reserve" (Liquity V2 and the forks that follow
 *  its docs; decision 0065). */
export const LIQUIDATION_RESERVE_TERMS: GasEscrowTerms = {
  name: "Liquidation reserve",
  sent: "held as the liquidation reserve since the open",
  held: "held as the liquidation reserve",
  returned: "liquidation reserve returned",
  paid: "liquidation reserve paid to the liquidator",
};

/** The footnote's words after the figures, where the docs name no escrow. */
const NOTE_WORDS: GasEscrowTerms = {
  name: "Gas compensation escrow",
  sent: "held in escrow since the open",
  held: "held in escrow",
  returned: "returned from escrow",
  paid: "paid from escrow to the liquidator",
};

/** The escrow's footnote under Risk and Limits on every event from the open
 *  (`data-sheet-note="escrow"`): the amount, its dollars where the page
 *  carries a price for the token, and what the event did with it. */
export function gasEscrowFootnote(a: {
  move: GasEscrowMove;
  amount: number;
  /** The amount as the sheet prints it. */
  text: string;
  symbol: string;
  /** The receipt for the amount at this event. */
  info: Provenance;
  usd?: SheetFigure;
  tip: string;
  /** The deployment's words (`LiquityGasEscrow.terms`); absent, the escrow's. */
  terms?: GasEscrowTerms;
}): SheetFootnote {
  const words = a.terms ?? NOTE_WORDS;
  return {
    key: "escrow",
    amount: { text: a.text, symbol: a.symbol, info: a.info, value: String(a.amount) },
    usd: a.usd,
    words: words[a.move],
    tip: a.tip,
    name: words.name,
  };
}

const RESERVE_NOTES: Record<GasEscrowMove, ReceiptNote> = {
  sent: FAMILY_NOTES.reserveSent,
  returned: FAMILY_NOTES.reserveReturned,
  paid: FAMILY_NOTES.reservePaid,
  held: FAMILY_NOTES.reserveHeld,
};

/** The receipt for the escrow at an event. `verify` and `inputs` are the
 *  event's own (its transaction's logs and coordinates). */
export function gasEscrowProv(
  e: LiquityGasEscrow,
  move: GasEscrowMove,
  at: { verify?: ProvVerify; inputs?: ProvInput[]; block?: number },
): Provenance {
  const name = e.terms?.name ?? NOTE_WORDS.name;
  const what = `the fixed ${e.label} every ${e.protocol} Trove sends to its branch's GasPool beside its collateral at the open, held apart from the collateral and outside the ${e.terms?.ratio ?? "collateral ratio"}`;
  const summary = {
    sent: `${name} sent at the open. ${what}. The close returns it and a liquidation pays it to the liquidator. The TroveUpdated log does not carry it; this transaction's ${e.symbol} Transfer to the GasPool does.`,
    returned: `${name} returned at the close. ${what}, sent back by the GasPool. This transaction's ${e.symbol} Transfer from the GasPool carries it; the TroveUpdated log does not.`,
    paid: `${name} paid to the liquidator. ${what}, paid out by the GasPool to the address that called the liquidation, beside its share of the collateral. This transaction's ${e.symbol} Transfer from the GasPool carries it.`,
    held: `${name} held by the branch's GasPool${at.block != null ? ` at block ${at.block}` : ""}. ${what}. No event between the open and the close moves it.`,
  }[move];
  return {
    words: RESERVE_NOTES[move],
    kind: "chain-derived",
    pclass: "state",
    verify:
      move === "held"
        ? {
            kind: "recompute",
            text: `Every open sends ${e.label} to the GasPool and every close takes it back: read the open's or the close's ${e.symbol} Transfer logs.`,
          }
        : at.verify,
    summary,
    via: `the protocol constant (${e.source}, ${e.label})${move === "held" ? " · held since the open" : ` · this transaction's ${e.symbol} Transfer ${move === "sent" ? "to" : "from"} the GasPool`}`,
    inputs: [
      { label: "gas compensation", value: e.label, kind: "chain", pclass: "state", note: e.source },
      ...(at.inputs ?? []),
    ],
  };
}

/** A deployment's escrow receipt at an event, linked to the event's
 *  transaction on its chain's explorer. */
export function gasEscrowReceipt(
  e: LiquityGasEscrow,
  chainId: ChainId,
): (move: GasEscrowMove, coords?: { txHash?: string; blockNumber?: number }) => Provenance {
  return (move, coords) => {
    const inputs: ProvInput[] = [];
    if (coords?.blockNumber != null)
      inputs.push({ label: "block", value: String(coords.blockNumber), kind: "chain", note: "event block" });
    if (coords?.txHash && move !== "held")
      inputs.push({ label: "tx", value: coords.txHash, kind: "chain", note: `${e.symbol} Transfer` });
    return gasEscrowProv(e, move, {
      verify: coords?.txHash
        ? {
            kind: "etherscan",
            href: explorerUrl(chainId, "tx", coords.txHash),
            text: `Confirm the ${e.symbol} Transfer in the transaction`,
          }
        : undefined,
      inputs,
      block: coords?.blockNumber,
    });
  };
}
