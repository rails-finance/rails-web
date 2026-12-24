// One asset's balance over the markets that hold it. Compound V2 has two WBTC
// markets (cWBTC and cWBTC2): their balances add, and each is valued at its own
// market's price. The asset has no price while a market it is in has none.

import type { AssetBalance, MarketBalance } from "@/lib/shared/flow-focus";
import { priceText, shownUsd } from "@/lib/shared/shown-usd";

/** The amount asked of a balance: after the event, before it, what it moved. */
export type BalancePick = (b: Pick<AssetBalance, "amount" | "before">) => number;

const DUST = 1e-12;

/** The markets to value one by one: none where one line at `price` says it all. */
export const pricedApart = <T extends { price: number | null }>(b: { markets?: readonly T[] }): readonly T[] | null =>
  b.markets && b.markets.some((m) => m.price != null && priceText(m.price) !== priceText(b.markets![0].price ?? 0))
    ? b.markets
    : null;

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
  if (!pricedApart({ markets })) return { ...all, price: first.price, block: first.block, priceNote: first.priceNote };
  // Two prices: what they come to a token, by the balances.
  const by: BalancePick = all.amount > DUST ? (m) => m.amount : (m) => m.before;
  return {
    ...all,
    price: markets.reduce((a, m) => a + by(m) * (m.price as number), 0) / sum(by),
    block: null,
    priceNote: `the markets' prices by their balances: ${markets
      .map((m) => `${m.market} ${priceText(m.price as number)} (${m.priceNote})`)
      .join("; ")}`,
  };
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

/** One amount of the asset, at the price of the market the event moved; at what
 *  the markets' prices come to where it moved more than one. */
export function movedAt(b: AssetBalance, amount: number): AssetBalance {
  const { markets: _, ...one } = b;
  const moved = pricedApart(b)?.filter((m) => Math.abs(m.amount - m.before) > DUST) ?? [];
  if (moved.length !== 1) return { ...one, amount };
  const [{ market, price, block, priceNote }] = moved;
  return { ...one, amount, price, block, priceNote: `${market}: ${priceNote}` };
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
