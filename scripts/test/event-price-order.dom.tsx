// The browser entry event-price-order.test.mjs bundles: an event's price row
// with a receipt on every figure, on a page that prices WETH today.
import { createRoot } from "react-dom/client";
import { EventPriceRow } from "@/components/shared/event-price-row";
import { PriceBasisProvider, TodayPricesProvider, usePublishTodayPrices } from "@/components/shared/price-basis";
import { ProvReceiptsScope, type Provenance, useReceiptRegistry } from "@/components/shared/provenance";

const info: Provenance = { kind: "chain", summary: "The price at the event." };
const TODAY = [{ symbol: "WETH", price: 3100 }];

function Row() {
  usePublishTodayPrices(TODAY);
  const registry = useReceiptRegistry();
  return (
    <ProvReceiptsScope registry={registry}>
      <EventPriceRow
        price={{
          prices: [
            { symbol: "WETH", usd: 1428.281498, info },
            { symbol: "wstETH", usd: 1.19, info, unit: { format: (n) => `${n} stETH` } },
            { symbol: "pETH", usd: 4861.78, info, display: "4,861.78", named: { note: "oracle at block" } },
            {
              symbol: "cbBTC",
              usd: 103618.55,
              info,
              unit: { format: () => "103,618.55 USDC" },
              named: { note: "market oracle at block 25,441,209 (Thu 2 Jul 13:30 UTC)" },
            },
          ],
          figures: [{ key: "fee", label: "Protocol fee", symbol: "wstETH", text: "0.25", info }],
          outcome: { claimable: { amount: 2, symbol: "WBTC", word: "claimable", info, value: "2" } },
        }}
      />
    </ProvReceiptsScope>
  );
}

createRoot(document.getElementById("root")!).render(
  <TodayPricesProvider>
    <PriceBasisProvider>
      <Row />
    </PriceBasisProvider>
  </TodayPricesProvider>,
);
