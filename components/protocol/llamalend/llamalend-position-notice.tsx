"use client";

// What an open LlamaLend position's page states above its strip: a live read
// that failed, health below 0 and what a liquidator could do now, health near
// it, the price inside or below the bands and what the AMM's trades there
// cost, and what earlier trades cost. The caution tone is for health below 0
// and for a price inside or below the bands. Where the price stands and the
// converted amount are the overview's.

import { Fragment, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import type { LlamalendPositionView } from "@/components/protocol/llamalend/llamalend-position-card";
import type { LlamalendChainResponse } from "@/lib/api/fetch-llamalend-position";
import type { LlamalendSoftLiq } from "@/lib/llamalend/economics";
import { fmtColl } from "@/lib/llamalend/event-figures";
import { AmountText } from "@/components/shared/amount-text";
import { Prov, ProvReceiptsScope, useReceiptRegistry, type Provenance } from "@/components/shared/provenance";
import { llamalendLostProv, llamalendSoldProv, positionStateProv } from "@/lib/llamalend/event-provenance";
import { llamalendConvertedProv, llamalendSeizableProv } from "@/lib/llamalend/live-provenance";
import { serverReadOf, stampServerRead } from "@/lib/shared/server-head-read";
import { formatExact } from "@/lib/utils/format";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";

/** Health under this (5%) and from 0 up is close to a liquidation. */
const HEALTH_NEAR_ZERO = 0.05;

const BAD_DEBT_DOC_URL = "https://docs.curve.finance/user/llamalend/bad-debt/";

interface Sentence {
  id: string;
  node: ReactNode;
}

/** A figure of the live read with its receipt. */
function Figure({
  chain,
  info,
  value,
  symbol,
  children,
}: {
  chain: LlamalendChainResponse;
  info: Provenance;
  value: number;
  symbol: string;
  children: ReactNode;
}) {
  return (
    <Prov info={stampServerRead(info, serverReadOf(chain))} value={formatExact(value)} symbol={symbol}>
      {children}
    </Prov>
  );
}

/** What the AMM sold and did not buy back, or lost, over the loan or the
 *  position (`LlamalendSoftLiq.over`). */
const softFigure = (chain: LlamalendChainResponse, n: number, info: Provenance) => (
  <Figure chain={chain} info={info} value={n} symbol={chain.collateralSymbol}>
    {fmtColl(n)} {chain.collateralSymbol}
  </Figure>
);
const soldFigure = (chain: LlamalendChainResponse, n: number, over: LlamalendSoftLiq["over"]) =>
  softFigure(chain, n, llamalendSoldProv(chain.collateralSymbol, over, chain.controller));

/** Health below 0: who may act, on what, and what taking all of it returns. */
function liquidatable(chain: LlamalendChainResponse, view: LlamalendPositionView): Sentence[] {
  const coll = chain.collateralSymbol;
  const owed = chain.borrowedSymbol;
  const held = chain.collateral ?? 0;
  const converted = chain.converted ?? 0;
  const out: Sentence[] = [
    {
      id: "liquidatable",
      node: `Health is below 0, so anyone may liquidate this loan now: repay its debt, in full or in part, and take the ${coll} and ${owed} in its bands.`,
    },
  ];
  if (chain.debt == null || chain.priceOracle == null) return out;
  const returned = held * chain.priceOracle + converted;
  if (!(chain.debt > returned)) return out;
  out.push({
    id: "shortfall",
    node: (
      <>
        Taking all of it would cost{" "}
        <Figure chain={chain} info={positionStateProv(owed, "debt", chain.controller)} value={chain.debt} symbol={owed}>
          <AmountText value={chain.debt} /> {owed}
        </Figure>{" "}
        and return{" "}
        <Figure chain={chain} info={llamalendSeizableProv(coll, owed, chain.controller)} value={returned} symbol={owed}>
          <AmountText value={returned} /> {owed}
        </Figure>
        {held > 0 ? `, with the ${coll} at the oracle price` : ""}. The contract obliges no one to liquidate at a loss.
      </>
    ),
  });
  if (view.factory === "oneway")
    out.push({
      id: "bad-debt",
      node: (
        <>
          Curve&rsquo;s docs call such a shortfall{" "}
          <a href={BAD_DEBT_DOC_URL} target="_blank" rel="noopener" className={INLINE_LINK}>
            bad debt
          </a>
          , and this market&rsquo;s lenders are exposed to it.
        </>
      ),
    });
  return out;
}

/** The price inside or below the bands: what the AMM's trades do to the
 *  position, and what they have sold so far. */
function converting(chain: LlamalendChainResponse, soft: LlamalendSoftLiq): Sentence[] {
  const { priceOracle: price, pUp, pDown } = chain;
  if (price == null || pUp == null || pDown == null || price > pUp) return [];
  const coll = chain.collateralSymbol;
  return [
    price > pDown
      ? {
          id: "inside",
          node: `Inside its bands the AMM sells ${coll} as the price falls and buys it back as the price rises, and each round trip loses some of it.`,
        }
      : {
          id: "below",
          node: `Below its bands a further fall sells nothing more. If the price rises into them the AMM buys ${coll} back, less what the round trip loses.`,
        },
    ...(soft.sold != null
      ? [
          {
            id: "sold",
            node:
              soft.over === "loan" ? (
                <>The AMM has sold {soldFigure(chain, soft.sold, "loan")} from this loan and not bought it back.</>
              ) : (
                <>
                  Over this position&rsquo;s loans the AMM has sold {soldFigure(chain, soft.sold, "position")} and not
                  bought it back.
                </>
              ),
          },
        ]
      : []),
  ];
}

/** Trades in the bands that are over, with the price above them. */
function earlier(chain: LlamalendChainResponse, soft: LlamalendSoftLiq): Sentence[] {
  const { priceOracle: price, pUp } = chain;
  if (price == null || pUp == null || price <= pUp) return [];
  if ((chain.converted ?? 0) > 0)
    return [
      {
        id: "still-converted",
        node: (
          <>
            The price is back above its bands, and the AMM still holds{" "}
            <Figure
              chain={chain}
              info={llamalendConvertedProv(
                chain.borrowedSymbol,
                chain.convertedCrossCheckExact,
                chain.controller,
                chain.amm,
              )}
              value={chain.converted ?? 0}
              symbol={chain.borrowedSymbol}
            >
              <AmountText value={chain.converted ?? 0} /> {chain.borrowedSymbol}
            </Figure>
            {soft.sold != null && (
              <>
                {" "}
                for {soldFigure(chain, soft.sold, soft.over)} it sold
                {soft.over === "loan" ? " from this loan" : " over this position\u2019s loans"} and has not bought back
              </>
            )}
            .
          </>
        ),
      },
    ];
  if (soft.lost == null) return [];
  return [
    {
      id: "lost",
      node: (
        <>
          This {soft.over} has lost{" "}
          {softFigure(chain, soft.lost, llamalendLostProv(chain.collateralSymbol, soft.over, chain.controller))} to soft
          liquidation: the AMM sold it while the price was inside the bands and did not buy it back.
        </>
      ),
    },
  ];
}

export function LlamalendPositionNotice({
  view,
  chain,
  settled,
  soft,
}: {
  view: LlamalendPositionView;
  /** The live read; null while it is out and where it failed. */
  chain: LlamalendChainResponse | null;
  /** The live read has answered or failed. */
  settled: boolean;
  soft: LlamalendSoftLiq;
}) {
  const registry = useReceiptRegistry();
  if (view.status !== "open" || !settled) return null;
  // `chainStale` marks a read whose calls failed: it carries no figure.
  const read = chain && !chain.chainStale ? chain : null;
  const loan = read?.hasLoan ? read : null;
  const health = loan?.healthFull ?? null;
  const near: Sentence[] =
    health != null && health >= 0 && health < HEALTH_NEAR_ZERO
      ? [{ id: "near-zero", node: "Health is close to 0; below 0 anyone may liquidate the loan." }]
      : [];
  const trades = loan ? converting(loan, soft) : [];
  const now = loan && health != null && health < 0 ? liquidatable(loan, view) : [];
  // Health near 0 stands beside what lowers it, where the AMM is trading.
  const caution = now.length + trades.length > 0 ? [...now, ...near, ...trades] : [];
  const lines: Sentence[] = !read
    ? [
        {
          id: "unread",
          node: "The position's health and bands were not read, so whether it can be liquidated is not stated here. Reload to try again.",
        },
      ]
    : !loan
      ? [{ id: "no-loan", node: "The live read found no debt here, so it has no health or bands to state." }]
      : [
          ...(loan.healthFull == null
            ? [
                {
                  id: "health-unread",
                  node: "The position's health was not read, so whether it can be liquidated is not stated here. Reload to try again.",
                },
              ]
            : []),
          ...(caution.length === 0 ? near : []),
          ...earlier(loan, soft),
        ];
  if (caution.length === 0 && lines.length === 0) return null;
  return (
    <ProvReceiptsScope registry={registry} bounds={false}>
      <div className="space-y-3">
        {caution.length > 0 && (
          <div
            className="notice-caution flex items-start gap-2 p-3 text-caution-700 dark:text-caution-400"
            data-llamalend-caution=""
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1 space-y-1 text-sm leading-relaxed">
              {caution.map((s) => (
                <p key={s.id} data-llamalend-notice={s.id}>
                  {s.node}
                </p>
              ))}
            </div>
          </div>
        )}
        {lines.length > 0 && (
          <p className="text-sm text-rb-500" data-llamalend-position-notice="">
            {lines.map((s, i) => (
              <Fragment key={s.id}>
                {i > 0 && " "}
                <span data-llamalend-notice={s.id}>{s.node}</span>
              </Fragment>
            ))}
          </p>
        )}
      </div>
    </ProvReceiptsScope>
  );
}
