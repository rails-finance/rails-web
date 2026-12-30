"use client";

// The text of a Pendle position: what went in and out through Pendle's routers,
// a rate its values lack, and what the chart leaves out. What the market's
// tokens are is in Learn more.

import { Fragment, type ReactNode } from "react";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { Prov } from "@/components/shared/provenance";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { legTokenOf, type PendleUndrawn } from "@/lib/pendle/flow-timeline";
import { amountText, assetDecimals, assetSymbol, exact, symbolOf } from "@/lib/pendle/format";
import { flowProv } from "@/lib/pendle/provenance";
import { ptHolding, syRateZero } from "@/lib/pendle/rules";
import type { PendlePosition, PendleTokenMeta, PendleTotals } from "@/lib/pendle/types";
import { PENDLE_WORDS as W } from "@/lib/pendle/words";

// check:prov reads this.
const PROV_EXEMPT = "LifetimeFlowsPanel mounts the receipts scope the Explanation draws in";

interface Moved {
  key: string;
  symbol: string;
  decimals: number | null;
  v: PendleTotals;
}

/** Every token the router events moved for the wallet, with none left out. */
export function movedTokens(p: PendlePosition, meta: Record<string, PendleTokenMeta>): Moved[] {
  const t = p.tokens;
  const f = p.flows;
  const own = (["pt", "yt", "lp"] as const).map((leg) => ({ key: leg, tok: legTokenOf(t, leg), v: f[leg] }));
  return [
    ...own,
    { key: "sy", tok: t.sy, v: f.sy },
    ...Object.entries(f.tokens).map(([address, v]) => ({
      key: address,
      tok: { address, symbol: meta[address]?.symbol ?? null, decimals: meta[address]?.decimals ?? null },
      v,
    })),
  ]
    .filter((r) => r.v.in !== "0" || r.v.out !== "0")
    .map((r) => ({ key: r.key, symbol: symbolOf(r.tok), decimals: r.tok.decimals, v: r.v }));
}

/** "a, b and c". */
const listed = (parts: ReactNode[]) =>
  parts.map((p, i) => (
    <Fragment key={i}>
      {i === 0 ? "" : i === parts.length - 1 ? " and " : ", "}
      {p}
    </Fragment>
  ));

export function pendleExplanation(
  p: PendlePosition,
  o: { block: number; meta: Record<string, PendleTokenMeta>; undrawn: readonly PendleUndrawn[] },
): ReactNode {
  const asset = assetSymbol(p.tokens);
  const dec = assetDecimals(p.tokens);
  const f = p.flows;
  const { entry } = p.apy;
  const fig = (raw: string, decimals: number | null, what: string, symbol: string, inAsset = false) => (
    <>
      <Prov info={flowProv(what, f.events, inAsset)} value={exact(raw, decimals) ?? raw}>
        <span className="font-semibold tabular-nums text-foreground">{amountText(raw, decimals)}</span>
      </Prov>{" "}
      {symbol}
    </>
  );
  const moved = movedTokens(p, o.meta);
  const of = (way: "in" | "out", what: string) =>
    moved.filter((r) => r.v[way] !== "0").map((r) => fig(r.v[way], r.decimals, `${r.symbol} ${what}`, r.symbol));
  const received = of("in", "received");
  const paid = of("out", "paid");
  return (
    <ul className="space-y-2" data-pendle-explanation="" data-pendle-flows="">
      {f.events === 0 && <ExplainBullet>No router event names this wallet in this market.</ExplainBullet>}
      {f.asset && (
        <ExplainBullet data-pendle-flows-asset="">
          Over its lifetime, this position paid in {fig(f.asset.out, dec, `Paid in, in ${asset}`, asset, true)} through
          Pendle&rsquo;s routers and took out{" "}
          {f.asset.in === "0" ? "nothing" : fig(f.asset.in, dec, `Taken out, in ${asset}`, asset, true)}, each event at
          the rate in its block.
        </ExplainBullet>
      )}
      {moved.length > 0 && (
        <ExplainBullet data-pendle-flow-legs={moved.map((r) => r.key).join(" ")}>
          In tokens, it {received.length > 0 && <>received {listed(received)}</>}
          {received.length > 0 && paid.length > 0 && "; it "}
          {paid.length > 0 && <>paid {listed(paid)}</>}.
        </ExplainBullet>
      )}
      {!f.asset && moved.length > 0 && (
        <ExplainBullet>What these amounts come to in {asset} was not read.</ExplainBullet>
      )}
      {entry.buys > 0 && entry.ptWeighted != null && ptHolding(p) === "held" && (
        <ExplainBullet>
          It bought {amountText(entry.ptBought, p.tokens.pt.decimals)} PT for {amountText(entry.assetPaid, dec)} {asset}
          .
        </ExplainBullet>
      )}
      {syRateZero(p.marks) ? (
        <ExplainBullet data-pendle-sy-zero-note="">
          The SY&rsquo;s exchange rate reads 0 at block {o.block.toLocaleString("en-US")}, so each token and the
          unclaimed yield are worth 0 {asset}.
        </ExplainBullet>
      ) : p.marks.source === "routerstatic-spot" ? (
        <ExplainBullet>
          Pendle&rsquo;s oracle does not hold enough observations on this market yet, so its tokens are valued at the
          spot rate.
        </ExplainBullet>
      ) : (
        p.marks.source !== "oracle-twap" && (
          <ExplainBullet>
            Neither Pendle&rsquo;s oracle nor its spot rate was read, so its tokens have no value here.
          </ExplainBullet>
        )
      )}
      {o.undrawn.map((u) => (
        <ExplainBullet key={u.leg} data-pendle-undrawn={u.leg}>
          {u.why}
        </ExplainBullet>
      ))}
    </ul>
  );
}

/** How a market works and how its tokens are counted. */
export function pendleFlowsContent(p: Pick<PendlePosition, "tokens">): LearnMoreContent {
  const asset = assetSymbol(p.tokens);
  const token = symbolOf(p.tokens.yieldToken);
  return {
    title: "About the lifetime flows",
    intro: `This market splits ${token} into a principal token (PT) and a yield token (YT), and pools PT with SY, Pendle's wrapper of ${token}, for trading. The text and the chart add up what Pendle's routers moved for the wallet; a token moved outside them has no event here.`,
    detailsHeading: "Key concepts:",
    details: [
      {
        bold: "Principal token (PT)",
        text: `from the market's maturity each PT redeems for up to one ${asset}. Before then it trades below that, and the gap is the fixed yield a buyer locks in.`,
      },
      {
        bold: "Yield token (YT)",
        text: "it collects the yield until maturity and is worth nothing after. Yield not yet claimed stays claimable.",
      },
      {
        bold: "LP",
        text: `a share of the pool of PT and SY. ${W.lpEarns} At maturity swaps close, and LP can still be removed.`,
      },
      {
        bold: "What each token is worth",
        text: `each token is valued in SY by Pendle's oracle, an average over the last minutes, or at the spot rate where the oracle has too few observations. The SY's exchange rate turns that into ${asset}. Each past event takes the exchange rate in its block.`,
      },
    ],
    links: [{ label: "docs.pendle.finance", url: "https://docs.pendle.finance" }],
  };
}
