"use client";

// Polaris CDP card — one (market, cdpId): a slot builder for the shared
// position card (components/shared/position-card.tsx), as Liquity V2's is.
//
// THE GRAIN IS THE CDP NFT: the card is one CDP in one market — the id and
// the market are the identity, the holder a mutable fact shown beside them.
// UNITS ARE NATIVE: pETH collateral, the market's stablecoin as debt. USD
// appears once, as the collateral's value by the protocol's own price feed,
// labelled as a testnet figure.
//
// STATUS IS TWO-AXIS. The lifecycle pill says open / closed / liquidated; the
// liquidation history is the orthogonal axis — on this protocol an id is
// minted once, so a liquidated CDP is always terminal, but the meta cluster
// still carries the count the way every explorer does.
//
// THE RATIO COLUMN STATES ONE FIGURE PER LANE, and says which it is. On the
// chain lane it is the contract's own getICR(id) against MCR, the floor in
// every mode — stated flat. On the index lane
// it is an APPROXIMATION, marked ≈: the row's last emitted collateral and
// debt priced at the market's own feed, from the one market-board read the
// listing makes per page load (never one read per row). Interest since the
// last touch and the PSM's pending share settle only at the next touch, so
// the two can differ — the ≈, the tooltip and the receipt all say so. Without
// the board read the column stays a dash (a bar while the fetch is in
// flight); it never states a ratio it cannot price.
//
// The card view builds from EITHER lane: `viewFromSummary` (the index row —
// the last CDPUpdated's resulting figures) or `viewFromChain` (the live
// overlay — the cdpManager's own entire figures at head, the primary truth on
// the detail page).

import type { PolarisDeployment } from "@/lib/polaris/deployments";
import { usePolarisDeployment } from "@/components/protocol/polaris/polaris-deployment";
import { polarisDebtUsd, polarisEquity, polarisPethUsd } from "@/lib/polaris/usd-receipt";
import type { MedianiserState } from "@/lib/polaris/medianiser-state";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { positionName, shortPositionId } from "@/lib/shared/position-name";
import { ListingTag } from "@/components/shared/listing-tag";
import { TokenFigure } from "@/components/shared/token-figure";
import { useState, type ReactNode } from "react";
import { AlertTriangle, Check, Copy, Image as ImageIcon, Link2 } from "lucide-react";
import { AssetPopover } from "@/components/shared/asset-popover";
import { RevealTip } from "@/components/shared/reveal-tip";
import { HeadingTip } from "@/components/shared/tip-label";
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
import { StatValue } from "@/components/shared/stat-value";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { PolarisMapMenuItem } from "./polaris-map-menu-item";
import { WalletPill } from "@/components/shared/wallet-pill";
import { TokenChipIcon } from "@/components/shared/token-chip-icon";
import { formatExact, formatUnitsExact, formatUsdValue, withRealMinus, numberText } from "@/lib/utils/format";
import { Prov } from "@/components/shared/provenance";
import { CARD_VOCAB, ratioLabel } from "@/lib/shared/card-vocab";
import { latestStateProv, lifetimeLegProv, peakProv } from "@/lib/polaris/event-provenance";
import {
  polarisDebtOwed,
  polarisPendingAtFeed,
  polarisPsmOutcomeAtFeed,
  type PolarisLifetime,
  type PolarisPendingRead,
} from "@/lib/polaris/economics";
import { polarisPsmOutcomeAtFeedProv } from "@/lib/polaris/economics-explanation";
import {
  listingIcrProv,
  liveEntireProv,
  liveIcrProv,
  liveMcrProv,
  liveModeProv,
  liveOwnerProv,
  livePendingToSettleProv,
  liveRateProv,
  polarisAnnualCostProv,
  againstHoldingProv,
} from "@/lib/polaris/live-provenance";
import {
  AGAINST_HOLDING_NONE,
  isAgainstHoldingNone,
  type PolarisAgainstHolding,
  type PolarisAgainstHoldingNone,
} from "@/lib/polaris/against-holding";
import { PETH, POLARIS_MARKET_CONFIG, type PolarisMarket } from "@/lib/polaris/asset-catalog";
import { POLARIS_WORDS } from "@/lib/polaris/event-templates";
import { polarisCdpNftUrl, polarisPositionHref } from "@/lib/polaris/routes";
import {
  polarisClaimPaidWholeBalance,
  polarisSurplusClaimProv,
  polarisSurplusCreditProv,
  polarisSurplusState,
  polarisSurplusUnreadProv,
} from "@/lib/polaris/surplus-claim";
import { LinkedTx } from "@/components/shared/linked-tx";
import { dateTimeText } from "@/lib/frankencoin/figures";
import { formatDate } from "@/lib/date";
import type { PolarisSurplusContext } from "@/lib/shared/types/event-shape";
import { SEPOLIA_CHAIN_ID } from "@/lib/shared/chains";
import type { Provenance } from "@/components/shared/provenance";
import type { PolarisPositionSummary, PolarisPositionStatus } from "@/lib/sources/api/polaris-positions";
import type { PolarisChainResponse } from "@/lib/api/fetch-polaris-position";
// Type-only — lib/sources/chain/* is server-only, and an `import type` is
// erased before the client bundle is built (the markets view does the same).
import type { PolarisMarketsChainResponse } from "@/lib/sources/chain/polaris-position";
import { formatPolarisRatio, polarisFloorLine, polarisFloorWords } from "@/lib/polaris/ratio-format";
import { formatCompact } from "@/lib/shared/format-compact";
import { positionLink } from "@/lib/shared/position-link";

