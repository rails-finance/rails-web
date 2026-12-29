// What a Pendle router event's card says under its cells, a sentence each, for
// the card (components/protocol/pendle/pendle-event-card.tsx) and the
// position's copy (lib/pendle/export-events.ts).

import type { ReactNode } from "react";
import { ROUTER_NAME, amountText, apyText, assetDecimals, assetSymbol, legToken, symbolOf } from "@/lib/pendle/format";
import { fixedApyWithheld } from "@/lib/pendle/rules";
import type { PendleMarketTokens, PendleTimelineRow, PendleToken, PendleTokenMeta } from "@/lib/pendle/types";
import { PENDLE_WORDS, fixedApyReason } from "@/lib/pendle/words";

/** The row's legs that moved something, each with its token. */
export const pendleLegs = (
  row: PendleTimelineRow,
  tokens: PendleMarketTokens | null,
  meta: Record<string, PendleTokenMeta>,
) =>
  row.legs
    .filter((l) => l.amount !== "0")
    .map((l) => ({ l, tok: legToken(l.leg, l.token, tokens, meta) }))
    .filter((x): x is { l: (typeof row.legs)[number]; tok: PendleToken } => x.tok != null);

const list = (xs: string[]) =>
  xs.length <= 1 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

export function pendleEventSentences(
  row: PendleTimelineRow,
  tokens: PendleMarketTokens | null,
  meta: Record<string, PendleTokenMeta>,
  side: "wallet" | "market",
): ReactNode[] {
  const words = pendleLegs(row, tokens, meta).map(({ l, tok }) => {
    const out = l.amount.startsWith("-");
    return { out, text: `${amountText(out ? l.amount.slice(1) : l.amount, tok.decimals)} ${symbolOf(tok)}` };
  });
  const paid = words.filter((w) => w.out).map((w) => w.text);
  const got = words.filter((w) => !w.out).map((w) => w.text);
  const router = ROUTER_NAME[row.router];
  const asset = tokens ? assetSymbol(tokens) : null;
  const said: ReactNode[] = [
    side === "wallet" ? (
      <>
        {paid.length > 0 && `This wallet paid ${list(paid)}`}
        {paid.length > 0 && got.length > 0 && " and "}
        {got.length > 0 && `${paid.length > 0 ? "received" : "This wallet received"} ${list(got)}`} through{" "}
        {router.name}&rsquo;s {row.event}.
      </>
    ) : (
      <>
        {got.length > 0 && `The receiver got ${list(got)}`}
        {paid.length > 0 && got.length > 0 && "; "}
        {paid.length > 0 && `the caller paid ${list(paid)}`}, through {router.name}&rsquo;s {row.event}.
      </>
    ),
  ];
  if (row.asset != null && asset)
    said.push(
      <>
        Its SY side was worth {amountText(row.asset.replace(/^-/, ""), tokens ? assetDecimals(tokens) : null)} {asset}{" "}
        at the SY&rsquo;s exchange rate in this block.
      </>,
    );
  if (row.impliedApy != null)
    said.push(
      <>
        {fixedApyWithheld(row.impliedApy) ? (
          row.impliedApy > 0 ? (
            <>
              The PT in this trade cost almost nothing, so its Effective Fixed APY, {fixedApyReason(row.impliedApy)}, is
              not stated.
            </>
          ) : (
            <>The trade&rsquo;s amounts give no rate, so its Effective Fixed APY is not stated.</>
          )
        ) : (
          <>The PT in this trade was priced at an Effective Fixed APY of {apyText(row.impliedApy)}.</>
        )}{" "}
        {PENDLE_WORDS.tradeApyTip}
      </>,
    );
  if (row.partial)
    said.push(<>The log does not give every leg of this wallet&rsquo;s side, so some legs are missing.</>);
  return said;
}
