// One asset's balance over the markets that hold it. Compound V2 has two WBTC
// markets (cWBTC and cWBTC2): their balances add, and each is valued at its own
// market's price. The asset has no price while a market it is in has none.

import type { AssetBalance, MarketAmount, MarketBalance } from "@/lib/shared/flow-focus";
import type { FlowLeg } from "@/lib/shared/flows-timeline";
import type { PricedAmount } from "@/lib/shared/sheet-usd-rows";
import type { TxLine } from "@/lib/shared/tx-lines";
import { priceText, shownUsd } from "@/lib/shared/shown-usd";

/** The amount asked of a balance: after the event, before it, what it moved. */
export type BalancePick = (b: Pick<AssetBalance, "amount" | "before">) => number;

const DUST = 1e-12;

/** The markets to value one by one: those of an asset at two prices, or the one
 *  picked out of them. Null where a line at the asset's price says it all. */
export const pricedApart = <T extends { price: number | null }>(b: {
  price: number | null;
  markets?: readonly T[];
}): readonly T[] | null => {
  const { price, markets } = b;
  if (price == null || !markets) return null;
  const apart = markets.length === 1 || markets.some((m) => m.price != null && priceText(m.price) !== priceText(price));
  return apart ? markets : null;
};

/** The asset's one price; null where its markets have two. */
export const onePrice = (b: AssetBalance | undefined): number | null => (b && !pricedApart(b) ? b.price : null);

/** The prices beside an asset's row: each market's where they differ. */
export const pricesText = (b: AssetBalance): string | undefined =>
  b.price == null
    ? undefined
    : [...new Set((pricedApart(b) ?? [b]).map((m) => priceText(m.price as number)))].join(" and ");

export function assetBalance(symbol: string, markets: MarketBalance[]): AssetBalance {
  const { market: _, ...first } = markets[0];
  if (markets.length === 1) return { symbol, ...first };
  const sum = (pick: BalancePick) => markets.reduce((a, m) => a + pick(m), 0);
  const all = {
    symbol,
    amount: sum((m) => m.amount),
    before: sum((m) => m.before),
    ...(markets.some((m) => m.grown) ? { grown: true as const } : {}),
    markets,
  };
  const none = markets.find((m) => m.price == null);
  if (none) return { ...all, price: null, noPrice: none.noPrice };
  if (!pricedApart({ price: first.price, markets }))
    return { ...all, price: first.price, block: first.block, priceNote: first.priceNote };
  // Two prices: what they come to a token, for the figures' thresholds. No
  // receipt states it; each lists the markets.
  const by = (m: MarketBalance) => Math.abs(markets.some((x) => Math.abs(x.amount) > DUST) ? m.amount : m.before);
  const weight = markets.reduce((a, m) => a + by(m), 0);
  return { ...all, price: markets.reduce((a, m) => a + by(m) * (m.price as number), 0) / weight, block: null };
}

/** A balance in dollars, each amount × price as shown; null with no price. */
export function balanceUsd(b: AssetBalance, pick: BalancePick = (x) => x.amount): number | null {
  if (!(pick(b) > DUST)) return 0;
  if (b.price == null) return null;
  return (pricedApart(b) ?? [b]).reduce((a, m) => a + (pick(m) > DUST ? shownUsd(pick(m), m.price as number) : 0), 0);
}

/** The balance with the amount asked, in each market too. */
export const balanceAt = (b: AssetBalance, pick: BalancePick): AssetBalance => ({
  ...b,
  amount: pick(b),
  ...(b.markets ? { markets: b.markets.map((m) => ({ ...m, amount: pick(m) })) } : {}),
});

/** What a line of the transaction moved: at the asset's price, or where the
 *  position has held it in several markets, each market's part at its events'
 *  price. */
export function movedAt(b: AssetBalance, line: Pick<TxLine, "amount" | "legs">): PricedAmount {
  const { markets: held, ...one } = b;
  if (line.legs.some((l) => l.market == null)) return { ...one, amount: line.amount };
  const by = new Map<string, MarketBalance>();
  for (const l of line.legs) {
    const market = l.market as string;
    const noPrice = (held?.find((m) => m.market === market) ?? b).noPrice;
    const at = by.get(market) ?? {
      market,
      before: 0,
      amount: 0,
      price: l.price ?? null,
      ...(l.price != null ? { block: l.block, priceNote: l.priceNote } : { noPrice }),
    };
    by.set(market, { ...at, amount: at.amount + (l.amount ?? 0) });
  }
  const markets = [...by.values()];
  return { ...assetBalance(b.symbol, markets), markets };
}

/** An asset's interest by market: what each holds less its net flows (a cToken's
 *  carry the interest up to its last event), at its price, or at its latest
 *  flow's where it holds none. Null where `price` values it whole; undefined
 *  where a part has no price. */
export function interestApart(
  b: AssetBalance | undefined,
  price: number | null,
  flows: readonly { sign: 1 | -1; leg: FlowLeg }[],
): MarketAmount[] | null | undefined {
  if (!flows.some(({ leg }) => leg.market != null)) return null;
  const by = new Map<string, { net: number; gross: number; last?: FlowLeg }>();
  for (const { sign, leg } of flows) {
    if (leg.market == null) return undefined;
    const at = by.get(leg.market) ?? { net: 0, gross: 0 };
    by.set(leg.market, at);
    at.net += sign * (leg.amount ?? 0);
    at.gross += Math.abs(leg.amount ?? 0);
    if (leg.price != null && !((at.last?.ts ?? -Infinity) > (leg.ts ?? 0))) at.last = leg;
  }
  const held = b?.markets ?? (b?.market != null ? [{ ...b, market: b.market }] : []);
  for (const m of held) if (!by.has(m.market)) by.set(m.market, { net: 0, gross: 0 });
  const parts: MarketAmount[] = [];
  for (const [market, { net, gross, last }] of by) {
    const now = held.find((m) => m.market === market);
    const amount = (now?.amount ?? 0) - net;
    if (!(Math.abs(amount) > Math.max(DUST, gross * 1e-12))) continue;
    const at = now ?? last;
    parts.push({ market, amount, price: at?.price ?? null, block: at?.block, priceNote: at?.priceNote });
  }
  if (parts.some((m) => m.price == null)) return undefined;
  return parts.every((m) => price != null && priceText(m.price as number) === priceText(price)) ? null : parts;
}

/** What the balance grew by between the last event and this one. */
export function grownSince(b: AssetBalance, last: AssetBalance): AssetBalance {
  const was = (m: MarketBalance): number =>
    last.markets ? (last.markets.find((x) => x.market === m.market)?.amount ?? 0) : m.before > DUST ? last.amount : 0;
  return {
    ...b,
    amount: b.before - last.amount,
    ...(b.markets ? { markets: b.markets.map((m) => ({ ...m, amount: m.before - was(m) })) } : {}),
  };
}
