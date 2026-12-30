import { storedPrice, type LidoLendFlowRow } from "@/lib/lido-lend/flows";
import type { LidoLendMarket } from "@/lib/lido-lend/deployment";
import { atBlockPriceProv } from "@/lib/lido-lend/provenance";
import { LIDO_LEND_POSITION_NOTES } from "@/lib/lido-lend/receipt-notes";
import { closingPricesAt, type ClosingPrices } from "@/lib/shared/closing-prices";

/** A closed position's price: the market oracle's as the closing row met it. */
export function lidoLendClosingPrices(
  rows: readonly LidoLendFlowRow[] | null,
  market: LidoLendMarket,
): ClosingPrices | undefined {
  const { collateral: C, loan: L } = market;
  return closingPricesAt(
    (rows ?? []).map((r) => ({ ...r, blockNumber: r.block, timestamp: r.ts })),
    ({ row, tx, block }) => {
      const price = storedPrice(row, market);
      if (price == null || row.price_raw == null || row.price_block == null) return undefined;
      return [
        {
          symbol: C.symbol,
          address: C.address,
          price,
          unit: L.symbol,
          label: `${C.symbol} in ${L.symbol} (the market's oracle)`,
          info: atBlockPriceProv(
            market,
            { txHash: tx, blockNumber: block, marketId: market.id },
            Number(row.price_block),
            row.price_raw,
            LIDO_LEND_POSITION_NOTES.priceAtEnd,
          ),
        },
        { symbol: L.symbol, address: L.address, label: `${L.symbol}, the market's loan asset` },
      ];
    },
    ({ row }) => row.side !== "market" && row.side !== "account",
  );
}