export interface PolarisPositionView {
  market: PolarisMarket;
  cdpId: string;
  stableSymbol: string;
  /** The current holder — null once the NFT is burned and no index row names
   *  the last one. */
  owner: string | null;
  /** A listing searched by a wallet that held this CDP and sent its NFT on:
   *  where it went and when (ui-jobs 715). */
  formerHold?: { movedTo: string; movedAt: number | null } | null;
  status: PolarisPositionStatus;
  liquidated: boolean;
  /** Collateral (pETH) — the entire figure on the chain lane, the last
   *  CDPUpdated's resulting figure on the index lane. */
  coll: number;
  collRaw: string | null;
  debt: number;
  debtRaw: string | null;
  /** Collateral valued by the protocol's own feed — the position read on the
   *  chain lane, the market board's own legs on the index lane. */
  collUsd: number | null;
  /** The receipts behind collUsd, debtUsd and equity: the shown rows, each
   *  price at its read's block (ui-jobs 743). */
  collUsdProv?: Provenance | null;
  debtUsdProv?: Provenance | null;
  equityProv?: Provenance | null;
  /** The debt in USD: USDp at one dollar, GOLDp at the XAU/USD leg of the
   *  same read. */
  debtUsd: number | null;
  /** Chain lane only — entireColl × the feed's pETH-in-debt-unit price, minus
   *  the debt owed, from the shown rows (lib/polaris/usd-receipt.ts). A valuation at the block, not a
   *  profit — may be negative. An entire debt below zero is the stables the
   *  next touch mints to the holder, so it adds to the equity. */
  equity: number | null;
  /** Chain lane only — the debt as recorded at the last touch, the base the
   *  entire debt's pending legs are added to. */
  recordedDebt: number | null;
  /** The collateral ratio as a fraction; null without debt, or without a
   *  price. On the chain lane it is getICR(id); on the index lane the row's
   *  own coll × the market's feed ÷ its own debt — an approximation, and the
   *  card marks it one. */
  icr: number | null;
  mcr: number | null;
  /** Null where the mode was not read. */
  defensiveMode: boolean | null;
  /** The market-board read the ratio needs has not answered yet — the ratio
   *  slot holds a bar rather than a dash. Never true once it has settled,
   *  answered or not. */
  pricePending: boolean;
  /** Chain lane only — the legs pending since the last touch, native units. */
  pending: PolarisPendingRead | null;
  /** Chain lane only — the feed's pETH price in the debt unit at this block. */
  pethInDebt: number | null;
  /** The rate in force, fraction; its two parts on the chain lane only. */
  interestRate: number | null;
  primaryRate: number | null;
  secondaryRate: number | null;
  /** Terminal-card headlines (lifetime maxima). */
  peakColl: number;
  peakDebt: number;
  /** The peaks count a liquidation's own seized state (the detail page reads
   *  the rows; the listing has only the index's maxima). */
  peaksCountLiquidation?: boolean;
  /** A liquidated CDP's collateral surplus, set aside for the owner to claim
   *  (the liquidation row's `_collSurplus`); the detail page reads it from
   *  the rows. */
  surplus?: number;
  /** What became of that surplus (the timeline's `surplus`, riding the
   *  liquidation row), with the liquidation's coordinates for the receipts. */
  surplusInfo?: { ctx?: PolarisSurplusContext; txHash: string; blockNumber: number };
  lastActivityAt: number | null;
  eventCount: number;
  liqCount: number;
  transferCount: number;
  /** Which lane the figures assert. */
  basis: "chain" | "index";
  blockNumber: number | null;
}

const collProv = (d: PolarisDeployment, v: PolarisPositionView): Provenance =>
  v.basis === "chain" ? liveEntireProv(d, "coll", v.market) : latestStateProv(d, "coll", v.market);
const debtProv = (d: PolarisDeployment, v: PolarisPositionView): Provenance =>
  v.basis === "chain" ? liveEntireProv(d, "debt", v.market) : latestStateProv(d, "debt", v.market);

const pct = (f: number): string => `${(f * 100).toFixed(1)}%`;
const pct2 = (f: number): string => `${(f * 100).toFixed(2)}%`;

/** The read-more on "defensive mode" in the ratio headline's floor line. */
const DEFENSIVE_MODE_TIP =
  "The market's reserve is thin against its debt. Until it recovers, borrowing, withdrawing and closing with debt are blocked, and a new position needs 150% to open.";

/** What the Debt label says on a CDP that owes nothing. */
const COLLATERAL_ONLY_TIP = "Owes nothing at this block. A Polaris position can hold collateral with no debt.";

/** What the Debt label says on a CDP whose entire debt is below zero. */
const OWED_TIP = "The debt is below zero. The position's next event mints this amount to the holder.";

/** A pETH price in the market's own stablecoin, at a readable grain: three
 *  decimals under 1, two under 100, whole numbers above (USDp's feed runs in
 *  the thousands, where a compact "5K" would hide the move). Shared with the
 *  "Since its last touch" block, which states the same quantity at both ends
 *  of its window. */
export const formatPethPrice = (p: number): string => {
  if (p < 0.01) return "<0.01";
  if (p < 1) return p.toFixed(3);
  if (p < 100) return p.toFixed(2);
  return numberText(p, { maximumFractionDigits: 0 });
};

/** A figure in the card's cost and debt-sum lines, in the compact form
 *  (lib/shared/format-compact.ts), as the Debt figure above it reads; the
 *  exact decimal rides `data-prov-exact` for the receipt. */
export function CardSumAmount({ value }: { value: number }) {
  return <span data-prov-exact={formatExact(value)}>{formatCompact(value)}</span>;
}

