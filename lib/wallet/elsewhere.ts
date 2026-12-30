// What a wallet holds outside the protocols the wallet page draws, for the
// heading's panel (H13.7): liquidity positions, CoW trades and Pendle positions, a
// row each that opens that explorer's page for the wallet; what of them could not be read; and
// the explorers no wallet read covers, by name. And, for a wallet with no protocol
// to draw, what the page says the reads found. Client-safe: types and pure
// functions (scripts/test/wallet-elsewhere.test.mjs).

import type { CowWalletEntry } from "@/lib/cow/types";
import type { LiquiditySourceRead, WalletLiquidity } from "@/lib/wallet/types";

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
  /** What did not answer ("Balancer V3 on Ethereum", "CoW Protocol trades on Ethereum"). */
  unread: string[];
  /** What answered in part and held nothing in that part ("Balancer V3 on Ethereum"). */
  cut?: string[];
  /** The explorers no read covers, each linked at the wallet. */
  notRead: { id: string; name: string; href: string }[];
}

/** The trades read by name, where it failed. */
export const COW_TRADES_READ = "CoW Protocol trades on Ethereum";

/** What a wallet's Pendle read says here (lib/sources/api/pendle.ts, `readPendleHeld`). */
export interface PendleHeld {
  /** The markets the wallet's Pendle page draws as open. */
  open: number;
  /** The answer was cut short, so there may be more. */
  more?: true;
  failed: boolean;
}

/** The wallet page reads Pendle where it found no position in the protocols it
 *  lists: its line says what else the wallet holds. For any other wallet the
 *  heading's panel reads it, as it opens. */
export const pageReadsPendle = (read: { protocol?: string; error?: string; positions: unknown[] }): boolean =>
  !read.protocol && !read.error && read.positions.length === 0;

/** The Pendle read by name, where it failed. */
export const PENDLE_READ = "Pendle on Ethereum";

const count = (n: number, one: string) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

/** Pendle's row, where the wallet holds a position; a separate read, so a slow
 *  one holds back no other row. */
export const pendleRow = (address: string, held: PendleHeld): ElsewhereRow | null =>
  held.failed || held.open === 0
    ? null
    : {
        id: "pendle",
        name: "Pendle",
        href: `/ethereum/pendle/${address.toLowerCase()}`,
        words: held.more ? "open positions" : count(held.open, "open position"),
        open: true,
      };

/** An answer that may have missed a position: more than one read takes, or the newest
 *  transfers not read. */
const cutShort = (s: LiquiditySourceRead) => s.truncated || s.foundThrough != null;

export function walletElsewhere(
  address: string,
  liquidity: WalletLiquidity | null,
  cow: { entry: CowWalletEntry | null; failed: boolean },
  notRead: WalletElsewhere["notRead"],
): WalletElsewhere {
  const rows: ElsewhereRow[] = [];
  const unread: string[] = [];
  const cut: string[] = [];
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
    if (s.held === 0 && cutShort(s)) cut.push(s.what);
  }
  if (cow.entry)
    rows.push({
      id: "cow",
      name: "CoW",
      href: `/ethereum/cow/${address}`,
      words: count(cow.entry.summary.trades, "trade"),
      open: false,
    });
  if (cow.failed) unread.push(COW_TRADES_READ);
  return { rows, unread, ...(cut.length > 0 ? { cut } : {}), notRead };
}

/** Trades are all these reads found: every one answered whole, and each row is a trade's. */
export const onlyTrades = (
  others: WalletElsewhere | null | undefined,
  pendle: PendleHeld | null | undefined,
): boolean =>
  others != null &&
  pendle != null &&
  !pendle.failed &&
  pendle.open === 0 &&
  others.unread.length === 0 &&
  !others.cut?.length &&
  others.rows.length > 0 &&
  others.rows.every((r) => r.id === "cow");

/** "Aerodrome on Base", or "2 Uniswap V3 and V4 positions on Ethereum" for rows in an answer. */
const unreadWhat = (s: LiquiditySourceRead) =>
  s.state === "ok" ? `${count(s.failed, `${s.name} position`)} on ${s.chainName}` : s.what;

/** The liquidity reads that failed, by name: a route, or rows of its answer. The
 *  read ceiling is no failure to try again, and has its line. */
export const failedLiquidity = (sources: LiquiditySourceRead[]): string[] =>
  sources
    .filter((s) => s.state === "failed" || s.state === "refused" || (s.state === "ok" && s.failed > 0))
    .map(unreadWhat);

/** What the other reads can find, in the line's order. */
export type Found = "liquidity" | "pendle" | "trades";

/** What a wallet with no protocol to draw holds, from its other reads: what was found
 *  where every read answered, none of it an empty list, else null with the ones that failed. */
export function walletFound(
  liquidity: WalletLiquidity,
  cow: { entry: CowWalletEntry | null; failed: boolean },
  pendle: PendleHeld,
  /** The protocol reads that did not answer. */
  partial: string[],
): { found: Found[] | null; unread: string[] } {
  const { sources } = liquidity;
  const unread = [
    ...new Set([
      ...partial,
      ...failedLiquidity(sources),
      ...sources.filter((s) => s.state === "ok" && s.v4Unread).map((s) => `Uniswap V4 on ${s.chainName}`),
      ...(cow.failed ? [COW_TRADES_READ] : []),
      ...(pendle.failed ? [PENDLE_READ] : []),
    ]),
  ];
  if (unread.length > 0 || sources.some((s) => s.state === "ceiling")) return { found: null, unread };
  const holds = liquidity.positions.length > 0 || sources.some((s) => s.held > 0);
  // An answer cut short may have missed one: the section says so, and no line
  // says there are none.
  if (!holds && sources.some(cutShort)) return { found: null, unread };
  return {
    found: [
      ...(holds ? (["liquidity"] as const) : []),
      ...(pendle.open > 0 ? (["pendle"] as const) : []),
      ...(cow.entry != null ? (["trades"] as const) : []),
    ],
    unread,
  };
}

/** The line, but for a wallet with nothing, whose sentence links the coverage. */
export function foundLine(found: readonly Found[]): string {
  const names = [
    ...(found.includes("liquidity") ? ["liquidity"] : []),
    ...(found.includes("pendle") ? ["Pendle"] : []),
  ].join(" and ");
  if (!names) return "Rails found CoW Protocol trades for this wallet and no positions.";
  return found.includes("trades")
    ? `Rails found ${names} positions and CoW Protocol trades for this wallet, and no other positions.`
    : `Rails found ${names} positions for this wallet and no others.`;
}

/** Pendle's part alone, where another read failed: no other line of the page names it. */
export const PENDLE_FOUND = "Rails found Pendle positions for this wallet.";

/** A `?protocol=` naming an explorer whose positions or trades this read holds
 *  and no wallet table does. */
export const namesElsewhere = (slug: string | null | undefined): boolean =>
  slug != null && /^(uniswap|balancer|cow|pendle)(-|$)/.test(slug);
