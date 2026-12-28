// What /start's coin list and asset step, /vaults and /vaults/products say when
// a roster of the vault index did not answer, or has not yet (lib/vaults/index-held.ts, `gaps`). Client-safe.

import type { VaultIndexGaps } from "@/lib/vaults/index-held";
import { VAULT_INDEX_LISTED, VAULT_INDEX_PROTOCOL_LABEL, chainName } from "@/lib/vaults/index-rosters";
import { fmtUtc } from "@/lib/shared/position-markdown";

const and = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

const rosterName = (r: VaultIndexGaps["rosters"][number]) =>
  r.protocol === "sbold" ? "sBOLD" : `${VAULT_INDEX_PROTOCOL_LABEL[r.protocol]} on ${chainName(r.chainId)}`;

const WITHOUT = {
  counts: "the counts are left out",
  vaults: "vaults are missing here",
  rosters: "their counts are left out",
};

/** The lines above the coin list (`counts`: vault counts, which also need the
 *  holders census), the asset step (`vaults`: the cards), or /vaults and its
 *  products (`rosters`: a count per roster). None when nothing the page draws
 *  is missing. */
export function indexGapLines(
  gaps: VaultIndexGaps,
  page: keyof typeof WITHOUT,
  listed: number = VAULT_INDEX_LISTED().length,
): string[] {
  const out: string[] = [];
  if (gaps.rosters.length > 0) {
    const all = gaps.rosters.length >= listed;
    const vaults = `The vaults of ${and(gaps.rosters.map(rosterName))}`;
    const what = gaps.late
      ? `${all ? "The vault lists" : vaults} are still being read`
      : `${all ? "The vault index" : vaults} could not be read just now`;
    out.push(`${what}, so ${WITHOUT[all && page === "rosters" ? "counts" : page]}.`);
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
    out.push(
      `The vaults of ${and(names)} are as read at ${at}; ${gaps.late ? "the next read has not finished" : "the latest read failed"}.`,
    );
  return out;
}
