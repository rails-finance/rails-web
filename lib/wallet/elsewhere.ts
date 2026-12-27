// What a wallet holds outside the protocols the wallet page draws, for the
// heading's panel (H13.7): liquidity positions and CoW trades, a row each that
// opens that explorer's page for the wallet; what of them could not be read; and
// the explorers no wallet read covers, by name. Client-safe: types and one pure
// function (scripts/test/wallet-elsewhere.test.mjs).

import type { CowWalletEntry } from "@/lib/cow/types";
import type { WalletLiquidity } from "@/lib/wallet/types";

export interface ElsewhereRow {
  /** Its explorer's icon (ProtocolIcon) and its row's key. */
  id: string;
  name: string;
  href: string;
  /** Read out after the name ("2 open positions"). */
  words: string;
  /** Its positions are open: the row's dot. A trade has none. */
  open: boolean;
}

export interface WalletElsewhere {
  rows: ElsewhereRow[];
  /** What did not answer ("Balancer V3 on Ethereum", "CoW trades"). */
  unread: string[];
  /** The explorers no read covers, each linked at the wallet. */
  notRead: { id: string; name: string; href: string }[];
}

const count = (n: number, one: string) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

export function walletElsewhere(
  address: string,
  liquidity: WalletLiquidity | null,
  cow: { entry: CowWalletEntry | null; failed: boolean },
  notRead: WalletElsewhere["notRead"],
): WalletElsewhere {
  const rows: ElsewhereRow[] = [];
  const unread: string[] = [];
  for (const s of liquidity?.sources ?? []) {
    if (s.state !== "ok") {
      unread.push(s.what);
      continue;
    }
    // Uniswap's one read holds V3 and V4: a row for each, at its own page.
    const route = s.href.split("/").slice(0, 2).join("/");
    const mine = new Map<string, { name: string; n: number }>();
    for (const p of liquidity!.positions) {
      if (p.chain !== s.chainId || !p.href?.startsWith(`${route}/${p.family}/`)) continue;
      if (!s.name.startsWith(p.familyName.replace(/ V\d$/, ""))) continue;
      const g = mine.get(p.family) ?? { name: p.familyName, n: 0 };
      g.n += 1;
      mine.set(p.family, g);
    }
    for (const [family, g] of mine)
      rows.push({
        id: family,
        name: g.name,
        href: `${route}/${family}/${address}`,
        words: count(g.n, "open position"),
        open: true,
      });
    // Positions the read names and does not draw, with none drawn beside them.
    if (mine.size === 0 && s.held > 0)
      rows.push({
        id: s.href.split("/")[2],
        name: s.name,
        href: s.href,
        words: count(s.held, "open position"),
        open: true,
      });
    if (s.v4Unread) unread.push(`Uniswap V4 on ${s.chainName}`);
  }
  if (cow.entry)
    rows.push({
      id: "cow",
      name: "CoW",
      href: `/ethereum/cow/${address}`,
      words: count(cow.entry.summary.trades, "trade"),
      open: false,
    });
  if (cow.failed) unread.push("CoW trades");
  return { rows, unread, notRead };
}

/** A `?protocol=` naming an explorer whose positions or trades this read holds
 *  and no wallet table does. */
export const namesElsewhere = (slug: string | null | undefined): boolean =>
  slug != null && /^(uniswap|balancer|cow)(-|$)/.test(slug);
