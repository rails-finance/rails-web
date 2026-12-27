"use client";

// A Frankencoin position's overview (the shared first view), from the card's
// slots, so each figure keeps the card's receipt. A position past its expiry
// or denied that still holds collateral or owes debt is drawn with today's
// figures: the contract still answers for them, and the notice or the note
// says what ended. The note holds the challenges in one line with the control
// that lists them, a clone's lineage and a denial.

import { useMemo, type ComponentProps, type ReactNode } from "react";
import { Check, GitBranch, Hash } from "lucide-react";
import {
  cloneTip,
  daysLeft,
  ORIGINAL_TIP,
  useFrankencoinCardSlots,
  type FrankencoinEnding,
  type FrankencoinPositionView,
} from "@/components/protocol/frankencoin/frankencoin-position-card";
import type { FrankencoinChallengeFilter } from "@/components/protocol/frankencoin/frankencoin-challenge-filter";
import { frankencoinNote } from "@/components/protocol/frankencoin/frankencoin-overview-note";
import {
  cardFirstViewSlots,
  FirstViewWithReceipts,
  openForFigure,
  type CardFigure,
} from "@/components/shared/first-view/card-extras";
import { FirstViewSummary } from "@/components/shared/first-view/first-view";
import {
  GLANCE_NOT_READ,
  glanceShare,
  type FirstViewFigure,
  type FirstViewGlance,
  type FirstViewOutcome,
} from "@/components/shared/first-view/slots";
import { FirstViewMenuRows, useCopied } from "@/components/shared/first-view/menu-rows";
import type { LatestPriceAsset } from "@/components/shared/latest-prices";
import type { PositionCardSlots } from "@/components/shared/position-card";
import { Prov } from "@/components/shared/provenance";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import type { FrankencoinChainResponse } from "@/lib/api/fetch-frankencoin-position";
import { formatDate } from "@/lib/date";
import { hubAddress, shortAddress } from "@/lib/frankencoin/asset-catalog";
import { frankencoinChallenges, frankencoinChallengeTally } from "@/lib/frankencoin/challenges";
import { lifetimeFlowProv } from "@/lib/frankencoin/event-provenance";
import { fmtZchf } from "@/lib/frankencoin/figures";
import { FRANKENCOIN_FIRST_VIEW as W } from "@/lib/frankencoin/first-view-words";
import type { FrankencoinLifetimeDebt } from "@/lib/frankencoin/flows";
import { fillNodes } from "@/lib/shared/event-prose/nodes";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { POSITION_NOUN } from "@/lib/shared/protocols";
import { isFrankencoinEvent, type BaseActivityEvent } from "@/lib/shared/types/event-shape";
import { blockTimeOf } from "@/lib/shared/position-read";

// check:prov reads this.
const PROV_EXEMPT =
  "an overview entry: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

const NAME = "the Frankencoin overview's summary";
const PRICE: CardFigure = { id: "liquidation-price", label: "Liquidation price" };
const HEADROOM: CardFigure = { id: "headroom", label: "Headroom" };
const EXPIRY: CardFigure = { id: "expiry", label: "Expires" };
const CHALLENGES: CardFigure = { id: "challenges", label: W.challenges };

const said = (n: number, sym: string) => (n === 0 ? `0 ${sym}` : `${formatHeadlineAmount(n, sym)} ${sym}`);

/** Whether the contract still holds collateral or owes debt, by its live
 *  read; an ending the index alone states stands as it says. */
const stillHolds = (v: FrankencoinPositionView): boolean =>
  v.basis === "chain" && v.status !== "closed" && ((v.collateral ?? 0) > 0 || v.minted > 0);

type EndedHow = keyof typeof W.word;

/** How the position ended; null while it holds something. */
export function frankencoinEndedHow(v: FrankencoinPositionView, ending: FrankencoinEnding | null): EndedHow | null {
  if (v.status === "open" || stillHolds(v)) return null;
  if (v.status !== "closed") return v.status;
  if (ending?.closedByChallenge) return "challenge";
  return ending?.forcedAt != null ? "forced" : "closed";
}

