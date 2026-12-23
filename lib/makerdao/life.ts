// A Maker vault's last life as its overview tells it, read from the
// Lifetime flows replay (`replayMaker`): when it filled and emptied, the
// stability fee its debt built, and what liquidations seized and cleared.
// A vault that emptied can take a new deposit; the life is the last. Collateral
// an auction handed back, put into the emptied vault and taken out again, is
// the end of the life the liquidation closed.

import { MAKER_STATUS_DUST } from "@/lib/makerdao/asset-catalog";
import type { MakerAuctionOutcome, MakerAuctionRead } from "@/lib/makerdao/chain-history-types";
import { MK, type MakerReplayed } from "@/lib/makerdao/flows";
import type { Provenance } from "@/components/shared/provenance";
import { lastLife } from "@/lib/shared/last-life";

export interface MakerLife {
  /** Unix seconds of the row that filled the vault. */
  from: number;
  /** Unix seconds of the row that emptied it; null while open. */
  to: number | null;
  /** The stability fee the debt built between the life's rows. */
  fee: number;
  /** What the life's liquidations (grabs) seized and cleared. */
  seized: number;
  cleared: number;
  grabs: number;
  /** Their transactions, lowercased; null for a row that names none. */
  grabTxs: (string | null)[];
  rows: number;
}

const sum = (rows: readonly MakerReplayed[], bucket: string) =>
  rows.reduce((t, r) => t + r.legs.filter((l) => l.bucket === bucket).reduce((a, l) => a + l.amount, 0), 0);

/** The rows put in what an auction returned and took it out, a trace aside,
 *  and nothing else. */
const onlyReturned = (life: readonly MakerReplayed[]) =>
  life[0].ev.returned &&
  life[life.length - 1].ev.inkAfter <= MAKER_STATUS_DUST &&
  life.every((r) => r.ev.debtAfter <= MAKER_STATUS_DUST && (r.ev.returned || r.ev.dink <= 0));

/** The vault holds something by the lifecycle status's dust line. */
const holds = (r: MakerReplayed) => r.ev.inkAfter > MAKER_STATUS_DUST || r.ev.debtAfter > MAKER_STATUS_DUST;

export function makerLife(replayed: readonly MakerReplayed[]): MakerLife | null {
  const span = lastLife(replayed, holds);
  if (!span) return null;
  const life = replayed.slice(span.start, span.end + 1);
  if (span.start > 0 && onlyReturned(life)) return makerLife(replayed.slice(0, span.start));
  const grabs = life.filter((r) => r.ev.kind === "grab");
  return {
    from: life[0].ev.ts,
    to: span.emptied ? life[life.length - 1].ev.ts : null,
    fee: sum(life, MK.fee),
    seized: sum(life, MK.seized),
    cleared: sum(life, MK.cleared),
    grabs: grabs.length,
    grabTxs: grabs.map((r) => r.ev.tx?.toLowerCase() ?? null),
    rows: life.length,
  };
}

/** How an emptied vault ended. */
export interface MakerEnding {
  /** What emptied it: a liquidation, its owner, or a move of its collateral
   *  and debt to another vault (Vat fork). Collateral an auction returned and
   *  the owner took out leaves the ending the liquidation's. */
  by: "liquidation" | "owner" | "move";
  /** Unix seconds of the row that emptied it. */
  at: number;
  /** Unix seconds of its last liquidation, in any of its lives; null where it
   *  had none. */
  liquidatedAt: number | null;
}

/** The ending the vault's whole history gives; null while it holds something. */
export function makerEnding(replayed: readonly MakerReplayed[]): MakerEnding | null {
  const span = lastLife(replayed, holds);
  if (!span?.emptied) return null;
  const last = replayed[span.end].ev;
  const grabs = replayed.slice(0, span.end + 1).filter((r) => r.ev.kind === "grab");
  const liquidatedAt = grabs.length > 0 ? grabs[grabs.length - 1].ev.ts : null;
  if (last.kind === "fork") return { by: "move", at: last.ts, liquidatedAt };
  const returned = span.start > 0 && onlyReturned(replayed.slice(span.start, span.end + 1));
  return { by: last.kind === "grab" || returned ? "liquidation" : "owner", at: last.ts, liquidatedAt };
}

