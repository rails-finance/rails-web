// The heads of a Pendle position's note rows, for the rows
// (components/protocol/pendle/pendle-note-rows.tsx) and the position's copy.

import { LEG_NAME, amountText, exactText, symbolOf } from "@/lib/pendle/format";
import type { PendleBoundary, PendleMarketTokens, PendlePosition, PendleWalletPositions } from "@/lib/pendle/types";

const n = (v: number) => v.toLocaleString("en-US");

/** A move the router record does not carry: its token, its words and its amount, as `write` prints it. */
export function boundaryHead(b: PendleBoundary, tokens: PendleMarketTokens, write = amountText) {
  const tok = b.leg === "pt" ? tokens.pt : b.leg === "yt" ? tokens.yt : tokens.market;
  const name = b.leg === "lp" ? "LP" : symbolOf(tok);
  const head = `${LEG_NAME[b.leg]} moved outside the routers`;
  const amount = write(b.amount, tok.decimals);
  const way = b.kind === "unrouted-in" ? "in" : "out";
  return { tok, name, head, amount, way, label: `${head}: ${amount} ${name} ${way}` };
}

export function coverageHead(coverage: { fromBlock: number; toBlock: number }) {
  const span = coverage.toBlock - coverage.fromBlock + 1;
  return {
    head: `Router record reaches block ${n(coverage.fromBlock - 1)}`,
    unread: `${n(span)} newer ${span === 1 ? "block" : "blocks"} not read yet`,
  };
}

/** The wallet's router events that name no market. */
export const noMarketCount = (data: Pick<PendleWalletPositions, "timeline">): number =>
  data.timeline.filter((r) => r.market == null).length;

export const noMarketHead = (count: number): string =>
  `${n(count)} router ${count === 1 ? "event" : "events"} of this wallet ${count === 1 ? "names" : "name"} no market`;

/** The heads the page draws over its events, as Markdown; empty where it draws none. */
export function pendleNotesMarkdown(p: PendlePosition, data: PendleWalletPositions): string[] {
  const { coverage } = data;
  const read = coverage && coverageHead(coverage);
  const count = noMarketCount(data);
  const heads = [
    ...(read ? [`${read.head}: ${read.unread}`] : []),
    ...p.boundaries.map((b) => boundaryHead(b, p.tokens, exactText).label),
    ...(count > 0 ? [noMarketHead(count)] : []),
  ];
  return heads.length > 0
    ? ["", "## What the list of events leaves out", "", ...heads.map((said) => `- ${said}.`)]
    : [];
}
