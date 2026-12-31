"use client";

// Compound V3 (Comet) position card: the family's slots for the shared
// position card (components/shared/position-card.tsx, rails-ops
// TO-DO-position-card 322). `useCompoundCardSlots` builds them from the card
// view and the page's live Comet read; `CompoundPositionCard` draws them.
//
// A Comet position is single-base / multi-collateral: ONE signed base balance
// (+ lent, earns the supply rate; − borrowed, pays the borrow rate) plus N
// non-earning collateral assets. The base is decomposed by sign onto the
// ledger's sides: a net lender's base sits on the supply side ("Lent", with
// any collateral), a borrower's on the debt side as a positive magnitude.
//
//   heads   Collateral (or Lent): the side's oracle-USD total with its asset
//           cluster, or the token lines where any leg is unpriced; Debt: the
//           borrowed base with its USD beneath; Borrowing limit used (a
//           borrower, from the Comet read).
//   panel   left: one row per supply line (each collateral asset with its
//           share of the side's value, the lent base); right: room to borrow,
//           the absorb line and the share of it reached, the drop to it, the
//           block the balance was read at.
//   closed  the highest recorded supply and debt, and the Outcome.

import { peakSince } from "@/lib/shared/peak-since";
import { compoundSideUsd } from "@/lib/compound/comet-usd";
import type { CometPriceFactor } from "@/lib/compound/comet-usd";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { positionName } from "@/lib/shared/position-name";
import { ListingTag } from "@/components/shared/listing-tag";
import { useState, type ReactNode } from "react";
import { Link2 } from "lucide-react";
import {
  PositionCard,
  type PositionCardHead,
  type PositionCardMenu,
  type PositionCardExports,
  type PositionCardOutcome,
  type PositionCardSlots,
  type PositionCardStatus,
  type PositionPanelRow,
  assetsHead,
} from "@/components/shared/position-card";
import type { PositionCardMetaProps } from "@/components/shared/position-card-meta";
import { AssetAmount } from "@/components/shared/asset-amount";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import type { AssetBreakdown } from "@/components/shared/asset-donut";
import { TokenAmountNotLoaded } from "@/components/shared/not-loaded";
import { Prov, type Provenance } from "@/components/shared/provenance";
import { RevealTip } from "@/components/shared/reveal-tip";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { Icon } from "@/components/icons/icon";
import { WalletPill } from "@/components/shared/wallet-pill";
import { useDustLines } from "@/components/shared/dust-reserves";
import { ExactSpan } from "@/components/shared/amount-text";
import { formatUnitsExact, formatExactDecimal, formatUsdValue } from "@/lib/utils/format";
import { compoundPeakSupplyHead } from "@/lib/compound/peak-supply-head";
import { mainAssetFigure } from "@/components/shared/closed-peak";
import { pickMainAsset } from "@/lib/shared/main-asset";
import { peakBaseProv, peakCollateralProv, type CompoundCoords } from "@/lib/compound/event-provenance";
import { COMPOUND_INDEXED_VOCABULARY, type CompoundTowerVocabulary } from "@/lib/compound/economics";
import { compoundPositionModal, type CompoundPositionDeployment } from "@/lib/compound/event-templates";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { CARD_VOCAB, notRecordedNote } from "@/lib/shared/card-vocab";
import type { CompoundMarketChainResponse } from "@/lib/api/fetch-compound-position";
import {
  compoundRateRow,
  compoundRiskSlots,
  type CompoundLiveRead,
} from "@/components/protocol/compound/compound-risk-slot";
import type {
  CompoundPositionSummary,
  CompoundAssetAmount,
  CompoundBaseAmount,
  CompoundCurrentBase,
} from "@/lib/sources/api/compound-positions";
import { formatCompact, formatCompactUsd } from "@/lib/shared/format-compact";
import { positionLink } from "@/lib/shared/position-link";

/** Highest-recorded amounts over a position's life (closed/liquidated cards). */
interface CompoundPeak {
  collateral: CompoundAssetAmount[];
  lentBase: number;
  borrowedBase: number;
}