/** A card figure in the compact form (lib/shared/format-compact.ts, anatomy
 *  C10): 2 dp below a thousand, 1 dp with K, M or B from it. The exact decimal
 *  rides the tip and the inspector's `data-prov-exact`. The token stands beside
 *  it as an icon (`assets`). `signed` keeps a negative's minus; `plus` also
 *  marks a positive, for a stat whose sign is its direction. */
function CardFigure({
  value,
  symbol,
  exact,
  signed = false,
  plus = false,
}: {
  value: number;
  symbol: string;
  exact?: string;
  signed?: boolean;
  plus?: boolean;
}) {
  const lead = plus && value >= 0 ? "+" : "";
  const full = lead + (signed || plus ? withRealMinus(exact ?? formatExact(value)) : (exact ?? formatExact(value)));
  const face = formatCompact(value);
  const shown = lead + (signed || plus ? withRealMinus(face) : face);
  return (
    <RevealTip tip={`${full} ${symbol}`} label={`${full} ${symbol}`}>
      <span data-prov-exact={full} data-prov-symbol={symbol}>
        {shown}
      </span>
    </RevealTip>
  );
}

/** A figure with the token named in words and by its glyph, for a cell that
 *  has no icon slot of its own (Surplus to claim). The word and the glyph wrap
 *  under the figure where the column is too narrow for all three. */
function CardAmount(props: { value: number; symbol: string; address: string; exact?: string; prov?: Provenance }) {
  const figure = <CardFigure value={props.value} symbol={props.symbol} exact={props.exact} />;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      {props.prov ? <Prov info={props.prov}>{figure}</Prov> : figure}
      <span data-prov-hidden="" className="inline-flex items-center gap-2">
        <span className="text-[0.55em] font-medium text-rb-500">{props.symbol}</span>
        <span className="inline-flex items-center justify-center rounded-full bg-raised p-0.5">
          <TokenChipIcon symbol={props.symbol} address={props.address} size={28} filterable={false} />
        </span>
      </span>
    </span>
  );
}

/** The card's surplus line on a liquidated CDP: the credit, and what became of
 *  it (claimed and when, unclaimed, or not yet read). */
function surplusExtra(d: PolarisDeployment, v: PolarisPositionView): { label: string; value: ReactNode } {
  const info = v.surplusInfo;
  const sur = info?.ctx;
  const state = polarisSurplusState(sur);
  const coords = { market: v.market, cdpId: v.cdpId, txHash: info?.txHash, blockNumber: info?.blockNumber };
  const amount = sur ? Number(sur.credit) : (v.surplus ?? 0);
  const label = state === "claimed" ? "Surplus claimed" : state === "unclaimed" ? "Surplus to claim" : "Surplus";
  let note: ReactNode;
  if (state === "claimed" && sur?.claim) {
    const claimProv = polarisSurplusClaimProv(d, coords, sur);
    const when = <span>{dateTimeText(sur.claim.timestamp)}</span>;
    note = (
      <>
        <div className="text-xs mt-0.5 text-rb-500">
          Claimed {claimProv ? <Prov info={claimProv}>{when}</Prov> : when}, in <LinkedTx txHash={sur.claim.txHash} />
        </div>
        {polarisClaimPaidWholeBalance(sur) ? (
          <div className="text-xs mt-0.5 text-rb-500">The claim paid the owner&apos;s whole balance.</div>
        ) : null}
      </>
    );
  } else if (state === "unclaimed") {
    note = <div className="text-xs mt-0.5 text-rb-500">Unclaimed, claimable by the owner.</div>;
  } else {
    note = (
      <div className="text-xs mt-0.5 text-rb-500">
        <Prov info={polarisSurplusUnreadProv(d, coords, sur)}>
          <span>The claim state has not been read yet.</span>
        </Prov>
      </div>
    );
  }
  return {
    label,
    value: (
      <>
        <StatValue>
          <CardAmount
            value={amount}
            symbol={PETH.symbol}
            address={d.contracts.tokens.peth}
            prov={sur ? polarisSurplusCreditProv(d, coords, sur) : undefined}
          />
        </StatValue>
        {note}
      </>
    ),
  };
}

/** A headline's token icon; it opens the asset's popover with the exact figure. */
function assetIcon(symbol: string, address: string, figure: string): ReactNode {
  return (
    <AssetPopover symbol={symbol} address={address} chainId={SEPOLIA_CHAIN_ID} figure={`${figure} ${symbol}`}>
      <TokenChipIcon symbol={symbol} address={address} size={28} filterable={false} untitled />
    </AssetPopover>
  );
}

/** The "moved to" tip on a listing row searched by a wallet that held the
 *  CDP and sent its NFT on (ui-jobs 715). */
function movedToTip(movedAt: number | null): string {
  return movedAt != null
    ? `This wallet held the position until ${formatDate(movedAt)}, then sent its NFT to the wallet shown.`
    : "This wallet held the position, then sent its NFT to the wallet shown.";
}

/** The card's tag on both surfaces: the market and the CDP id. Its copy and
 *  NFT actions live in the CDP page's ⋮. */
function CdpIdentity({ v }: { v: PolarisPositionView }) {
  const cfg = POLARIS_MARKET_CONFIG[v.market];
  return <ListingTag market={cfg.stable.symbol} id={v.cdpId} />;
}

/** The CDP's rows at the head of the card's ⋮: its number with a copy, its
 *  NFT, its holder's Polaris map (ui-jobs 942), and a link to this page. */
