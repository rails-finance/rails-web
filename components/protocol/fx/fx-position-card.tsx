"use client";

// f(x) position card, the tick-tree analog of the MakerDAO vault card. It is a
// slot builder (rails-ops TO-DO-position-card 322, ui-jobs 307):
// `useFxCardSlots` turns the position's view and the page's reads into one
// `PositionCardSlots` object and the shared `PositionCard`
// (components/shared/position-card.tsx) draws it, on the position page and the
// listing, open and closed.
//
// f(x) socializes funding charges, tick rebalances and bad-debt write-offs
// across every position with NO per-position event, so the CURRENT state here
// is the SETTLED lane: the pool's own getPosition / getPositionDebtRatio
// views, swept server-side at a named head block. Settled amounts are
// RATE-NORMALIZED 1e18 units (stETH-equivalent for the wstETH pool) and the
// card labels them with the normalized symbol, never the deposit token's. USD
// is the settled collateral × the pool's oracle price, and names the block
// that price was read at. Debt is fxUSD, rendered as fxUSD and never equated
// to dollars, so the Debt headline carries no USD line.
//
// The event-implied debt (Σ of the events' deltas) rides along ONLY as the
// reconciliation rows: implied vs settled, the difference being the socialized
// lane (funding / rebalances / write-offs). They are always surfaced, never
// hidden: wsteth-285 shows implied 25,178 fxUSD against settled 0. They are
// panel rows on an open card and on a closed one.

import { fxAtAnchor } from "@/lib/fx/latest-view";
import { FX_NO_ANCHOR } from "@/lib/fx/price-notes";
import { fxAnchorOf, fxPositionCollUsd } from "@/lib/fx/usd-receipt";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { ListingTag } from "@/components/shared/listing-tag";
import type { ReactNode } from "react";
import Link from "next/link";
import {
  PositionCard,
  type PositionCardExports,
  type PositionCardHead,
  type PositionCardOutcome,
  type PositionCardSlots,
  type PositionCardStatus,
  type PositionPanelRow,
} from "@/components/shared/position-card";
import { AssetAmount } from "@/components/shared/asset-amount";
import { WalletPill } from "@/components/shared/wallet-pill";
import { Prov, type Provenance } from "@/components/shared/provenance";
import {
  settledCollateralProv,
  settledDebtProv,
  settledDebtRatioProv,
  impliedDebtProv,
  socializedDebtProv,
  lifetimeCollateralDriftProv,
  poolLineProv,
  triggerPriceProv,
  oracleLegAtProv,
  minRatioProv,
  minTriggerPriceProv,
  rebalanceClearedProv,
  otherDebtMovesProv,
  socializedCollTakenProv,
  fundingTakenProv,
  positionTickProv,
  ticksAboveProv,
  lifetimeInTxFundingProv,
  lifetimeCollateralMovedProv,
  leftUnpaidProv,
  badDebtAddedProv,
} from "@/lib/fx/event-provenance";
import { useFxPoolTermsRead, useFxPricesAtRead, type FxPoolTerms } from "@/lib/fx/use-event-state";
import { fxBlocksChange } from "@/lib/fx/socialized-reads";
import type { FxNoTxParts } from "@/lib/fx/no-tx-parts";
import type { FxInTxFunding } from "@/lib/fx/in-tx-funding";
import { fxEndedLiquidated, type FxLastLoan } from "@/lib/fx/loans";
import { FX_LIQUIDATION_RULE } from "@/lib/fx/row-figures";
import type { FxStateAt } from "@/lib/sources/chain/fx-event-state";
import { formatDate } from "@/lib/date";
import { FX_POOLS, fxPositionSlug } from "@/lib/fx/asset-catalog";
import { fxPositionContent } from "@/lib/fx/position-content";
import { formatExact, formatUnitsExact, formatUsdValue } from "@/lib/utils/format";
import { formatCompact } from "@/lib/shared/format-compact";
import { formatLiquidationPrice } from "@/lib/utils/liquidation-utils";
import { TokenFigure } from "@/components/shared/token-figure";
import { PanelFigure } from "@/components/shared/position-card-panel";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import type { FxPositionSummary } from "@/lib/sources/api/fx-positions";
import { summariseFxDrift, type FxDriftResult } from "@/lib/sources/api/fx-drift";
import { AmountText } from "@/components/shared/amount-text";
import { FxMenuRows } from "./fx-menu-rows";
import { INLINE_LINK } from "@/lib/shared/ui-grammar";
import { serverReadAt } from "@/lib/shared/server-head-read";
import { fxCollateralUnitTip } from "@/lib/fx/statement-words";

const DUST = 1e-9;

/** The card view IS the listing summary: the settled lane, the implied lane
 *  and the activity meta all arrive on one row (no extra chain merge here). */
