// A served group's balances at its two ends, from the state stored with its
// first and last event (`ServedFolder.stateBefore`, `stateAfter`).

import type { ServedFolder } from "@/lib/shared/timeline-folder";

/** The most events a group's sheet is read from their cards for. A larger
 *  group, or one held in part, states the index's sums between its ends. */
export const GROUP_SHEET_MOST = 500;

export interface GroupEnd {
  side: "collateral" | "debt";
  symbol: string;
  address: string | null;
  decimals: number;
  /** What the state's key names after its colon: a token, or a market. */
  asset: string | null;
  /** The end's event states the balance (`balanceUnseen`): Compound V3's base,
   *  and Compound V2's debt, which only a row whose log has it stores. */
  stated: boolean;
  /** Base units; null where the end's event states no such balance. */
  before: string | null;
  after: string | null;
  /** Aave's markets store the token's balance at the block, or where that was
   *  not read the principal, and do not say which. */
  orPrincipal: boolean;
}

/** The state's keys that name a side: with an asset after a colon
 *  ("debt:0xa0b8…"), or alone where a position holds one of each. */
const SIDE: Record<string, { side: GroupEnd["side"]; legs: string[] }> = {
  supply: { side: "collateral", legs: [] },
  collateral: { side: "collateral", legs: ["collateral"] },
  ink: { side: "collateral", legs: ["collateral"] },
  debt: { side: "debt", legs: ["debt", "loan"] },
};
/** A market's sums in its underlying token; its others are in cTokens. */
const UNDERLYING = new Set(["Supplied", "Withdrawn", "Borrowed", "Repaid"]);

/** A Compound V3 base balance, below zero where the account owes it: its side,
 *  or null for a group that crosses from one to the other. */
function baseSide(values: (string | undefined)[]): GroupEnd["side"] | null {
  const signs = values.flatMap((v) => (v == null || /^-?0*$/.test(v) ? [] : [v.startsWith("-")]));
  return signs.some((s) => s !== signs[0]) ? null : signs[0] ? "debt" : "collateral";
}

/** The balances the ends state, of the assets the group's sums name: only
 *  those have a name and decimals here. `aave`: a page of the Aave family. */
export function folderEnds(folder: ServedFolder, aave: boolean): GroupEnd[] {
  const { stateBefore: before, stateAfter: after } = folder;
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const out: GroupEnd[] = [];
  for (const key of keys) {
    const [name, asset] = key.split(":");
    const known = SIDE[name];
    const side = name === "base" ? baseSide([before?.[key], after?.[key]]) : known?.side;
    if (!side) continue;
    const names = asset ? [asset.toLowerCase()] : (known?.legs ?? []);
    const leg = folder.legs.find(
      (l) =>
        names.includes(l.asset.toLowerCase()) &&
        (l.assetKeyKind !== "marketKey" || name === "base" || UNDERLYING.has(l.verb)) &&
        (l.symbol ?? l.displaySymbol) != null &&
        l.decimals != null,
    );
    if (!leg) continue;
    const raw = (v: string | undefined) => v?.replace(/^-/, "") ?? null;
    out.push({
      side,
      symbol: (leg.symbol ?? leg.displaySymbol) as string,
      address: leg.assetKeyKind === "tokenAddress" ? leg.asset : (leg.address ?? null),
      decimals: leg.decimals as number,
      before: raw(before?.[key]),
      after: raw(after?.[key]),
      asset: asset ?? null,
      stated: name === "base" || (name === "debt" && leg.assetKeyKind === "marketKey"),
      orPrincipal: aave,
    });
  }
  return out;
}
