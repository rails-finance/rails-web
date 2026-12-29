// A Stability Pool deposit's or an LQTY stake's table on the wallet page, whose
// listings draw cards: what is in it, what it is owed or was paid, and its
// counts. Liquity V2's deposits set the form.

import type { HeldAsset, PositionsTableParts } from "@/components/shared/positions-table";
import { heldText } from "@/lib/shared/positions-table-side";
import { NO_LATER_EVENT, NO_REDEMPTIONS, POSITION_STATUS, transactionCount } from "@/lib/shared/positions-table-words";
import { scaled } from "@/lib/wallet/summary-row";
import type { WalletPosition } from "@/lib/wallet/types";
import { walletStatus } from "./parts";

type Parts = PositionsTableParts<WalletPosition>;
type Side = Parts["sides"][number];
type Raw = string | bigint;

/** The row fields every deposit and stake list sends. */
interface TouchedRow {
  status: "open" | "closed";
  tx_count: number | string;
  last_timestamp: string | number;
}

export const heldOf = (symbol: string, raw: Raw, note?: string, address: string | null = null): HeldAsset[] => {
  const amount = scaled(String(raw), 18);
  return amount > 0 ? [{ symbol, address, amount, note }] : [];
};
export const atBlock = (block: number) => `At block ${block.toLocaleString("en-US")}.`;
export const READ_FAILED = "The chain read behind this figure failed. Reload the page to try again.";

/** The dollars of the claim's own part, or of what is pending on it. */
export const partUsd = (p: WalletPosition, own: boolean) =>
  p.usdParts?.find((x) => (x.label === "deposit") === own)?.usd;

/** The amount in it: the page's read, else its last touch's. */
export const inside = (o: {
  label: string;
  word: string;
  symbol: string;
  now: (p: WalletPosition) => { raw: bigint; block: number } | null;
  last: (p: WalletPosition) => Raw;
  total: (p: WalletPosition) => Raw;
  peak: { label: string; title: string };
  value: Side["value"];
  note?: Side["note"];
}): Side => ({
  label: o.label,
  note: o.note,
  word: o.word,
  empty: `No ${o.label.toLowerCase()}`,
  held: (p) => {
    const now = o.now(p);
    return now
      ? heldOf(o.symbol, now.raw, atBlock(now.block))
      : heldOf(o.symbol, o.last(p), "As of its last deposit, withdrawal or claim.");
  },
  value: o.value,
  peak: { ...o.peak, held: (p) => heldOf(o.symbol, o.total(p)) },
});

/** What the page's read says it is owed, and what it was paid once it closed. */
export const pending = (o: {
  label: string;
  symbol: (p: WalletPosition) => string;
  /** The token's address, for its icon: native ETH's, on Liquity V1. */
  address?: string;
  now: (p: WalletPosition) => { raw: bigint; block: number } | null;
  paid: (p: WalletPosition) => Raw;
  peak: { label: string; title: string };
  value: Side["value"];
  note?: Side["note"];
}): Side => ({
  label: o.label,
  note: o.note,
  word: "pending",
  empty: "None pending",
  held: (p) => {
    const now = o.now(p);
    return now
      ? heldOf(o.symbol(p), now.raw, atBlock(now.block), o.address)
      : [{ symbol: o.symbol(p), address: o.address ?? null, amount: null, note: READ_FAILED }];
  },
  value: o.value,
  peak: { ...o.peak, held: (p) => heldOf(o.symbol(p), o.paid(p), undefined, o.address) },
});

/** An amount in a column of its own; none of it draws "—". */
export const amountOf = (symbol: string, raw: Raw, title: string) => {
  const [a] = heldOf(symbol, raw);
  return a ? { text: heldText(a), title } : null;
};

export const depositParts = (
  row: (p: WalletPosition) => TouchedRow,
  parts: Pick<Parts, "caption" | "owner" | "tags" | "noun" | "sides" | "measure">,
): Parts => ({
  ...parts,
  transactions: transactionCount((p) => Number(row(p).tx_count)),
  redemptions: NO_REDEMPTIONS,
  status: (p) => walletStatus(p, POSITION_STATUS[row(p).status]),
  pastLiquidations: { none: "A deposit or a stake is never liquidated.", standard: "S23" },
  lastActivity: (p) => Number(row(p).last_timestamp),
  changedSince: NO_LATER_EVENT,
});