export type FxPositionView = FxPositionSummary & {
  /** What the NFT's last loan and the ones before it held (lib/fx/loans.ts);
   *  absent on a listing and null where the page's rows do not know it. */
  lastLoan?: FxLastLoan | null;
};

const short = (a: string | null): string => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—");

/** The socialized rows a detail page holds (rebalances and pool-wide
 *  liquidations), with the position read at each of their blocks
 *  (lib/fx/socialized-reads.tsx), for the card's split. */
export interface FxRebalanceRows {
  blocks: number[];
  firstTs: number;
  lastTs: number;
  /** How many of the rows are pool-wide liquidations, and redemptions. */
  liquidations?: number;
  redemptions?: number;
  /** Blocks that also carry one of the position's own events: a block read
   *  there mixes the two, so the split is not stated. */
  ownEventBlocks: number[];
  reads?: Record<string, FxStateAt> | null;
  /** What moved the debt without a transaction, part by part
   *  (lib/fx/no-tx-parts.ts). */
  parts?: FxNoTxParts | null;
}

/** A panel figure in a token: compact, with the token's 16 px icon in place
 *  of its ticker; `children` is the traced figure (its \`Prov\`). */
function PanelToken({ symbol, value, children }: { symbol: string; value: number; children: ReactNode }) {
  return (
    <TokenFigure symbol={symbol} figure={`${formatExact(Math.abs(value))} ${symbol}`}>
      {children}
    </TokenFigure>
  );
}

/** What the socialized rows took from the position: Σ over their blocks of
 *  getPosition at block − 1 less at the block, collateral and debt. Null until
 *  every block has read, or where a block also holds an own event. */
function socializedTaken(rows?: FxRebalanceRows): { coll: number; debt: number } | null {
  if (!rows || rows.blocks.length === 0 || !rows.reads) return null;
  if (rows.blocks.some((b) => rows.ownEventBlocks.includes(b))) return null;
  const c = fxBlocksChange(rows.reads, rows.blocks);
  return c ? { coll: -c.coll, debt: -c.debt } : null;
}

