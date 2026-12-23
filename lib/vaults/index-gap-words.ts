// What /start's coin list and asset step say when part of the vault index did
// not answer (lib/vaults/index-held.ts, `gaps`). Client-safe.

import type { VaultIndexGaps } from "@/lib/vaults/index-held";
import { VAULT_INDEX_LISTED, VAULT_INDEX_PROTOCOL_LABEL, chainName } from "@/lib/vaults/index-rosters";
import { fmtUtc } from "@/lib/shared/position-markdown";

const and = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

const rosterName = (r: VaultIndexGaps["rosters"][number]) =>
  r.protocol === "sbold" ? "sBOLD" : `${VAULT_INDEX_PROTOCOL_LABEL[r.protocol]} on ${chainName(r.chainId)}`;

/** The lines above the coin list (`counts`: vault counts, which also need the
 *  holders census) or the asset step (`vaults`: the cards). None when nothing
 *  the page draws is missing. */
export function indexGapLines(
  gaps: VaultIndexGaps,
  page: "counts" | "vaults",
  listed: number = VAULT_INDEX_LISTED().length,
): string[] {
  const out: string[] = [];
  if (gaps.rosters.length > 0) {
    const what =
      gaps.rosters.length >= listed ? "The vault index" : `The vaults of ${and(gaps.rosters.map(rosterName))}`;
    out.push(
      `${what} could not be read just now, so ${page === "counts" ? "the counts are left out" : "vaults are missing here"}.`,
    );
  } else if (page === "counts" && gaps.holders) {
    out.push("The holder counts could not be read just now, so the vault counts are left out.");
  }
  // One line per time, each naming its rosters.
  const byTime = new Map<string, string[]>();
  for (const h of gaps.held) {
    const at = fmtUtc(Date.parse(h.readAt) / 1000);
    byTime.set(at, [...(byTime.get(at) ?? []), rosterName(h)]);
  }
  for (const [at, names] of byTime)
    out.push(`The vaults of ${and(names)} are as read at ${at}; the latest read failed.`);
  return out;
}