export interface CompoundPositionView {
  market: string;
  marketLabel: string;
  comet: string;
  account: string;
  /** "unread" is a listing row whose account has not been read from the
   *  chain yet — no state recorded, never mapped to "closed" (0018). */
  status: "open" | "closed" | "liquidated" | "unread";
  base: CompoundBaseAmount;
  side: "lend" | "borrow" | "flat";
  /** Slice-2 chain overlay: current present-value base WITH interest (or null). */
  current: CompoundCurrentBase | null;
  collateral: CompoundAssetAmount[];
  /** Highest recorded amounts (closed/liquidated cards). */
  peak: CompoundPeak;
  everLiquidated: boolean;
  liquidationCount: number;
  /** Unix seconds of the last absorb, where known. */
  lastLiquidationAt?: number | null;
  /** Non-liquidation transaction count (activity-meta). */
  txCount: number;
  /** Unix seconds of the most recent event (activity-meta). */
  lastActivityAt: number | null;
  atBlock?: number;
  /** §3 USD layer: head prices keyed by lowercased token address, threaded in by
   *  the detail page. Feeds the valued economics
   *  tower; absent on the listing (the card itself shows no USD). */
  priceByAddress?: Record<string, number>;
  /** The factors of an ETH-quoted Comet's composed prices, and the block the
   *  prices stand at (ui-jobs 743). */
  priceFactors?: Record<string, CometPriceFactor>;
  priceBlock?: number | null;
  /** Where the WETH-in-dollars factor was read, where it is a read of its own. */
  wethFrom?: string;
  /** Set when the account still holds balances but every one is worth under
   *  a cent at the oracle and nothing is borrowed: the card reads it as
   *  closed, and these are the amounts left behind. */
  dustLeft?: { symbol: string; amount: number }[];
}

/** The base figure to display: the live CURRENT value (incl. interest) when the
 *  chain overlay has it — authoritative for the current state — else the
 *  balance at the last event (Ethereum) or the replayed principal (Base). */
interface EffectiveBase {
  amount: number;
  side: "lend" | "borrow" | "flat";
  isChain: boolean;
  block: number | null;
}

function effectiveBase(v: CompoundPositionView): EffectiveBase {
  if (v.current) return { amount: v.current.amount, side: v.current.side, isChain: true, block: v.current.block };
  return { amount: v.base.amount, side: v.side, isChain: false, block: null };
}

/** The two coordinates that say WHICH lane a figure came from: the chain the
 *  receipt's explorer link opens, and whether the decoded logs were the
 *  rails-server index or a live sweep. Ethereum's index when absent. */
export type CompoundCardLane = Pick<CompoundCoords, "chainId" | "source">;

function baseProv(
  v: CompoundPositionView,
  eff: EffectiveBase,
  side: "lend" | "borrow",
  vocab: CompoundTowerVocabulary,
  lane: CompoundCardLane,
): Provenance {
  const coords: CompoundCoords = { ...lane, comet: v.comet, marketLabel: v.marketLabel, asset: v.base.address };
  return eff.isChain
    ? vocab.currentBase(v.base.symbol, side, coords, eff.block)
    : vocab.positionBase(v.base.symbol, side, coords);
}

/** Where the card's amounts come from: the live read at its block, or the
 *  replay of the account's events, which names no block (ui-jobs 743). */
function balanceOf(v: CompoundPositionView, eff: EffectiveBase): Parameters<typeof compoundSideUsd>[0]["balance"] {
  return eff.isChain || v.atBlock != null
    ? { source: "chain", block: eff.block ?? v.atBlock ?? null }
    : { source: "replay" };
}

/** The card's dollar figures and their receipts: each asset's amount × its
 *  Comet's price as shown, the product to the cent, each side the sum of its
 *  products; where any asset on a side has no price, no figure and the
 *  asset named (lib/compound/comet-usd.ts). */
export function cardSideReceipts(v: CompoundPositionView): {
  supply: ReturnType<typeof compoundSideUsd>;
  borrow: ReturnType<typeof compoundSideUsd>;
} {
  const eff = effectiveBase(v);
  const balance = balanceOf(v, eff);
  const supplyLegs = [
    ...(eff.side === "lend" ? [{ symbol: v.base.symbol, address: v.base.address, amount: eff.amount }] : []),
    ...v.collateral.map((c) => ({
      symbol: c.symbol,
      address: c.address,
      amount: c.amount,
      decimalsUnread: c.decimalsUnread,
    })),
  ];
  return {
    supply: compoundSideUsd({
      what: eff.side === "lend" ? "Lent base and collateral in USD" : "Collateral in USD",
      side: "supply",
      view: v,
      legs: supplyLegs,
      balance,
    }),
    borrow:
      eff.side === "borrow"
        ? compoundSideUsd({
            what: "Borrowed base in USD",
            side: "debt",
            view: v,
            legs: [{ symbol: v.base.symbol, address: v.base.address, amount: Math.abs(eff.amount) }],
            balance,
          })
        : null,
  };
}