/** "rebalances", "liquidations" or "rebalances and liquidations". */
function rowsNoun(rows: FxRebalanceRows): string {
  const liq = rows.liquidations ?? 0;
  const red = rows.redemptions ?? 0;
  const reb = rows.blocks.length - liq - red;
  const parts = [reb > 0 ? "rebalances" : null, liq > 0 ? "liquidations" : null, red > 0 ? "redemptions" : null].filter(
    (p): p is string => p != null,
  );
  return parts.length <= 1 ? (parts[0] ?? "rebalances") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`;
}

const dateSpan = (a: number, b: number): string =>
  formatDate(a) === formatDate(b) ? formatDate(a) : `${formatDate(a)} – ${formatDate(b)}`;

/** THE DEBT RECONCILIATION: the debt the position's transactions add up to,
 *  and what moved it without the owner's transaction. On a detail page that is
 *  what the rebalance rows cleared (read per row) and the rest, which is other
 *  positions' bad debt added through the debt index. */
function debtReconciliationRows(v: FxPositionView, rows?: FxRebalanceRows): PositionPanelRow[] {
  const taken = socializedTaken(rows);
  const cleared = taken?.debt ?? null;
  const impliedTip =
    "The debt this position's transactions add up to: the sum of every debt move its events carry, from the pool's deploy block. The pool's settled figure above is the true debt; the gap between the two is what the pool moved.";
  const movedTip =
    "The part of the debt the pool moved with no transaction of this position's: rebalances and redemptions that cleared it, write-offs, and other positions' bad debt added through the pool's debt index. Each figure is read from the pool before and after the block.";
  if (v.activity.eventCount === 0) {
    // Chain-only position: the contract minted it via a path that emits no
    // Operate, so there is nothing to reconcile against.
    return [
      {
        id: "recorded-events",
        label: "Recorded events",
        value: (
          <>
            <PanelFigure>none</PanelFigure>: this position was created by a path that logs nothing; only the pool&apos;s
            current figures describe it
          </>
        ),
        tip: "A chain-only position: the pool minted it by a path that emits no Operate event, so there is no event record to check the pool's figures against.",
      },
    ];
  }
  const implied: PositionPanelRow = {
    id: "debt-implied",
    label: "Transactions add up to",
    value: <Prov info={impliedDebtProv(v.pool)}>{formatCompact(v.impliedDebt.amount)}</Prov>,
    asset: { symbol: "fxUSD", figure: `${formatExact(v.impliedDebt.amount)} fxUSD` },
    tip: impliedTip,
  };
  if (v.settled.debts == null) {
    return [
      {
        ...implied,
        asset: undefined,
        value: (
          <>
            <PanelToken symbol="fxUSD" value={v.impliedDebt.amount}>
              <Prov info={impliedDebtProv(v.pool)}>{formatCompact(v.impliedDebt.amount)}</Prov>
            </PanelToken>
            , awaiting the pool&apos;s figure
          </>
        ),
      },
    ];
  }
  const diff = v.socializedDebt ?? v.impliedDebt.amount - v.settled.debts;
  if (Math.abs(diff) <= 1e-9) return [implied];
  const moved = (value: ReactNode): PositionPanelRow => ({
    id: "debt-moved",
    label: "Moved by the pool",
    value,
    tip: movedTip,
  });
  const n = rows ? new Set(rows.blocks).size : 0;
  const parts = rows?.parts;
  if (parts && parts.badDebt > -0.0005) {
    // One name for the bucket everywhere ("moved by the pool"), and
    // each part that is there named with its figure.
    const items: ReactNode[] = [];
    const span = (p: { firstTs: number; lastTs: number }) => ` (${dateSpan(p.firstTs, p.lastTs)})`;
    if (parts.rebalances && parts.rebalances.debt > 0.0005)
      items.push(
        <span key="reb">
          <PanelToken symbol="fxUSD" value={parts.rebalances.debt}>
            <Prov value={formatExact(parts.rebalances.debt)} info={rebalanceClearedProv(v.pool, parts.rebalances.rows)}>
              <AmountText value={parts.rebalances.debt} format="compact" />
            </Prov>
          </PanelToken>{" "}
          cleared by rebalances{span(parts.rebalances)}
        </span>,
      );
    if (parts.redemptions && parts.redemptions.debt > 0.0005)
      items.push(
        <span key="red">
          <PanelToken symbol="fxUSD" value={parts.redemptions.debt}>
            <Prov
              value={formatExact(parts.redemptions.debt)}
              info={rebalanceClearedProv(v.pool, parts.redemptions.rows, "redemption")}
            >
              <AmountText value={parts.redemptions.debt} format="compact" />
            </Prov>
          </PanelToken>{" "}
          by redemptions{span(parts.redemptions)}
        </span>,
      );
    if (parts.poolLiquidations && parts.poolLiquidations.debt > 0.0005)
      items.push(
        <span key="pliq">
          <PanelToken symbol="fxUSD" value={parts.poolLiquidations.debt}>
            <Prov
              value={formatExact(parts.poolLiquidations.debt)}
              info={rebalanceClearedProv(v.pool, parts.poolLiquidations.rows, "pool-wide liquidation")}
            >
              <AmountText value={parts.poolLiquidations.debt} format="compact" />
            </Prov>
          </PanelToken>{" "}
          by a pool-wide liquidation that repaid{" "}
          <PanelToken symbol="fxUSD" value={parts.poolLiquidations.poolRepaid ?? 0}>
            <AmountText value={parts.poolLiquidations.poolRepaid ?? 0} format="compact" />
          </PanelToken>
          across the pool and wrote off the rest{span(parts.poolLiquidations)}
        </span>,
      );
    if (parts.leftUnpaid > 0.0005)
      items.push(
        <span key="unpaid">
          <PanelToken symbol="fxUSD" value={parts.leftUnpaid}>
            <Prov value={formatExact(parts.leftUnpaid)} info={leftUnpaidProv(v.pool)}>
              <AmountText value={parts.leftUnpaid} format="compact" />
            </Prov>
          </PanelToken>{" "}
          written off at this position&apos;s liquidation
        </span>,
      );
    if (parts.badDebt > 0.0005)
      items.push(
        <span key="bad">
          <PanelToken symbol="fxUSD" value={parts.badDebt}>
            <Prov value={`+${formatExact(parts.badDebt)}`} info={badDebtAddedProv(v.pool)}>
              +<AmountText value={parts.badDebt} format="compact" />
            </Prov>
          </PanelToken>{" "}
          of other positions&apos; bad debt
        </span>,
      );
    return [
      implied,
      moved(
        items.map((it, i) => (
          <span key={i}>
            {i > 0 ? (i === items.length - 1 ? " and " : ", ") : ""}
            {it}
          </span>
        )),
      ),
    ];
  }
  if (cleared != null && rows && cleared > 0) {
    // settled = implied − cleared + other  →  other = cleared − diff
    const other = cleared - diff;
    return [
      implied,
      moved(
        <>
          <PanelToken symbol="fxUSD" value={cleared}>
            <Prov value={formatExact(cleared)} info={rebalanceClearedProv(v.pool, n)}>
              <AmountText value={cleared} format="compact" />
            </Prov>
          </PanelToken>{" "}
          cleared by {rowsNoun(rows)} ({dateSpan(rows.firstTs, rows.lastTs)})
          {Math.abs(other) > 0.005 ? (
            <>
              {" and "}
              <PanelToken symbol="fxUSD" value={Math.abs(other)}>
                <Prov
                  value={`${other > 0 ? "+" : "−"}${formatExact(Math.abs(other))}`}
                  info={otherDebtMovesProv(v.pool)}
                >
                  {other > 0 ? "+" : "−"}
                  <AmountText value={Math.abs(other)} format="compact" />
                </Prov>
              </PanelToken>{" "}
              {other > 0
                ? "of other positions' bad debt"
                : v.everLiquidated
                  ? "left unpaid at liquidation and spread over other positions, net"
                  : "by other pool-wide changes"}
            </>
          ) : null}
        </>,
      ),
    ];
  }
  return [
    implied,
    moved(
      <>
        <PanelToken symbol="fxUSD" value={diff}>
          <Prov
            value={`${diff >= 0 ? "" : "+"}${formatExact(Math.abs(diff))}`}
            info={socializedDebtProv(v.pool, diff >= 0 ? "cleared" : "accrued", v.settled.block)}
          >
            {diff >= 0 ? "" : "+"}
            <AmountText value={Math.abs(diff)} format="compact" />
          </Prov>
        </PanelToken>{" "}
        {diff >= 0 ? "cleared, net (the timeline names each part)" : "of other positions' bad debt"}
      </>,
    ),
  ];
}

const pctLine = (r: number) => `${(r * 100).toFixed(1).replace(/\.0$/, "")}%`;

/** The debt ratio at the oracle's min price, the price the pool judges its
 *  lines at (read at the settled block); null without the price read. */
function minPriceRatio(v: FxPositionView, px: { min: number } | null): number | null {
  const { colls, debts } = v.settled;
  if (!px || colls == null || debts == null || colls <= 0 || px.min <= 0) return null;
  return debts / (colls * px.min);
}

/** Under the debt ratio: redemption and the min price at which this position
 *  reaches each of the pool's lines, each line stated in its stat's tip. The
 *  ratio at the min price is the Debt ratio headline's tip, the anchor price
 *  the Explanation's and the tick a line at the card's foot
 *  (TO-DO-position-card 341). */
function ratioRows(
  v: FxPositionView,
  terms: FxPoolTerms | null,
  px: { anchor: number; min: number; block: number; tick?: number | null; ticksAbove?: number | null } | null,
): PositionPanelRow[] {
  const { colls, debts, debtRatio } = v.settled;
  if (colls == null || debts == null || debtRatio == null || colls <= 0 || debtRatio <= 0) return [];
  const anchor = px?.anchor ?? debts / (colls * debtRatio);
  const sym = v.normalizedSymbol;
  const fall = (p: number, from: number) => `−${((1 - p / from) * 100).toFixed(1)}%`;
  const minRatio = minPriceRatio(v, px);

  const lines: PositionPanelRow[] = [];
  if (px?.tick != null && terms) {
    lines.push({
      id: "redemption",
      label: "Redemption",
      value: terms.redeemAllowed ? (
        "open now"
      ) : (
        <>
          <PanelFigure>closed now</PanelFigure> (opens only while fxUSD trades below its peg)
        </>
      ),
      tip: "Whether the pool lets fxUSD be redeemed for collateral now. Redemption takes from the highest-ratio ticks first.",
    });
  }
  if (terms) {
    // The pool's two lines, each read from the pool with its receipt.
    const lineFigure = (which: "rebalance" | "liquidate") => (
      <Prov info={poolLineProv(v.pool, which, terms.block, serverReadAt(terms.head, terms.block))}>
        {pctLine(which === "rebalance" ? terms.rebalanceRatio : terms.liquidateRatio)}
      </Prov>
    );
    const basis = px && minRatio != null ? "min" : "anchor";
    const keeper = {
      rebalance: "from which a keeper can rebalance the position's tick",
      liquidation: "from which a keeper can liquidate the position",
    };
    const reachTip = (what: "rebalance" | "liquidation", withLiquidation = false): ReactNode => (
      <>
        The {basis} price at which this position&apos;s LTV reaches the pool&apos;s{" "}
        {lineFigure(what === "rebalance" ? "rebalance" : "liquidate")} {what} line, {keeper[what]}, with the fall from
        today&apos;s.
        {withLiquidation && (
          <>
            {" "}
            Its liquidation line is {lineFigure("liquidate")}, {keeper.liquidation}.
          </>
        )}{" "}
        It holds collateral and debt where they are now; funding keeps taking collateral, which raises this price
        slowly.
      </>
    );
    const pastLine = (): PositionPanelRow => ({
      id: "rebalance-at",
      label: "Rebalances at",
      value: <>at or past the {lineFigure("rebalance")} rebalance line now</>,
      tip: reachTip("rebalance", true),
    });
    if (px && minRatio != null) {
      if (minRatio >= terms.rebalanceRatio) lines.push(pastLine());
      else {
        const rb = debts / (colls * terms.rebalanceRatio);
        const lq = debts / (colls * terms.liquidateRatio);
        lines.push(
          {
            id: "rebalance-at",
            label: "Rebalances at",
            value: (
              <>
                <Prov info={minTriggerPriceProv(v.pool, pctLine(terms.rebalanceRatio), sym)}>
                  <PanelFigure>{formatLiquidationPrice(rb)}</PanelFigure>
                </Prov>{" "}
                min price ({fall(rb, px.min)})
              </>
            ),
            tip: reachTip("rebalance"),
          },
          {
            id: "liquidation-at",
            label: "Liquidates at",
            value: (
              <>
                <Prov info={minTriggerPriceProv(v.pool, pctLine(terms.liquidateRatio), sym)}>
                  <PanelFigure>{formatLiquidationPrice(lq)}</PanelFigure>
                </Prov>{" "}
                min price ({fall(lq, px.min)})
              </>
            ),
            tip: reachTip("liquidation"),
          },
        );
      }
    } else if (debtRatio >= terms.rebalanceRatio) {
      lines.push(pastLine());
    } else {
      const at = anchor * (debtRatio / terms.rebalanceRatio);
      lines.push({
        id: "rebalance-at",
        label: "Rebalances at",
        value: (
          <>
            <Prov info={triggerPriceProv(v.pool, pctLine(terms.rebalanceRatio), sym)}>
              <PanelFigure>{formatLiquidationPrice(at)}</PanelFigure>
            </Prov>{" "}
            anchor price ({fall(at, anchor)})
          </>
        ),
        tip: reachTip("rebalance", true),
      });
    }
  }
  return lines;
}

/** THE COLLATERAL-SIDE RECONCILIATION: funding is charged on collateral (the
 *  pool's collateral index), never on debt, so a funding-only position shows
 *  0 fxUSD socialized on the debt side and its whole funding bill HERE: the
 *  sum of the socialized lane's collateral drift over the position's quiet
 *  stretches (archive getPosition at each of its event boundaries; the
 *  last stretch ends at the same settled sweep the collateral figure comes
 *  from). Present once the intervals have arrived; while a long history is
 *  still being read, the row says how much of the life it covers. */
/** The position's tick and the debt ticks above it, at the card's foot
 *  (TO-DO-position-card 341). */
function FxTickLine({
  v,
  tick,
  ticksAbove,
  block,
}: {
  v: FxPositionView;
  tick: number;
  ticksAbove: number | null;
  block: number;
}) {
  return (
    <p className="text-xs text-rb-500 tabular-nums">
      Tick{" "}
      <Prov info={positionTickProv(v.pool, v.normalizedSymbol, block)} value={String(tick)}>
        #{tick}
      </Prov>{" "}
      ·{" "}
      <Link href={`/ethereum/fx/pools/${v.pool}?tick=${tick}#tick-${v.pool}-${tick}`} className={INLINE_LINK}>
        find it on the pool page
      </Link>
      {ticksAbove == null ? null : ticksAbove === 0 ? (
        <>. No debt tick sits above it: a redemption starts here.</>
      ) : (
        <>
          .{" "}
          <Prov info={ticksAboveProv(v.pool, block)} value={String(ticksAbove)}>
            {ticksAbove.toLocaleString("en-US")}
          </Prov>{" "}
          debt {ticksAbove === 1 ? "tick sits" : "ticks sit"} above it, which a redemption reaches first.
        </>
      )}
    </p>
  );
}

