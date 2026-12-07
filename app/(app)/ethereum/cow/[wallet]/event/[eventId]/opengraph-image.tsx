// This trade's share card (ui-jobs 988): the page's read (lib/cow/event-page.ts),
// drawn as the shared event card: "Trade", the amount sold and the amount
// bought. A malformed wallet or trade id costs no outbound request.

import { eventImage } from "@/lib/share/event-image";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { decodeEventId } from "@/lib/shared/page-metadata";
import { isCowTradeId } from "@/lib/cow/landing";
import { loadCowTrade } from "@/lib/cow/event-page";
import { amountNumber, shortAddress, tokenText } from "@/lib/cow/trade";
import { COW_EVENT_PAGE_WORDS } from "@/lib/cow/terms";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "This CoW Protocol trade's share card";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;

interface Props {
  params: Promise<{ wallet: string; eventId: string }>;
}

export default async function Image({ params }: Props) {
  const { wallet, eventId } = await params;
  return eventImage({
    session: "cow",
    load: async () => {
      const id = decodeEventId(eventId);
      if (!ADDRESS.test(wallet) || !isCowTradeId(id)) return null;
      const read = await loadCowTrade(wallet.toLowerCase(), id);
      if (read.kind !== "found") return null;
      const { trade, sell, buy } = read;
      const flow = (raw: string, t: typeof sell, sign: "+" | "−") => {
        const v = amountNumber(raw, t.decimals);
        return v == null
          ? { sign: "" as const, amount: "Not loaded", symbol: tokenText(t) }
          : { sign, amount: formatHeadlineAmount(v, tokenText(t)), symbol: tokenText(t) };
      };
      return {
        session: "cow",
        subject: shortAddress(wallet.toLowerCase()),
        actionLabel: COW_EVENT_PAGE_WORDS.kind,
        flows: [flow(trade.sellAmount, sell, "−"), flow(trade.buyAmount, buy, "+")],
        at: new Date(trade.timestamp * 1000),
        txHash: trade.txHash,
        blockNumber: trade.blockNumber,
      };
    },
  });
}