const figureOf = (r: ReturnType<typeof compoundSideUsd>) => (r && "usd" in r ? r : null);

/** The card's oracle-USD side figures, the sums of the shown products,
 *  exported so the Explanation pane restates the card's figures byte for byte
 *  (charter §3 reverse-completeness). A side is null where the card shows no
 *  dollars for it (an asset on it unpriced). */
export function cardSideUsd(v: CompoundPositionView): { supplyUsd: number | null; borrowUsd: number | null } {
  const r = cardSideReceipts(v);
  return { supplyUsd: figureOf(r.supply)?.usd ?? null, borrowUsd: figureOf(r.borrow)?.usd ?? null };
}

/** The no-figure words for a side with an unpriced asset: "at this block"
 *  where the prices' read names one, "at this read" where it names none. */
const noFigure = (r: ReturnType<typeof compoundSideUsd>, block: number | null | undefined) =>
  r && "missing" in r && r.missing.length > 0
    ? `no dollar figure: ${r.missing.join(", ")} ${r.missing.length === 1 ? "has" : "have"} no price at ${block != null ? "this block" : "this read"}`
    : null;

/** One line on the supply side: the lent base (a net LENDER only) or one
 *  collateral asset. */
interface SupplyLeg {
  key: string;
  symbol: string;
  address: string;
  amount: number;
  /** Set on a collateral line; absent on the lent base. */
  collateral?: CompoundAssetAmount;
}

function supplyLegs(v: CompoundPositionView, eff: EffectiveBase): SupplyLeg[] {
  return [
    ...(eff.side === "lend"
      ? [{ key: `base:${v.base.address}`, symbol: v.base.symbol, address: v.base.address, amount: eff.amount }]
      : []),
    ...v.collateral.map((c) => ({
      key: c.address,
      symbol: c.symbol,
      address: c.address,
      amount: c.amount,
      collateral: c,
    })),
  ];
}

/** A supply line's dollars and receipt: its shown product. Null (held)
 *  where unpriced or its decimals were not read. */
const legReceiptOf =
  (v: CompoundPositionView) =>
  (l: SupplyLeg): { usd: number; printed: number; prov: Provenance } | null =>
    l.collateral?.decimalsUnread
      ? null
      : figureOf(
          compoundSideUsd({
            what: `${l.symbol}${l.collateral ? " collateral" : " lent"} in USD`,
            side: "supply",
            view: v,
            legs: [{ symbol: l.symbol, address: l.address, amount: l.amount }],
            balance: balanceOf(v, effectiveBase(v)),
          }),
        );
/** A supply line's oracle USD for the dust rule (components/shared/dust-reserves). */
const legUsdOf = (v: CompoundPositionView) => (l: SupplyLeg) => legReceiptOf(v)(l)?.usd ?? null;

/** A traced token amount at headline size (the asset's glyph after it). */
function TracedAmount({
  info,
  symbol,
  amount,
  address,
  unreadAddress,
  iconSize,
}: {
  info: Provenance;
  symbol: string;
  amount: number;
  address?: string;
  /** Set to the token's address when its decimals did not load. */
  unreadAddress?: string;
  /** The icon's size: a headline's default, 16 in an overlay. */
  iconSize?: number;
}) {
  return (
    <div>
      <Prov info={info}>
        {unreadAddress ? (
          <TokenAmountNotLoaded address={unreadAddress} label={symbol} />
        ) : (
          <AssetAmount value={amount} symbol={symbol} address={address} iconSize={iconSize} />
        )}
      </Prov>
    </div>
  );
}

/** A multi-asset side's oracle-USD total in compact dollars, the cents in
 *  the tip (rails-ops ui-jobs 377). */
function UsdFigure({ usd, info }: { usd: number; info: Provenance }) {
  return (
    <RevealTip tip={formatUsdValue(usd)}>
      <Prov info={info}>{formatCompactUsd(usd)}</Prov>
    </RevealTip>
  );
}

/** The position's row at the head of the card's ⋮: a link to its page. A
 *  Comet position has no ID or NFT of its own; it is (market, wallet). */
