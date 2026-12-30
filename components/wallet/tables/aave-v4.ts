// Aave V4 on the wallet page: the listing's parts, dollars included, and the
// health factor its own row stores.

import { V4_TABLE_NOTES } from "@/lib/aave-v4/receipt-notes";
import { AAVE_V4_POSITIONS_TABLE } from "@/components/protocol/aave-v4/positions-table";
import { aaveV4StaleRow } from "@/lib/aave-v4/stale-row";
import { ratioLabel } from "@/lib/shared/card-vocab";
import type { WalletPosition } from "@/lib/wallet/types";
import { cardOf, overWallet, risk, type WalletTable } from "./parts";

const parts = overWallet(AAVE_V4_POSITIONS_TABLE, (p) => cardOf("aave-v4")(p).row, {
  risk: { ...risk(ratioLabel("pooled")), note: V4_TABLE_NOTES.health },
});

/** The table holds both chains' rows, and a stale one's words are its chain's. */
const leavesOut = (p: WalletPosition) => {
  const { row, lane } = cardOf("aave-v4")(p);
  return aaveV4StaleRow(row, lane === "base" ? "aave-v4-base" : "aave-v4")?.short ?? null;
};

export const AAVE_V4_WALLET_TABLE: WalletTable = {
  kind: "aave-v4",
  heading: "Positions",
  parts: {
    ...parts,
    sides: [
      { ...parts.sides[0], leavesOut },
      { ...parts.sides[1], leavesOut },
    ],
  },
};