export function CdpMenuRows({ v, close }: { v: PolarisPositionView; close: () => void }) {
  const deployment = usePolarisDeployment();
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (key: string, value: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    });
  };
  return (
    <>
      <ToolsMenuItem
        icon={copied === "id" ? <Check size={16} /> : <Copy size={16} />}
        title={`${POSITION_NOUN.polaris} ${shortPositionId(v.cdpId)}`}
        subtitle={copied === "id" ? "Copied" : "Copy the position number"}
        onClick={() => copy("id", v.cdpId)}
      />
      <ToolsMenuItem
        icon={<ImageIcon size={16} />}
        title="Position NFT"
        subtitle="Open it on Etherscan"
        opensPage
        onClick={() => window.open(polarisCdpNftUrl(deployment, v.market, v.cdpId), "_blank", "noopener")}
      />
      <PolarisMapMenuItem wallet={v.owner} close={close} />
      <ToolsMenuItem
        icon={copied === "link" ? <Check size={16} /> : <Link2 size={16} className="-rotate-45" />}
        title="Link to this position"
        subtitle={copied === "link" ? "Copied" : "Copy the page's address"}
        onClick={() => copy("link", positionLink(polarisPositionHref(deployment, v.market, v.cdpId)))}
      />
    </>
  );
}

/** The holder's receipt on the page's wallet row: on the chain lane the
 *  holder is the NFT's ownerOf at head. */
export function polarisOwnerWrap(
  d: PolarisDeployment,
  v: PolarisPositionView,
): ((pill: ReactNode) => ReactNode) | undefined {
  if (v.basis !== "chain" || !v.owner) return undefined;
  const owner = v.owner;
  return (pill) => (
    <Prov info={liveOwnerProv(d, v.market)} value={owner}>
      {pill}
    </Prov>
  );
}

/** What a Polaris page or listing hands the card. */
interface PolarisPositionCardBase {
  v: PolarisPositionView;
  /** The CDP's summed ledger (lib/polaris/economics.ts), for the stats that
   *  sum its touches. Absent on the listing. */
  lifetime?: PolarisLifetime | null;
  /** "Against holding pETH" (lib/polaris/against-holding.ts): the figure, why
   *  it is not stated, or "pending" while the head read is in flight. Absent
   *  on the listing. */
  againstHolding?: PolarisAgainstHolding | PolarisAgainstHoldingNone | "pending" | null;
}

/** The position page's card or a listing row. The page's card names its ⋮
 *  exports (S57): `null` or `undefined` while they are not built, so a page
 *  that forgets them fails tsc. */
export type PolarisPositionCardProps = PolarisPositionCardBase &
  (
    | { surface: "listing"; exports?: undefined }
    | { surface?: "detail"; exports: PositionCardExports | null | undefined }
  );

/** The "Against holding pETH" stat: the figure in pETH and its share of the
 *  pETH deposited, each with its receipt; the reason where it is not stated. */
function againstHoldingRow(
  d: PolarisDeployment,
  r: PolarisAgainstHolding | PolarisAgainstHoldingNone | "pending",
  market: PolarisMarket,
  stable: string,
): PositionPanelRow {
  const tip =
    `Compared with holding the pETH deposited: the pETH this position holds, withdrew and was left as surplus, ` +
    `plus its net ${stable} (borrowed, less repaid and still owed) valued at today's price, less the pETH deposited.`;
  let value: ReactNode;
  if (r === "pending") value = <SkeletonBar width={96} figure height={24} />;
  else if (isAgainstHoldingNone(r))
    value = (
      <span className="text-sm font-normal text-rb-500" data-figure="against-holding-none">
        {AGAINST_HOLDING_NONE[r.none]}
      </span>
    );
  else {
    value = (
      <span data-figure="against-holding">
        <TokenFigure symbol={PETH.symbol} address={d.contracts.tokens.peth}>
          <Prov info={againstHoldingProv(d, r, market)} value={formatExact(r.gain)} symbol={PETH.symbol}>
            <span>
              <CardFigure value={r.gain} symbol={PETH.symbol} plus />
            </span>
          </Prov>
        </TokenFigure>
      </span>
    );
  }
  return { id: "against-holding", label: "Against holding pETH", tip, value };
}

/** The Polaris slots for the shared position card: the headlines, the panel,
 *  the tag, the ⋮ and the counters, from the CDP's view. */