function CompoundMenuRows({ pagePath }: { pagePath: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <ToolsMenuItem
      icon={copied ? <Icon name="check" size={16} /> : <Link2 size={16} className="-rotate-45" />}
      title="Link to this account"
      subtitle={copied ? "Copied" : "Copy the page's address"}
      onClick={() => {
        void navigator.clipboard.writeText(positionLink(pagePath)).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    />
  );
}

/** The heads in Compound's docs' words (rails-ops reference/official-docs/compound.md). */
const SUPPLIED = "Supplied";
const BORROW_BALANCE = "Borrow balance";
const PEAK_BORROW_BALANCE = "Peak borrow balance";

/** What the card's count counts, beside the timeline's event count. */
const COUNT_TIP =
  "Every transaction on this account except liquidations, which another account sends through absorb. The timeline counts events, and one transaction can write two or more: an absorb writes one for each seized asset and one for the debt, and one transaction can supply collateral and borrow.";

/** What a Compound V3 page or listing hands the card. */
interface CompoundPositionCardBase {
  v: CompoundPositionView;
  /** The page's live Comet read for an open position: null while it is out
   *  (the risk headline waits), "failed" where it ended with no answer (a
   *  dash), absent where the page has none to give (the listing). */
  live?: CompoundLiveRead;
  /** The receipts behind the base and collateral figures. The default names
   *  the rails-server index and its replay; the Base explorer passes the
   *  swept-lane vocabulary, whose figures are pinned Comet reads. */
  vocab?: CompoundTowerVocabulary;
  /** Which explorer this card is on — decides where the wallet pill's
   *  bookmark lives and whether it links to a listing. */
  session?: SessionProtocol;
  /** Which chain and which capture the receipts name — Ethereum's index by
   *  default; the Base listing passes { chainId: BASE, source: "sweep" }. */
  lane?: CompoundCardLane;
  /** Whether the row carries highest-recorded amounts (the replay lane does;
   *  the Base listing, a chain read at a block with no replay behind it, does
   *  not — its closed cards say so). */
  peaks?: boolean;
  /** The (i) pane's prose. */
  explanation?: ReactNode;
  /** The position page's path, for the ⋮'s link row. */
  pagePath?: string;
  /** Unix seconds: where the peaks count from, the account's last opening. */
  peaksFrom?: number;
}

/** The position page's card or a listing row. The page's card names its ⋮
 *  exports (S57): `null` or `undefined` while they are not built, so a page
 *  that forgets them fails tsc. */
export type CompoundPositionCardProps = CompoundPositionCardBase &
  (
    | { surface?: "listing"; exports?: undefined }
    | { surface: "detail"; exports: PositionCardExports | null | undefined }
  );

/** The Compound V3 family's slots for the shared position card. */
export function useCompoundCardSlots({
  v,
  surface = "listing",
  live,
  vocab = COMPOUND_INDEXED_VOCABULARY,
  session = "compound",
  lane = {},
  peaks = true,
  explanation,
  pagePath,
  exports,
  peaksFrom,
}: CompoundPositionCardProps): PositionCardSlots {
  const detail = surface === "detail";
  const eff = effectiveBase(v);
  const legs = supplyLegs(v, eff);
  const usdOf = legUsdOf(v);
  // Dust lines (under a cent) leave the icon stack and the panel's rows; the
  // panel's last row is the "N dust reserves hidden" control.
  const { lines, control: dustControl } = useDustLines(legs, usdOf);
  const ended = v.status === "closed" || v.status === "liquidated";
  // The "?" every state panel owns — one content function for Ethereum and
  // Base; the deployment named by the card's session changes the prose.
  const deployment: CompoundPositionDeployment =
    session === "compound-base" || session === "compound-v3-arbitrum" ? session : "compound";

  const status: PositionCardStatus | null =
    v.status === "liquidated"
      ? { word: "Liquidated", tone: "danger" }
      : v.status === "closed"
        ? { word: "Closed", tone: "muted" }
        : v.status === "unread"
          ? { word: "Not loaded", tone: "muted" }
          : null;
  // The market as the tag on both surfaces (ui-jobs 807); the listing names
  // the wallet after it, the detail page's wallet row above the card does
  // (ui-jobs 228).
  const identity = detail ? undefined : (
    <WalletPill wallet={v.account} ensName={null} filterProtocol={session} bookmark />
  );
  const tag = <ListingTag market={v.marketLabel} />;
  const counters: PositionCardMetaProps = {
    lastActivityAt: v.lastActivityAt,
    eventCount: v.txCount,
    countTip: COUNT_TIP,
    liquidationCount: v.liquidationCount,
    liquidated: v.everLiquidated,
    // The foot strip reads transactions, warnings, then the age (ui-jobs 270).
    ...(detail ? { order: "age-last" as const } : {}),
  };

  let heads: PositionCardHead[];
  let outcome: PositionCardOutcome | undefined;
  let panel: [PositionPanelRow[], PositionPanelRow[]] = [[], []];

  if (ended) {
    // The position has unwound to ~0, so the headlines are what it held at its
    // height: the highest recorded collateral (per asset, plus the lent base
    // if it was ever a net lender) and the highest recorded borrowed base.
    // Chain-state token amounts only, no USD.
    const peakCoords: CompoundCoords = { ...lane, comet: v.comet, marketLabel: v.marketLabel, account: v.account };
    const noPeaksNote = peaks ? undefined : notRecordedNote("position");
    // On the Base sweep the peak is the base's replayed PRINCIPAL; on Ethereum
    // each row is the chain's balance, interest included.
    const principalNote = vocab.baseAtLastEvent ? undefined : "principal only: accrued interest not included";
    // Every closed head is "Peak <side>" (CARD_VOCAB), its face the shared
    // closed face (components/shared/closed-peak.tsx): "Peak collateral"
    // leads with the collateral asset picked by value (two or more) or the
    // one asset, "Peak supplied" with the lent base where no collateral was
    // posted, "Peak debt" with the borrowed base. The lent base on a
    // borrower's card is a captioned line in the collateral dropdown.
    const plan = compoundPeakSupplyHead(v.peak.collateral.length, v.peak.lentBase);
    const baseMark = { symbol: v.base.symbol, address: v.base.address };
    const lendProv = peakSince(
      peakBaseProv(v.base.symbol, "lend", { ...peakCoords, asset: v.base.address }),
      peaksFrom,
    );
    const collProv = (c: (typeof v.peak.collateral)[number]) =>
      peakSince(peakCollateralProv(c.symbol, { ...peakCoords, asset: c.address }), peaksFrom);
    const pick =
      plan.lead?.kind === "pick"
        ? pickMainAsset(
            v.peak.collateral.map((c) => ({ ...c, key: c.address })),
            v.priceByAddress,
          )
        : null;
    const one = plan.lead?.kind === "collateral" ? v.peak.collateral[plan.lead.index] : null;
    const supplyFigure = pick
      ? mainAssetFigure({
          main: { ...pick.main, exact: formatUnitsExact(pick.main.amountRaw, pick.main.decimals) },
          receipt: collProv(pick.main),
          block: v.priceBlock,
          skipped: pick.skipped,
          side: "collateral",
        })
      : one && !one.decimalsUnread
        ? mainAssetFigure({
            main: { ...one, exact: formatUnitsExact(one.amountRaw, one.decimals) },
            receipt: collProv(one),
            block: v.priceBlock,
            skipped: 0,
            side: "collateral",
            ranked: false,
          })
        : plan.lead?.kind === "base"
          ? mainAssetFigure({
              main: { ...baseMark, amount: v.peak.lentBase },
              receipt: lendProv,
              block: v.priceBlock,
              skipped: 0,
              side: "supply",
              ranked: false,
            })
          : undefined;
    // The asset the face leads with carries its figure's receipt in the
    // dropdown too.
    const leadAddress = pick?.main.address ?? one?.address ?? null;
    const supplyLinesOf = (iconSize?: number): ReactNode[] =>
      plan.lines.map((line) => {
        if (line.kind === "caption")
          return (
            <div key="lent-caption" className="mt-1 text-xs font-normal text-rb-500">
              Peak supplied {v.base.symbol} (earns interest)
            </div>
          );
        if (line.kind === "base")
          return (
            <TracedAmount
              key="lent-base"
              info={plan.lead?.kind === "base" && supplyFigure ? supplyFigure.info : lendProv}
              symbol={v.base.symbol}
              amount={v.peak.lentBase}
              address={v.base.address}
              iconSize={iconSize}
            />
          );
        const c = v.peak.collateral[line.index];
        return (
          <TracedAmount
            key={c.address}
            info={supplyFigure && c.address === leadAddress ? supplyFigure.info : collProv(c)}
            symbol={c.symbol}
            amount={c.amount}
            address={c.address}
            unreadAddress={c.decimalsUnread ? c.address : undefined}
            iconSize={iconSize}
          />
        );
      });
    heads = [
      {
        id: "peak-collateral",
        label: plan.label === "supplied" ? CARD_VOCAB.headSupplied : CARD_VOCAB.headCollateral,
        value: null,
        sub: noPeaksNote,
        ...(peaks && plan.lines.length > 0
          ? assetsHead(
              plan.label === "supplied" ? CARD_VOCAB.peakSupply : CARD_VOCAB.peakCollateral,
              plan.label === "supplied"
                ? [baseMark]
                : v.peak.collateral.map((c) => ({
                    symbol: c.symbol,
                    address: c.address,
                    decimalsUnread: c.decimalsUnread,
                    noDecimals: c.noDecimals,
                  })),
              <div className="flex flex-col gap-1 text-sm font-semibold tabular-nums text-foreground">
                {supplyLinesOf(16)}
              </div>,
              supplyFigure,
            )
          : {}),
      },
    ];
    if (!peaks || v.peak.borrowedBase > 0) {
      const debtProv = peakSince(
        peakBaseProv(v.base.symbol, "borrow", { ...peakCoords, asset: v.base.address }),
        peaksFrom,
      );
      const debtFigure = mainAssetFigure({
        main: { ...baseMark, amount: v.peak.borrowedBase },
        receipt: debtProv,
        block: v.priceBlock,
        skipped: 0,
        side: "debt",
        ranked: false,
      });
      heads.push({
        id: "peak-debt",
        label: CARD_VOCAB.headDebt,
        value: null,
        sub: noPeaksNote ?? principalNote,
        ...(peaks
          ? assetsHead(
              PEAK_BORROW_BALANCE,
              [baseMark],
              <div className="text-sm font-semibold tabular-nums text-foreground">
                <TracedAmount
                  info={debtFigure.info}
                  symbol={v.base.symbol}
                  amount={v.peak.borrowedBase}
                  address={v.base.address}
                  iconSize={16}
                />
              </div>,
              debtFigure,
            )
          : {}),
      });
    }
    outcome = {
      word: v.status === "liquidated" ? "Liquidated" : "Closed",
      dates: outcomeDates(v) ?? (v.lastActivityAt ? [{ at: v.lastActivityAt }] : undefined),
    };
  } else {
    const coords: CompoundCoords = {
      ...lane,
      comet: v.comet,
      marketLabel: v.marketLabel,
      asset: v.base.address,
      blockNumber: v.atBlock,
    };
    const receipts = cardSideReceipts(v);
    const supplyR = figureOf(receipts.supply);
    const borrowR = figureOf(receipts.borrow);
    const supplyUsd = supplyR?.usd ?? null;
    const borrowUsd = borrowR?.usd ?? null;
    // Without the live read, Ethereum shows the balance at the last event and
    // Base the replayed principal; the live read includes interest.
    const lentBasis = eff.isChain ? "incl. interest" : "earns supply rate";
    const borrowBasis = eff.isChain
      ? "incl. interest"
      : vocab.baseAtLastEvent
        ? "at the last event"
        : "principal (ex-interest)";
    const baseExact = formatExactDecimal(
      formatUnitsExact(eff.isChain ? v.current!.amountRaw : v.base.amountRaw, v.base.decimals).replace(/^-/, ""),
    );
    const supplyMarks = lines
      .filter((l) => !l.collateral?.decimalsUnread)
      .map((l) => ({ symbol: l.symbol, address: l.address }));
    const lending = eff.side === "lend";

    // Supply side: the oracle-USD total with the asset cluster; where any leg
    // is unpriced, the token lines are the figure (a partial total is never
    // asserted).
    const supplyHead: PositionCardHead = {
      id: "collateral",
      label: lending ? SUPPLIED : CARD_VOCAB.collateral,
      value:
        legs.length === 0 ? null : supplyUsd != null ? (
          <UsdFigure usd={supplyR!.printed} info={supplyR!.prov} />
        ) : (
          <div className="flex flex-col gap-1">
            {lines.map((l) => (
              <TracedAmount
                key={l.key}
                info={
                  l.collateral
                    ? vocab.positionCollateral(l.symbol, { ...coords, asset: l.address })
                    : baseProv(v, eff, "lend", vocab, lane)
                }
                symbol={l.symbol}
                amount={l.amount}
                address={l.address}
                unreadAddress={l.collateral?.decimalsUnread ? l.address : undefined}
              />
            ))}
          </div>
        ),
      assets: supplyUsd != null && supplyMarks.length > 0 ? <InlineAssetCluster assets={supplyMarks} /> : undefined,
      total: supplyUsd != null ? { usd: supplyR!.printed, info: supplyR!.prov } : undefined,
      sub: noFigure(receipts.supply, v.priceBlock ?? v.atBlock) ?? (lending ? lentBasis : undefined),
    };
    // One supply line: its amount with its icon, the dollars beneath (the
    // Liquity V2 headline, as the debt side draws it).
    const oneLine = lines.length === 1 && legs.length === 1 && !lines[0].collateral?.decimalsUnread ? lines[0] : null;
    if (oneLine) {
      const c = oneLine.collateral;
      supplyHead.value = (
        <Prov
          info={
            c
              ? vocab.positionCollateral(c.symbol, { ...coords, asset: c.address })
              : baseProv(v, eff, "lend", vocab, lane)
          }
        >
          <AssetAmount
            value={oneLine.amount}
            symbol={oneLine.symbol}
            address={oneLine.address}
            exact={c ? formatUnitsExact(c.amountRaw, c.decimals) : baseExact}
          />
        </Prov>
      );
      supplyHead.assets = undefined;
      supplyHead.usd =
        supplyUsd != null ? (
          <Prov info={supplyR!.prov}>
            <span className="font-bold text-green-400">{formatUsdValue(supplyR!.printed)}</span>
          </Prov>
        ) : null;
    }
    // Debt side: the borrowed base as a POSITIVE magnitude, its USD beneath.
    const borrowing = eff.side === "borrow";
    const debtHead: PositionCardHead = {
      id: "debt",
      label: BORROW_BALANCE,
      value: borrowing ? (
        <Prov info={baseProv(v, eff, "borrow", vocab, lane)}>
          <AssetAmount value={Math.abs(eff.amount)} symbol={v.base.symbol} address={v.base.address} exact={baseExact} />
        </Prov>
      ) : null,
      usd: borrowing
        ? borrowUsd != null && (
            <Prov info={borrowR!.prov}>
              <span className="font-bold text-green-400">{formatUsdValue(borrowR!.printed)}</span>
            </Prov>
          )
        : undefined,
      sub: borrowing ? (noFigure(receipts.borrow, v.priceBlock ?? v.atBlock) ?? borrowBasis) : undefined,
    };
    // The risk headline and its rows from the live read: a borrower only.
    // Ethereum's server read alone ends its wait and names the rate's receipt;
    // the swept lanes draw as before.
    const ethereum = deployment === "compound";
    const risk = borrowing && live !== undefined ? compoundRiskSlots(live, v.base.address, ethereum) : null;
    heads = [supplyHead, debtHead, ...(risk ? [risk.head] : [])];

    // The supply lines, the donut's breakdown (asset-donut.tsx) where the side
    // holds two or more.
    const supplyBreakdown: AssetBreakdown = {
      assets: lines.map((l) => {
        const c = l.collateral;
        const legR = legReceiptOf(v)(l);
        const usd = legR?.usd ?? null;
        return {
          id: c ? `collateral-${c.symbol.toLowerCase()}` : "lent",
          symbol: l.symbol,
          address: l.address,
          usd,
          amount: c?.decimalsUnread ? (
            <TokenAmountNotLoaded address={c.address} label={c.symbol} />
          ) : (
            <Prov
              info={
                c
                  ? vocab.positionCollateral(c.symbol, { ...coords, asset: c.address })
                  : baseProv(v, eff, "lend", vocab, lane)
              }
            >
              <ExactSpan exact={c ? formatUnitsExact(c.amountRaw, c.decimals) : baseExact} symbol={l.symbol}>
                {formatCompact(l.amount)}
              </ExactSpan>
            </Prov>
          ),
          usdText: usd != null ? <Prov info={legR!.prov}>{formatUsdValue(legR!.printed)}</Prov> : undefined,
        };
      }),
      dust: dustControl ?? undefined,
    };
    // Panel, right: the borrower's room and the liquidation point, the rate, then the block
    // the live balance was read at (interest accrues every second).
    const right: PositionPanelRow[] = [...(risk?.rows ?? [])];
    // The market's rate on the account's side, where Ethereum's page has the read.
    if (ethereum && live !== undefined && eff.side !== "flat")
      right.push(compoundRateRow(borrowing ? "borrow" : "supply", live));
    if (eff.isChain && v.current?.block)
      right.push({
        id: "read-at-block",
        label: "Read at block",
        tip: "The block the Comet's balance was read at. Interest accrues every second, by the block's timestamp, so the balance moves between loads.",
        // The read's coordinate, the block every figure above was read at:
        // exempt like the strip's block chip (receipts grammar, tripwire).
        value: <span data-prov-exempt="">{v.current.block.toLocaleString("en-US")}</span>,
      });
    if (!oneLine && lines.length > 1) heads[0] = { ...heads[0], breakdown: supplyBreakdown };
    panel = [[], right];
  }

  // The headlines' read-mores on a detail card.
  const HEAD_TIP = {
    collateral: `The collateral supplied to the ${v.base.symbol} market, in dollars at its price feeds. Collateral earns no interest and backs borrowing of ${v.base.symbol}.`,
    debt: `The ${v.base.symbol} borrowed from the market, including the interest accrued at its Borrow APR.`,
  };
  const tipped = (h: PositionCardHead): PositionCardHead =>
    h.labelTip || !(h.label === CARD_VOCAB.collateral || h.label === BORROW_BALANCE)
      ? h
      : { ...h, labelTip: h.id === "debt" ? HEAD_TIP.debt : HEAD_TIP.collateral };
  // The position's name (ui-jobs 703): the market and the account.
  const name = positionName({ market: v.marketLabel, noun: POSITION_NOUN[session], id: v.account });
  const common = { status, heads: detail ? heads.map(tipped) : heads, identity, tag, counters, outcome, name };
  if (!detail) return { ...common, surface: "listing", menu: null };

  const menu: PositionCardMenu = {
    leading: pagePath ? () => <CompoundMenuRows pagePath={pagePath} /> : undefined,
    exports: exports ?? undefined,
    noun: POSITION_NOUN[deployment].toLowerCase(),
  };
  const detailCommon = {
    ...common,
    surface: "detail" as const,
    explainer: { body: explanation ?? null },
    learnMore: compoundPositionModal({ status: v.status, deployment, side: ended ? undefined : eff.side }),
    menu,
  };
  if (outcome)
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      ...detailCommon,
      outcome,
    };
  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...detailCommon,
    outcome: undefined,
    panel,
  };
}

