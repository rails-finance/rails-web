import { NextRequest } from "next/server";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { decodeEventId } from "@/lib/shared/page-metadata";
import { isCowTradeId, cowTradeEventPath } from "@/lib/cow/landing";
import { loadCowTrade } from "@/lib/cow/event-page";
import { cowTradeMarkdown } from "@/lib/cow/event-markdown";
import { readCowSettlement } from "@/lib/sources/api/cow";

// One CoW trade as raw Markdown (ui-jobs 988): the text the trade page's Copy
// for an LLM copies, served at `…/event/<id>.md` (next.config.ts rewrites that
// path here, as Liquity V2's). Built per request from the page's read and the
// settlement route; nothing is stored. `noindex`, with the HTML page as the
// canonical.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const NO_STORE = "no-store, must-revalidate";

const text = (status: number, body: string) =>
  new Response(`${body}\n`, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": NO_STORE },
  });

interface Ctx {
  params: Promise<{ wallet: string; eventId: string }>;
}

export async function GET(request: NextRequest, { params }: Ctx) {
  const { wallet: raw, eventId } = await params;
  const id = decodeEventId(eventId);
  if (!ADDRESS.test(raw) || !isCowTradeId(id)) return text(404, "No such trade.");
  const wallet = raw.toLowerCase();
  const ip = readerIpFromRequest(request);
  const read = await loadCowTrade(wallet, id, ip);
  if (read.kind === "missing") return text(404, "No trade of this wallet has this id.");
  if (read.kind === "failed") return text(503, "The trade could not be read.");
  const settlement = await readCowSettlement(read.trade.blockNumber, read.trade.txHash, ip, request.signal).catch(
    () => null,
  );
  const origin = request.nextUrl.origin;
  const markdown = cowTradeMarkdown({
    wallet,
    trade: read.trade,
    label: (a) => (a === read.trade.sellToken ? read.sell : read.buy),
    block: read.asOf.block,
    settlement,
    origin,
  });
  return new Response(markdown, {
    status: 200,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": NO_STORE,
      "X-Robots-Tag": "noindex",
      Link: `<${origin}${cowTradeEventPath(wallet, id)}>; rel="canonical"`,
    },
  });
}
