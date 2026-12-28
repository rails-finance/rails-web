"use client";

// The position card: one shell every family's card renders through (rails-ops
// TO-DO-position-card 322, ui-jobs 307), on the pattern of the event card's
// `EventCardSlots` (309). The shell owns the frame, the heading row (the
// page's price strip and recency stamp, ui-jobs 430), the status tag, the ⋮
// and its rows, the headline grid, the panel,
// the (i) row with its "?" and the counters, and the receipts scope. A family
// builds one `PositionCardSlots` object (Liquity's `useLiquityCardSlots` in
// components/protocol/liquity-family/liquity-position-card.tsx) and nothing
// else: it supplies figures and words, never which parts exist or where they
// sit.
//
// Two surfaces. `detail` (the position page) is a receipts scope with the
// heading row, the ⋮, the panel, the (i), the "?" and the counters at the foot.
// `listing` is inert content inside a row <Link>: the headlines, the lifecycle
// pill and the family's listing ⋮, with no strip, panel or (i) (324), and
// the counters (recency, counts) together at the card's bottom right.
//
// A card is open or closed by its slots: a closed card carries `outcome` (its
// peaks as `heads`, the Outcome column, and a panel only for lines with no
// head); an open detail card carries `panel`.
//
// The listing branch is the one place in the app where <Prov> is meant to
// trace nothing, and the figures cannot tell which render they are in. The
// shell knows, so it declares it: <ProvUnscoped> keeps the dev unscoped-<Prov>
// warning quiet for listing rows and loud everywhere else.
//
// Hooks for the verifiers: the frame keeps `data-anatomy="P1 C1"` (`C1` on a listing card),
// `data-skel-section` and `data-prov-scope="position-card"`, and adds
// `data-position-card-shell`, `data-card-status`, and on a detail card under a
// page read (`PositionReadProvider`) `data-position-basis="chain|index"`, the
// read the stamp states (`positionBasis`, lib/shared/position-read.ts; absent
// where the page states no read) (and, outside production,
// `data-card-over-cap` on a card past the caps); each headline keeps
// `data-card-row=<i>` and adds `data-card-head=<id>`; the counters carry
// `data-card-counters`, inside a listing card's `data-card-foot`.
//
// The sidebar (C20, rails-ops TO-DO-position-card 427): on every surface the
// frame draws the card's protocol and chain in a zone tinted with the
// protocol's brand hue. From md, a 40px lozenge at the left, round at both
// ends (the mark, the name reading upward, the chain's glyph at its foot), and
// 8px from it the body as its own rounded box (ui-jobs 729); a detail page's
// sections carry the lozenge on (`SectionSidebar`); below md, a bare 12px lozenge 6px from the body,
// the mark and name leading the heading row and the chain glyph at its right
// end. The zone carries no text, control or figure in the hue. On a detail
// card the name links to the explorer's entry route (ui-jobs 430); a listing
// card is one link, so its name stays text.