export function polarisCardSlots(
  d: PolarisDeployment,
  { v, surface = "detail", exports, lifetime, againstHolding }: PolarisPositionCardProps,
): PositionCardSlots {
  const detail = surface === "detail";
  const cfg = POLARIS_MARKET_CONFIG[v.market];
  const stable = v.stableSymbol;
  const stableAddress = d.contracts.markets[v.market].stable;
  const index = v.basis === "index";

  const status: PositionCardStatus | null =
    v.status === "liquidated"
      ? { word: "Liquidated", tone: "danger" }
      : v.status === "closed"
        ? { word: "Closed", tone: "muted" }
        : null;

  const counters = {
    lastActivityAt: v.lastActivityAt,
    eventCount: v.eventCount,
    liquidationCount: v.liqCount > 0 ? v.liqCount : null,
    // The foot strip reads transactions, warnings, then the age.
    ...(detail ? { order: "age-last" as const } : {}),
  };

  // The position's name (ui-jobs 703): the market's stable and the CDP id.
  const name = positionName({ market: stable, noun: POSITION_NOUN.polaris, id: v.cdpId });
  // The listing names the holder; the detail page's wallet row names the
  // holder. Both surfaces carry the market and the CDP as the tag (ui-jobs 807).
  const identity = detail ? undefined : v.formerHold ? (
    // The searched wallet held this CDP and sent its NFT on (ui-jobs 715).
    <span className="inline-flex min-w-0 items-center gap-1.5 text-xs text-rb-500" data-moved-to={v.formerHold.movedTo}>
      <RevealTip tip={movedToTip(v.formerHold.movedAt)} focusable className="text-rb-400 focus-ring rounded-sm">
        moved to
      </RevealTip>
      <WalletPill wallet={v.formerHold.movedTo} ensName={null} filterProtocol={d.session} bookmark />
    </span>
  ) : (
    v.owner && <WalletPill wallet={v.owner} ensName={null} filterProtocol={d.session} bookmark />
  );

  const ended = v.status === "closed" || v.status === "liquidated";
  let heads: PositionCardHead[];
  let outcome: PositionCardOutcome | undefined;

  if (ended) {
    // One sentence each (Miles, 16 Oct 2026); why a peak can exceed the
    // deposits, and what a liquidation writes in, is the receipt's to say.
    const peakTip = (what: "coll" | "debt") =>
      `The most ${what === "coll" ? `pETH the position held` : `${stable} the position owed`} after any transaction on it${
        v.peaksCountLiquidation ? ", its liquidation included" : ""
      }.`;
    heads = [
      {
        id: "peak-collateral",
        label: CARD_VOCAB.peakCollateral,
        labelTip: peakTip("coll"),
        // Beside the amount on the page, beside the label in a listing.
        ...(detail
          ? {
              assets:
                v.peakColl > 0 ? assetIcon(PETH.symbol, d.contracts.tokens.peth, formatExact(v.peakColl)) : undefined,
            }
          : { labelIcon: assetIcon(PETH.symbol, d.contracts.tokens.peth, formatExact(v.peakColl)) }),
        value:
          v.peakColl > 0 ? (
            <Prov info={peakProv(d, "coll", v.market, v.peaksCountLiquidation)}>
              <span className={detail ? "text-ink-heading" : "text-rb-500"}>
                <CardFigure value={v.peakColl} symbol={PETH.symbol} />
              </span>
            </Prov>
          ) : null,
      },
      {
        id: "peak-debt",
        label: CARD_VOCAB.peakDebt,
        labelTip: peakTip("debt"),
        ...(detail
          ? { assets: v.peakDebt > 0 ? assetIcon(stable, stableAddress, formatExact(v.peakDebt)) : undefined }
          : { labelIcon: assetIcon(stable, stableAddress, formatExact(v.peakDebt)) }),
        value:
          v.peakDebt > 0 ? (
            <Prov info={peakProv(d, "debt", v.market, v.peaksCountLiquidation)}>
              <span className={detail ? "text-ink-heading" : "text-rb-500"}>
                <CardFigure value={v.peakDebt} symbol={stable} />
              </span>
            </Prov>
          ) : null,
      },
    ];
    outcome = {
      word: v.status === "liquidated" ? "Liquidated" : "Closed",
      dates: v.lastActivityAt ? [{ at: v.lastActivityAt }] : undefined,
      extra: v.status === "liquidated" && v.surplus != null && v.surplus > 0 ? surplusExtra(d, v) : undefined,
    };
  } else {
    const floorMcr = v.mcr;
    // The live read's entire debt below zero: owed to the holder.
    const owed = v.basis === "chain" ? polarisDebtOwed(v.debt) : 0;
    const floorWords = floorMcr != null ? { mcr: floorMcr, ...polarisFloorWords(floorMcr, v.defensiveMode) } : null;
    const belowMin = v.icr != null && floorMcr != null && v.icr < floorMcr;
    heads = [
      {
        id: "collateral",
        label: CARD_VOCAB.collateral,
        value:
          v.coll > 0 ? (
            <Prov info={collProv(d, v)}>
              <CardFigure
                value={v.coll}
                symbol={PETH.symbol}
                exact={v.collRaw != null ? formatUnitsExact(v.collRaw, 18) : undefined}
              />
            </Prov>
          ) : null,
        assets:
          v.coll > 0
            ? assetIcon(
                PETH.symbol,
                d.contracts.tokens.peth,
                v.collRaw != null ? formatUnitsExact(v.collRaw, 18) : formatExact(v.coll),
              )
            : undefined,
        usd:
          v.collUsd != null && v.collUsd > 0 && v.collUsdProv ? (
            <Prov info={v.collUsdProv} value={formatUsdValue(v.collUsd)}>
              <span className="font-bold text-green-400">{formatUsdValue(v.collUsd)}</span>
            </Prov>
          ) : v.pricePending && v.coll > 0 ? (
            // The USD value needs the same price read the ratio does, so it
            // holds a bar while that is in flight.
            <SkeletonBar width={64} height={12} />
          ) : null,
      },
      {
        id: "debt",
        label: CARD_VOCAB.debt,
        labelTip: owed > 0 ? OWED_TIP : v.debt <= 0 && v.coll > 0 ? COLLATERAL_ONLY_TIP : undefined,
        value:
          v.debt > 0 ? (
            <Prov info={debtProv(d, v)}>
              <CardFigure
                value={v.debt}
                symbol={stable}
                exact={v.debtRaw != null ? formatUnitsExact(v.debtRaw, 18) : undefined}
              />
            </Prov>
          ) : owed > 0 ? (
            // A live entire debt below zero: the stables the next touch mints
            // to the holder, receipted as the debt is.
            <Prov info={debtProv(d, v)}>
              <span className="text-rb-500">Owed </span>
              <CardFigure
                value={owed}
                symbol={stable}
                exact={v.debtRaw != null ? formatUnitsExact(v.debtRaw.replace(/^-/, ""), 18) : undefined}
              />
            </Prov>
          ) : v.coll > 0 ? (
            // A CDP holding collateral and no debt states the word; a dash
            // would read as a missing figure.
            <span className="text-rb-500">none</span>
          ) : null,
        assets:
          v.debt > 0
            ? assetIcon(
                stable,
                stableAddress,
                v.debtRaw != null ? formatUnitsExact(v.debtRaw, 18) : formatExact(v.debt),
              )
            : owed > 0
              ? assetIcon(
                  stable,
                  stableAddress,
                  v.debtRaw != null ? formatUnitsExact(v.debtRaw.replace(/^-/, ""), 18) : formatExact(owed),
                )
              : undefined,
        usd:
          v.debtUsd != null && v.debtUsd > 0 && v.debtUsdProv ? (
            <Prov info={v.debtUsdProv} value={formatUsdValue(v.debtUsd)}>
              <span className="font-bold text-green-400">{formatUsdValue(v.debtUsd)}</span>
            </Prov>
          ) : v.pricePending && v.debt > 0 ? (
            <SkeletonBar width={64} height={12} />
          ) : null,
      },
      {
        id: "collateral-ratio",
        // The index lane's ratio is an approximation (its receipt says where
        // the two legs come from), and the heading says so.
        label: index ? `Estimated ${ratioLabel("cdp").toLowerCase()}` : ratioLabel("cdp"),
        ...(index && {
          labelTip: "Estimated, without interest. View position to see latest ratio.",
          labelTipOnListing: true,
        }),
        value:
          v.icr != null ? (
            <span data-figure="collateral-ratio">
              {index ? (
                <Prov info={listingIcrProv(d, v.market, v)} value={`≈ ${pct(v.icr)}`}>
                  <span className={belowMin ? "text-red-500" : undefined}>
                    {"≈"}&nbsp;{formatPolarisRatio(v.icr, 1, floorMcr ?? undefined)}
                  </span>
                </Prov>
              ) : (
                <Prov
                  info={liveIcrProv(
                    d,
                    v.market,
                    v.pethInDebt != null ? { pethInDebt: v.pethInDebt, block: v.blockNumber } : null,
                    { coll: v.coll, debt: v.debt },
                  )}
                  value={pct(v.icr)}
                >
                  <span className={belowMin ? "text-red-500" : undefined}>
                    {formatPolarisRatio(v.icr, 1, floorMcr ?? undefined)}
                  </span>
                </Prov>
              )}
            </span>
          ) : null,
        pending: v.icr == null && v.pricePending && v.debt > 0,
        // The floor, and in defensive mode the mode's note, each with its
        // receipt.
        sub: floorWords ? (
          <span>
            <Prov info={liveMcrProv(d, v.defensiveMode, v.market, index)} value={pct(floorWords.mcr)}>
              <span>{floorWords.floor}</span>
            </Prov>
            {floorWords.mode && (
              <>
                {" · "}
                <Prov info={liveModeProv(d, v.market, index)} value="defensive">
                  <span data-figure="defensive-mode">
                    <HeadingTip text={floorWords.mode} tip={DEFENSIVE_MODE_TIP} />
                  </span>
                </Prov>
              </>
            )}
          </span>
        ) : undefined,
      },
    ];
    // A listing row whose recorded debt is none has no ratio to estimate.
    if (index && v.debt <= 0) heads.pop();
    // The rate the market charges, on a CDP whose debt accrues it.
    // The page states the market's rate on any debt, one not recorded yet included.
    const owesRecorded = (!index && (v.recordedDebt ?? 0) > 0) || ((index || detail) && v.debt > 0);
    if (owesRecorded)
      heads.push({
        id: "interest-rate",
        label: "Interest rate",
        labelTip: "The yearly rate the market charges on debt, set by the market and read at this block.",
        value:
          v.interestRate != null ? (
            <Prov
              info={liveRateProv(d, "combined", v.market, index, {
                primary: v.primaryRate,
                secondary: v.secondaryRate,
              })}
            >
              <span>{(v.interestRate * 100).toFixed(2)}%</span>
            </Prov>
          ) : null,
        pending: v.interestRate == null && v.pricePending,
        // Its two parts, where the live read states them: the market's set
        // rate and the Health Rate.
        sub:
          v.primaryRate != null && v.secondaryRate != null ? (
            <span data-figure="rate-parts">
              <Prov info={liveRateProv(d, "primary", v.market)} value={pct2(v.primaryRate)}>
                <span>{pct2(v.primaryRate)} primary</span>
              </Prov>
              {" + "}
              <Prov info={liveRateProv(d, "secondary", v.market)} value={pct2(v.secondaryRate)}>
                <span>{pct2(v.secondaryRate)} safety</span>
              </Prov>
            </span>
          ) : undefined,
      });
  }

  // A CDP under the minimum ratio carries its warning above the headlines. The
  // testnet is said once, by the pill in the page heading (ProtocolPageHeading).
  const notice =
    detail && !ended && v.basis === "chain" && v.icr != null && v.mcr != null && v.icr < v.mcr ? (
      <div className="notice-caution flex items-start gap-2 p-3 mb-3 text-sm text-caution-700 dark:text-caution-400">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
        <p>
          Below the minimum ratio: {(v.icr * 100).toFixed(1)}% against {(v.mcr * 100).toFixed(0)}%; anyone may liquidate
          it
        </p>
      </div>
    ) : undefined;

  const common = { status, heads, identity, tag: <CdpIdentity v={v} />, notice, counters, name };
  if (!detail) return { ...common, notice: undefined, surface: "listing", menu: null, outcome };

  const menu: PositionCardMenu = {
    leading: (close) => <CdpMenuRows v={v} close={close} />,
    exports: exports ?? undefined,
  };
  const detailCommon = {
    ...common,
    surface: "detail" as const,
    explainer: { body: null },
    learnMore: undefined,
    menu,
  };
  const holding = againstHolding ? againstHoldingRow(d, againstHolding, v.market, stable) : null;
  if (outcome)
    return {
      readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
      ...detailCommon,
      outcome,
      ...(holding ? { panel: [[holding], []] } : {}),
    };

  // The panel: the CDP's valuation and the market's mode on the left, what
  // the debt costs and what is pending on the right.
  const left: PositionPanelRow[] = [];
  const right: PositionPanelRow[] = [];
  if (v.basis === "chain" && v.equity != null && v.equityProv && v.coll > 0) {
    left.push({
      id: "equity",
      label: "Equity at the feed",
      tip: "The collateral at the market's price feed less the debt owed, read at this block; it moves with the feed and can be negative.",
      value: (
        <TokenFigure symbol={stable} address={stableAddress}>
          <Prov info={v.equityProv}>
            <span>
              <CardFigure value={v.equity} symbol={stable} signed />
            </span>
          </Prov>
        </TokenFigure>
      ),
    });
  }
  if (holding) left.push(holding);
  const annualCost =
    v.basis === "chain" && v.recordedDebt != null && v.recordedDebt > 0 && v.interestRate != null
      ? v.recordedDebt * v.interestRate
      : null;
  if (annualCost != null) {
    right.push({
      id: "annual-cost",
      label: "Costs per year",
      tip: "A year of interest at today's rate on the debt recorded at the last event, the base the contract accrues on; the rate moves.",
      value: (
        <TokenFigure symbol={stable} address={stableAddress}>
          <Prov
            info={polarisAnnualCostProv(v.market, { debt: v.recordedDebt as number, rate: v.interestRate as number })}
            value={String(annualCost)}
            symbol={stable}
          >
            <span>
              ~<CardSumAmount value={annualCost} />
            </span>
          </Prov>
        </TokenFigure>
      ),
    });
  }
  // The legs that settle at the next touch, netted at the feed.
  const feed = v.basis === "chain" ? v.pethInDebt : null;
  if (v.pending && feed != null) {
    const p = polarisPendingAtFeed(v.pending, feed);
    if ([p.interest, p.stabilityGain, p.psm, p.reward].some((x) => x !== 0))
      right.push({
        id: "pending-to-settle",
        label: "Not recorded yet",
        // A pointer at the timeline's live row, which sets out each leg (ui-jobs 396).
        tip: `What the next event writes into the stated figures, netted at the feed in ${stable}.`,
        value: (
          <TokenFigure symbol={stable} address={stableAddress}>
            <Prov info={livePendingToSettleProv(d, v.market, v.pending, feed)}>
              <span data-figure="pending-to-settle">
                <CardFigure value={p.total} symbol={stable} plus />
              </span>
            </Prov>
          </TokenFigure>
        ),
      });
  }
  // The PSM shares the CDP has settled over its life, at the latest feed.
  const psmAtFeed = lifetime && feed != null ? polarisPsmOutcomeAtFeed(lifetime, feed) : null;
  const psmAtFeedProv = lifetime && feed != null ? polarisPsmOutcomeAtFeedProv(lifetime, stable, feed) : null;
  if (psmAtFeed && psmAtFeedProv)
    left.push({
      id: "psm-outcome",
      label: "PSM outcome at the feed",
      tip: `Every peg stability module (PSM) share the position has settled ${POLARIS_WORDS.docs_psm}, its pETH at the latest feed less the debt it moved, in ${stable}.`,
      value: (
        <TokenFigure symbol={stable} address={stableAddress}>
          <Prov info={psmAtFeedProv}>
            <span data-figure="psm-outcome">
              <CardFigure value={psmAtFeed.value} symbol={stable} plus />
            </span>
          </Prov>
        </TokenFigure>
      ),
    });
  if (lifetime && lifetime.stableGains > 0)
    right.push({
      id: "stability-gains",
      label: "Stability gains since open",
      tip: `${stable} the Health Rate has credited against the debt, summed over every event since the open.`,
      value: (
        <TokenFigure symbol={stable} address={stableAddress}>
          <Prov info={lifetimeLegProv(d, "stability gains", stable, v.market)}>
            <span data-figure="stability-gains">
              <CardSumAmount value={lifetime.stableGains} />
            </span>
          </Prov>
        </TokenFigure>
      ),
    });

  return {
    readStatus: { off: "No read status line stands in this card's (i) row yet.", standard: "S53" },
    ...detailCommon,
    outcome: undefined,
    panel: [left, right],
  };
}

