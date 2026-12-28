// What the Pendle position route reads: one answer a request, which its
// metadata, the page and an event's title share.

import { cache } from "react";
import { headers } from "next/headers";
import { readerIpFromRequest } from "@/lib/api/reader-ip";
import { pendleFixture } from "@/lib/pendle/position-page-fixture";
import type { PendlePosition, PendleWalletPositions } from "@/lib/pendle/types";
import { readPendleWallet } from "@/lib/sources/api/pendle";

export const loadPendlePosition = cache(async (wallet: string, market: string) =>
  readPendleWallet(wallet, readerIpFromRequest({ headers: await headers() }), market),
);

const ADDRESS = /^0x[a-f0-9]{40}$/;

export const isPendleAddress = (a: string) => ADDRESS.test(a);

/** The position in `market`, or undefined where the wallet's answer has none. */
export const positionIn = (data: PendleWalletPositions, market: string): PendlePosition | undefined =>
  data.positions.find((p) => p.tokens.market.address === market);

/** The answer for a title: the sample's, or the page's read. Null where there
 *  is none, so a title never fails a page. */
export async function pendleTitleData(
  search: Promise<{ fixture?: string | string[] }> | undefined,
  wallet: string,
  market: string,
): Promise<PendleWalletPositions | null> {
  const fixture = await pendleFixture(search, wallet, market);
  if (fixture) return fixture.data;
  if (!isPendleAddress(wallet) || !isPendleAddress(market)) return null;
  const read = await loadPendlePosition(wallet, market).catch(() => null);
  return read?.ok ? read.data : null;
}