const TONE_OF: Record<EndedHow, FirstViewOutcome["tone"]> = {
  closed: "muted",
  challenge: "danger",
  forced: "caution",
  denied: "caution",
  expired: "muted",
};

/** The day it ended: the denial's, the expiry's, or the last ledger row's,
 *  which left it closed. */
function endedAtOf(
  how: EndedHow,
  v: FrankencoinPositionView,
  ending: FrankencoinEnding | null,
  events: readonly BaseActivityEvent[],
): number | null {
  if (how === "denied") return ending?.deniedAt ?? v.lastActivityAt;
  if (how === "expired") return v.expiration;
  const ledger = events.filter(isFrankencoinEvent).filter((e) => e.context.data.collateral != null);
  return ledger.at(-1)?.timestamp ?? ending?.forcedAt ?? v.lastActivityAt;
}

/** The debt against the collateral at the declared price. */
function glanceOf(v: FrankencoinPositionView): FirstViewGlance {
  const worth = v.collateral != null && v.liqPrice != null ? v.collateral * v.liqPrice : null;
  return {
    label: W.glance,
    tip: W.glanceTip(v.collateralSymbol),
    ...(worth == null ? GLANCE_NOT_READ : glanceShare(worth, v.minted)),
    mark: null,
  };
}

/** The card as the overview reads it: the headroom carries its unit, the
 *  challenges say whether one is running, and the live read's rows are bars
 *  while it is out. */
function overviewCard(
  card: PositionCardSlots,
  v: FrankencoinPositionView,
  running: boolean | null,
  tally: number | null,
  waiting: boolean,
): PositionCardSlots {
  if (card.surface !== "detail" || card.outcome) return card;
  const kept = card.panel
    .flat()
    .filter((r) => r.id !== "challenges" && r.id !== "expiry")
    .map((r) => (r.id === "headroom" ? { ...r, value: <>{r.value} ZCHF</> } : r));
  const expiry = {
    id: "expiry",
    label: EXPIRY.label,
    value: v.expiration ? `${formatDate(v.expiration)}, ${daysLeft(v.expiration)}` : null,
    pending: waiting,
    tip: W.expiryTip,
  };
  const challenges = {
    id: "challenges",
    label: W.challenges,
    value: W.challengeState(tally, running),
    pending: waiting,
    tip: W.challengesTip,
  };
  // The page's notice states a running challenge with its dates.
  return { ...card, notice: undefined, panel: [[...kept, expiry, challenges], []] };
}

/** An ended position's figures, its lifetime facts. */
function endedFigures(
  how: EndedHow,
  span: { from: number; to: number } | null,
  debt: FrankencoinLifetimeDebt | null,
): FirstViewFigure[] {
  const dash = (label: string): FirstViewFigure => ({ label, value: "—", tip: W.unread });
  const zchf = (label: string, tip: string, n: number, flow: Parameters<typeof lifetimeFlowProv>[0]) => ({
    label,
    tip,
    value: (
      <Prov info={lifetimeFlowProv(flow, "ZCHF")} value={fmtZchf(n)} symbol="ZCHF">
        {said(n, "ZCHF")}
      </Prov>
    ),
  });
  return [
    // A denial or an expiry leaves the contract as it was: only a close ends
    // the time it was open.
    ...(how === "denied" || how === "expired"
      ? []
      : [openForFigure(span, { label: W.openFor, tip: W.openForTip, unread: W.unread })]),
    ...(how === "denied"
      ? []
      : debt
        ? [
            zchf(W.minted, W.mintedTip, debt.minted, "minted"),
            zchf(W.repaid, W.repaidTip, debt.repaid, "repaid"),
            ...(debt.cleared ? [zchf(W.cleared, W.clearedTip, debt.cleared.amount, "debt cleared by auction")] : []),
          ]
        : [dash(W.minted), dash(W.repaid)]),
  ];
}

