"use client";

// The Explanation of a Pendle position: what the market is, what its figures
// were read from, what went in and out through Pendle's routers by token, and
// what the chart leaves out.

import type { ReactNode } from "react";
import { Prov } from "@/components/shared/provenance";
import { ExplainBullet, ExplainGroup } from "@/components/shared/explain-groups";
import { UnderlyingLabel } from "@/components/protocol/pendle/pendle-labels";
import { legTokenOf, type PendleUndrawn } from "@/lib/pendle/flow-timeline";
import { amountText, apyText, assetDecimals, assetSymbol, exact, maturityDate, symbolOf } from "@/lib/pendle/format";
import { flowProv } from "@/lib/pendle/provenance";
import { fixedApyWithheld, ptHolding, syRateZero } from "@/lib/pendle/rules";
import type { PendlePosition, PendleTokenMeta, PendleTotals } from "@/lib/pendle/types";
import { PENDLE_WORDS as W, fixedApyReason } from "@/lib/pendle/words";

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

export function pendleExplanation(
  p: PendlePosition,
  o: { block: number; meta: Record<string, PendleTokenMeta>; undrawn: readonly PendleUndrawn[] },
): ReactNode {
  const t = p.tokens;
  const asset = assetSymbol(t);
  const dec = assetDecimals(t);
  const expired = p.maturity.expired === true;
  const zero = syRateZero(p.marks);
  const f = p.flows;
  const entry = p.apy.entry;
  const token = symbolOf(t.yieldToken);
  const block = o.block.toLocaleString("en-US");
  const fig = (raw: string, decimals: number | null, what: string) => (
    <Prov info={flowProv(what, f.events)} value={exact(raw, decimals) ?? raw}>
      <span className="font-semibold tabular-nums text-foreground">{amountText(raw, decimals)}</span>
    </Prov>
  );
  const moved = movedTokens(p, o.meta);
  return (
    <div data-pendle-explanation="">
      <ExplainGroup title="The market">
        <ExplainBullet>
          It splits {token} into a principal token (PT) and a yield token (YT), and pools PT with SY, Pendle&rsquo;s
          wrapper of {token}, for trading. <UnderlyingLabel p={p} />
        </ExplainBullet>
        {expired ? (
          <ExplainBullet>
            It matured on {maturityDate(t.expiry)}: each PT redeems for up to one {asset}, YT is worth nothing and keeps
            any unclaimed yield, swaps are closed, and LP can still be removed.
          </ExplainBullet>
        ) : (
          <>
            <ExplainBullet>
              It matures on {maturityDate(t.expiry)}. Until then PT trades below one {asset}, and the gap is the fixed
              yield a buyer locks in. YT collects the yield until that day.
            </ExplainBullet>
            <ExplainBullet>{W.lpEarns}</ExplainBullet>
          </>
        )}
      </ExplainGroup>
      <ExplainGroup title="What it is worth">
        {zero ? (
          <ExplainBullet data-pendle-sy-zero-note="">
            The SY&rsquo;s exchangeRate() reads 0 at block {block}, so each token and the unclaimed yield are worth 0{" "}
            {asset}.
          </ExplainBullet>
        ) : (
          <ExplainBullet>
            At block {block}, each token is valued at{" "}
            {p.marks.source === "oracle-twap"
              ? `Pendle's oracle, a ${p.marks.twapSeconds / 60}-minute average`
              : p.marks.source === "routerstatic-spot"
                ? "RouterStatic's spot rate, since Pendle's oracle does not yet hold enough observations on this market"
                : "no rate, because neither the oracle nor RouterStatic answered"}
            , in SY, then in {asset} at the SY&rsquo;s exchange rate.
          </ExplainBullet>
        )}
        {entry.buys > 0 && entry.ptWeighted != null && ptHolding(p) === "held" && (
          <ExplainBullet>
            This wallet bought {amountText(entry.ptBought, t.pt.decimals)} PT through Pendle&rsquo;s routers for{" "}
            {amountText(entry.assetPaid, dec)} {asset}
            {!fixedApyWithheld(entry.ptWeighted)
              ? `, an Effective Fixed APY of ${apyText(entry.ptWeighted)}`
              : entry.ptWeighted > 0
                ? `, an Effective Fixed APY ${fixedApyReason(entry.ptWeighted)}`
                : ", amounts that give no Effective Fixed APY"}
            .
          </ExplainBullet>
        )}
      </ExplainGroup>
      <ExplainGroup title="Through Pendle's routers" data-pendle-flows="">
        {f.events === 0 ? (
          <ExplainBullet>No router event names this wallet in this market.</ExplainBullet>
        ) : (
          <>
            {f.asset && (
              <ExplainBullet data-pendle-flows-asset="">
                Paid in {fig(f.asset.out, dec, `Paid in, in ${asset}`)} {asset} and took out{" "}
                {fig(f.asset.in, dec, `Taken out, in ${asset}`)} {asset}, each event at the SY&rsquo;s exchange rate in
                its block.
              </ExplainBullet>
            )}
            {moved.map((r) => (
              <ExplainBullet key={r.key} data-pendle-flow-leg={r.key}>
                {r.symbol}: {fig(r.v.in, r.decimals, `${r.symbol} received`)} received,{" "}
                {fig(r.v.out, r.decimals, `${r.symbol} paid`)} paid.
              </ExplainBullet>
            ))}
          </>
        )}
      </ExplainGroup>
      {o.undrawn.length > 0 && (
        <ExplainGroup title="Not on the chart" data-pendle-undrawn={o.undrawn.map((u) => u.leg).join(" ")}>
          {o.undrawn.map((u) => (
            <ExplainBullet key={u.leg}>{u.why}</ExplainBullet>
          ))}
        </ExplainGroup>
      )}
    </div>
  );
}
