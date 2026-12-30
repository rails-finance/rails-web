"use client";

// The Morpho position card, Morpho Blue on Ethereum and on Base. The card is a
// slot builder (rails-ops TO-DO-position-card 322, 323): `useMorphoCardSlots`
// turns the position's view and the page's live market read into one
// `PositionCardSlots` object, and the shared `PositionCard`
// (components/shared/position-card.tsx) draws it. The lender cards in
// components/protocol/morpho-base/position-section.tsx take the identity and
// the ⋮ rows from here.
//
// Headline values are read from the chain: collateral and the borrowed PRINCIPAL are
// sums of the events' own `assets` fields (replay). The current debt WITH
// accrued interest is the borrow shares through the live market index (chain
// reads both sides); on the detail page it is upgraded to the head-block read
// from the chain lane when that agrees with the index wei-exact.
//
// Morpho Blue states no USD price: a market's oracle prices the collateral in
// its loan token, so the line under Collateral states the collateral's value
// at the oracle in the loan token, and Debt, already in the loan token,
// carries no line.

import { MORPHO_POSITION_NOTES } from "@/lib/morpho/receipt-notes";
import { lltvTag, positionName } from "@/lib/shared/position-name";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { ListingTag } from "@/components/shared/listing-tag";
import { useState, type ReactNode } from "react";
import { Check, Hash, Link2 } from "lucide-react";
import {
  PositionCard,
  type PositionCardExports,
  type PositionCardHead,
  type PositionCardMenu,
  type PositionCardOutcome,
  type PositionCardSlots,
  type PositionCardStatus,
  type PositionPanelRow,
} from "@/components/shared/position-card";
import type { Feature } from "@/lib/shared/feature-off";
import type { PositionCardMetaProps } from "@/components/shared/position-card-meta";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { AssetAmount } from "@/components/shared/asset-amount";
import { TokenAmountNotLoaded } from "@/components/shared/not-loaded";
import { Prov } from "@/components/shared/provenance";
import { WalletPill } from "@/components/shared/wallet-pill";
import { MorphoMarketPair } from "@/components/protocol/morpho/morpho-market-link";
import {
  positionCollateralProv,
  positionBorrowedProv,
  morphoCurrentDebtProv,
  morphoSupplyHeldProv,
  morphoPeakCollateralProv,
  morphoPeakBorrowedProv,
  morphoPeakOwedProv,
  morphoBorrowRateNowProv,
  morphoYearlyCostProv,
} from "@/lib/morpho/event-provenance";
import {
  capacityProv,
  morphoHeadRows,
  morphoHealthFactorProv,
  morphoLtvProv,
  type MorphoChainCoords,
} from "@/lib/morpho/position-provenance";
import { HEALTH_FACTOR_TIP, morphoApy, MORPHO_TERMS } from "@/lib/morpho/terms";
import { formatNumber, formatExact } from "@/lib/utils/format";
import { figureReceipt } from "@/lib/shared/figure-receipt";
import { morphoPositionDigits } from "@/lib/morpho/position-digits";
import { formatDate } from "@/lib/date";
import { CARD_VOCAB, notRecordedNote } from "@/lib/shared/card-vocab";
import { pct } from "@/components/shared/ratio-bar";
import type {
  MorphoCurrentDebt,
  MorphoListedRead,
  MorphoPositionSummary,
  MorphoSupplyHeld,
} from "@/lib/sources/api/morpho-positions";
import type { MorphoChainPositionResponse } from "@/lib/api/fetch-morpho-position";
import type { ListedMorphoReceipts } from "@/lib/morpho/listed-card-provenance";
import type { MorphoCoords } from "@/lib/morpho/event-provenance";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { useChainId } from "@/lib/shared/chain-context";
import { useCaptureSource } from "@/lib/shared/capture-source";
import { morphoPositionModal, type MorphoPositionModalOpts } from "@/lib/morpho/event-templates";
import { morphoBasePositionHref } from "@/lib/morpho-base/routes";
import { morphoArbitrumPositionHref } from "@/lib/morpho-arbitrum/routes";
import { isPendlePt } from "@/lib/morpho/pendle-pt";
import { morphoDebtAsOf } from "@/lib/morpho/debt-as-of";
import { morphoHasDebt } from "@/lib/morpho/position-legs";
import { BalanceDate } from "@/components/shared/balance-date";
import { AmountText } from "@/components/shared/amount-text";
import { BlockRef } from "@/components/shared/block-ref";
import { PanelFigure } from "@/components/shared/position-card-panel";
import { RevealTip } from "@/components/shared/reveal-tip";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { positionLink } from "@/lib/shared/position-link";
import { fallTextTenths } from "@/lib/shared/price-fall";
import { HealthFactorFigure } from "@/components/shared/health-factor-figure";

