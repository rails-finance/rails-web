// The Trove page's map panel (ui-jobs 1028): what else the Trove's owner holds
// in the explorers Rails tracks, by protocol, for the wallet bar's sheet. From
// the wallet's counts (`readWalletCounts`, the positions menu's read), or on a
// preview or in local dev with a fixture named, from
// scripts/fixtures/wallet-positions/<address>.json, the summary route's answer.
// Never rejects: a failed read is null, and the sheet says nothing.

import { readFile } from "node:fs/promises";
import path from "node:path";
import { railFixturesAllowed } from "@/lib/shared/rail-map/fixture";
import { readWalletCounts } from "@/lib/wallet/read-wallet";
import { menuProtocolOf } from "@/lib/wallet/position-protocol";
import type { WalletCountsPosition } from "@/lib/wallet/summary-counts";

/** One protocol the owner holds positions in: its name, the page of the
 *  wallet's positions there (null where it has none), and how many are
 *  open. */
export interface TroveWalletOther {
  name: string;
  href: string | null;
  open: number;
  total: number;
}

/** The owner's positions in other protocols than Liquity V2, by protocol in
 *  the roster's order. */
export function troveWalletOthers(positions: readonly WalletCountsPosition[], owner: string): TroveWalletOther[] {
  const by = new Map<string, TroveWalletOther & { order: number }>();
  for (const p of positions) {
    if (p.family === "liquity-v2" && p.chain === "ethereum") continue;
    const m = menuProtocolOf(p, owner);
    if (!m) continue;
    const o = by.get(m.name) ?? { name: m.name, href: m.listing, open: 0, total: 0, order: m.order };
    o.total += 1;
    if (p.status === "open") o.open += 1;
    by.set(m.name, o);
  }
  return [...by.values()].sort((a, b) => a.order - b.order).map(({ order: _order, ...o }) => o);
}

export async function loadTroveWalletOthers(owner: string, fixture: boolean): Promise<TroveWalletOther[] | null> {
  try {
    const address = owner.toLowerCase();
    if (fixture && railFixturesAllowed(process.env)) {
      if (!/^0x[0-9a-f]{40}$/.test(address)) return null;
      const file = path.join(process.cwd(), "scripts/fixtures/wallet-positions", `${address}.json`);
      const json = JSON.parse(await readFile(file, "utf8")) as { rows?: WalletCountsPosition[] };
      return troveWalletOthers(json.rows ?? [], address);
    }
    const counts = await readWalletCounts(address);
    return counts.error ? null : troveWalletOthers(counts.positions, address);
  } catch (err) {
    console.error("trove wallet others read failed:", err);
    return null;
  }
}