/** The Compound V3 position card: its slots, drawn by the shared card. */
export function CompoundPositionCard(props: CompoundPositionCardProps) {
  return <PositionCard slots={useCompoundCardSlots(props)} />;
}

/** A liquidated card's dates: the last absorb, then the closing when it
 *  falls on a different day. */
function outcomeDates(v: CompoundPositionView): { label: string; at: number }[] | undefined {
  const last = v.lastLiquidationAt;
  if (v.status !== "liquidated" || last == null) return undefined;
  if (v.lastActivityAt == null) return [{ label: "Liquidated", at: last }];
  if (Math.floor(last / 86400) === Math.floor(v.lastActivityAt / 86400)) return undefined;
  return [
    { label: "Liquidated", at: last },
    { label: "Closed", at: v.lastActivityAt },
  ];
}

/** Build a card view from the listing summary row. */
export function viewFromSummary(s: CompoundPositionSummary): CompoundPositionView {
  return {
    market: s.market,
    marketLabel: s.marketLabel,
    comet: s.comet,
    account: s.account,
    status: s.status,
    base: s.base,
    side: s.side,
    current: s.current,
    collateral: s.collateral,
    peak: { collateral: s.peak.collateral, lentBase: s.peak.lentBase, borrowedBase: s.peak.borrowedBase },
    everLiquidated: s.everLiquidated,
    liquidationCount: s.liquidationCount,
    lastLiquidationAt: s.lastLiquidationAt,
    txCount: s.txCount,
    lastActivityAt: s.lastActivityAt,
    priceByAddress: s.priceByAddress,
    priceFactors: s.priceFactors,
    priceBlock: s.priceBlock,
  };
}