const ORACLE_LINE_TIP =
  "The collateral valued in the loan asset at the market's oracle, the price Morpho's liquidation test uses.";

export interface MorphoPositionView {
  positionId: string;
  marketId: string;
  marketLabel: string;
  loanSymbol: string;
  collateralSymbol: string | null;
  /** The two tokens' own addresses, where the source carried them.
   *
   *  Morpho Blue is permissionless: anyone can open a market on any ERC-20, so
   *  the hand-kept symbol → address table in lib/shared/token-addresses.ts
   *  knows only a fraction of what appears here, and a symbol identifies
   *  nothing in particular anyway — two markets can name two different
   *  contracts "USDC". The chip needs the address to ask an icon CDN at all;
   *  without one it draws the initial letter. Every source behind this view
   *  has both (the market params ARE two addresses), so they are carried. */
  loanToken?: string;
  collateralToken?: string;
  isIdle: boolean;
  owner: string;
  /** "unread" is a listing row whose account has not been read from the
   *  chain yet — no state recorded, never mapped to "closed" (0018). */
  status: "open" | "closed" | "liquidated" | "unread";
  /** The loan / collateral token's decimals did not load, so every figure in
   *  that token reads "Not loaded" (MorphoPositionSummary.loanDecimalsUnread). */
  loanDecimalsUnread?: true;
  collateralDecimalsUnread?: true;
  collateral: number;
  borrowed: number;
  /** Highest recorded collateral / borrowed principal over the life (closed cards). */
  peakCollateral: number;
  peakBorrowed: number;
  /** The highest debt OWED at any event, interest included (the share-derived
   *  debt the events show). Set on the detail page when its whole history is
   *  loaded; the card then states it in place of the principal peak. */
  peakDebtOwed?: number;
  /** The peaks are of the time since the position last opened (unix seconds),
   *  where it had closed before. */
  peaksFrom?: number;
  /** Set where the lane replayed the position from a seed rather than from
   *  every row (a vault's history is sent as its newest rows plus the state
   *  behind them), so a running peak is not among the figures it recorded. The
   *  closed card states the peaks as not recorded rather than drawing a floor
   *  as a lifetime high. */
  peaksPartial?: boolean;
  /** Borrow shares (raw integer string) — the input to the current-debt index. */
  borrowSharesRaw: string;
  /** Current debt WITH accrued interest, from the live market index; null when
   *  the position has no open debt / index. */
  currentDebt: MorphoCurrentDebt | null;
  /** What the position has lent to this market, where the row carries it. */
  supply?: MorphoSupplyHeld;
  lltv: number;
  /** The market's borrow rate now (APR), from the live chain read; set on the
   *  detail page only. */
  borrowApr?: number;
  /** Activity-meta: event count, own-transaction count (DISTINCT txs excluding
   *  liquidation rows — what the chip's title claims), last-event unix seconds,
   *  ever-liquidated flag. */
  eventCount: number;
  txCount: number;
  lastTs: number | null;
  everLiquidated: boolean;
  /** Exact liquidation count, set only where the page holds the whole history
   *  (detail page, whole window). Absent, the badge is the bare triangle. */
  liquidationCount?: number;
  /** Σ bad debt written off across the position's liquidations, loan units. */
  badDebt: number;
  atBlock?: number;
  /** Set on a LISTED row (the Base listing): the pinned block every figure was
   *  read at and the oracle-valued borrow limit / health at it. With it, the
   *  card renders the chain-read grammar — collateral, debt, health — rather
   *  than the replay's principal / current-debt split, which a row with no
   *  history behind it cannot draw. */
  listed?: MorphoListedRead;
  /** Set when `owner` is a catalogued MetaMorpho vault (Base only) — its name
   *  at census and its own exposure page. Resolved by the CALLER
   *  (lib/morpho-base/vault-catalog.ts is 505 rows and must not be imported
   *  into this shared card, which Ethereum Morpho also renders) and threaded
   *  through to the wallet pill. Undefined on Ethereum, always. */
  vaultOwner?: { name: string; href: string } | null;
}

