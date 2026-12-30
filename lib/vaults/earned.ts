// Earned (decision 0048, rails-ops ui-jobs 410): the claim now + every asset
// amount that left − every asset amount that came in, in the vault's asset, over
// the rows the Lifetime flows panel draws (lib/vaults/vault-flows.ts). A leg is
// STATED (the `assets` word of the ERC-4626 Deposit or Withdraw) or READ (the
// shares × the share price read at the leg's own block: a transfer, or a mint
// or burn emitted without its event). A figure only where the replay equals
// `balanceOf` to the wei (the caller passes `replayed`, the economics gate).
// A read leg whose block's price was not read leaves no figure, or, where the
// caller passes `near`, takes the nearest price the page read within 7 days;
// with none that near the leg is left out and counted. What went in and out
// does not wait on the claim. Imports nothing at runtime, so scripts/test
// reads it.

import type { VaultHolderEvent } from "@/lib/shared/vault-holder-timeline";

/** The panel's buckets, by row kind: which side a leg is on. */
const DIR: Partial<Record<VaultHolderEvent["kind"], "in" | "out">> = {
  deposit: "in",
  "transfer-in": "in",
  withdrawal: "out",
  "transfer-out": "out",
};

/** One leg of Earned. */
export interface VaultEarnedLeg {
  block: number;
  tx: string;
  kind: VaultHolderEvent["kind"];
  dir: "in" | "out";
  /** Asset units, raw. */
  raw: string;
  /** "near": at a share price read on another day, within 7 days. */
  basis: "stated" | "read" | "near";
  /** The day and block of a "near" price. */
  near?: { day: number; block: number };
}

/** A share price for a leg whose own block's was not read: raw asset units for
 *  one whole share, and where it was read; null where none is within 7 days. */
export type NearRawPrice = (e: VaultHolderEvent) => { raw: bigint; day: number; block: number } | null;

/** What went in and what came out. */
export interface VaultSums {
  inRaw: string;
  outRaw: string;
  /** The legs in block order; `legsOmitted` more where the life is long. */
  legs: VaultEarnedLeg[];
  legsOmitted: number;
  /** The legs left out, in block order: no share price within 7 days. */
  unpriced: Pick<VaultEarnedLeg, "kind" | "dir" | "block">[];
  /** The sides with a leg at a "near" price, the omitted legs counted. */
  nearSides: VaultEarnedLeg["dir"][];
}

/** Earned, or the reason there is no figure and the block that did not answer. */
export type VaultEarned =
  | ({
      status: "ok";
      /** Signed, asset units, raw. */
      earnedRaw: string;
      claimRaw: string;
    } & VaultSums)
  | { status: "carried"; block: number }
  | { status: "unreplayed"; block: number }
  /** The claim did not answer; the sums stand. */
  | ({ status: "unread"; block: number } & VaultSums);

/** What the history adds to the holder card: Earned, and First seen where no
 *  census states it. */
export interface VaultHoldingHistory {
  earned: VaultEarned;
  /** The holder's first row; null with no rows. */
  firstSeen: { block: number; at: number | null } | null;
}

interface EarnedOptions {
  shareDecimals: number;
  claimRaw: string | null;
  blockNumber: number;
  replayed: boolean;
  near?: NearRawPrice;
}

/** The card's history from the page's whole-life rows. */
export function vaultHoldingHistory(events: VaultHolderEvent[], o: EarnedOptions): VaultHoldingHistory {
  let first: VaultHolderEvent | null = null;
  for (const e of events)
    if (
      !first ||
      e.blockNumber < first.blockNumber ||
      (e.blockNumber === first.blockNumber && e.logIndex < first.logIndex)
    )
      first = e;
  return {
    earned: vaultEarned(events, o),
    firstSeen: first ? { block: first.blockNumber, at: first.timestamp > 0 ? first.timestamp : null } : null,
  };
}

/** How many legs a receipt lists; a longer life names the count of the rest. */
export const EARNED_RECEIPT_LEGS = 40;

export function vaultEarned(events: VaultHolderEvent[], o: EarnedOptions): VaultEarned {
  if (!o.replayed || events.length === 0) return { status: "unreplayed", block: o.blockNumber };
  const rows = [...events].sort((a, b) => a.blockNumber - b.blockNumber || a.logIndex - b.logIndex);
  const unit = BigInt(10) ** BigInt(o.shareDecimals);
  const legs: VaultEarnedLeg[] = [];
  let into = BigInt(0);
  let out = BigInt(0);
  const unpriced: VaultSums["unpriced"] = [];
  const nearSides = new Set<VaultEarnedLeg["dir"]>();
  for (const e of rows) {
    const dir = DIR[e.kind];
    if (!dir) continue;
    const stated = e.assets != null && (e.kind === "deposit" || e.kind === "withdrawal");
    let raw: bigint;
    let near: ReturnType<NearRawPrice> = null;
    if (stated) raw = BigInt(e.assets!);
    else {
      const shares = BigInt(e.sharesDelta);
      if (e.sharePriceAtBlock == null) {
        if (!o.near) return { status: "carried", block: e.blockNumber };
        if (shares === BigInt(0)) continue;
        near = o.near(e);
        if (!near) {
          unpriced.push({ kind: e.kind as VaultEarnedLeg["kind"], dir, block: e.blockNumber });
          continue;
        }
      }
      raw = ((shares < BigInt(0) ? -shares : shares) * (near ? near.raw : BigInt(e.sharePriceAtBlock!))) / unit;
    }
    if (near) nearSides.add(dir);
    if (dir === "in") into += raw;
    else out += raw;
    legs.push({
      block: e.blockNumber,
      tx: e.txHash,
      kind: e.kind,
      dir,
      raw: raw.toString(),
      basis: stated ? "stated" : near ? "near" : "read",
      ...(near ? { near: { day: near.day, block: near.block } } : {}),
    });
  }
  const sums: VaultSums = {
    inRaw: into.toString(),
    outRaw: out.toString(),
    legs: legs.slice(0, EARNED_RECEIPT_LEGS),
    legsOmitted: Math.max(0, legs.length - EARNED_RECEIPT_LEGS),
    unpriced,
    nearSides: [...nearSides],
  };
  if (o.claimRaw == null) return { status: "unread", block: o.blockNumber, ...sums };
  return {
    status: "ok",
    earnedRaw: (BigInt(o.claimRaw) + out - into).toString(),
    claimRaw: o.claimRaw,
    ...sums,
  };
}