/** The Polaris CDP card: its slots, drawn by the shared card. */
export function PolarisPositionCard(props: PolarisPositionCardProps) {
  const deployment = usePolarisDeployment();
  return <PositionCard slots={polarisCardSlots(deployment, props)} />;
}

/** The collateral and debt in dollars from the shown rows, each price at its
 *  read's block (ui-jobs 743): pETH at the curve × ETH/USD, USDp at its $1
 *  face, GOLDp at XAU/USD. No price, no figure. */
function usdOf(
  d: PolarisDeployment,
  market: PolarisMarket,
  coll: number,
  debt: number,
  price: {
    curve: number | null;
    ethUsd: number | null;
    xauUsd: number | null;
    xauState?: MedianiserState | null;
    ethState?: MedianiserState | null;
  } | null,
  block: number | null,
  via: string,
): Pick<PolarisPositionView, "collUsd" | "collUsdProv" | "debtUsd" | "debtUsdProv"> {
  const c =
    price?.curve != null && price.ethUsd != null
      ? polarisPethUsd(d, {
          what: "Collateral in USD",
          coll,
          amountNote: "the CDP's pETH collateral",
          curve: price.curve,
          ethUsd: price.ethUsd,
          ethState: price.ethState,
          block,
          via,
        })
      : null;
  const owed = price
    ? polarisDebtUsd(d, { market, debt, xauUsd: price.xauUsd, xauState: price.xauState, block, via })
    : null;
  return {
    collUsd: c?.usd ?? null,
    collUsdProv: c?.prov ?? null,
    debtUsd: owed?.usd ?? null,
    debtUsdProv: owed?.prov ?? null,
  };
}