export interface FrankencoinFirstViewProps {
  /** The page's view: the live read's figures where it landed. */
  v: FrankencoinPositionView;
  /** The live read, null while it is out and where it failed. */
  chain: FrankencoinChainResponse | null;
  /** The live read is still out. */
  chainPending: boolean;
  /** The page's events, oldest first. */
  events: readonly BaseActivityEvent[];
  /** `events` are the position's whole history. */
  historyComplete: boolean;
  /** The index's row; null where it has none. */
  indexed: { openedAt: number | null; challengeCount: number } | null;
  /** How the position ended, where the timeline says. */
  ending: FrankencoinEnding | null;
  /** The position a clone was cloned from (PositionOpened's parent). */
  cloneParent: string | null;
  /** The debt over the whole history; null where that is not in hand. */
  lifetimeDebt: FrankencoinLifetimeDebt | null;
  priceAssets: LatestPriceAsset[];
  priceReason: string;
  menu: ReactNode;
  tl: ComponentProps<typeof FrankencoinChallengeFilter>["tl"];
}

export function FrankencoinFirstView({
  v,
  chain,
  chainPending,
  events,
  historyComplete,
  indexed,
  ending,
  cloneParent,
  lifetimeDebt,
  priceAssets,
  priceReason,
  menu,
  tl,
}: FrankencoinFirstViewProps) {
  const how = frankencoinEndedHow(v, ending);
  const drawn = useMemo(() => (how == null ? { ...v, status: "open" as const } : v), [v, how]);
  const card = useFrankencoinCardSlots({
    v: drawn,
    surface: "detail",
    cloneParent,
    ending,
    live: chain,
    exports: null,
  });
  const challenges = useMemo(() => frankencoinChallenges(events), [events]);
  const tally = historyComplete ? frankencoinChallengeTally(challenges) : null;
  const count = tally?.count ?? indexed?.challengeCount ?? null;
  const running = chain?.challengedAmount != null ? chain.challengedAmount > 0 : null;
  const sym = v.collateralSymbol;
  // Past its expiry, denied or with minting off, more debt cannot be drawn.
  const mints = v.status === "open" && !chain?.mintingDisabledForGood;
  const endedAt = how ? endedAtOf(how, v, ending, events) : null;
  const opened = indexed?.openedAt ?? null;
  const parent = v.isClone ? (cloneParent ?? v.original ?? null) : null;
  const slots = cardFirstViewSlots({
    card: overviewCard(card, v, running, count, chainPending && !chain),
    empty: [...(v.collateral != null && v.collateral <= 0 ? ["collateral"] : []), ...(v.minted <= 0 ? ["debt"] : [])],
    hook: "frankencoin-first-view",
    noun: POSITION_NOUN.frankencoin,
    heading: {
      protocol: { icon: "frankencoin", text: "Frankencoin", label: "Frankencoin", tip: W.protocolTip },
      market: { text: sym, label: sym, tip: W.marketTip(sym) },
      id: {
        text: shortAddress(v.position),
        label: W.idLabel,
        tip: W.idTip(v.hub, v.isClone ? cloneTip(v.original ?? null, cloneParent) : ORIGINAL_TIP),
      },
      menu,
    },
    glance: glanceOf(v),
    headlines: { open: ["collateral", "debt"], closed: ["peak-collateral", "peak-debt"] },
    besides: { debt: ["interest", "repay"] },
    figures: [PRICE, ...(mints ? [HEADROOM] : []), EXPIRY, CHALLENGES],
    closedFigures: how
      ? endedFigures(
          how,
          historyComplete && opened != null && endedAt != null ? { from: opened, to: endedAt } : null,
          lifetimeDebt,
        )
      : [],
    outcomeLabel: W.outcome,
    liquidated: false,
    endedAt: endedAt ?? undefined,
    endedSummary: ({ ended }) => {
      const at = ended ?? "—";
      const repaid = lifetimeDebt != null && lifetimeDebt.minted > 0 && !lifetimeDebt.cleared;
      const text =
        ended == null || how == null
          ? W.ended.undated
          : how === "closed"
            ? repaid
              ? W.ended.repaid
              : W.ended.closed
            : how === "forced" && !v.expiration
              ? W.ended.forcedNoExpiry
              : W.ended[how];
      const coll = v.peakCollateral ?? 0;
      const debt = v.peakMinted ?? 0;
      return fillNodes(
        text + (coll > 0 ? (debt > 0 ? W.peaks : W.peakColl) : ""),
        {
          market: sym,
          ended: at,
          expiry: v.expiration ? formatDate(v.expiration) : "—",
          coll: coll > 0 ? said(coll, sym) : W.unstated,
          debt: debt > 0 ? said(debt, "ZCHF") : W.unstated,
        },
        NAME,
      );
    },
    foot: {
      readBlock: chain?.blockNumber ?? null,
      readAt: blockTimeOf(chain),
      prices: { assets: priceAssets, reason: priceReason, subject: POSITION_NOUN.frankencoin },
    },
  });
  if (!slots) return null;

  const note = frankencoinNote({ v, chain, ended: how != null, ending, parent, count, tally, running, tl });

  if (how != null)
    return (
      <FirstViewWithReceipts
        slots={{
          ...slots,
          outcome: slots.outcome && {
            ...slots.outcome,
            word: W.word[how],
            tone: TONE_OF[how],
            tip: W.outcomeTip[how === "closed" && !historyComplete ? "unread" : how],
          },
          ...(note ? { note } : {}),
        }}
      />
    );
  const headlines = slots.headlines.map((h) => ({
    ...h,
    said: h.hook === "debt" ? said(v.minted, "ZCHF") : v.collateral != null ? said(v.collateral, sym) : W.unstated,
  }));
  return (
    <FirstViewWithReceipts
      slots={{
        ...slots,
        headlines,
        // The price and the headroom are figures of the sentence; the expiry
        // and the challenges stand beside it.
        summary: <FirstViewSummary slots={{ ...slots, headlines, figures: slots.figures.slice(0, mints ? 2 : 1) }} />,
        ...(note ? { note } : {}),
      }}
    />
  );
}

