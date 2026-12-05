// focus: a redirect to the one market's page, which gates by its tokens
// Lido Lend's markets. The owner has created one, WETH / wstETH, so the
// overview is that market's page.

import { redirect } from "next/navigation";
import { LIDO_LEND_MARKETS, lidoLendMarketHref } from "@/lib/lido-lend/deployment";

export default function LidoLendMarketsPage() {
  redirect(lidoLendMarketHref(LIDO_LEND_MARKETS[0].id));
}
