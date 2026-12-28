// A closed position's prices: the ones its rows carry at the closing block.
// ----------------------------------------------------------------------------
// They come off rows the page already holds. A row priced at another block's
// read gives none, so a price here is always the closing block's.

import type { LatestPriceAsset, PricesAt } from "@/components/shared/latest-prices";
import type { Provenance } from "@/components/shared/provenance";
import type { ServedFolder } from "@/lib/shared/timeline-folder";

/** A closed position's prices at its closing row's block. */
export interface ClosingPrices extends PricesAt {
  assets: LatestPriceAsset[];
}

interface PlacedRow {
  blockNumber: number;
  timestamp: number;
}

/** The closing row, the newest of `events` that `isClosing` accepts (every row
 *  by default; a family passes a test where rows can follow the close, such
 *  as an NFT transfer), and the prices `price` reads off it and off the other
 *  accepted rows of its block, each asset once. Undefined when they carry no
 *  price, which leaves the dropdown out. */
export function closingPricesAt<E extends PlacedRow>(
  events: readonly E[],
  price: (row: E) => LatestPriceAsset[] | undefined,
  isClosing: (row: E) => boolean = () => true,
): ClosingPrices | undefined {
  let row: E | undefined;
  for (const e of events) if (isClosing(e) && (!row || e.blockNumber >= row.blockNumber)) row = e;
  if (!row) return undefined;
  const { blockNumber } = row;
  const assets = new Map<string, LatestPriceAsset>();
  for (const e of [row, ...events.filter((x) => x !== row && x.blockNumber === blockNumber && isClosing(x))])
    for (const a of price(e) ?? []) {
      const key = `${a.symbol}|${a.unit ?? ""}`;
      if (!assets.has(key)) assets.set(key, a);
    }
  return assets.size > 0 ? { block: blockNumber, timestamp: row.timestamp, assets: [...assets.values()] } : undefined;
}

/** `prices`, unless a folder holds a later event: its members are not among
 *  the page's rows, so the newest row listed is not the closing one. */
export const unlessFolderLater = (
  prices: ClosingPrices | undefined,
  folders: readonly ServedFolder[] | null | undefined,
): ClosingPrices | undefined => (prices && folders?.some((f) => f.lastBlock > prices.block) ? undefined : prices);

/** What a row moved: a token and its US dollar price at the row's block. */
export interface PricedLeg {
  symbol: string;
  address?: string;
  price?: number | null;
}

/** The closing prices of a family whose rows are read as legs: the closing row
 *  is the newest that moved a token. */
export function closingPricesOfLegs<E extends PlacedRow>(
  events: readonly E[],
  legsOf: (row: E) => readonly PricedLeg[],
  info: (leg: PricedLeg, row: E) => Provenance | undefined,
): ClosingPrices | undefined {
  const legs = new Map(events.map((e) => [e, legsOf(e)]));
  return closingPricesAt(
    events,
    (row) =>
      legs.get(row)!.flatMap((l) => {
        if (!(l.price != null && l.price > 0)) return [];
        const receipt = info(l, row);
        return [{ symbol: l.symbol, address: l.address, price: l.price, ...(receipt ? { info: receipt } : {}) }];
      }),
    (row) => legs.get(row)!.length > 0,
  );
}