import { useFirstViewDefault } from "@/components/shared/first-view/default";
import { useContext, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { Share } from "lucide-react";
import {
  PositionCardStripSlot,
  useHeadingWallet,
  usePositionTrailDrawn,
  usePositionTrailNamed,
  usePublishPositionCardMenu,
  usePublishPositionCardName,
  type CardMenuCrumb,
} from "@/components/shared/position-card-strip";
import { MenuWalletTools, useWalletMenuRows, withWalletRows } from "@/components/shared/wallet-menu";
import { PositionReadStamp, usePositionReadKind } from "@/components/shared/position-read";
import { positionBasis } from "@/lib/shared/position-read";
import { AssetBreakdownPanel, type AssetBreakdown } from "@/components/shared/asset-donut";
import { BreakdownOverlay, assetsWords } from "@/components/shared/stat-breakdown";
import { InSentence } from "@/components/shared/in-sentence";
import { InlineAssetCluster } from "@/components/shared/inline-asset-cluster";
import { AmountUnread } from "@/components/shared/not-loaded";
import { withoutFirst, type AssetMark } from "@/lib/shared/asset-mark";
import { PeakLine, type PeakHeadFigure } from "@/components/shared/closed-peak";
import { QuietTipsContext, RevealTip } from "@/components/shared/reveal-tip";
import {
  ListingRowContext,
  PositionCardEdgeContext,
  usePositionCardIdentity,
  type PositionCardIdentity,
} from "@/components/shared/position-card-edge";
import { ChainGlyph } from "@/components/icons/chain-glyphs";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { formatUsdValue } from "@/lib/utils/format";
import { POSITION_CARD_FRAME, POSITION_CARD_FRAME_BOX, POSITION_CARD_PAD } from "@/lib/shared/ui-grammar";
import {
  Prov,
  ProvInert,
  ProvReceiptsScope,
  ProvUnscoped,
  type Provenance,
  useReceiptRegistry,
} from "@/components/shared/provenance";
import { SectionExplainer, type SectionExplainerSlot } from "@/components/shared/section-explainer";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import {
  POSITION_CARD_MAX_HEADS,
  POSITION_CARD_MAX_STATS,
  PositionCardPanel,
  type PositionPanelColumns,
} from "@/components/shared/position-card-panel";
import { PositionCardMeta, type PositionCardMetaProps } from "@/components/shared/position-card-meta";
import { RowHelp } from "@/components/shared/row-help";
import { HeadingTip, TipLabel } from "@/components/shared/tip-label";
import { StatusDot, type DotTone } from "@/components/shared/status-dot";
import { StatDash, StatValue } from "@/components/shared/stat-value";
import { ToolsMenu } from "@/components/shared/tools-menu";
import { ExportMenu, type ExportMenuProps } from "@/components/shared/export-menu";
import { SavePositionRow, useSavedEndedRefresh, useSavedNameRefresh } from "@/components/shared/saved-items";
import type { PositionName } from "@/lib/shared/position-name";
import type { SavedLink } from "@/lib/shared/sessions";
import { formatDate } from "@/lib/date";
import { SkeletonBar } from "@/components/shared/skeleton-card";
import { unavailableWords } from "@/components/shared/position-card-panel";
import { featureOn, type Feature } from "@/lib/shared/feature-off";

export type { PositionPanelRow, PositionPanelColumns } from "@/components/shared/position-card-panel";

/** The status tag's colour: `muted` for an ending the owner chose or a
 *  dormant state (Closed, Zombie, Repaid, Expired, Denied), `danger` for a
 *  forced exit (Liquidated, Defaulted), `caution` for an ending a third party
 *  forced without a loss (Redeemed, Unsettled). */
export type PositionCardTone = "muted" | "danger" | "caution";

/** A position that is not plainly live: the word on the tag, and its tone. */
export interface PositionCardStatus {
  word: string;
  tone: PositionCardTone;
  /** The tag's read-more: a "?" after the tag on a detail card, drawn as a
   *  panel row's is. */
  tip?: string;
  /** A sub-code the tag also carries where the state has its own key row
   *  (rails-ops reference/app-anatomy.md): "C6.1", a shut-down Trove. */
  anatomy?: string;
  /** The word's receipt, where the state is a fact read from a source
   *  (a Trove opened and closed in one transaction, ui-jobs 747). */
  prov?: Provenance;
}

/** One headline figure. */
export interface PositionCardHead {
  /** The headline's name: its React key and `data-card-head`. */
  id: string;
  label: string;
  /** What the label means, on hover or tap (a dotted underline). A detail
   *  card's tip can carry receipts (a node); a listing keeps a string one. */
  labelTip?: ReactNode;
  /** Keep `labelTip` on a listing card, where tips are otherwise quiet: a
   *  headline whose label needs its meaning in the row (Polaris's estimated
   *  ratio). */
  labelTipOnListing?: boolean;
  /** An icon after the label. A headline whose asset belongs beside its
   *  figure puts it in `assets`. */
  labelIcon?: ReactNode;
  /** Which size the figure takes (decision 0066; ui-jobs 604): an `amount` the
   *  position holds (collateral, debt, total assets) at the headline size, a
   *  `measure` of it (a ratio, a rate, a price, a count) a step down on the
   *  same baseline. Unset, a head with assets, a USD line or a breakdown is an
   *  amount and any other a measure. A card with no amount draws every head at
   *  the headline size. */
  tier?: "amount" | "measure";
  /** The large figure, drawn in the card's figure type. The family keeps its
   *  `Prov`, `FadeNumber` and `HighlightableValue` inside it. `null` draws a
   *  dash. */
  value: ReactNode | null;
  /** The figure waits on a read: a placeholder bar stands where it lands
   *  (the loading grammar, skeleton-card.tsx), at the figure's line height. */
  pending?: boolean;
  /** The read the figure needs has failed: the cell says so in a few words
   *  (`true`: "price unavailable") and is never left empty (TO-DO-position-card
   *  313). */
  unavailable?: true | string;
  /** The asset icon cluster beside the figure (its `AssetPopover`). */
  assets?: ReactNode;
  /** The line beneath the figure: its USD value, green for a live position and
   *  muted for a historic one (the node carries the colour). `null` keeps the
   *  line's height with nothing in it (unpriced), so the row stays level;
   *  absent draws no line, as on a figure already in USD. */
  usd?: ReactNode | null;
  /** A short third line in the muted label colour: the batch manager under
   *  Interest rate, "interest-free". */
  sub?: ReactNode;
  /** A side of two or more assets: on a detail card the donut button after
   *  the icon cluster opens their breakdown in a popover (a bottom sheet on
   *  a phone), one side at a time (`asset-donut.tsx`). */
  breakdown?: AssetBreakdown;
  /** A side stated by its assets (a closed account's peaks): on a detail
   *  card the figure and its small line are the C19 button that opens
   *  `panel`, the assets one line each, in the same dropdown, headed `label`
   *  (the peak label). A listing card draws them with no button. Built by
   *  `assetsHead`. */
  list?: { label: string; count: number; panel: ReactNode };
  /** A small line under the figure, inside the C19 button where there is one:
   *  a closed account's other assets at 16 px (`assetsHead`). */
  below?: ReactNode;
  /** Words the C19 button's name carries where there is no total: a closed
   *  side's figure and why its asset leads. */
  state?: string;
  /** A closed account side's one-day peak value (components/shared/closed-
   *  peak.tsx), on a detail card: its dropdown states it under the heading
   *  (`PeakLine`); the face does not. */
  peak?: PeakHeadFigure;
  /** The side's USD total and its receipt: the breakdown's heading states it
   *  exact, and carries the receipt the headline (inside the button) cannot. */
  total?: { usd: number; info: Provenance };
}

/** A head stated by its assets (`PositionCardHead.list`), opening `panel`
 *  under `label`. The caller passes a mark for every asset the panel lists,
 *  a reserve whose decimals did not load included, so the icons and "+N" add
 *  up to the lines.
 *
 *  Without `figure`, the icons are the figure, or a "—" with why where no
 *  asset's decimals were read. With it (a closed account's
 *  main asset, components/shared/closed-peak.tsx) the figure leads with its
 *  icon and a small line under it reads `also` ("Also supplied", "Also
 *  collateral", "Also borrowed") with the other assets at 16 px, `main`
 *  left out once (`withoutFirst`). */
export function assetsHead(
  label: string,
  assets: (AssetMark & { decimalsUnread?: true; noDecimals?: true })[],
  panel: ReactNode,
  figure?: { figure: ReactNode; main: AssetMark; state?: string; also?: string },
): Pick<PositionCardHead, "value" | "list" | "below" | "state"> {
  const list = { label, count: assets.length, panel };
  if (!figure) {
    // No token here had its decimals read: the face says so with a "—".
    const unread = assets.length > 0 && assets.every((a) => a.decimalsUnread);
    return {
      value: unread ? <AmountUnread tokens={assets} /> : <InlineAssetCluster assets={assets} />,
      list,
    };
  }
  const rest = withoutFirst(assets, figure.main);
  return {
    value: figure.figure,
    ...(rest.length > 0
      ? {
          below: (
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5" data-card-below="">
              {figure.also}
              <InlineAssetCluster assets={rest} size={16} overlap={5} />
            </span>
          ),
        }
      : {}),
    ...(figure.state ? { state: figure.state } : {}),
    list,
  };
}

/** The (i) Explanation at the foot of a detail card, drawn through the
 *  shared `SectionExplainer`. */
export type PositionCardExplainer = SectionExplainerSlot;

/** The export shapes on the card's ⋮: Copy position, View as Markdown,
 *  Download CSV (`ExportMenu`'s props). */
export type PositionCardExports = Omit<ExportMenuProps, "variant" | "leading">;

/** The detail card's ⋮. The shell draws the family's identity rows first
 *  (`leading`: the position ID with copy, its NFT, the link to its page), then
 *  the export shapes, then Show or Hide provenance for the card. With no
 *  exports the ⋮ holds the identity rows and the provenance row. */
export interface PositionCardMenu {
  leading?: (close: () => void) => ReactNode;
  /** The family's unit in the ⋮'s rows and name; absent, "position". */
  noun?: string;
  /** The export shapes (S57); `undefined` while the page has not built
   *  them; `{ off }` where the card has none yet, `{ none }` where the
   *  surface has none by design (row 3.80), each with why. */
  exports: Feature<PositionCardExports | undefined>;
}

/** A closed position's Outcome column, beside its peaks. */
export interface PositionCardOutcome {
  /** "Closed", "Liquidated", "Fully redeemed"; coloured by the status tone. */
  word: string;
  /** The column's label where the word is not an ending ("Status"). */
  label?: string;
  /** Dated lines under the word; a line with no label is the date alone. */
  dates?: { label?: string; at: number }[];
  /** A line under the dates (a liquidated Trove's claimable surplus). */
  footnote?: ReactNode;
  /** A fourth column ("Time open", "Surplus to claim"). */
  extra?: { label: string; value: ReactNode };
  /** What the ending means: a "?" after the Outcome label on a detail card,
   *  drawn as a panel row's is. */
  tip?: string;
}

/** The activity counters, and `extra`: a badge after the counts (Frankencoin's
 *  challenge marker on its listing). */
export type PositionCardCounters = PositionCardMetaProps & { extra?: ReactNode };

/** What both surfaces take. */
interface PositionCardSlotsCommon {
  /** `null` for a live position, else the tag (detail) or the lifecycle
   *  pill's word (listing). A live listing card shows OPEN. */
  status: PositionCardStatus | null;
  /** A tip for a live position's dot, where `status` is null: on the wallet
   *  it rides on the dot's title beside the edge's "At risk" (ui-jobs 894). */
  statusTip?: string;
  /** 1 to 4 headlines, left to right, on a grid of four at lg, two below it,
   *  one on a phone. A closed card passes its peaks. */
  heads: PositionCardHead[];
  /** Labels that carry information (270 item 6: Aave's market, Fluid's
   *  type, the testnet marker; the owner on a listing). Detail draws them at
   *  the right end of the heading row; listing after the pill, as Liquity
   *  V2's listing draws its owner. */
  identity?: ReactNode;
  /** The position's market and ID (`ListingTag`), after the status pill on
   *  both surfaces (ui-jobs 807). */
  tag?: ReactNode;
  /** `false` on a card with no open/closed life (a vault, a holding, an
   *  account, a redeemer): no lifecycle pill, so a live card draws no OPEN. */
  lifecycle?: false;
  /** A line above the headlines that stays in view: a deprecation banner, a
   *  running challenge, a refused reason. */
  notice?: ReactNode;
  /** The activity counters (age, transactions, liquidations, redemptions).
   *  Detail draws them at the right of the (i) row, listing at the right of
   *  the heading row. `null` where a card has none. */
  counters: PositionCardCounters | null;
  /** `false` on a card that is not a position (the vault card V2, the vault
   *  row V1), on a page that names its protocol and chain: no sidebar (C20),
   *  which marks a position, and no C20.1. A detail card keeps the chain's
   *  glyph at the heading row's right end at every width (C20.2). */
  sidebar?: false;
  /** The position's name, "<market> · <Noun> <id>" (lib/shared/position-name.ts,
   *  ui-jobs 703): a saved position's default name, kept current on each
   *  visit. Absent, the saved name is read off C5 and the tab title. */
  name?: PositionName;
}

export interface PositionCardDetailCommon extends PositionCardSlotsCommon {
  surface: "detail";
  /** The card's noun phrase, which names the (i) toggle ("vault
   *  explanation"); absent, "Position summary". The card draws no heading
   *  (ui-jobs 430). */
  heading?: string;
  explainer: PositionCardExplainer;
  /** The "?" beside the (i) pane's foot (S52); `undefined` while the card
   *  draws no pane yet; `{ off }` where the card has none yet, `{ none }`
   *  where the surface has none by design (row 3.80), each with why. */
  learnMore: Feature<LearnMoreContent | undefined>;
  /** The ⋮; `null` draws none (an inert embed such as the home hero). */
  menu: PositionCardMenu | null;
  /** A full-width strip beneath the panel (Morpho Base's allocation band). */
  band?: ReactNode;
  /** A card-specific line at the foot, above the (i) row (a loading status). */
  foot?: ReactNode;
  /** The read stamp at the right of the heading row, before the ⋮ (a vault
   *  card's "Read 10:12 UTC", `SectionReadStamp`). */
  stamp?: ReactNode;
  /** A passing read status ("Loading current state…"), on one line in the
   *  (i) row before the counters (S53): the row is there whether or not it is,
   *  so the card keeps its height as the status comes and goes. `undefined`
   *  while there is none to state; `{ off }` where the card states none
   *  yet, `{ none }` where the surface has none by design (row 3.80), each
   *  with why. */
  readStatus: Feature<Exclude<ReactNode, null>>;
}

/** An open position on its page: the panel is required (empty columns draw
 *  nothing). */
interface PositionCardDetailOpen extends PositionCardDetailCommon {
  panel: PositionPanelColumns;
  outcome?: undefined;
}

/** A closed position on its page: peaks and Outcome. `panel` is optional
 *  here, for the lines that have no head (SparkLend's not-collateral peaks,
 *  f(x)'s reconciliation rows); it draws beneath the peaks. */
interface PositionCardDetailClosed extends PositionCardDetailCommon {
  outcome: PositionCardOutcome;
  panel?: PositionPanelColumns;
}

/** A row of a listing. */
export interface PositionCardListingSlots extends PositionCardSlotsCommon {
  surface: "listing";
  /** A listing ⋮, or `null`. Every family passes `null`: the listing card is
   *  one link and its position's actions live in the page's ⋮ (Miles,
   *  17 Oct 2026). A menu here must stop a press from reaching the <Link>. */
  menu: ReactNode | null;
  /** Present on a closed position. */
  outcome?: PositionCardOutcome;
  /** What stands where the lifecycle pill does, on a row that is not a
   *  position (the vault row, V1: its asset and venue mark). Absent, the pill. */
  lead?: ReactNode;
  /** The frame's `data-anatomy` code; absent, `C1`. */
  anatomy?: string;
}

export type PositionCardDetailSlots = PositionCardDetailOpen | PositionCardDetailClosed;
export type PositionCardSlots = PositionCardDetailSlots | PositionCardListingSlots;

const OUTCOME_TONE: Record<PositionCardTone, string> = {
  muted: "text-rb-500",
  danger: "text-red-400",
  caution: "text-tone-caution",
};

// The headlines sit in one strict grid whatever their number (decision 0040):
// four columns at lg, two below it down to a phone. A card of three leaves the
// fourth cell empty, so headline figures line up across every family.
const OPEN_GRID = "grid grid-cols-2 lg:grid-cols-4 gap-4";
// A closed card is four columns wide (peaks, Outcome, the extra) so cards in
// a stack line up.
const CLOSED_GRID = "grid grid-cols-2 sm:grid-cols-4 gap-4";

/** The lozenge's width from md (C20). The page's sections draw theirs at the
 *  same width and gap (`SectionSidebar`). */
export const SIDEBAR_BAR_W = "md:w-10";

/** The name's short form where the bar is too short for the whole name: the
 *  version alone for a protocol that has one ("Aave V3" → "V3"), else the
 *  name's first word ("Morpho Blue" → "Morpho"). */
export function shortProtocolName(name: string): string {
  const version = /\bV\d+(?:\.\d+)?$/i.exec(name);
  return version ? version[0] : name.split(/\s+/)[0];
}

/** The bar's name, rotated to read upward, standing on the chain's glyph with
 *  the bar's empty run above it, under the mark. The whole name stands where its length fits the space the bar leaves it;
 *  otherwise the short form. Measured, so a card of any height picks its own.
 *  With `href` (a detail card) the name is the link to the explorer. */
function SidebarName({ name, id, href }: { name: string; id: string; href?: string }) {
  const slotRef = useRef<HTMLSpanElement>(null);
  const fullRef = useRef<HTMLSpanElement>(null);
  const [full, setFull] = useState(true);
  useLayoutEffect(() => {
    const slot = slotRef.current;
    const measure = fullRef.current;
    if (!slot || !measure) return;
    const fit = () => {
      // Hidden below md: nothing to choose.
      if (slot.clientHeight === 0) return;
      const pad = parseFloat(getComputedStyle(slot).paddingTop) + parseFloat(getComputedStyle(slot).paddingBottom);
      setFull(measure.offsetHeight <= slot.clientHeight - pad);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(slot);
    return () => ro.disconnect();
  }, [name]);
  const shown = full ? name : shortProtocolName(name);
  const vertical = "whitespace-nowrap [writing-mode:vertical-rl] rotate-180";
  return (
    <span ref={slotRef} className="relative flex min-h-0 flex-1 flex-col items-center justify-end overflow-hidden py-2">
      <span ref={fullRef} aria-hidden="true" className={`invisible absolute text-[11px] leading-none ${vertical}`}>
        {name}
      </span>
      {href ? (
        <Link
          href={href}
          aria-label={`${name} explorer`}
          data-rail-identity={id}
          className={`rounded-sm text-[11px] leading-none text-brand-zone transition-colors hover:text-foreground focus-visible:text-foreground focus-ring ${vertical}`}
          data-card-sidebar-name={full ? "full" : "short"}
        >
          {shown}
        </Link>
      ) : (
        <>
          <span
            aria-hidden="true"
            className={`text-[11px] leading-none text-brand-zone ${vertical}`}
            data-card-sidebar-name={full ? "full" : "short"}
          >
            {shown}
          </span>
          <span className="sr-only">{name}</span>
        </>
      )}
    </span>
  );
}

/** The lozenge below md (C20): 12px wide, bare, its mark and name in the
 *  heading row (C20.1, C20.2). Needs a frame that sets `--brand-hue`. */
const NARROW_LOZENGE = "w-3 shrink-0 rounded-full bg-brand-zone";
function NarrowLozenge() {
  return <span aria-hidden="true" className={`${NARROW_LOZENGE} md:hidden`} />;
}

/** The sidebar's lozenge from md (C20): the protocol's mark at the top, its
 *  name reading upward, the chain's glyph at the foot. */
function SidebarPanel({ identity, link }: { identity: PositionCardIdentity; link: boolean }) {
  return (
    <div
      className={`relative hidden shrink-0 flex-col items-center rounded-full bg-brand-zone py-3 ${SIDEBAR_BAR_W} md:flex`}
      data-anatomy="C20"
      data-card-sidebar={identity.protocol.id}
    >
      <ProtocolIcon id={identity.protocol.id} className="h-4 w-4 shrink-0 text-brand-mark [&:is(img)]:grayscale" />
      <SidebarName
        name={identity.protocol.name}
        id={identity.protocol.id}
        href={link ? identity.protocol.href : undefined}
      />
      {/* Outside the row's quiet tips: the glyph's tip names the chain. */}
      <QuietTipsContext.Provider value={false}>
        <RevealTip tip={identity.chain.name} focusable align="start" className="rounded-sm focus-ring">
          <span
            role="img"
            aria-label={identity.chain.name}
            className="flex h-4 items-center text-brand-zone"
            data-card-sidebar-chain=""
          >
            <ChainGlyph id={identity.chain.id} className="h-4 w-4 shrink-0" />
          </span>
        </RevealTip>
      </QuietTipsContext.Provider>
    </div>
  );
}

/** One headline: its label, then the figure and the lines under it. */
function PositionCardRow({
  index,
  head,
  label,
  labelTip,
  headerIcon,
  help,
  explain,
  className,
  style,
  children,
}: {
  index: number;
  /** The headline's name (`data-card-head`). */
  head: string;
  label: string;
  labelTip?: ReactNode;
  headerIcon?: ReactNode;
  /** A "?" read-more after the label (the Outcome's `tip`). */
  help?: string;
  /** A detail card: the label itself opens its read-more. */
  explain?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return (
    <div className={`min-w-0 ${className ?? ""}`} style={style} data-card-row={index} data-card-head={head}>
      <div className="flex items-center gap-1.5 text-xs font-semibold text-rb-500">
        {explain ? (
          <HeadingTip text={label} tip={labelTip ?? help} />
        ) : (
          // A listing passes a labelTip only where the head keeps it.
          <QuietTipsContext.Provider value={false}>
            <TipLabel text={label} tip={typeof labelTip === "string" ? labelTip : undefined} />
          </QuietTipsContext.Provider>
        )}
        {headerIcon}
        {help && !explain && <RowHelp tip={help} name={label} />}
      </div>
      {children}
    </div>
  );
}

/** A detail card's lifecycle pill, the listing's (ui-jobs 807), with the
 *  status's "?" beside it. */
function DetailPill({ status }: { status: PositionCardStatus | null }) {
  return (
    <span className="inline-flex items-center">
      <StatusPill status={status} />
      {status?.tip && <RowHelp tip={status.tip} name={status.word} />}
    </span>
  );
}

/** The lifecycle on both surfaces as a status dot (ui-jobs 856, in place of
 *  the OPEN/CLOSED pill): green for a live position, else the status word's
 *  tone; the word is its tip and accessible name, with its receipt where it
 *  has one; every card draws it, on the wallet view too ("At risk" there in
 *  the caution tone, `PositionCardEdge`). An open position the wallet stamps
 *  "Not read" (`edge.unread`) draws none, that stamp its one mark. A shut-down
 *  Trove (C6.1) past its liquidation line can still be liquidated, so its word
 *  says both. */
function StatusPill({ status, liveTip }: { status: PositionCardStatus | null; liveTip?: string }) {
  const edge = useContext(PositionCardEdgeContext);
  // An unread open position carries one mark, the wallet's "Not read" stamp.
  if (edge?.unread) return null;
  const shutAtRisk = status?.anatomy === "C6.1" && edge?.atRisk;
  const word = status ? `${status.word}${shutAtRisk ? ", at risk" : ""}` : edge?.atRisk ? "At risk" : "Open";
  const tone: DotTone = status ? status.tone : edge?.atRisk ? "caution" : "open";
  // The wallet's card sits inside one link, so a status tip rides on the
  // dot's title and its screen-reader text there (ui-jobs 894).
  const tip = status ? status.tip : liveTip;
  const walletTip = edge?.surface === "wallet" && tip ? tip : undefined;
  const words = <span className="sr-only">{walletTip ? `${word}. ${walletTip}` : word}</span>;
  return (
    <span
      className="inline-flex h-4 items-center"
      title={walletTip ? `${word}. ${walletTip}` : word}
      data-anatomy={status?.anatomy ? `C6 ${status.anatomy}` : "C6"}
      data-card-status-dot={tone}
    >
      <StatusDot tone={tone} />
      {status?.prov ? <Prov info={status.prov}>{words}</Prov> : words}
    </span>
  );
}

/** A head's resolved tier (`PositionCardHead.tier`). */
const tierOf = (h: PositionCardHead): "amount" | "measure" =>
  h.tier ?? (h.assets != null || h.usd !== undefined || h.breakdown != null || h.list != null ? "amount" : "measure");

/** The small line under a figure (`PositionCardHead.below`): the `sub`
 *  line's size and colour inside the figure's type. */
const BELOW_TYPE = "mt-0.5 text-xs font-normal text-rb-500";

/** A measure's figure: a step under the headline size, in a line box of the
 *  headline's height and dropped to its baseline. */
const MEASURE_TYPE = "!text-lg lg:!text-xl !font-semibold h-8 lg:h-9 flex items-end lg:pb-px";

function HeadBody({
  head,
  toggle,
  measure = false,
}: {
  head: PositionCardHead;
  /** Drawn a step down (`MEASURE_TYPE`). */
  measure?: boolean;
  /** The breakdown's button, where the side has one on a detail card. */
  toggle?: {
    open: boolean;
    panelId: string;
    onToggle: () => void;
    buttonRef: (el: HTMLButtonElement | null) => void;
  };
}) {
  // The figure, the side's icons and "+N" as one button: it opens the
  // breakdown. The figure inside keeps its receipt row but takes no click
  // and no tip; the breakdown's heading carries both.
  const trigger = toggle && (
    <button
      ref={toggle.buttonRef}
      type="button"
      onClick={(e) => {
        // The card can be a link: the press is the button's alone.
        e.preventDefault();
        e.stopPropagation();
        toggle.onToggle();
      }}
      aria-haspopup="dialog"
      aria-expanded={toggle.open}
      aria-controls={toggle.open ? toggle.panelId : undefined}
      aria-label={[
        // A closed side's name leads with its face label ("Peak supplied").
        head.list ? head.label : head.total ? `${head.label} ${formatUsdValue(head.total.usd)}` : head.label,
        head.list && !head.total ? (head.state ?? null) : null,
        head.list ? assetsWords(head.list.count) : head.breakdown ? `${head.breakdown.assets.length} assets` : null,
        "show breakdown",
      ]
        .filter(Boolean)
        .join(", ")}
      className={`-mx-1.5 -my-1 flex cursor-pointer rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-rb-200/70 focus-ring dark:hover:bg-rb-700/60 ${head.below != null ? "flex-col items-start" : "flex-wrap items-center gap-x-1.5"} ${toggle.open ? "bg-rb-200/70 dark:bg-rb-700/60" : ""}`}
      data-card-assets-toggle={head.id}
      data-anatomy="C19"
    >
      <QuietTipsContext.Provider value={true}>
        <ProvInert>{head.value}</ProvInert>
        {head.assets != null && <span className="inline-flex shrink-0 items-center">{head.assets}</span>}
        {head.below != null && (
          <span className={BELOW_TYPE}>
            <ProvInert>{head.below}</ProvInert>
          </span>
        )}
      </QuietTipsContext.Provider>
    </button>
  );
  return (
    <>
      {head.pending ? (
        <div className="mt-2 flex h-8 items-center lg:h-9" data-card-pending="">
          <SkeletonBar width={measure ? 64 : 96} figure />
        </div>
      ) : head.unavailable ? (
        <div className="mt-2 flex h-8 items-center text-sm text-rb-500 lg:h-9" data-card-unavailable="">
          {unavailableWords(head.unavailable)}
        </div>
      ) : head.value == null ? (
        <StatDash />
      ) : (
        <StatValue className={measure ? MEASURE_TYPE : undefined}>
          {trigger ? (
            trigger
          ) : head.assets ? (
            // Wraps inside the column: a long figure puts its icons on the
            // next line rather than push the page out at 390 (ui-jobs 361).
            <span className="flex min-w-0 flex-wrap items-center gap-x-1.5">
              {head.value}
              {/* shrink-0: a long figure must never squeeze the icon away. */}
              <span className="inline-flex shrink-0 items-center">{head.assets}</span>
            </span>
          ) : head.below != null ? (
            <span className="flex flex-col items-start">
              {head.value}
              <span className={BELOW_TYPE}>{head.below}</span>
            </span>
          ) : (
            head.value
          )}
        </StatValue>
      )}
      {head.usd !== undefined && (
        <div className="text-xs mt-0.5 min-h-[1rem] tabular-nums" data-card-usd="">
          {head.usd}
        </div>
      )}
      {head.sub != null && (
        <div className="text-xs mt-0.5 min-h-[1rem] text-rb-500" data-card-sub="">
          {head.sub}
        </div>
      )}
    </>
  );
}

/** The headlines' C19 buttons: one side open at a time, its dropdown anchored
 *  to its button (a bottom sheet on a phone); the card keeps its shape. A side
 *  opens where it has a breakdown of two or more assets or a list, on a
 *  detail card. */
function useHeadPanels(heads: PositionCardHead[], detail: boolean) {
  const [open, setOpen] = useState<string | null>(null);
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
  const panelId = useId();
  const has = (h: PositionCardHead) =>
    detail && ((!!h.breakdown && h.breakdown.assets.length > 1) || (!!h.list && h.list.count > 0));
  const toggleOf = (h: PositionCardHead) =>
    has(h)
      ? {
          open: open === h.id,
          panelId: `${panelId}-${h.id}`,
          onToggle: () => setOpen((o) => (o === h.id ? null : h.id)),
          buttonRef: (el: HTMLButtonElement | null) => {
            buttons.current[h.id] = el;
          },
        }
      : undefined;
  const openHead = heads.find((h) => h.id === open && has(h));
  const close = () => {
    const id = open;
    setOpen(null);
    if (id) buttons.current[id]?.focus();
  };
  const sideOf = (h: PositionCardHead) => (h.id === "debt" ? "debt" : "collateral");
  const panel = openHead && (
    <BreakdownOverlay
      id={`${panelId}-${openHead.id}`}
      label={openHead.list?.label ?? openHead.label}
      total={openHead.total}
      anchor={() => buttons.current[openHead.id] ?? null}
      onClose={close}
    >
      {openHead.list ? (
        <>
          {openHead.peak && <PeakLine peak={openHead.peak} />}
          {openHead.list.panel}
        </>
      ) : openHead.breakdown ? (
        <AssetBreakdownPanel
          key={openHead.id}
          id={`${panelId}-${openHead.id}-body`}
          name={openHead.label}
          side={sideOf(openHead)}
          breakdown={openHead.breakdown}
        />
      ) : null}
    </BreakdownOverlay>
  );
  return { toggleOf, panel };
}

function OpenGrid({ heads, detail }: { heads: PositionCardHead[]; detail: boolean }) {
  const { toggleOf, panel } = useHeadPanels(heads, detail);
  // Tiers apply only where the card holds an amount to stand over its measures.
  const tiered = heads.some((h) => tierOf(h) === "amount");
  return (
    <>
      <div className={OPEN_GRID} data-anatomy="C10">
        {heads.map((h, i) => (
          <PositionCardRow
            key={h.id}
            index={i}
            head={h.id}
            label={h.label}
            labelTip={detail || h.labelTipOnListing ? h.labelTip : undefined}
            headerIcon={h.labelIcon}
            explain={detail}
          >
            <HeadBody head={h} toggle={toggleOf(h)} measure={tiered && tierOf(h) === "measure"} />
          </PositionCardRow>
        ))}
      </div>
      {panel}
    </>
  );
}

/** A closed position's figures, muted to the Closed outcome's grey with
 *  their asset clusters (ui-jobs 856). */
const MUTED_FIGURES =
  "contents [&_*]:!text-rb-500 [&_img]:opacity-60 [&_img]:grayscale [&_svg]:opacity-60 [&_svg]:grayscale";

function ClosedGrid({
  heads,
  outcome,
  tone,
  detail,
  muted = false,
}: {
  heads: PositionCardHead[];
  outcome: PositionCardOutcome;
  tone: PositionCardTone;
  /** The Outcome's "?" draws on a detail card only: a listing card sits
   *  inside its row's link. */
  detail: boolean;
  /** Mute the figures: a listing card, or a detail card that draws its pill. */
  muted?: boolean;
}) {
  const peaks = heads.slice(0, 2);
  const { toggleOf, panel } = useHeadPanels(peaks, detail);
  return (
    <>
      <div className={CLOSED_GRID} data-anatomy="C10">
        {peaks.map((h, i) => (
          <PositionCardRow
            key={h.id}
            index={i}
            head={h.id}
            label={h.label}
            labelTip={detail || h.labelTipOnListing ? h.labelTip : undefined}
            headerIcon={h.labelIcon}
            explain={detail}
          >
            {muted ? (
              <div className={MUTED_FIGURES} data-card-figures-muted="">
                <HeadBody head={h} toggle={toggleOf(h)} />
              </div>
            ) : (
              <HeadBody head={h} toggle={toggleOf(h)} />
            )}
          </PositionCardRow>
        ))}
        {peaks.length < 2 && <div className="hidden sm:block" />}
        <PositionCardRow
          index={2}
          head="outcome"
          label={outcome.label ?? "Outcome"}
          help={detail ? outcome.tip : undefined}
          explain={detail}
        >
          <div className={`text-lg font-bold mt-2 ${OUTCOME_TONE[tone]}`}>{outcome.word}</div>
          {outcome.dates?.map((d, i) => (
            <div key={d.label ?? i} className="text-xs text-rb-500 mt-0.5">
              {d.label ? `${d.label} ${formatDate(d.at)}` : formatDate(d.at)}
            </div>
          ))}
          {outcome.footnote}
        </PositionCardRow>
        {outcome.extra ? (
          <PositionCardRow index={3} head="extra" label={outcome.extra.label}>
            {outcome.extra.value}
          </PositionCardRow>
        ) : (
          <div className="hidden sm:block" />
        )}
      </div>
      {panel}
    </>
  );
}

/** The card's identity (C5) as it reads, its pieces joined with " · ": the
 *  first part of a saved position's default name (ui-jobs 530). */
function identityTextOf(header: HTMLElement | null): string {
  const holder = header?.querySelector<HTMLElement>("[data-card-identity]");
  if (!holder) return "";
  // Each piece's visible text, its inner pieces spaced ("PT-USDe LLTV 91.5%").
  const textOf = (el: Element): string => {
    const parts: string[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.parentElement?.closest(".sr-only")) continue;
      const t = n.textContent?.trim();
      if (t) parts.push(t);
    }
    return parts
      .join(" ")
      .replace(/\s+/g, " ")
      .replace(/ ([%,.)])/g, "$1");
  };
  return Array.from(holder.children).map(textOf).filter(Boolean).join(" · ");
}

/** The card's ⋮ menu; the Trove page's first view draws it in its heading
 *  row. */
export function DetailMenu({
  menu,
  identityText,
  name,
  ended,
  crumb,
  pill,
}: {
  menu: PositionCardMenu;
  identityText: () => string;
  name?: string;
  ended?: SavedLink["ended"];
  /** Opened from the heading in place of the ⋮: its trigger or the
   *  position heading's share button (`crumb.pill`), its name and the rows before
   *  the card's. */
  crumb?: CardMenuCrumb;
  /** The Trove page's first view (Miles, 15 Dec 2026): a share button
   *  after the position's ID, named for `pill.noun` ("Trove menu"); the
   *  family's rows carry the address's and the position's copy and save. */
  pill?: { noun: string };
}) {
  useSavedEndedRefresh(ended);
  useSavedNameRefresh(name);
  // On a touch screen the heading's address first, its menu gone (Miles, "one
  // menu", 14 Dec 2026); the Trove's share menu carries its own.
  const walletRows = useWalletMenuRows(useHeadingWallet());
  // "Save position" after the family's identity rows, before the exports
  // (ui-jobs 530).
  const leading = withWalletRows(pill ? null : walletRows, (close: () => void) => (
    <>
      {crumb?.top}
      {menu.leading?.(close)}
      {!pill && <SavePositionRow identityText={identityText} name={name} ended={ended} noun={menu.noun} />}
    </>
  ))!;
  const variant = crumb && !crumb.pill ? "crumb" : "card";
  const exports = featureOn(menu.exports);
  const share = { glyph: <Share className="size-3.5" aria-hidden="true" />, label: "Share and export" };
  const pillProps = pill
    ? { ...share, heading: pill.noun }
    : crumb?.pill
      ? { ...share, heading: crumb.pill }
      : { label: crumb?.label };
  // The rows are in `leading`: an outer `MenuWalletTools` adds none.
  return exports ? (
    <MenuWalletTools.Provider value={null}>
      <ExportMenu
        leading={leading}
        {...exports}
        noun={menu.noun}
        variant={variant}
        trigger={crumb?.trigger}
        {...pillProps}
      />
    </MenuWalletTools.Provider>
  ) : (
    <ToolsMenu variant={variant} leading={leading} noun={menu.noun} trigger={crumb?.trigger} {...pillProps} />
  );
}

// The caps (decision 0040): at most 4 headlines and 6 stats on a card.
// The slots are built at render from what the position holds (a stat shows
// only where its figure exists), so no static count or tuple type can see the
// number a card reaches; the shell counts what it is handed. Outside
// production an over-cap card warns once in the console and carries
// `data-card-over-cap`; it renders as it is. `npm run check:card-caps`
// (scripts/check-card-caps.mjs) fails on a family's slot builder that can
// reach past the caps unless scripts/card-caps-over.txt lists it, pending
// that protocol's review.
const warnedOverCap = new Set<string>();
function overCap(slots: PositionCardSlots): string | null {
  if (process.env.NODE_ENV === "production") return null;
  const heads = slots.heads.length;
  const stats = slots.surface === "detail" && slots.panel ? slots.panel[0].length + slots.panel[1].length : 0;
  if (heads <= POSITION_CARD_MAX_HEADS && stats <= POSITION_CARD_MAX_STATS) return null;
  const key = `${heads}h${stats}s`;
  const ids = slots.heads.map((h) => h.id).join(",");
  if (typeof window !== "undefined" && !warnedOverCap.has(ids + key)) {
    warnedOverCap.add(ids + key);
    console.warn(
      `[position-card] ${heads} headlines and ${stats} stats: the card holds at most ${POSITION_CARD_MAX_HEADS} and ${POSITION_CARD_MAX_STATS}. Headlines: ${ids}`,
    );
  }
  return key;
}

export function PositionCard({ slots }: { slots: PositionCardSlots }) {
  const registry = useReceiptRegistry();
  const detail = slots.surface === "detail";
  const basis = positionBasis(usePositionReadKind());
  const firstViewDefault = useFirstViewDefault();
  // The wallet heading names the position from here.
  const cardIdentity = usePositionCardIdentity();
  const cardId = usePublishPositionCardName(
    detail ? slots.name : undefined,
    // A card with a sidebar hands the trail its phone mark (C20.1, C20.2).
    cardIdentity && slots.sidebar !== false
      ? {
          protocolId: cardIdentity.protocol.id,
          protocolName: cardIdentity.protocol.name,
          chainId: cardIdentity.chain.id,
          chainName: cardIdentity.chain.name,
        }
      : null,
    cardIdentity?.chain.name,
  );
  // Where the trail names the position, the detail card leaves its name (the
  // tag) and its pill out; the listing card and a page with no trail keep
  // them.
  const trailNamed = usePositionTrailNamed(cardId);
  // With the trail drawn, the page's strip stands in the row under the
  // heading (H7), not in a card.
  const trailDrawn = usePositionTrailDrawn();
  const tag = detail && trailNamed ? null : slots.tag;
  const closed = slots.outcome != null;
  const { extra: countersExtra, ...meta } = slots.counters ?? {};
  const counters = slots.counters ? (
    // `contents`: the wrapper names the cluster without taking part in the row's layout.
    <span className="contents" data-card-counters="">
      <PositionCardMeta {...meta} />
      {countersExtra}
    </span>
  ) : null;
  const headerRef = useRef<HTMLDivElement>(null);
  const cardMenu = slots.surface === "detail" ? slots.menu : null;
  const readStatus = slots.surface === "detail" ? featureOn(slots.readStatus) : undefined;
  const detailMenu = (crumb?: CardMenuCrumb) =>
    cardMenu && (
      <DetailMenu
        menu={cardMenu}
        identityText={() =>
          // The explorer and the position's name, as the trail and the first
          // views' menus write it; a card with no name reads its header.
          slots.name
            ? [cardIdentity?.protocol.name, slots.name.text].filter(Boolean).join(" · ")
            : identityTextOf(headerRef.current)
        }
        name={slots.name?.text}
        ended={
          slots.outcome
            ? { word: slots.status?.word ?? slots.outcome.word, tone: slots.status?.tone ?? "muted" }
            : undefined
        }
        crumb={crumb}
      />
    );
  const edge = useContext(PositionCardEdgeContext);
  const quietTips = useContext(QuietTipsContext);
  // Where the position heading names this card's position, its ⋮ menu opens
  // from the row's share button. The menu renders in the heading,
  // so it takes the card's receipts scope, edge and tips with it.
  usePublishPositionCardMenu(
    cardId,
    cardMenu
      ? (crumb) => (
          <ProvReceiptsScope registry={registry} bounds={false}>
            <PositionCardEdgeContext.Provider value={edge}>
              <QuietTipsContext.Provider value={quietTips}>{detailMenu(crumb)}</QuietTipsContext.Provider>
            </PositionCardEdgeContext.Provider>
          </ProvReceiptsScope>
        )
      : null,
  );
  const menu = detail ? (trailNamed ? null : detailMenu()) : slots.menu;
  const wallet = !detail && edge?.surface === "wallet";
  const identity = cardIdentity;
  // A card with a sidebar: below md its protocol and chain stand in the
  // heading row (C20.1, C20.2), from md the panel carries them. A card with
  // none (`sidebar: false`): a detail card's chain glyph at every width.
  const barred = identity != null && slots.sidebar !== false;
  const narrowOnly = barred ? "md:hidden" : "";
  // Where the position heading names this card's position, the protocol mark
  // stands in the row and the card draws neither it nor the chain glyph
  // (ui-jobs 856).
  const chainPill =
    identity && (barred || detail) && !(trailNamed && barred) ? (
      <span className={`flex items-center ${narrowOnly}`}>
        {/* Outside the row's quiet tips: the glyph's tip names the chain. */}
        <QuietTipsContext.Provider value={false}>
          <RevealTip tip={identity.chain.name} focusable align="end" className="rounded-sm focus-ring">
            <span
              role="img"
              aria-label={identity.chain.name}
              className="flex h-4 items-center text-brand-zone"
              data-pill="chain"
              data-anatomy="C20.2"
            >
              <ChainGlyph id={identity.chain.id} className="h-4 w-4" />
            </span>
          </RevealTip>
        </QuietTipsContext.Provider>
      </span>
    ) : null;
  // On a detail card the name is the link to the explorer (C20.1).
  const markHref = detail ? identity?.protocol.href : undefined;
  const protocolMark =
    barred && identity && !trailNamed ? (
      <span
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-zone md:hidden"
        data-card-protocol={identity.protocol.id}
        data-anatomy="C20.1"
      >
        <ProtocolIcon id={identity.protocol.id} className="h-4 w-4 shrink-0 text-rb-500" />
        {markHref ? (
          <Link
            href={markHref}
            aria-label={`${identity.protocol.name} explorer`}
            className="whitespace-nowrap rounded-sm transition-colors hover:text-foreground focus-visible:text-foreground focus-ring"
          >
            {identity.protocol.name}
          </Link>
        ) : (
          identity.protocol.name
        )}
      </span>
    ) : null;
  const panel = detail ? slots.panel : undefined;
  const over = overCap(slots);

  const header = (
    <div
      ref={headerRef}
      // From md, a detail heading row with nothing in it goes, and the
      // figures start at the card's padding. Below md the protocol mark
      // (C20.1) holds it.
      className={`flex items-start gap-2 mb-3 ${detail ? (trailNamed ? "[&:not(:has([data-card-head-part]:not(:empty)))]:hidden" : "md:[&:not(:has([data-card-head-part]:not(:empty)))]:hidden") : ""}`}
      data-anatomy="C5"
      {...(detail ? { "data-card-header": "" } : {})}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
        {/* Wraps between pieces: at 390px an owner address would break in two
            beside a squeezed label. */}
        {/* On the wallet view an identity left empty by its dropped wallet pill
            takes no gap. */}
        {/* A detail card reads market or ID (and the status tag) at the left,
            then the recency stamp, the price strip and the ⋮ at the right.
            Where the wallet heading names the position
            (ui-jobs 856), the name, the pill and the ⋮ are the row's, and
            the strip stands in the row under the heading (H7): the row holds
            the family's state labels, and from md goes when none are left.
            Below md the right group dissolves into the row, so the strip
            takes a line of its own under the mark and the identity, right-
            aligned (ui-jobs 430). */}
        <span className={`flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 ${wallet ? "[&>:empty]:hidden" : ""}`}>
          {protocolMark}
          {/* One order on both surfaces (ui-jobs 807): the pill, the market
              and ID, then the identity. */}
          {detail ? (
            <>
              {/* A card with no lifecycle draws no OPEN; a status word stands. */}
              {!trailNamed && (slots.status || slots.lifecycle !== false) && (
                <span className="contents" data-card-head-part="">
                  <DetailPill status={slots.status} />
                </span>
              )}
              {/* `contents`: the wrapper names the identity for a saved
                  position's default name without taking part in the row. */}
              <span
                className="contents"
                data-card-identity=""
                data-card-head-part={tag || slots.identity ? "" : undefined}
              >
                {tag}
                {slots.identity}
              </span>
              {/* The block and time of the read behind the figures (ui-jobs 512). */}
              <PositionReadStamp />
            </>
          ) : (
            <>
              {slots.lead ?? <StatusPill status={slots.status} liveTip={slots.statusTip} />}
              {slots.tag && <QuietTipsContext.Provider value={true}>{slots.tag}</QuietTipsContext.Provider>}
              {slots.identity}
            </>
          )}
        </span>
        {detail ? (
          <span className="ml-auto flex items-center gap-2 max-md:contents">
            {/* The page's price strip and recency stamp (H7.2, H6; ui-jobs
                    430), handed over by DetailTopRow. The negative margin keeps
                    the row at its text height. */}
            {slots.stamp && (
              <span className="flex shrink-0 items-center max-md:ml-auto" data-card-stamp="" data-card-head-part="">
                {slots.stamp}
              </span>
            )}
            {!trailDrawn && (
              <PositionCardStripSlot>
                {(strip) => (
                  <span
                    className="-my-1.5 flex shrink-0 items-center gap-1 max-md:order-last max-md:basis-full max-md:justify-end sm:gap-2"
                    data-position-strip=""
                    data-card-head-part=""
                  >
                    {strip}
                  </span>
                )}
              </PositionCardStripSlot>
            )}
            {chainPill && (
              <span
                className={`${slots.stamp ? "" : "max-md:ml-auto "}${narrowOnly}`}
                // A card with no sidebar names its chain here at every width.
                data-card-head-part={barred ? undefined : ""}
              >
                {chainPill}
              </span>
            )}
          </span>
        ) : (
          ((wallet && edge?.stamp) || chainPill) && (
            // Quiet like the figures: the listing card is one link.
            <QuietTipsContext.Provider value={true}>
              <span className="ml-auto flex items-center gap-2">
                {wallet && edge?.stamp && <span className="-my-1.5 flex items-center">{edge.stamp}</span>}
                {chainPill}
              </span>
            </QuietTipsContext.Provider>
          )
        )}
      </div>
      {/* The card's ⋮ at the top right of the header, whatever wraps beside it,
          centred on the heading's first line. */}
      {menu && (
        <span className="-mb-1 -mt-1.5 flex shrink-0 items-center" data-card-head-part="">
          {menu}
        </span>
      )}
    </div>
  );

  const body = (
    <div {...(closed ? { "data-anatomy": "C11" } : {})}>
      {detail ? header : <ListingRowContext.Provider value={true}>{header}</ListingRowContext.Provider>}
      {/* A listing card is one link: its figures and labels open no tips
          (the position page keeps them). */}
      <QuietTipsContext.Provider value={!detail}>
        {/* A live card's figures decay: search quotes the stamp and the
            timeline, and sends readers here for them (ui-jobs 512). */}
        {slots.outcome ? (
          <ClosedGrid
            heads={slots.heads}
            outcome={slots.outcome}
            tone={slots.status?.tone ?? "muted"}
            detail={detail}
            muted={!detail || !trailNamed}
          />
        ) : (
          <div data-nosnippet="">
            <OpenGrid heads={slots.heads} detail={detail} />
          </div>
        )}
      </QuietTipsContext.Provider>
      {panel &&
        (closed ? (
          <PositionCardPanel columns={panel} />
        ) : (
          // A hairline between the headlines and the stats (decision 0066 point 5).
          <div className="mt-6 border-t border-edge-raised" data-nosnippet="" data-card-rule="">
            <PositionCardPanel columns={panel} />
          </div>
        ))}
      {/* A listing card's recency and counts, together at its bottom right. */}
      {!detail && counters && (
        <div className="mt-2 flex items-center justify-end gap-2" data-card-foot="">
          {counters}
        </div>
      )}
    </div>
  );

  const frame = (
    <div
      data-position-card-shell=""
      data-card-status={slots.status ? slots.status.word.toLowerCase() : "live"}
      data-position-basis={detail ? basis : undefined}
      data-skel-section={detail ? "detail-card" : "listing-row"}
      data-anatomy={detail ? "P1 C1" : (slots.anatomy ?? "C1")}
      data-prov-scope={detail ? "position-card" : undefined}
      data-card-over-cap={over ?? undefined}
      className={barred ? LOZENGE_FRAME : POSITION_CARD_FRAME}
      style={
        barred
          ? ({
              "--brand-hue": identity.hue ?? 0,
              ...(identity.hue == null ? { "--brand-strength": 0 } : {}),
            } as CSSProperties)
          : undefined
      }
    >
      {barred && (
        <>
          {/* The bare lozenge below md; the full one from md. */}
          <NarrowLozenge />
          <SidebarPanel identity={identity} link={detail} />
        </>
      )}
      <div className={barred ? `relative min-w-0 flex-1 ${POSITION_CARD_FRAME_BOX} ${POSITION_CARD_PAD}` : "contents"}>
        <QuietTipsContext.Provider value={!detail}>
          <InSentence>{slots.notice}</InSentence>
        </QuietTipsContext.Provider>
        {body}
        {detail && (
          <>
            {slots.band}
            {slots.foot}
            <SectionExplainer
              slot={slots.explainer}
              rowExtra={
                readStatus || counters || trailDrawn ? (
                  // With the trail drawn, the page's price stands before the
                  // counts (ui-jobs 856); on a phone it wraps above them.
                  <span
                    className={`ml-auto flex min-w-0 flex-1 flex-wrap items-center justify-end ${trailDrawn ? "gap-x-2" : "gap-x-3"} gap-y-1 self-center`}
                  >
                    {readStatus && (
                      // Below sm the status wraps, so its last words stay
                      // readable; from sm it holds one line.
                      <span className="min-w-0 text-right text-xs text-rb-500 sm:truncate" data-card-status-line="">
                        {readStatus}
                      </span>
                    )}
                    {trailDrawn && (
                      <PositionCardStripSlot>
                        {(strip) => (
                          <span className="flex shrink-0 items-center gap-1 sm:gap-2" data-position-strip="">
                            {strip}
                          </span>
                        )}
                      </PositionCardStripSlot>
                    )}
                    {counters && <span className="flex shrink-0 items-center gap-2">{counters}</span>}
                  </span>
                ) : undefined
              }
              // The (i) pane restates the live figures in words; a closed
              // card's are final, so search may quote them.
              snippet={closed}
              learnMore={featureOn(slots.learnMore) ?? null}
              anatomy={CARD_ANATOMY}
              label={explanationLabel(slots.heading)}
            />
          </>
        )}
      </div>
    </div>
  );

  // The full page of a family whose first view is its default page draws no
  // position card (Miles): the first view states the position.
  // The hooks above still publish the card's name and ⋮ to the heading's
  // trail; the page's hue comes from its path (`usePositionCardIdentity`).
  // Every other family's full page keeps the card, its one view of the
  // position.
  if (detail && firstViewDefault) return null;
  return detail ? (
    // verify-unscoped-prov's tripwire: return `frame` bare from this branch and
    // every detail card's figures report as unscoped.
    <ProvReceiptsScope registry={registry}>{frame}</ProvReceiptsScope>
  ) : (
    <ProvUnscoped>{frame}</ProvUnscoped>
  );
}

const CARD_ANATOMY = { explanation: "C3", learnMore: "C4" };

/** With a lozenge the frame draws no box; the body takes its border and
 *  hover, 6px from the lozenge below md and 8px from md. */
const LOZENGE_FRAME = "relative flex gap-1.5 md:gap-2";

/** The card's sidebar (C20) around another surface: the event page's left
 *  column (P4) names its protocol with the position card's lozenge, its mark,
 *  name and chain glyph from md and the bare 12px lozenge below. `narrow` adds,
 *  below md, a row naming the protocol and its chain above the content.
 *  Off the explorers (no roster entry) the content stands alone. */
export function CardSidebarFrame({
  children,
  narrow,
  className = "",
}: {
  children: ReactNode;
  narrow?: boolean;
  className?: string;
}) {
  const identity = usePositionCardIdentity();
  if (!identity) return <>{children}</>;
  return (
    <div
      className={`relative flex gap-1.5 rounded-xl bg-background md:gap-2 ${className}`}
      style={
        {
          "--brand-hue": identity.hue ?? 0,
          ...(identity.hue == null ? { "--brand-strength": 0 } : {}),
        } as CSSProperties
      }
      data-card-sidebar-frame="event"
    >
      <NarrowLozenge />
      <SidebarPanel identity={identity} link />
      <div className="relative flex min-w-0 flex-1 flex-col md:rounded-xl md:bg-background">
        {narrow && (
          <div className="flex items-center gap-2 px-5 pt-4 md:hidden" data-card-protocol={identity.protocol.id}>
            <ProtocolIcon id={identity.protocol.id} className="h-4 w-4 shrink-0 text-rb-500 [&:is(img)]:grayscale" />
            {identity.protocol.href ? (
              <Link
                href={identity.protocol.href}
                className="rounded-sm text-xs text-rb-500 hover:text-foreground focus-ring"
              >
                {identity.protocol.name}
              </Link>
            ) : (
              <span className="text-xs text-rb-500">{identity.protocol.name}</span>
            )}
            <span
              role="img"
              aria-label={identity.chain.name}
              title={identity.chain.name}
              className="ml-auto flex text-rb-500"
              data-pill="chain"
            >
              <ChainGlyph id={identity.chain.id} className="h-4 w-4 shrink-0" />
            </span>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/** The (i) toggle's noun from the heading: "Vault summary" → "vault
 *  explanation"; no heading, "position explanation". */
const explanationLabel = (heading?: string): string => {
  const noun = (heading ?? "Position summary").replace(/ summary$/i, "");
  return `${noun.charAt(0).toLowerCase()}${noun.slice(1)} explanation`;
};