// The card asks the same two questions the index filtered on, the same way —
// `lib/morpho/position-legs.ts` states them. It asked three different ones until
// 2026-09-20 (TO-DO §46): collateral at 1e-6 DISPLAY tokens, debt at 1e-6 on the
// principal in one branch and `> 0` on it in another, so a listed row read
// "Collateral only" where the replayed row read "Borrowing" on one position.

const shortHex = (id: string) => `${id.slice(0, 6)}…${id.slice(-4)}`;

/** The position's rows at the head of the card's ⋮ (ui-jobs 308 point 2):
 *  its ID with a copy (Ethereum names a position by market and wallet in one
 *  ID; Base by the wallet and the market), the market's ID, and a link to its
 *  page. */
export function MorphoMenuRows({
  marketId,
  positionId,
  pagePath,
}: {
  marketId: string;
  /** The Ethereum position ID (`<marketId>-<user>`), absent on Base. */
  positionId?: string;
  pagePath: string;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (key: string, value: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    });
  };
  const icon = (key: string, glyph: ReactNode) => (copied === key ? <Check size={16} /> : glyph);
  return (
    <>
      {positionId && (
        <ToolsMenuItem
          icon={icon("position", <Hash size={16} />)}
          title={`Position ${shortHex(positionId)}`}
          subtitle={copied === "position" ? "Copied" : "Copy the position ID"}
          onClick={() => copy("position", positionId)}
        />
      )}
      <ToolsMenuItem
        icon={icon("market", <Hash size={16} />)}
        title={`Market ${shortHex(marketId)}`}
        subtitle={copied === "market" ? "Copied" : "Copy the market ID"}
        onClick={() => copy("market", marketId)}
      />
      <ToolsMenuItem
        icon={icon("link", <Link2 size={16} className="-rotate-45" />)}
        title="Link to this position"
        subtitle={copied === "link" ? "Copied" : "Copy the page's address"}
        onClick={() => copy("link", positionLink(pagePath))}
      />
    </>
  );
}

/** The labels a Morpho card carries in its heading row after the tag: the
 *  market's LLTV, with the owner's wallet pill first on a listing. */
export function morphoCardIdentity({
  lltv,
  listingOwner,
}: {
  lltv: number;
  /** The listing's owner pill; the position page names the owner in its wallet row. */
  listingOwner?: { wallet: string; session: SessionProtocol; vault?: { name: string; href: string } | null };
}): ReactNode {
  // The market stands in the card's `tag` on both surfaces (ui-jobs 807).
  return (
    <span className="flex flex-wrap items-center gap-2 text-xs font-semibold text-rb-500">
      {listingOwner && (
        <WalletPill
          wallet={listingOwner.wallet}
          ensName={null}
          filterProtocol={listingOwner.session}
          bookmark
          vault={listingOwner.vault ?? null}
        />
      )}
      {lltv > 0 && <span className="text-rb-400">LLTV {(lltv * 100).toFixed(1)}%</span>}
    </span>
  );
}

/** The card's `tag` on both surfaces: the market (the collateral / loan pair). */
export function morphoCardTag(market: ReactNode): ReactNode {
  return <ListingTag market={market} />;
}

/** A Morpho position's page, for the ⋮'s link row. */
export function morphoPagePath(
  session: SessionProtocol,
  v: Pick<MorphoPositionView, "positionId" | "owner" | "marketId">,
) {
  if (session === "morpho-base") return morphoBasePositionHref(v.owner, v.marketId);
  if (session === "morpho-arbitrum") return morphoArbitrumPositionHref(v.owner, v.marketId);
  return `/ethereum/morpho/${encodeURIComponent(v.positionId)}`;
}

const STATUS: Record<"closed" | "liquidated" | "unread", PositionCardStatus> = {
  closed: { word: "Closed", tone: "muted" },
  liquidated: { word: "Liquidated", tone: "danger" },
  unread: { word: "Not loaded", tone: "muted" },
};

