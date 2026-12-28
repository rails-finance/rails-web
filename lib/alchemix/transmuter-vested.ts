// How much of an unclaimed Transmuter deposit has vested, at the block the
// market is indexed to: the rule an early claim is paid by
// (lib/alchemix/transmuter-early-claim.ts), before one is made.
//
//   unvested = deposited × (maturity − block) ÷ (maturity − start block)
//   vested   = deposited − unvested

import type { AlchemixTransmuterPositionSummary } from "@/types/api/alchemix";

export interface TransmuterVested {
  block: number;
  vestedRaw: string;
  unvestedRaw: string;
}

/** Null once claimed, or where the market's indexed block is not known. */
export function transmuterVested(p: AlchemixTransmuterPositionSummary): TransmuterVested | null {
  const { startBlock, maturationBlock, referenceBlock } = p.maturity;
  const term = maturationBlock - startBlock;
  if (p.status === "claimed" || referenceBlock == null || term <= 0) return null;
  const staked = BigInt(p.staked.raw.split(".")[0]);
  const left = Math.min(term, Math.max(0, maturationBlock - referenceBlock));
  const unvested = (staked * BigInt(left)) / BigInt(term);
  return { block: referenceBlock, vestedRaw: (staked - unvested).toString(), unvestedRaw: unvested.toString() };
}
