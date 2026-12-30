// "Against holding" (rails-ops TO-DO-ui-jobs 976), the line under Lifetime
// flows (components/shared/against-holding-line.tsx). A family gets it by
// supplying its flows, its holdings now and today's prices.
//
//     result = Σ over tokens of (out + still in − in) × today's price
//
// Everything is counted from the owner's side of the position:
//
// - `in`: a token the owner put in (a supply, a deposit, a repayment).
// - `out`: a token the owner took out (a withdrawal, a borrow, a claimed
//   surplus).
// - still in: a balance the position holds for the owner now counts +, a debt
//   it owes now counts −. Interest builds in these balances, so it is counted
//   here and never as a flow.
//
// Another party's act on the position is not the owner's flow, and is left
// out (`by: "other"`). A liquidator repays the debt and takes collateral: the
// owner neither paid the repayment nor received the collateral. A redeemer
// burns the debt token against the collateral it takes: the same. Both still
// reach the result through the balances: the collateral the owner put in is
// gone from "still in", and the debt it cleared is gone from "owed". So a
// liquidation's cost to the owner (collateral lost less debt cleared, at
// today's prices) is in the result without being a flow.
//
// No result where a counted token has no price today, or where the position
// changed owner (a transferred Trove or NFT): its flows are then two owners'.
//
// Pure: scripts/test/against-holding.test.mjs.

import type { Provenance, ReceiptNote } from "@/components/shared/provenance";
import { holderUsdReceipt, type UsdLeg } from "@/lib/shared/holder-usd-receipt";
import { roundAway } from "@/lib/shared/shown-usd";
import { monthShort } from "@/lib/date";
import { numberText } from "@/lib/utils/format";

/** A token that crossed the position's edge. */
export interface HoldingFlow {
  symbol: string;
  /** Token units, positive. */
  amount: number;
  /** Into the position, or out of it. */
  dir: "in" | "out";
  /** The owner's act, or another party's (a liquidation, a redemption). */
  by: "owner" | "other";
}

/** A balance the position stands at now. */
export interface HoldingNow {
  symbol: string;
  /** Token units, positive. */
  amount: number;
  /** Held for the owner, or owed by the owner. */
  side: "held" | "owed";
}

/** A token's price today. */
export interface HoldingPrice {
  /** In the result's unit: dollars, or the family's `unit` token. */
  usd: number;
  /** Whose price and at which read, in a phrase. */
  note: string;
  /** A $1 face the protocol defines (a Liquity debt token), not a read. */
  face?: boolean;
}

export interface AgainstHoldingInput {
  flows: readonly HoldingFlow[];
  now: readonly HoldingNow[];
  /** Today's price per symbol; null or absent: none. */
  prices: Readonly<Record<string, HoldingPrice | null | undefined>>;
  /** Unix seconds the prices were read, where the read states it; "page"
   *  where the read states no time (read with the page); null unknown. */
  pricedAt: PricedAt;
  /** The block the prices stand at, where one read names it for all. */
  block?: number | null;
  /** The prices stand at different reads, each named in its row's note. */
  blocksPerRow?: boolean;
  /** The position passed to another owner at some point. */
  ownerChanged: boolean;
  /** The unit the prices and the result are in, where not dollars: a
   *  family that prices in its loan token (Lido Lend, WETH at its oracle). */
  unit?: HoldingUnit;
}

/** A result's unit other than the dollar: the token, and the words for its
 *  prices ("at today's oracle price"). */
export interface HoldingUnit {
  symbol: "WETH";
  at: string;
}

/** One token's part. */
export interface AgainstHoldingToken {
  symbol: string;
  into: number;
  outOf: number;
  held: number;
  owed: number;
  /** out + held − owed − in, in token units. */
  net: number;
  price: HoldingPrice;
}

export interface AgainstHolding {
  tokens: AgainstHoldingToken[];
  pricedAt: PricedAt;
  block: number | null;
  blocksPerRow: boolean;
  /** Absent: dollars. */
  unit?: HoldingUnit;
}

/** When the prices were read: a time the read states, or "page" for a read
 *  that states none. */
export type PricedAt = number | "page" | null;

/** A net under this many token units is nothing: no row. */
const DUST = 1e-12;

/** Each token's net and price, or null: no owner flow, a counted token with
 *  no price, or a change of owner. */