/** What a Morpho page or listing hands the card: on the position page
 *  (`detail`: receipts, panel, (i), ⋮) the ⋮'s exports, stated; in a row
 *  (`listing`) none. */
export type MorphoPositionCardProps = MorphoPositionCardBase &
  (
    | { surface?: "listing"; exports?: undefined }
    | {
        surface: "detail";
        /** The ⋮'s export shapes (S57); `null` or `undefined` while the page
         *  has not built them; `{ off }` where the card offers none yet,
         *  `{ none }` where the surface has none by design (row 3.80), each with
         *  why. */
        exports: Feature<PositionCardExports | undefined> | null;
      }
  );

interface MorphoPositionCardBase {
  v: MorphoPositionView;
  /** The receipts a LISTED row's figures cite (lib/morpho/listed-card-
   *  provenance.ts) — required alongside `v.listed` for the listed render;
   *  without it the card falls back to the replay grammar. */
  listedReceipts?: ListedMorphoReceipts;
  /** The explorer the wallet pill's filter link and bookmark belong to —
   *  the Ethereum listing by default; the Base page passes its own. */
  session?: SessionProtocol;
  /** The detail page's live read of the market: the LTV headline and the
   *  panel's rate, room and liquidation rows. `null` while it is out (the LTV
   *  pulses); absent where the page makes no live read. */
  live?: MorphoChainPositionResponse | null;
  /** The (i) Explanation: narration bullets describing the position NOW. */
  explanation?: ReactNode;
}

