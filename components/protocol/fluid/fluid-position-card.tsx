"use client";

// Fluid position card — the NFT-keyed analog of the MakerDAO vault card, as a
// slot builder for the shared position card (rails-ops TO-DO-position-card
// 322): `fluidCardSlots` turns the position's view and the page's live
// resolver read into one `PositionCardSlots` object, and `PositionCard`
// (components/shared/position-card.tsx) draws it in a wallet's listing row. The
// position page's overview reads the same slots (fluid-first-view.tsx).
//
// A Fluid position is a factory-minted ERC721 living in ONE vault (one
// collateral/debt pair), so the card carries two figures — and TWO
// deliberately distinguishable lanes behind them. The settled overlay (the
// vault resolver's own math at a stamped block: liquidations + accrued
// interest applied) is the primary figure when present; the Σ replay lane
// (operate deltas + liquidation attributions, interest-blind between events)
// is the fallback, and each lane's provenance names its basis. The Σ replay
// rides in the panel as "from events". Smart-vault legs have no ERC20 symbol
// (the "token" is a Fluid DEX pool) — they render as shares; no USD is
// asserted at this depth.

import { digitsOf, digitsSum, figureReceipt, negated } from "@/lib/shared/figure-receipt";
import { ListingTag } from "@/components/shared/listing-tag";
import { positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import {
  PositionCard,
  type PositionCardHead,
  type PositionCardSlots,
  type PositionCardStatus,
  type PositionPanelRow,
} from "@/components/shared/position-card";
import { AssetAmount } from "@/components/shared/asset-amount";
import { WalletPill } from "@/components/shared/wallet-pill";
import { Prov } from "@/components/shared/provenance";
import { settledNowProv, positionSigmaProv, peakLegProv, accruedInterestProv } from "@/lib/fluid/event-provenance";
import { fluidLegHolds } from "@/lib/fluid/explainer-clauses";
import {
  fluidRatioProv,
  liveSettledProv,
  vaultConfigProv,
  fluidLiqPriceProv,
  fluidRoomProv,
  liveBorrowRateProv,
} from "@/lib/fluid/live-provenance";
import { fluidRoom } from "@/lib/fluid/room";
import { pct } from "@/components/shared/ratio-bar";
import { fluidPositionContent } from "@/lib/fluid/position-content";
import { AmountUnread } from "@/components/shared/not-loaded";
import {
  fluidHeldNow,
  fluidLegAddress,
  fluidUnread,
  fluidUnscaled,
  FLUID_UNNAMED,
  pairLabel,
  poolShareLabel,
  vaultKindLabel,
} from "@/lib/fluid/asset-catalog";
import { fluidNotReadSince } from "@/lib/fluid/live-view";
import { formatNumber, formatExact } from "@/lib/utils/format";
import { CARD_VOCAB } from "@/lib/shared/card-vocab";
import type { FluidPositionSummary } from "@/lib/sources/api/fluid-positions";
import { serverReadOf } from "@/lib/shared/server-head-read";
import type { FluidPositionChainResponse } from "@/lib/api/fetch-fluid-position";
import { AmountText } from "@/components/shared/amount-text";
import { TokenFigure } from "@/components/shared/token-figure";
import { PanelFigure } from "@/components/shared/position-card-panel";

export interface FluidPositionView {
  nftId: string;
  /** The vault contract (the collateral/debt pair this position lives in). */
  vault: string;
  /** Display pair, e.g. "wstETH / USDC" (smart legs read "DEX shares"). */
  pair: string;
  vaultKindLabel: string;
  supplySymbol: string | null;
  borrowSymbol: string | null;
  /** A smart leg's DEX pool composition from the indexed roster — names the
   *  shares on listing rows, where no chain read runs. */
  supplyPoolPair: [string, string] | null;
  borrowPoolPair: [string, string] | null;
  status: "open" | "closed";
  wasLiquidated: boolean;
  /** FluidPositionSummary's: a closed position's word. */
  lastLifeLiquidated: boolean;
  /** The engine itself emptied the position (vs sweeps in the record that the
   *  owner later closed out) — keys the terminal pane's closure attribution. */
  fullyLiquidated: boolean;
  /** Σ replay lane (operate deltas + liquidation attributions), human-readable. */
  colNet: string;
  debtNet: string;
  /** Settled overlay at the stamped block (resolver truth: liquidations +
   *  accrued interest applied) — null when the worker hasn't refreshed it. */
  settled: { supply: string; borrow: string; updatedBlock: number | null } | null;
  /** FluidPositionSummary's: no read since the last event. */
  unread?: boolean;
  lastBlockNumber?: number | null;
  owner: string | null;
  eventCount: number;
  /** Distinct transactions of the position's own (sweeps excluded) — what the
   *  meta's title asserts; eventCount includes the sweeps done TO it. */
  txCount: number;
  liquidationCount: number;
  /** Highest recorded per-leg amounts (closed cards). */
  peakCol: string;
  peakDebt: string;
  /** Which lane the peaks come from — see FluidPositionSummary.peakBasis. */
  peakBasis: "chain" | "events";
  lastActivityAt: number | null;
}

/** A leg's display name, by lane: the API symbol, else the pool pair the
 *  chain read names (a smart leg's shares said as what they are shares OF),
 *  else the indexed roster's pool pair — the listing lane, where no chain
 *  read runs — else bare shares. */
export function fluidLegName(
  v: FluidPositionView,
  side: "supply" | "borrow",
  chain?: FluidPositionChainResponse | null,
): string {
  const sym = side === "supply" ? v.supplySymbol : v.borrowSymbol;
  // The chain read names a TOKEN leg the index left blank too (its ERC-20
  // meta rides the same resolver call), not only the smart legs' pools.
  const chainSym = chain && chain.found ? (side === "supply" ? chain.supplySymbol : chain.borrowSymbol) : null;
  const pool = chain && chain.found ? (side === "supply" ? chain.supplyPoolPair : chain.borrowPoolPair) : null;
  const rosterPool = side === "supply" ? v.supplyPoolPair : v.borrowPoolPair;
  const named = sym === FLUID_UNNAMED[side] ? null : sym;
  return named ?? chainSym ?? sym ?? poolShareLabel(pool) ?? poolShareLabel(rosterPool) ?? "DEX shares";
}

/** The pair as the detail surfaces say it — pool-named smart legs included. */
export function fluidPairText(v: FluidPositionView, chain?: FluidPositionChainResponse | null): string {
  return `${fluidLegName(v, "supply", chain)} / ${fluidLegName(v, "borrow", chain)}`;
}

/** One leg's figure, by lane strength: the page's LIVE resolver read at head
 *  when it landed, the worker's stamped settled overlay next, the Σ replay
 *  last — each wrapped in the provenance that names its basis. Null (a dash)
 *  where the leg holds nothing; "—" with why where no read has reached the
 *  position since its last event. */
function legFigure(v: FluidPositionView, side: "supply" | "borrow", chain?: FluidPositionChainResponse | null) {
  const sym = fluidLegName(v, side, chain);
  const live = chain && chain.found && !chain.chainStale ? chain : null;
  const exact = live != null ? (side === "supply" ? live.supplyExact : live.borrowExact) : fluidHeldNow(v, side);
  if (fluidUnscaled(exact))
    return <AmountUnread tokens={fluidUnread(sym)} why={live ? undefined : fluidNotReadSince(v)} />;
  const amount = Number(exact);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const prov =
    live != null
      ? liveSettledProv(side, sym, live.blockNumber, serverReadOf(live))
      : v.settled
        ? settledNowProv(
            side,
            sym,
            v.settled.updatedBlock,
            v.settled.updatedBlock != null && v.settled.updatedBlock === v.lastBlockNumber,
          )
        : positionSigmaProv(side, sym);
  return (
    <Prov info={prov}>
      <AssetAmount value={amount} symbol={sym} address={fluidLegAddress(sym)} exact={exact} />
    </Prov>
  );
}

const SIGMA_TIP =
  "What the position's recorded operations and liquidation attributions add up to, before interest. The headline is the vault's settled figure, which includes the interest.";

/** A panel row for the Σ replay of one leg, beside the settled headline: the
 *  events' sum, and the gap between the two lanes stated as the interest it
 *  is (the replay carries every operate and liquidation amount and no
 *  interest). The gap is read off the same two figures the card shows; it
 *  drops when it rounds to nothing at the displayed precision (a smart leg's
 *  share count accrues none) or runs negative. Null where the card has no
 *  settled figure to set it against. */
function sigmaRow(
  v: FluidPositionView,
  side: "supply" | "borrow",
  chain?: FluidPositionChainResponse | null,
): PositionPanelRow | null {
  const live = chain && chain.found && !chain.chainStale ? chain : null;
  if (!v.settled && !live) return null;
  const sym = fluidLegName(v, side, chain);
  const sigma = side === "supply" ? v.colNet : v.debtNet;
  const row = {
    id: `events-${side === "supply" ? "collateral" : "debt"}`,
    label: side === "supply" ? "Collateral from events" : "Debt from events",
    tip: SIGMA_TIP,
  };
  if (fluidUnscaled(sigma)) return { ...row, value: <AmountUnread tokens={fluidUnread(sym)} /> };
  const n = Number(sigma);
  if (!Number.isFinite(n) || n <= 0) return null;
  const held =
    live != null
      ? side === "supply"
        ? live.supplyExact
        : live.borrowExact
      : side === "supply"
        ? v.settled?.supply
        : v.settled?.borrow;
  const headline = Number(held);
  const gap = Number.isFinite(headline) ? headline - n : NaN;
  const showGap = Number.isFinite(gap) && gap > 0 && formatNumber(gap) !== "0";
  const net = figureReceipt(positionSigmaProv(side, sym), n, digitsSum([sigma]));
  // Both balances are strings, so their difference is in full.
  const grown = figureReceipt(
    accruedInterestProv(side, sym, { settled: held, events: sigma }),
    gap,
    digitsOf(gap, digitsSum([held, negated(sigma)])),
  );
  const sigmaFig = (
    <TokenFigure symbol={sym} address={fluidLegAddress(sym)} figure={`${net.value} ${sym}`}>
      <Prov {...net}>
        <AmountText value={n} format="compact" />
      </Prov>
    </TokenFigure>
  );
  return {
    ...row,
    value: showGap ? (
      <>
        {sigmaFig} +{" "}
        <TokenFigure symbol={sym} address={fluidLegAddress(sym)} figure={`${grown.value} ${sym}`}>
          <Prov {...grown}>
            <AmountText value={gap} format="compact" />
          </Prov>
        </TokenFigure>{" "}
        interest
      </>
    ) : (
      sigmaFig
    ),
  };
}

export interface FluidPositionCardProps {
  v: FluidPositionView;
  /** `detail` for the position page's overview (receipts, panel); `listing` in a row. */
  surface?: "detail" | "listing";
  /** The page's live resolver read — upgrades the leg figures from the
   *  worker's stamped overlay to the head-block settled state, and brings the
   *  Position ratio headline and the panel's risk rows. */
  chain?: FluidPositionChainResponse | null;
  /** The live read is still out: the Position ratio head waits for it. */
  chainPending?: boolean;
}

/** Fluid's slots for the shared position card: the headlines, the panel, the
 *  tag and the counters, from the position's view and the page's live
 *  resolver read. */
export function fluidCardSlots({
  v,
  surface = "listing",
  chain = null,
  chainPending = false,
}: FluidPositionCardProps): PositionCardSlots {
  const detail = surface === "detail";
  const pairText = fluidPairText(v, chain);
  // The position's name (ui-jobs 703): the pair and the NFT id.
  const name = positionName({ market: pairText, noun: POSITION_NOUN.fluid, id: v.nftId });
  // The pair and the NFT id as the tag on both surfaces (ui-jobs 807); the
  // vault kind after it, a label the figures do not carry (ui-jobs 270 item
  // 6). The listing names the owner first; the position page's wallet row
  // names the owner.
  const kind = <span className="text-xs font-normal tabular-nums text-rb-400">{v.vaultKindLabel}</span>;
  const identity = detail ? (
    kind
  ) : (
    <span className="contents">
      {v.owner ? (
        <WalletPill wallet={v.owner} ensName={null} filterProtocol="fluid" bookmark />
      ) : (
        <span className="font-normal tabular-nums text-rb-400">—</span>
      )}
      {kind}
    </span>
  );
  const tag = <ListingTag market={pairText} id={v.nftId} />;
  const counters = {
    lastActivityAt: v.lastActivityAt,
    eventCount: v.txCount,
    liquidationCount: v.liquidationCount,
    ...(detail ? { order: "age-last" as const } : {}),
  };
  const closed = v.status === "closed";
  const status: PositionCardStatus | null = closed
    ? v.lastLifeLiquidated
      ? { word: "Liquidated", tone: "danger" }
      : { word: "Closed", tone: "muted" }
    : null;
  const common = { status, identity, tag, counters, name };

  if (closed) {
    // The settled figures have gone to zero, so the headline is what each leg
    // held at its height: the per-leg MAX of the rows' settled balances (the
    // replay's while a row is unread; no USD).
    const peakCol = Number(v.peakCol);
    const peakDebt = Number(v.peakDebt);
    const colName = fluidLegName(v, "supply", chain);
    const debtName = fluidLegName(v, "borrow", chain);
    const peakCoords = { vault: v.vault, pairLabel: pairText, nftId: v.nftId };
    const heads: PositionCardHead[] = [
      {
        id: "peak-collateral",
        label: CARD_VOCAB.peakCollateral,
        value: fluidUnscaled(v.peakCol) ? (
          <AmountUnread tokens={fluidUnread(colName)} />
        ) : Number.isFinite(peakCol) && peakCol > 0 ? (
          <Prov info={peakLegProv("supply", colName, peakCoords, v.peakBasis)}>
            <AssetAmount value={peakCol} symbol={colName} address={fluidLegAddress(colName)} exact={v.peakCol} />
          </Prov>
        ) : null,
      },
      {
        id: "peak-debt",
        label: CARD_VOCAB.peakDebt,
        value: fluidUnscaled(v.peakDebt) ? (
          <AmountUnread tokens={fluidUnread(debtName)} />
        ) : Number.isFinite(peakDebt) && peakDebt > 0 ? (
          <Prov info={peakLegProv("borrow", debtName, peakCoords, v.peakBasis)}>
            <AssetAmount value={peakDebt} symbol={debtName} address={fluidLegAddress(debtName)} exact={v.peakDebt} />
          </Prov>
        ) : null,
      },
    ];
    const outcome = {
      word: status?.word ?? "Closed",
      dates: v.lastActivityAt != null ? [{ at: v.lastActivityAt }] : undefined,
      footnote:
        Number.isFinite(peakCol) && peakCol > 0 && Number.isFinite(peakDebt) && peakDebt > 0 ? (
          <div className="text-xs text-rb-500 mt-0.5">each peak at its own date</div>
        ) : undefined,
    };
    if (!detail) return { ...common, surface: "listing", menu: null, heads, outcome };
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      ...common,
      surface: "detail",
      heads,
      outcome,
      explainer: { body: null },
      learnMore: fluidPositionContent({
        status: "closed",
        liquidated: v.lastLifeLiquidated,
        peakBasis: v.peakBasis,
      }),
      menu: null,
    };
  }

  const live = chain && chain.found && !chain.chainStale ? chain : null;
  // One rule with the pane below (fluidLegHolds): ε on the Σ replay, `> 0` on a
  // chain figure, so the card and the prose can never disagree about the debt.
  const hasDebt =
    live != null
      ? fluidLegHolds(live.borrow, "chain")
      : fluidUnscaled(fluidHeldNow(v, "borrow")) ||
        fluidLegHolds(fluidHeldNow(v, "borrow"), v.settled ? "chain" : "flows");

  // Position ratio: debt ÷ (collateral × the vault oracle's liquidate price),
  // the engine's own figure. Only with live debt against live collateral.
  const riskLive =
    live != null &&
    !live.isEmpty &&
    live.ratio != null &&
    live.borrow > 0 &&
    live.supply > 0 &&
    live.oraclePriceLiquidateDebtPerCol != null
      ? live
      : null;
  const colName = fluidLegName(v, "supply", chain);
  const debtName = fluidLegName(v, "borrow", chain);

  const heads: PositionCardHead[] = [
    { id: "collateral", label: CARD_VOCAB.collateral, tier: "amount", value: legFigure(v, "supply", chain) },
    { id: "debt", label: CARD_VOCAB.debt, tier: "amount", value: legFigure(v, "borrow", chain) },
  ];
  if (riskLive) {
    heads.push({
      id: "position-ratio",
      label: "Debt to collateral ratio",
      labelTip:
        "Debt divided by collateral at the vault oracle's liquidate price, the figure Fluid's liquidation engine compares with the vault's risk lines.",
      value: (
        <Prov info={fluidRatioProv(colName, debtName, riskLive, pairText, serverReadOf(riskLive))}>
          {pct(riskLive.ratio!)}
        </Prov>
      ),
    });
  } else if (detail && chainPending && hasDebt) {
    // The third slot waits for the read to land, so the row does not jump.
    heads.push({ id: "position-ratio", label: "Debt to collateral ratio", value: null, pending: true });
  }

  if (!detail) return { ...common, surface: "listing", menu: null, heads };

  const left = [sigmaRow(v, "supply", chain), sigmaRow(v, "borrow", chain)].filter(
    (r): r is PositionPanelRow => r != null,
  );
  const right: PositionPanelRow[] = [];
  // The rate needs no price from the vault's oracle.
  if (live != null && !live.isEmpty && live.borrow > 0 && live.borrowRatePct != null) {
    right.push({
      id: "borrow-rate",
      label: "Borrow rate",
      tip: "The vault's current borrow rate, annual, read from the vault on chain at the latest block. It floats with how heavily the vault is used.",
      value: (
        <Prov info={liveBorrowRateProv(live.vault, pairText, serverReadOf(live))}>
          {live.borrowRatePct.toFixed(2)}%
        </Prov>
      ),
    });
  }
  if (riskLive) {
    // Headroom to the borrow gate, in the debt leg's unit (token or shares;
    // dimensionally sound either way: price is debt-leg per col-leg).
    const headroom = fluidRoom(riskLive);
    const colSym = riskLive.supplySymbol ?? poolShareLabel(riskLive.supplyPoolPair) ?? "DEX shares";
    const debtSym = riskLive.borrowSymbol ?? poolShareLabel(riskLive.borrowPoolPair) ?? "DEX shares";
    right.push({
      id: "borrow-room",
      label: "Room to borrow",
      tip: "How much more debt the position can take before it reaches the vault's collateral factor, where Fluid stops lending. Read from the vault on chain at the latest block.",
      ...(headroom == null
        ? { value: null, unavailable: true as const }
        : {
            value: (
              <>
                <TokenFigure
                  symbol={debtSym}
                  address={fluidLegAddress(debtSym)}
                  figure={`${formatExact(headroom)} ${debtSym}`}
                >
                  <Prov
                    {...figureReceipt(
                      fluidRoomProv(colSym, debtSym, riskLive, pairText, serverReadOf(riskLive)),
                      headroom,
                    )}
                  >
                    <AmountText value={headroom} format="compact" />
                  </Prov>
                </TokenFigure>{" "}
                to the{" "}
                <Prov
                  info={vaultConfigProv(
                    "Collateral factor (borrow gate)",
                    "collateralFactor",
                    riskLive.vault,
                    pairText,
                    serverReadOf(riskLive),
                  )}
                >
                  <PanelFigure>{pct(riskLive.collateralFactor)}</PanelFigure>
                </Prov>{" "}
                collateral factor
              </>
            ),
          }),
    });
    right.push({
      id: "liquidates-above",
      label: "Liquidation threshold",
      tip: "The ratio above which Fluid can liquidate the position, read from the vault's settings on chain at the latest block.",
      value: (
        <Prov
          info={vaultConfigProv(
            "Liquidation threshold",
            "liquidationThreshold",
            riskLive.vault,
            pairText,
            serverReadOf(riskLive),
          )}
        >
          {pct(riskLive.liquidationThreshold)}
        </Prov>
      ),
    });
  }

  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...common,
    surface: "detail",
    heads,
    panel: [left, right],
    explainer: { body: null },
    learnMore: fluidPositionContent({ status: "open", hasDebt }),
    menu: null,
  };
}