const STATUS_TONE = { muted: "muted", danger: "danger", caution: "danger" } as const;

/** The rows of the page's ⋯ menu (`FirstViewMenuRows`): the overview's
 *  status, the contract's address, its Hub's and, for a clone, its
 *  original's. */
export function FrankencoinHeadingMenuRows({
  v,
  ending,
  cloneParent,
  ...rest
}: Pick<FrankencoinFirstViewProps, "v" | "ending" | "cloneParent"> &
  Pick<ComponentProps<typeof FirstViewMenuRows>, "wallet" | "pagePath" | "identityText" | "name">) {
  const [copied, copy] = useCopied();
  const how = frankencoinEndedHow(v, ending);
  // A position that still holds something past its expiry or a denial.
  const word = how ? W.word[how] : v.status === "expired" || v.status === "denied" ? W.word[v.status] : "Open";
  const status = {
    key: how ?? v.status,
    word,
    tone: how ? STATUS_TONE[TONE_OF[how]] : v.status === "open" ? ("live" as const) : ("muted" as const),
  };
  const original = v.isClone ? (v.original ?? cloneParent) : null;
  return (
    <FirstViewMenuRows
      {...rest}
      noun={POSITION_NOUN.frankencoin}
      id={{ full: v.position, short: shortAddress(v.position) }}
      status={status}
    >
      <ToolsMenuItem
        icon={copied === "hub" ? <Check size={16} /> : <Hash size={16} />}
        title={copied === "hub" ? "Copied" : W.copyHub}
        subtitle={`${v.hub === "v1" ? "Hub V1" : "Hub V2"}, ${shortAddress(hubAddress(v.hub))}`}
        onClick={() => copy("hub", hubAddress(v.hub))}
      />
      {original && (
        <ToolsMenuItem
          icon={copied === "original" ? <Check size={16} /> : <GitBranch size={16} />}
          title={copied === "original" ? "Copied" : W.copyOriginal}
          subtitle={W.original(shortAddress(original))}
          onClick={() => copy("original", original)}
        />
      )}
    </FirstViewMenuRows>
  );
}
