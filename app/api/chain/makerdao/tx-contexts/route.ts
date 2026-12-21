import { NextRequest, NextResponse } from "next/server";
import { readMakerTxContext } from "@/lib/sources/chain/makerdao-tx-context";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import {
  TX_CONTEXT_BATCH_CONCURRENCY,
  TX_CONTEXT_BATCH_MAX,
  parseTxContextItems,
  readEachLimited,
} from "@/lib/makerdao/tx-context-batch";

// The contexts of up to TX_CONTEXT_BATCH_MAX MakerDAO transactions in one
// request (lib/makerdao/tx-context-batch.ts): its parties, the tools that
// logged, a flash loan, a migrated Sai CDP (lib/sources/chain/makerdao-tx-context.ts).
// `contexts` maps each transaction to its context, or to null where its read
// failed; a failure costs only its entry, and the page asks for it again. A
// mined transaction never changes, so an answer with every entry read is
// cached hard at the edge; one with a failure is not cached. Node runtime.

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const items = parseTxContextItems(request.nextUrl.searchParams.get("items"));
  if (!items) {
    return NextResponse.json(
      { error: `items: 1–${TX_CONTEXT_BATCH_MAX} transactions, each with up to 8 addresses` },
      { status: 400 },
    );
  }
  const readerIp = readerIpFromRequest(request);
  const got = await readEachLimited(items, TX_CONTEXT_BATCH_CONCURRENCY, (i) =>
    readMakerTxContext(i.tx as `0x${string}`, i.addresses, readerIp),
  );
  const failed = got.filter((g) => g == null).length;
  if (failed > 0) console.error(`[api/chain/makerdao/tx-contexts] ${failed} of ${items.length} reads failed`);
  const contexts = Object.fromEntries(items.map((i, n) => [`${i.tx}|${i.addresses.join(",")}`, got[n]]));
  return NextResponse.json(
    { contexts },
    {
      headers: {
        "Cache-Control": failed === 0 ? "public, max-age=86400, s-maxage=604800" : "no-store",
      },
    },
  );
}