export function againstHolding(input: AgainstHoldingInput): AgainstHolding | null {
  if (input.ownerChanged) return null;
  const own = input.flows.filter((f) => f.by === "owner" && f.amount > 0);
  if (own.length === 0) return null;
  const by = new Map<string, Omit<AgainstHoldingToken, "net" | "price">>();
  const at = (symbol: string) => {
    let t = by.get(symbol);
    if (!t) {
      t = { symbol, into: 0, outOf: 0, held: 0, owed: 0 };
      by.set(symbol, t);
    }
    return t;
  };
  for (const f of own) {
    const t = at(f.symbol);
    if (f.dir === "in") t.into += f.amount;
    else t.outOf += f.amount;
  }
  for (const n of input.now) {
    if (!(n.amount > 0)) continue;
    const t = at(n.symbol);
    if (n.side === "held") t.held += n.amount;
    else t.owed += n.amount;
  }
  const tokens: AgainstHoldingToken[] = [];
  for (const t of by.values()) {
    const price = input.prices[t.symbol];
    if (!price || !Number.isFinite(price.usd) || !(price.usd > 0)) return null;
    const net = t.outOf + t.held - t.owed - t.into;
    tokens.push({ ...t, net: Math.abs(net) < DUST ? 0 : net, price });
  }
  return {
    tokens,
    pricedAt: input.pricedAt,
    block: input.block ?? null,
    blocksPerRow: input.blocksPerRow ?? false,
    ...(input.unit ? { unit: input.unit } : {}),
  };
}

/** "5 Dec 2026, 14:02 UTC". */
export function pricedAtText(ts: number): string {
  const d = new Date(ts * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `${d.getUTCDate()} ${monthShort(d.getUTCMonth())} ${d.getUTCFullYear()}, ${hh}:${mm} UTC`;
}

const amountWords = (t: AgainstHoldingToken): string => {
  const n = (v: number) => numberText(v, { maximumFractionDigits: 6 });
  const parts = [
    t.outOf > 0 ? `${n(t.outOf)} out to the owner` : "",
    t.held > 0 ? `${n(t.held)} still held` : "",
    t.owed > 0 ? `less ${n(t.owed)} still owed` : "",
    t.into > 0 ? `less ${n(t.into)} put in by the owner` : "",
  ].filter(Boolean);
  return parts.join(", ");
};

/** What the figure is, `at` a unit's prices or today's. */
export const againstHoldingNote = (at = "at today's prices"): ReceiptNote => ({
  says: `What the position made or lost against keeping its tokens in the wallet, with every token ${at}.`,
  working: "each token taken out, held, owed or put in × its price, added up",
});

/** The figure, to the cent, and its receipt: each token's net amount × its
 *  price today, summed. Null where every net is nothing. In a `unit` other
 *  than dollars the figure is to six decimals, shown to four (`text`). */
export function againstHoldingReceipt(
  r: AgainstHolding,
): { usd: number; dollars: number; prov: Provenance; text: string; at: string } | null {
  const rows = r.tokens.filter((t) => t.net !== 0);
  if (rows.length === 0) return null;
  const legs: UsdLeg[] = rows.map((t) => ({
    token: t.symbol,
    amount: t.net,
    amountNote: amountWords(t),
    price: t.price.usd,
    priceNote: t.price.note,
    // Worked out from the flows and the balances, not read.
    amountKind: { kind: "derived" },
    ...(t.price.face ? { face: true } : {}),
  }));
  const when =
    r.pricedAt === "page"
      ? " The prices were read with this page."
      : r.pricedAt != null
        ? ` The prices were read on ${pricedAtText(r.pricedAt)}.`
        : "";
  const { usd, prov } = holderUsdReceipt({
    what: "Against holding",
    legs,
    block: r.blocksPerRow ? null : r.block,
    // Prices from reads that name a block and reads that name none: each row
    // says which.
    ...(r.blocksPerRow ? { priceAt: ", each price as its row states it" } : {}),
    via: "Rails' index · the position's events and balances now · each token's net amount × its price today · summed",
    caveat: `Each token's net amount is what the owner took out and what the position still holds, less what it still owes and what the owner put in. A liquidation or a redemption is another party's act, so its tokens count only through the balances.${when} ${r.unit ? "To six decimals, shown to four." : "To the cent, shown to the dollar."}`,
    ...(r.unit ? { numeraire: r.unit.symbol } : {}),
  });
  return {
    usd,
    dollars: roundAway(usd),
    text: r.unit ? signedUnits(usd, r.unit.symbol) : signedDollars(roundAway(usd)),
    at: r.unit ? r.unit.at : "at today's prices",
    prov: {
      ...prov,
      words: againstHoldingNote(r.unit?.at),
      ...(typeof r.pricedAt === "number"
        ? { source: { ...(prov.source ?? {}), timestamp: pricedAtText(r.pricedAt) } }
        : {}),
    },
  };
}

/** "−0.0312 WETH", "+1.2 WETH", "0 WETH": to four decimals. */
export function signedUnits(v: number, symbol: string): string {
  const r = Math.round(v * 1e4) / 1e4;
  const abs = `${numberText(Math.abs(r), { maximumFractionDigits: 4 })} ${symbol}`;
  return r < 0 ? `−${abs}` : r > 0 ? `+${abs}` : abs;
}

/** "−$312", "+$45", "$0". */
export function signedDollars(dollars: number): string {
  const abs = `$${Math.abs(dollars).toLocaleString("en-US")}`;
  return dollars < 0 ? `−${abs}` : dollars > 0 ? `+${abs}` : abs;
}