/** Morpho's slots for the shared position card. */
export function useMorphoCardSlots({
  v,
  surface = "listing",
  listedReceipts,
  session = "morpho",
  live,
  explanation,
  exports,
}: MorphoPositionCardProps): PositionCardSlots {
  // The chain and the capture lane are route facts: on a Base page the
  // receipts must name the sweep and link to Basescan, not the index and
  // Etherscan. Read from context, as the event cards do.
  const coords: MorphoCoords = { marketId: v.marketId, chainId: useChainId(), source: useCaptureSource() };
  const detail = surface === "detail";
  const collSym = v.collateralSymbol ?? "—";
  const hasColl = v.collateral > 0;
  const hasDebt = morphoHasDebt(v.borrowSharesRaw);
  const ended = v.status === "closed" || v.status === "liquidated";
  const listed = v.listed && listedReceipts ? { L: v.listed, R: listedReceipts } : null;
  // A token whose decimals did not load has no known scale: its figures name
  // the token and state no amount.
  const collFigure = (value: number) =>
    v.collateralDecimalsUnread ? (
      <TokenAmountNotLoaded address={v.collateralToken ?? ""} label={collSym} />
    ) : (
      <AssetAmount value={value} symbol={collSym} address={v.collateralToken} />
    );
  const loanFigure = (value: number) =>
    v.loanDecimalsUnread ? (
      <TokenAmountNotLoaded address={v.loanToken ?? ""} label={v.loanSymbol} />
    ) : (
      <AssetAmount value={value} symbol={v.loanSymbol} address={v.loanToken} />
    );
  // The "?" the same modals serve Morpho on Ethereum and Morpho Blue on Base;
  // only the deployment the card's session names, and a Pendle principal token
  // as collateral, change the prose.
  const positionModal = (o: Pick<MorphoPositionModalOpts, "status" | "hasDebt" | "peakDebt">) =>
    morphoPositionModal({
      ...o,
      base: session === "morpho-base",
      arbitrum: session === "morpho-arbitrum",
      pt: isPendlePt(v.collateralSymbol),
    });

  const status: PositionCardStatus | null = v.status === "open" ? null : STATUS[v.status];
  const marketPair = <MorphoMarketPair label={v.marketLabel} marketId={v.marketId} loanToken={v.loanToken} />;
  const identity = morphoCardIdentity({
    lltv: v.lltv,
    listingOwner: detail ? undefined : { wallet: v.owner, session, vault: v.vaultOwner },
  });
  const counters: PositionCardMetaProps = {
    lastActivityAt: v.lastTs,
    eventCount: v.txCount,
    liquidated: v.everLiquidated,
    liquidationCount: v.liquidationCount,
    // The foot strip reads transactions, warnings, then the age (ui-jobs 270).
    ...(detail ? { order: "age-last" as const } : {}),
  };

  let heads: PositionCardHead[];
  let outcome: PositionCardOutcome | undefined;
  const left: PositionPanelRow[] = [];
  const right: PositionPanelRow[] = [];
  let foot: ReactNode = null;
  let learnMore: LearnMoreContent;

  if (ended) {
    // Closed / liquidated: collateral and borrowed have unwound to 0, so the
    // headline is what the position held at its height — highest recorded
    // collateral + debt (chain-state MAX over its life; token amounts only).
    // A LISTED row has no history behind it, and a seeded replay recorded no
    // running high: both say the peaks are not recorded here.
    const unrecorded = listed != null || !!v.peaksPartial;
    const owed = !unrecorded && v.peakDebtOwed != null && v.peakDebtOwed > 0;
    learnMore = positionModal({
      status: v.status,
      peakDebt: unrecorded ? "unrecorded" : owed ? "owed" : "principal",
    });
    const dash = <span className="text-rb-500">{"—"}</span>;
    heads = [
      {
        id: "peak-collateral",
        label: CARD_VOCAB.peakCollateral,
        value: listed ? (
          <Prov info={listed.R.notRecorded(`The highest ${collSym} collateral this position ever held`)}>{dash}</Prov>
        ) : !unrecorded && v.peakCollateral > 0 ? (
          <Prov info={morphoPeakCollateralProv(collSym, coords, v.peaksFrom)}>{collFigure(v.peakCollateral)}</Prov>
        ) : null,
        sub: unrecorded ? notRecordedNote("wallet") : undefined,
      },
      {
        id: "peak-debt",
        label: CARD_VOCAB.peakDebt,
        value: listed ? (
          <Prov info={listed.R.notRecorded(`The highest ${v.loanSymbol} debt this position ever owed`)}>{dash}</Prov>
        ) : owed ? (
          <Prov info={morphoPeakOwedProv(v.loanSymbol, coords, v.peaksFrom)}>
            {loanFigure(v.peakDebtOwed as number)}
          </Prov>
        ) : !unrecorded && v.peakBorrowed > 0 ? (
          <Prov info={morphoPeakBorrowedProv(v.loanSymbol, coords)}>{loanFigure(v.peakBorrowed)}</Prov>
        ) : null,
        sub: unrecorded
          ? notRecordedNote("wallet")
          : owed
            ? "owed at its events, interest included"
            : v.peakBorrowed > 0
              ? "principal only: accrued interest not included"
              : undefined,
      },
    ];
    outcome = {
      word: v.status === "liquidated" ? "Liquidated" : "Closed",
      // The row dates its newest event, which need not be the liquidation.
      dates: v.lastTs ? [{ ...(v.status === "liquidated" ? { label: "Closed" } : {}), at: v.lastTs }] : undefined,
    };
  } else {
    learnMore = positionModal({ status: v.status, hasDebt });
    // The live read counts only when it is fresh.
    const chain = live && !live.chainStale ? live : null;
    const readBy = serverReadOf(chain);
    const rows = chain && morphoHeadRows(chain);
    const chainCoords: MorphoChainCoords | undefined = live
      ? {
          marketId: live.marketId,
          marketLabel: `${live.loanSymbol} / ${live.collateralSymbol}`,
          chainId: coords.chainId,
        }
      : undefined;
    // The line under Collateral: the collateral's value at the market's oracle,
    // in the loan token (ui-jobs 398), at the two places the USD line writes
    // its cents. A listing reads no market (decision 0018) and draws none.
    const collValue = listed
      ? listed.L.collateralValue
      : chain && chain.oraclePrice > 0
        ? chain.collateralValue
        : undefined;
    const oracleLine =
      !detail || !hasColl || v.loanDecimalsUnread ? undefined : collValue != null ? (
        <RevealTip tip={ORACLE_LINE_TIP} wrap>
          <span className="inline-flex min-w-0 flex-wrap items-center gap-x-1">
            <Prov
              {...figureReceipt(
                listed
                  ? listed.R.collateralValue(collSym, v.loanSymbol, listed.L.block)
                  : capacityProv(
                      "Collateral value",
                      "collateral × oracle price",
                      [rows!.collateral, rows!.oraclePrice],
                      chainCoords,
                      readBy,
                      MORPHO_POSITION_NOTES.collateralWorth,
                    ),
                collValue,
                chain && !listed ? morphoPositionDigits(chain).collateralValue : undefined,
              )}
            >
              <span className="font-bold text-green-400">
                {collValue.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </Prov>
            <TokenChipIcon symbol={v.loanSymbol} address={v.loanToken} size={16} filterable={false} untitled />
            <span className="whitespace-nowrap text-rb-500">at the market&apos;s oracle</span>
          </span>
        </RevealTip>
      ) : listed || chain ? (
        <RevealTip tip="The market's oracle gave no price at the block the card was read at." wrap>
          <span className="text-rb-500">no oracle price at that block</span>
        </RevealTip>
      ) : undefined;
    const collateral: PositionCardHead = {
      id: "collateral",
      label: CARD_VOCAB.collateral,
      ...(oracleLine ? { usd: oracleLine } : {}),
      value: hasColl ? (
        <Prov
          info={
            listed ? listed.R.collateral(collSym, listed.L.block) : positionCollateralProv(collSym, v.atBlock, coords)
          }
        >
          {collFigure(v.collateral)}
        </Prov>
      ) : null,
    };
    // One debt figure: what is owed now, interest included (the borrow
    // shares at the market's totals, accrued to the read). The
    // borrowed-minus-repaid principal stands only where the index was not read.
    const debtValue = listed ? (
      hasDebt ? (
        <Prov
          info={listed.R.debt(
            v.loanSymbol,
            formatNumber(Number(v.borrowSharesRaw)),
            listed.L.totalBorrowAssets ?? "—",
            listed.L.totalBorrowShares ?? "—",
            listed.L.block,
          )}
        >
          {loanFigure(v.borrowed)}
        </Prov>
      ) : null
    ) : v.currentDebt ? (
      <Prov
        info={morphoCurrentDebtProv(
          v.loanSymbol,
          formatNumber(Number(v.borrowSharesRaw)),
          v.currentDebt.totalBorrowAssets,
          v.currentDebt.totalBorrowShares,
          coords,
          v.currentDebt.index,
        )}
      >
        {loanFigure(v.currentDebt.amount)}
      </Prov>
    ) : hasDebt ? (
      <Prov info={positionBorrowedProv(v.loanSymbol, v.atBlock, coords)}>{loanFigure(v.borrowed)}</Prov>
    ) : null;
    // An amount with no icon or USD line on the detail card: named (decision 0066 point 2).
    const asOf = listed || !hasDebt || (detail && (live === null || chain)) ? null : morphoDebtAsOf(v, !detail);
    const debtAsOf = asOf && <BalanceDate {...asOf} />;
    heads = [
      collateral,
      {
        id: "debt",
        label: CARD_VOCAB.debt,
        value: debtValue,
        tier: "amount",
        ...(debtAsOf ? { below: debtAsOf } : {}),
      },
    ];
    // A row that holds a supply alone states it in their place, dated by the
    // stored totals it is priced at.
    if (!detail && !hasColl && !hasDebt && v.supply) {
      const { amount, index } = v.supply;
      heads = [
        {
          id: "supplied",
          label: "Supplied",
          tier: "amount",
          value:
            amount != null ? (
              <Prov info={morphoSupplyHeldProv(v.loanSymbol, v.supply, coords)}>{loanFigure(amount)}</Prov>
            ) : null,
          unavailable: amount == null ? "market totals not read" : undefined,
          sub: amount != null && index && !index.atHead ? `as of ${formatDate(index.readAt)}` : undefined,
        },
      ];
    }

    // The risk headline, from the page's live read: the health factor as
    // Morpho's docs define it (collateral value × LLTV ÷ debt), with the LTV
    // and the market's LLTV on the line under it (ui-jobs 628). A listing
    // reads no market (decision 0018).
    const ltvUsable =
      chain && chain.currentDebt > 0 && chain.maxBorrow > 0 && chain.ltv != null && chain.ltv > 0 ? chain : null;
    if (detail && live !== undefined && hasDebt) {
      const lltvNow = live?.lltv ?? v.lltv;
      const hf = ltvUsable?.healthFactor ?? null;
      heads.push({
        id: "health-factor",
        label: MORPHO_TERMS.healthFactor,
        labelTip: HEALTH_FACTOR_TIP,
        pending: live === null,
        value:
          ltvUsable && hf != null ? (
            <Prov
              info={morphoHealthFactorProv(
                {
                  collateralValue: ltvUsable.collateralValue,
                  lltv: ltvUsable.lltv,
                  debt: ltvUsable.currentDebt,
                  healthFactor: hf,
                  loanSymbol: v.loanSymbol,
                  digits: morphoPositionDigits(ltvUsable),
                },
                chainCoords,
                readBy,
              )}
            >
              <HealthFactorFigure hf={hf} />
            </Prov>
          ) : null,
        sub: ltvUsable ? (
          <span className="whitespace-nowrap">
            LTV <Prov info={morphoLtvProv(ltvUsable, chainCoords, readBy)}>{pct(ltvUsable.ltv as number)}</Prov> · LLTV{" "}
            {pct(lltvNow)}
          </span>
        ) : undefined,
      });
    }

    if (detail) {
      // A panel figure in the loan token draws its icon after it (anatomy C18).
      const loanAsset = { symbol: v.loanSymbol, address: v.loanToken };
      // The left column: what the debt costs and how much more it can take.
      const debtNow = listed ? v.borrowed : v.currentDebt?.amount;
      const apr = v.borrowApr ?? chain?.borrowApr;
      if (hasDebt && apr != null && debtNow != null && !v.loanDecimalsUnread) {
        left.push(
          {
            id: "borrow-rate",
            label: MORPHO_TERMS.borrowRate,
            value: (
              <Prov info={morphoBorrowRateNowProv(apr)}>
                <PanelFigure>{(morphoApy(apr) * 100).toFixed(2)}%</PanelFigure>
              </Prov>
            ),
            tip: "The market's borrow rate now, from its interest rate model at the head block, compounded over a year. It moves with the market's utilization.",
          },
          {
            id: "yearly-cost",
            label: "Costs per year",
            value: (
              <Prov info={morphoYearlyCostProv(v.loanSymbol, apr, debtNow)}>
                ~<AmountText value={debtNow * morphoApy(apr)} format="compact" />
              </Prov>
            ),
            asset: loanAsset,
            tip: "The debt now times the Borrow APY: what a year costs while the rate holds.",
          },
        );
      }
      // What the debt's interest is counted to: a line at the card's foot
      // (TO-DO-position-card 341).
      if (listed && hasDebt) {
        foot = (
          <>
            The debt includes interest to block <BlockRef block={listed.L.block} />, the block every figure on the card
            was read at.
          </>
        );
      } else if (v.currentDebt?.index?.stale) {
        foot = (
          <>
            The debt includes interest to {formatDate(v.currentDebt.index.readAt)} (block{" "}
            <BlockRef block={v.currentDebt.index.block} />
            ), when the market&apos;s interest index was last read.
          </>
        );
      } else if (!listed && !v.currentDebt && hasDebt) {
        foot = <>The debt is what was borrowed less what was repaid: the market&apos;s interest index was not read.</>;
      }
      if (chain && chain.currentDebt > 0 && chain.maxBorrow > 0) {
        left.push({
          id: "room-to-borrow",
          label: "Room to borrow",
          value: (
            <Prov
              {...figureReceipt(
                capacityProv(
                  "Available to borrow",
                  "collateral value × lltv − live debt",
                  [rows!.collateralValue, rows!.lltv, rows!.debt],
                  chainCoords,
                  readBy,
                  MORPHO_POSITION_NOTES.room,
                ),
                Math.max(0, chain.maxBorrow - chain.currentDebt),
                morphoPositionDigits(chain).room,
              )}
            >
              <AmountText value={Math.max(0, chain.maxBorrow - chain.currentDebt)} format="compact" />
            </Prov>
          ),
          asset: loanAsset,
          tip: "How much more the position can borrow: the collateral's value at the market's oracle times the LLTV, less the debt.",
        });
      }

      // The right column: the distance to liquidation.
      if (ltvUsable) {
        const hf = ltvUsable.healthFactor;
        if (hf != null && hf > 1) {
          right.push({
            id: "liquidation-drop",
            label: "Liquidates on a drop of",
            value: (
              <Prov
                info={capacityProv(
                  "Collateral price drop to liquidation",
                  "1 − 1 ÷ health factor",
                  [
                    {
                      label: "health factor",
                      value: formatExact(hf),
                      kind: "chain-derived",
                      note: "collateral value × lltv ÷ live debt",
                    },
                    rows!.collateralValue,
                    rows!.lltv,
                    rows!.debt,
                  ],
                  chainCoords,
                  readBy,
                  MORPHO_POSITION_NOTES.drop,
                )}
              >
                {fallTextTenths(1 - 1 / hf)}
              </Prov>
            ),
            tip: `How far the ${collSym} price at the market's oracle can fall before the LTV reaches the LLTV and the position can be liquidated.`,
          });
        }
      }
    }
  }

  // The headlines' read-mores on a detail card.
  const HEAD_TIP = {
    collateral: `The ${collSym} supplied to this market as collateral. It earns no interest and backs the loan up to the market's LLTV.`,
    debt: `The ${v.loanSymbol} the position owes this market, including the interest accrued at the market's borrow rate.`,
  };
  const tipped = (h: PositionCardHead): PositionCardHead =>
    h.labelTip || !(h.label === CARD_VOCAB.collateral || h.label === CARD_VOCAB.debt)
      ? h
      : { ...h, labelTip: h.id === "debt" ? HEAD_TIP.debt : HEAD_TIP.collateral };
  // The position's name (ui-jobs 703): the market pair and the owner.
  const name = positionName({
    market: v.marketLabel,
    noun: POSITION_NOUN[session],
    id: v.owner,
    term: lltvTag(v.lltv),
  });
  const common = {
    status,
    heads: detail ? heads.map(tipped) : heads,
    identity,
    tag: morphoCardTag(marketPair),
    counters,
    outcome,
    name,
  };
  if (!detail) return { ...common, surface: "listing", menu: null };

  const menu: PositionCardMenu = {
    leading: () => (
      <MorphoMenuRows
        marketId={v.marketId}
        positionId={session === "morpho-base" || session === "morpho-arbitrum" ? undefined : v.positionId}
        pagePath={morphoPagePath(session, v)}
      />
    ),
    exports: exports ?? undefined,
  };
  const detailCommon = {
    ...common,
    surface: "detail" as const,
    explainer: { body: explanation ?? null },
    learnMore,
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
    panel: [left, right],
    foot: foot ? <p className="mt-3 text-xs text-rb-500">{foot}</p> : undefined,
  };
}

/** The Morpho position card: its slots, drawn by the shared card. */
export function MorphoPositionCard(props: MorphoPositionCardProps) {
  return <PositionCard slots={useMorphoCardSlots(props)} />;
}

/** Build a card view from a listing row (MorphoPositionSummary, the api builder's presentation shape). */
export function viewFromSummary(s: MorphoPositionSummary): MorphoPositionView {
  return {
    positionId: s.positionId,
    marketId: s.marketId,
    marketLabel: s.marketLabel,
    loanSymbol: s.loanSymbol,
    collateralSymbol: s.collateralSymbol,
    loanToken: s.loanToken,
    collateralToken: s.collateralToken,
    isIdle: s.isIdle,
    owner: s.owner,
    status: s.status,
    ...(s.loanDecimalsUnread ? { loanDecimalsUnread: true as const } : {}),
    ...(s.collateralDecimalsUnread ? { collateralDecimalsUnread: true as const } : {}),
    collateral: s.collateral.amount,
    borrowed: s.borrowed.amount,
    peakCollateral: s.peak.collateral,
    peakBorrowed: s.peak.borrowed,
    borrowSharesRaw: s.borrowSharesRaw,
    currentDebt: s.currentDebt,
    ...(s.supply ? { supply: s.supply } : {}),
    lltv: s.lltv,
    eventCount: s.activity.eventCount,
    txCount: s.activity.txCount,
    lastTs: s.activity.lastTs,
    everLiquidated: s.everLiquidated,
    badDebt: s.badDebt,
    listed: s.listed,
  };
}