function collateralDriftRow(
  v: FxPositionView,
  drift: FxDriftResult,
  rows?: FxRebalanceRows,
  /** Funding the pool booked inside the position's own transactions
   *  (lib/fx/in-tx-funding.ts): with the drift between them it is the whole
   *  collateral gap. */
  inTx?: FxInTxFunding | null,
): PositionPanelRow | null {
  if (drift.intervals.length === 0) return null;
  const s = summariseFxDrift(drift);
  const taken = s.complete ? socializedTaken(rows) : null;
  const inside = s.complete && inTx && inTx.total > DUST ? inTx : null;
  const between = -s.collsDrift;
  const sym = v.normalizedSymbol;
  // The value is the one figure, what the pool moved in all; the parts behind
  // it, each with its receipt, are the sentence in the row's tip (ui-jobs 381).
  const insideNote = inside ? (
    <>
      {" "}
      (
      <Prov info={lifetimeCollateralDriftProv(v.pool, sym, s.intervals, s.complete, drift.headBlock)}>
        {formatCompact(Math.abs(between))}
      </Prov>{" "}
      {sym} between the transactions and{" "}
      <Prov info={lifetimeInTxFundingProv(v.pool, sym, inTx?.reads ?? 0)}>{formatCompact(Math.abs(inside.total))}</Prov>{" "}
      {sym} inside {inside.rows.length === 1 ? "one of them" : `${inside.rows.length} of them`})
    </>
  ) : null;
  const funding = taken ? between - taken.coll + (inside?.total ?? 0) : null;
  const scope = s.complete
    ? "without a transaction"
    : `over the latest ${s.intervals} stretch${s.intervals === 1 ? "" : "es"} read so far`;
  const prov = lifetimeCollateralDriftProv(v.pool, sym, s.intervals, s.complete, drift.headBlock);
  const row = (total: number, info: Provenance, sentence: ReactNode): PositionPanelRow => ({
    id: "collateral-moved",
    label: "Collateral moved by the pool",
    value: (
      <PanelToken symbol={sym} value={total}>
        <Prov value={`${total < -DUST ? "+" : ""}${formatExact(Math.abs(total))}`} info={info}>
          {total < -DUST ? "+" : ""}
          <AmountText value={Math.abs(total)} format="compact" />
        </Prov>
      </PanelToken>
    ),
    // A history still being read says how much of it the figure covers.
    sub: s.complete ? undefined : scope,
    tip: (
      <>
        Collateral the pool took or added with no transaction of this position&apos;s: funding, which it charges on
        collateral, and tick rebalances. Summed over the quiet stretches between the position&apos;s events, each read
        from the pool at its two ends. <span data-collateral-moved-parts="">{sentence}</span>
      </>
    ),
  });
  // Funding and the rows apart: the rows' blocks read one by one, funding the
  // remainder of the drift (never below zero; if it is, the row keeps the
  // two together).
  if (taken && rows && funding != null && funding >= -DUST && Math.abs(s.collsDrift) > DUST) {
    const n = rows.blocks.length;
    return row(
      between + (inside?.total ?? 0),
      inside ? lifetimeCollateralMovedProv(v.pool, sym, drift.headBlock) : prov,
      <>
        {rowsNoun(rows).replace(/^./, (c) => c.toUpperCase())} took{" "}
        <Prov value={formatExact(Math.abs(taken.coll))} info={socializedCollTakenProv(v.pool, sym, n)}>
          <AmountText value={Math.abs(taken.coll)} format="compact" />
        </Prov>{" "}
        {sym} and funding took <Prov info={fundingTakenProv(v.pool, sym)}>{formatCompact(Math.abs(funding))}</Prov>{" "}
        {sym}
        {insideNote}.
      </>,
    );
  }
  if (Math.abs(s.collsDrift) <= DUST && !inside) {
    return row(0, prov, <>Nothing moved by funding or rebalances {scope}.</>);
  }
  if (inside) {
    return row(
      between + inside.total,
      lifetimeCollateralMovedProv(v.pool, sym, drift.headBlock),
      <>Funding and rebalances took it{insideNote}.</>,
    );
  }
  return row(
    between,
    prov,
    <>
      Funding and rebalances {s.collsDrift < 0 ? "took" : "added"} it {scope}.
    </>,
  );
}