/** What the life's auctions came to. `shortfall` and `returned` are null until
 *  every one has settled. */
export interface MakerLifeAuctions {
  auctions: MakerAuctionOutcome[];
  penalty: number;
  shortfall: number | null;
  returned: number | null;
}

/** The life's auctions from the page's reads (by transaction). "unread" where
 *  one has not been read; null where there was none, or one is an older Cat
 *  auction, whose terms the read does not hold. */
export function makerLifeAuctions(
  life: MakerLife,
  reads: ReadonlyMap<string, MakerAuctionRead>,
): MakerLifeAuctions | "unread" | null {
  if (life.grabs === 0) return null;
  const txs = new Set(life.grabTxs);
  // Two seizures in one transaction share a read, which holds one of them.
  if (txs.has(null) || txs.size !== life.grabs) return null;
  const got = life.grabTxs.map((tx) => reads.get(tx as string));
  if (got.some((a) => a?.kind === "not-read")) return null;
  if (got.some((a) => a == null)) return "unread";
  const auctions = got as MakerAuctionOutcome[];
  const total = (f: (a: MakerAuctionOutcome) => string) => auctions.reduce((t, a) => t + Number(f(a)), 0);
  const settled = auctions.every((a) => a.settled);
  return {
    auctions,
    penalty: total((a) => a.penaltyDai),
    shortfall: settled ? total((a) => a.shortfallDai) : null,
    returned: settled ? total((a) => a.leftoverInk) : null,
  };
}

// The overview's lifetime figures' receipts.
const replayProv = (summary: string, formula: string): Provenance => ({
  kind: "derived",
  via: "added up across the vault's Lifetime flows replay",
  summary,
  formula,
});
export const FEE_PROV = replayProv(
  "Stability fee paid. What the debt grew by between the vault's rows beyond what it drew or repaid: the art at each row times the growth of the Vat's rate since the row before.",
  "Σ (art × rate at the row − debt after the row before)",
);
export const SEIZED_PROV = replayProv(
  "Collateral seized. The collateral the vault's liquidations (Vat grabs) took, added up.",
  "Σ grab collateral moves",
);
export const CLEARED_PROV = replayProv(
  "Debt cleared. The debt the vault's liquidations (Vat grabs) took off it, added up.",
  "Σ grab debt moves",
);

/** An auction figure's receipt, each auction's part a row. */
const auctionsProv = (
  auctions: readonly MakerAuctionOutcome[],
  symbol: string,
  part: (a: MakerAuctionOutcome) => string,
  t: { summary: string; via: string; formula: string },
): Provenance => ({
  kind: "chain",
  pclass: "emitted",
  ...t,
  inputs: auctions.map((a) => ({
    label: `auction ${a.auctionId}`,
    value: `${part(a)} ${symbol}`,
    kind: "chain" as const,
    note: `liquidated at block ${a.block.toLocaleString("en-US")}`,
  })),
});
export const penaltyProv = (auctions: readonly MakerAuctionOutcome[], symbol: string): Provenance =>
  auctionsProv(auctions, symbol, (a) => a.penaltyDai, {
    summary: "Liquidation penalty. What each auction had to raise less the debt its liquidation cleared, added up.",
    via: "Clipper Kick.tab − Dog Bark.due",
    formula: "Σ (tab − due)",
  });
export const shortfallProv = (auctions: readonly MakerAuctionOutcome[], symbol: string): Provenance =>
  auctionsProv(auctions, symbol, (a) => a.shortfallDai, {
    summary: "Auction shortfall. What was still to raise when each auction's collateral ran out, added up.",
    via: "Clipper last Take.tab where Take.lot = 0",
    formula: "Σ tab left",
  });
export const returnedProv = (auctions: readonly MakerAuctionOutcome[], symbol: string): Provenance =>
  auctionsProv(auctions, symbol, (a) => a.leftoverInk, {
    summary:
      "Collateral returned. The collateral left when each auction had raised the debt and the penalty, added up; the Clipper sends it to the vault's address.",
    via: "Clipper last Take.lot where Take.tab = 0",
    formula: "Σ lot left",
  });
