// One asset's balance over the markets that hold it. Compound V2 has two WBTC
// markets (cWBTC and cWBTC2): their balances add, and each is valued at its own
// market's price. The asset has no price while a market it is in has none.

import type { AssetBalance, MarketAmount, MarketBalance } from "@/lib/shared/flow-focus";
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
  const { market: _, since: __, ...first } = markets[0];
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
  const by: BalancePick = all.amount > DUST ? (m) => m.amount : (m) => m.before;
  return { ...all, price: markets.reduce((a, m) => a + by(m) * (m.price as number), 0) / sum(by), block: null };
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

/** What a line of the transaction moved: at the asset's price, or each market's
 *  part at its price, as the line's events have it. */
export function movedAt(b: AssetBalance, line: Pick<TxLine, "amount" | "legs">): PricedAmount {
  const apart = pricedApart(b);
  const { markets: _, ...one } = b;
  if (!apart) return { ...one, amount: line.amount };
  return {
    ...one,
    amount: line.amount,
    markets: apart
      .map((m) => ({
        ...m,
        amount: line.legs
          .filter((l) => l.price != null && priceText(l.price) === priceText(m.price as number))
          .reduce((a, l) => a + l.amount, 0),
      }))
      .filter((m) => m.amount !== 0),
  };
}

/** The interest since each market's last event, by market, where two prices
 *  value it; null where one does. Undefined: the parts do not add to it. */
export function interestApart(b: AssetBalance, amount: number): MarketAmount[] | null | undefined {
  const apart = pricedApart(b);
  if (!apart) return null;
  const parts = apart.map((m) => ({ ...m, amount: m.since ?? 0 }));
  const sum = parts.reduce((a, m) => a + m.amount, 0);
  if (Math.abs(sum - amount) > Math.max(DUST, Math.abs(b.amount) * 1e-9)) return undefined;
  return parts.filter((m) => m.amount !== 0);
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