/** The settled collateral in USD. On the detail page it is valued at the
 *  anchor price of the settled block (read with the min leg beside it), so
 *  the debt divided by it is the debt ratio. Where no anchor read stands there
 *  is no figure, and the cell says so. The wallet page's card states no
 *  dollar figure. */
function collateralUsd(
  v: FxPositionView,
  anchor: { anchor: number; block: number } | null,
  /** The anchor read is still on its way: no figure yet, and no word. */
  waiting: boolean,
): ReactNode | null {
  if (waiting || v.settled.colls == null || v.settled.colls <= 0) return null;
  // The shown product at the anchor leg, its receipt naming it and its block.
  const r = fxPositionCollUsd(v, anchor);
  if (!r) return <span className="text-xs font-normal text-rb-500">{FX_NO_ANCHOR}</span>;
  return (
    <Prov info={r.prov}>
      <span className="font-bold text-green-400">{formatUsdValue(r.usd)}</span>
    </Prov>
  );
}

export interface FxPositionCardProps {
  v: FxPositionView;
  /** `detail` on the position page, `listing` inside a listing row. */
  surface: "detail" | "listing";
  /** The card's Explanation section (narration describing the position NOW). */
  explanation?: ReactNode;
  /** The per-interval socialized drift (the position page's fetch): gives the
   *  panel its collateral reconciliation row. */
  drift?: FxDriftResult | null;
  /** The detail page's rebalance rows: the debt rows split what they
   *  cleared from the rest. */
  rebalanceRows?: FxRebalanceRows;
  /** Funding booked inside the position's own transactions. */
  inTxFunding?: FxInTxFunding | null;
  /** Lines at the foot of the card (the holder, the loans this NFT has
   *  carried). */
  bodyExtra?: ReactNode;
  /** The card ⋮'s export shapes (Copy position, Markdown, CSV). */
  exports?: PositionCardExports | null;
}