/** The equity at the feed from the shown rows. */
function equityOf(d: PolarisDeployment, c: PolarisChainResponse): Pick<PolarisPositionView, "equity" | "equityProv"> {
  const e = c.price
    ? polarisEquity(d, {
        market: c.market,
        coll: c.entireColl,
        debt: c.entireDebt,
        pethInDebt: c.price.pethInDebt,
        block: c.blockNumber,
      })
    : null;
  return { equity: e?.equity ?? null, equityProv: e?.equityProv ?? null };
}

/** Build a card view from the listing summary row (the index).
 *
 *  `markets` is the listing's ONE market-board read for the whole page (the
 *  Liquity V2 pattern: side-fetched once on mount, never per row). Given it,
 *  the row can state a ratio, the floor (MCR), the price that floor is
 *  reached at, the rate the market charges and the collateral's value — all
 *  on the row's own last emitted figures, so all approximate, and the card
 *  marks the ratio as such. `pending` says the read is still in flight, which
 *  is a bar rather than a dash. */
export function viewFromSummary(
  d: PolarisDeployment,
  s: PolarisPositionSummary,
  markets?: PolarisMarketsChainResponse | null,
  pending = false,
): PolarisPositionView {
  const board = markets && !markets.chainStale ? markets.markets.find((m) => m.market === s.market) : undefined;
  const floorMcr = polarisFloorLine(board)?.mcr ?? null;
  const priced = board != null && s.coll > 0 && s.debt > 0;
  return {
    market: s.market,
    cdpId: s.cdpId,
    stableSymbol: s.stableSymbol,
    // A timeline-derived summary of a never-transferred, burned CDP has no
    // holder to name — null, never an empty pill.
    owner: s.owner || null,
    formerHold: s.formerHold ?? null,
    status: s.status,
    liquidated: s.liquidated,
    coll: s.coll,
    collRaw: s.collRaw,
    debt: s.debt,
    debtRaw: s.debtRaw,
    ...usdOf(
      d,
      s.market,
      s.coll,
      s.debt,
      board?.price ?? null,
      markets?.blockNumber ?? null,
      "GET /api/chain/polaris/markets · the market board's prices",
    ),
    equity: null,
    recordedDebt: null,
    icr: priced && board ? (s.coll * board.price.pethInDebt) / s.debt : null,
    mcr: floorMcr,
    defensiveMode: board?.defensiveMode ?? null,
    pricePending: pending,
    pending: null,
    pethInDebt: null,
    interestRate: board?.interestRate ?? null,
    primaryRate: null,
    secondaryRate: null,
    peakColl: s.peakColl,
    peakDebt: s.peakDebt,
    lastActivityAt: s.lastTs,
    // The foot strip counts transactions; an index without tx_count gives the
    // CDPUpdated rows.
    eventCount: s.txCount ?? s.eventCount,
    liqCount: s.liqCount,
    transferCount: s.transferCount,
    basis: "index",
    blockNumber: s.lastBlock,
  };
}