/** The Fluid position card: its slots, drawn by the shared card. */
export function FluidPositionCard(props: FluidPositionCardProps) {
  return <PositionCard slots={fluidCardSlots(props)} />;
}

/** Build a card view from the listing summary row. */
export function viewFromSummary(s: FluidPositionSummary): FluidPositionView {
  return {
    nftId: s.nftId,
    vault: s.vault,
    pair: pairLabel(s.supplySymbol, s.borrowSymbol, s.supplyPoolPair, s.borrowPoolPair),
    vaultKindLabel: vaultKindLabel(s.vaultType),
    supplySymbol: s.supplySymbol,
    borrowSymbol: s.borrowSymbol,
    supplyPoolPair: s.supplyPoolPair ?? null,
    borrowPoolPair: s.borrowPoolPair ?? null,
    status: s.status,
    wasLiquidated: s.wasLiquidated,
    lastLifeLiquidated: s.lastLifeLiquidated,
    fullyLiquidated: s.fullyLiquidated,
    colNet: s.colNet,
    debtNet: s.debtNet,
    settled: s.settled,
    lastBlockNumber: s.lastBlockNumber,
    unread: s.unread,
    owner: s.owner,
    eventCount: s.eventCount,
    txCount: s.txCount,
    liquidationCount: s.liquidationCount,
    peakCol: s.peakCol,
    peakDebt: s.peakDebt,
    peakBasis: s.peakBasis,
    lastActivityAt: s.lastActivityAt,
  };
}