/** The card's two reads, detail page only: the pool's terms, and the oracle's
 *  legs with the position's tick at the settled block. `settled`: the read has
 *  answered, a miss with no value. */
export interface FxCardReads {
  terms: { value: FxPoolTerms | null; settled: boolean };
  prices: { value: FxStateAt | null; settled: boolean };
}

export function useFxCardReads(v: FxPositionView, detail: boolean): FxCardReads {
  return {
    terms: useFxPoolTermsRead(detail ? v.pool : null),
    prices: useFxPricesAtRead(v.pool, v.positionId, detail && v.status === "open" ? v.settled.block : null, true),
  };
}

/** The oracle's legs at the settled block, where both were read. */
export function fxCardPrices(v: FxPositionView, pxRead: FxStateAt | null) {
  return pxRead?.anchorPrice != null && pxRead.minPrice != null && v.settled.block != null
    ? {
        anchor: Number(pxRead.anchorPrice) / 1e18,
        min: Number(pxRead.minPrice) / 1e18,
        block: v.settled.block,
        tick: pxRead.tick ?? null,
        ticksAbove: pxRead.ticksAbove ?? null,
      }
    : null;
}

export function useFxCardSlots(props: FxPositionCardProps): PositionCardSlots {
  return fxCardSlots(props, useFxCardReads(props.v, props.surface === "detail"));
}