/** Build a card view from the live overlay — the detail page's primary
 *  truth. The lifecycle can only say what head state shows: an open CDP, or a
 *  burned one (closed or liquidated — which of the two is an indexed fact and
 *  arrives by merge; alone, the burn reads "closed"). */
export function viewFromChain(d: PolarisDeployment, c: PolarisChainResponse): PolarisPositionView {
  return {
    market: c.market,
    cdpId: c.cdpId,
    stableSymbol: POLARIS_MARKET_CONFIG[c.market].stable.symbol,
    owner: c.owner,
    status: c.isOpen ? "open" : "closed",
    liquidated: false,
    coll: c.entireColl,
    collRaw: c.entireCollRaw,
    debt: c.entireDebt,
    debtRaw: c.entireDebtRaw,
    ...usdOf(
      d,
      c.market,
      c.entireColl,
      c.entireDebt,
      c.price ?? null,
      c.blockNumber,
      "GET /api/chain/polaris/position",
    ),
    ...equityOf(d, c),
    recordedDebt: c.recordedDebt,
    icr: c.icr,
    mcr: c.mcr,
    defensiveMode: c.defensiveMode,
    pricePending: false,
    pending: c,
    pethInDebt: c.price?.pethInDebt ?? null,
    interestRate: c.interestRate,
    primaryRate: c.primaryRate,
    secondaryRate: c.secondaryRate,
    peakColl: 0,
    peakDebt: 0,
    lastActivityAt: c.lastTouchTime > 0 ? c.lastTouchTime : null,
    eventCount: 0,
    liqCount: 0,
    transferCount: 0,
    basis: "chain",
    blockNumber: c.blockNumber,
  };
}

/** Merge the indexed summary into a chain-first view: the chain keeps every
 *  head figure; the index contributes what head state cannot say — which
 *  terminal state a burned CDP reached, the peaks, the counts, the last
 *  holder. Apart from the terminal word, the chain's lifecycle wins. */
export function mergeChainAndSummary(chain: PolarisPositionView, summary: PolarisPositionSummary): PolarisPositionView {
  return {
    ...chain,
    owner: chain.owner ?? (summary.owner || null),
    status: chain.status === "open" ? "open" : summary.status === "liquidated" ? "liquidated" : "closed",
    liquidated: summary.liquidated,
    peakColl: summary.peakColl,
    peakDebt: summary.peakDebt,
    lastActivityAt: summary.lastTs || chain.lastActivityAt,
    eventCount: summary.txCount ?? summary.eventCount,
    liqCount: summary.liqCount,
    transferCount: summary.transferCount,
  };
}
