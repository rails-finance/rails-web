// LlamaLend on the wallet page: the listing's parts over the loan as the page
// read it, what the AMM has converted beside the collateral, and the
// health.

import type { HeldAsset } from "@/components/shared/positions-table";
import { LLAMALEND_POSITIONS_TABLE } from "@/components/protocol/llamalend/positions-table";
import type { LlamalendPositionSummary } from "@/lib/sources/api/llamalend-positions";
import { LLAMALEND_POSITION_NOTES } from "@/lib/llamalend/receipt-notes";
import type { WalletPosition } from "@/lib/wallet/types";
import { cardOf, overWallet, risk, valued, walletUsd, type WalletTable } from "./parts";

const rowOf = (p: WalletPosition): LlamalendPositionSummary => {
  const { row } = cardOf("llamalend")(p);
  return row.stateBasis === "chain" && row.inSoftLiq && row.converted != null
    ? { ...row, convertedAtEvent: row.converted }
    : row;
};

const PRICES = "the AMM's oracle price, with crvUSD at $1";
const MISSING = "Only a loan in crvUSD has a dollar value here.";
const parts = valued(
  overWallet(LLAMALEND_POSITIONS_TABLE, rowOf, { risk: { ...risk("Health"), note: LLAMALEND_POSITION_NOTES.health } }),
  walletUsd("collateralUsd", PRICES, MISSING),
  walletUsd("debtUsd", PRICES, MISSING),
);

/** The listing's amounts, dated by the block of the page's read where it landed. */
const atRead = (held: (p: WalletPosition) => HeldAsset[]) => (p: WalletPosition) =>
  p.headRead === "read" && p.readAtBlock != null
    ? held(p).map((a) => ({ ...a, note: `At block ${p.readAtBlock!.toLocaleString("en-US")}.` }))
    : held(p);

export const LLAMALEND_WALLET_TABLE: WalletTable = {
  kind: "llamalend",
  heading: "Loans",
  parts: {
    ...parts,
    // The card's word while the AMM is converting the collateral, under a loan
    // that can be liquidated outright.
    status: (p) => {
      const status = parts.status(p);
      return status.word === "Open" && rowOf(p).inSoftLiq
        ? { word: "In soft-liquidation", tone: "caution", ended: false }
        : status;
    },
    sides: [
      { ...parts.sides[0], held: atRead(parts.sides[0].held) },
      { ...parts.sides[1], held: atRead(parts.sides[1].held) },
    ],
  },
};