export function fxCardSlots(
  { v: given, surface, explanation, drift, rebalanceRows, inTxFunding, bodyExtra, exports }: FxPositionCardProps,
  { terms: { value: terms }, prices: pxState }: FxCardReads,
): PositionCardSlots {
  const detail = surface === "detail";
  const poolMeta = FX_POOLS[given.pool];
  const pxRead = pxState.value;
  const px = fxCardPrices(given, pxRead);
  const v = fxAtAnchor(given, px?.anchor);

  const closed = v.status === "closed";
  // Pre-sweep rows: the settled read has not landed, so the lifecycle is not
  // asserted either way.
  const status: PositionCardStatus | null = closed
    ? fxEndedLiquidated(v)
      ? { word: "Liquidated", tone: "danger" }
      : { word: "Closed", tone: "muted" }
    : v.status === "unknown"
      ? { word: "Unsettled", tone: "caution" }
      : null;

  // The detail page draws the owner on the wallet row above the card
  // (ui-jobs 228); the listing card keeps it.
  // The position's name (ui-jobs 703): the pool's token and the position id.
  const name = positionName({ market: poolMeta.tokenSymbol, noun: POSITION_NOUN.fx, id: v.positionId });
  // The pool and the position as the tag on both surfaces (ui-jobs 807).
  const tag = <ListingTag market={poolMeta.tokenSymbol} id={v.positionId} />;
  // The listing keeps the owner on the left.
  const identity = detail ? undefined : v.owner ? (
    <WalletPill wallet={v.owner} ensName={null} filterProtocol="fx" bookmark />
  ) : (
    <span className="text-xs font-normal tabular-nums text-rb-400">{short(v.owner)}</span>
  );

  const counters = {
    lastActivityAt: v.activity.lastTs,
    // The summary's eventCount is operates + liquidations; the shared pill
    // claims "excludes liquidations", so the liquidations come off here —
    // the liquidations have a badge beside it.
    eventCount: v.activity.eventCount - v.liquidationCount,
    liquidationCount: v.liquidationCount,
    ...(detail ? { liquidationRule: FX_LIQUIDATION_RULE, order: "age-last" as const } : {}),
  };
  const common = { status, identity, tag, counters, name };

  // Settled getPosition read: NORMALIZED units, labeled with the normalized
  // symbol (stETH-equivalent on the wstETH pool), never the deposit token's.
  const collateralValue =
    v.settled.colls != null ? (
      <Prov info={settledCollateralProv(v.pool, v.normalizedSymbol, v.settled.block, v.settled.basis)}>
        <AssetAmount
          value={v.settled.colls}
          symbol={v.normalizedSymbol}
          exact={formatUnitsExact(v.settled.collsRaw, 18)}
        />
      </Prov>
    ) : null;
  const debtValue =
    v.settled.debts != null ? (
      <Prov info={settledDebtProv(v.pool, v.settled.block, v.settled.basis)}>
        <AssetAmount value={v.settled.debts} symbol="fxUSD" exact={formatUnitsExact(v.settled.debtsRaw, 18)} />
      </Prov>
    ) : null;

  // The collateral and debt reconciliation rows, in panel order.
  const driftRow = detail && drift ? collateralDriftRow(v, drift, rebalanceRows, inTxFunding) : null;
  const debtRows = detail ? debtReconciliationRows(v, rebalanceRows) : [];

  const minRatio = minPriceRatio(v, px);
  let heads: PositionCardHead[];
  let outcome: PositionCardOutcome | undefined;
  if (closed) {
    // Closed: the settled lane has emptied, so the heads carry the settled
    // zeros (there is no peak aggregate on the summary) and the reconciliation
    // rows sit in the closed card's panel: a closed position's
    // implied-vs-settled gap is the socialized burn / write-off story.
    heads = [
      {
        id: "final-collateral",
        label: CARD_VOCAB.finalCollateral,
        value: collateralValue,
      },
      {
        id: "final-debt",
        label: CARD_VOCAB.finalDebt,
        value: debtValue,
      },
    ];
    outcome = {
      word: fxEndedLiquidated(v) ? "Liquidated" : "Closed",
      dates: v.activity.lastTs ? [{ at: v.activity.lastTs }] : undefined,
    };
  } else {
    heads = [
      {
        id: "collateral",
        label: CARD_VOCAB.collateral,
        ...(v.poolSymbol !== v.normalizedSymbol
          ? { labelTip: fxCollateralUnitTip(v.poolSymbol, v.normalizedSymbol) }
          : {}),
        tier: "amount",
        value: collateralValue,
        usd: detail ? collateralUsd(v, fxAnchorOf(pxRead, v.settled.block), !pxState.settled) : null,
      },
      // fxUSD is not pinned to a dollar, so the debt carries no USD line.
      { id: "debt", label: CARD_VOCAB.debt, tier: "amount", value: debtValue },
      {
        id: "debt-ratio",
        label: "LTV",
        labelTip: (
          <>
            The position&apos;s debt divided by its collateral&apos;s value at the oracle&apos;s anchor price,{" "}
            {v.settled.basis === "event"
              ? "both at the position's newest event."
              : "read from the pool in the same settled sweep."}
            {px && minRatio != null && (
              <>
                {" "}
                The pool judges its lines at the oracle&apos;s min price,{" "}
                <Prov info={oracleLegAtProv(v.pool, "min", v.normalizedSymbol, px.block)}>
                  {formatLiquidationPrice(px.min)}
                </Prov>
                , where the ratio is <Prov info={minRatioProv(v.pool, px.block)}>{(minRatio * 100).toFixed(1)}%</Prov>.
              </>
            )}
          </>
        ),
        // getPositionDebtRatio, 0–1 scaled to a percentage: the pool's own
        // risk figure.
        value:
          v.settled.debtRatio != null ? (
            <Prov info={settledDebtRatioProv(v.pool, v.settled.block, v.settled.basis)}>
              {(v.settled.debtRatio * 100).toFixed(1)}%
            </Prov>
          ) : null,
      },
    ];
  }

  if (!detail) return { ...common, heads, surface: "listing", menu: null, outcome };

  const tickLine =
    !closed && px?.tick != null ? (
      <FxTickLine v={v} tick={px.tick} ticksAbove={px.ticksAbove} block={px.block} />
    ) : null;
  const detailCommon = {
    ...common,
    heads,
    surface: "detail" as const,
    explainer: { body: explanation ?? null },
    learnMore: closed
      ? fxPositionContent({ status: fxEndedLiquidated(v) ? "liquidated" : "closed", pool: poolMeta.tokenSymbol, terms })
      : fxPositionContent({
          status: "open",
          pool: poolMeta.tokenSymbol,
          terms,
          colls: v.settled.colls,
          normalizedSymbol: v.normalizedSymbol,
        }),
    menu: {
      leading: () => (
        <FxMenuRows
          positionId={v.positionId}
          nftUrl={`https://opensea.io/item/ethereum/${poolMeta.address}/${v.positionId}`}
          pagePath={`/ethereum/fx/${fxPositionSlug(v.pool, v.positionId)}`}
        />
      ),
      exports: exports ?? undefined,
    },
    foot:
      bodyExtra || tickLine ? (
        <div className="mt-3 border-t border-rb-300/40 pt-3 dark:border-rb-700/40">
          {tickLine}
          {bodyExtra}
        </div>
      ) : undefined,
  };
  if (outcome)
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      ...detailCommon,
      outcome,
      panel: [[...(driftRow ? [driftRow] : []), ...debtRows], []],
    };

  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...detailCommon,
    outcome: undefined,
    panel: [[...(driftRow ? [driftRow] : []), ...debtRows], ratioRows(v, terms, px)],
  };
}

export function FxPositionCard(props: FxPositionCardProps) {
  return <PositionCard slots={useFxCardSlots(props)} />;
}

/** Build a card view from the listing summary row (identity: the summary
 *  already carries the settled + implied lanes the card asserts). */
export function viewFromSummary(s: FxPositionSummary): FxPositionView {
  return s;
}
