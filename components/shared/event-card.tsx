"use client";

import { INK } from "@/lib/shared/ui-grammar";
import { PriceBasisProvider } from "@/components/shared/price-basis";
import { usePathname } from "next/navigation";
import {
  isValidElement,
  useState,
  useCallback,
  useEffect,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { GroupEndsLineContext, GroupHeadOpenContext, WholeRunContext } from "@/components/shared/group-frame";
import { createPortal } from "react-dom";
import { PHONE_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { useTimelineScale, useSingleWallet } from "@/components/shared/activity-timeline";
import { DiscChevron } from "@/components/shared/expand-chevron";
import { CopyProse } from "@/components/shared/copy-prose";
import { EventExplanation } from "@/components/shared/event-explanation";
import { InSentence } from "@/components/shared/in-sentence";
import { EventCardFooter } from "@/components/shared/event-card-footer";
import { EventCardMenu } from "@/components/shared/event-card-menu";
import { ToolsMenu } from "@/components/shared/tools-menu";
import {
  EventMarkdownContext,
  EventMarkdownRows,
  EventPageAside,
  EventPageContext,
  EventPageControls,
  EventPageSteps,
} from "@/components/shared/event-page-aside";
import { EVENT_PAGE_WORDS } from "@/lib/shared/event-page-words";
import { sentenceNamesParty } from "@/lib/shared/party-in-sentence";
import { CardSidebarFrame } from "@/components/shared/position-card";
import { SheetCollectContext, type CollectedCard, type GroupLane } from "@/components/shared/group-sheet";
import { disclosureProps } from "@/components/shared/disclosure";
import { EventHeadContext, PlainNumber, TxHashCell } from "@/components/shared/event-number-pill";
import { eventIdFromShareHref, useEventShareHref } from "@/components/shared/event-share-context";
import { CardTabStrip } from "@/components/shared/info-disclosure";
import { useTimelineDisplay } from "@/components/shared/timeline-display-context";
import { isCardOpen, setCardOpen } from "@/lib/shared/card-open-store";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { useUnreadTokens } from "@/components/shared/unread-tokens-context";
import { explanationNotLoaded } from "@/lib/shared/decimals-unread";
import type { UnreadToken } from "@/lib/shared/types/event-shape";
import { EventCaptionContext, SpineRowContext, isPhoneViewport, useSpineView } from "@/components/shared/mobile-spine";
import { EventDateContext, EventDateTime, EventDayMarkContext } from "@/components/shared/event-time";
import { dayStamp, cursorToEvent, viewOnChart, type FlowDayMarkProps } from "@/components/shared/flow-day-mark";
import { useFlowFocus, useFlowFocusState } from "@/components/shared/flow-focus-context";
import { PartFault, PartFaultLine } from "@/components/shared/part-fault";
import {
  openFigureTab,
  paneShowsBody,
  useEventPane,
  useEventPaneState,
  useFigureTab,
  useHeldFigures,
} from "@/components/shared/event-pane";
import type { FigurePart } from "@/lib/shared/figure-tabs";
import { formatTimestamp, momentWords, shortDate, shortDateYear } from "@/lib/shared/format-event";
import { formatDate } from "@/lib/date";
import {
  SpineColumn,
  spineMarkOf,
  SpineLegsContext,
  useSpineLegsState,
  type SpineColumnProps,
  type SpinePill,
} from "@/components/shared/spine-column";
import { useRowTarget } from "@/components/shared/row-target";
import {
  ChainTruthRow,
  chainTruthPill,
  HeadSurplusChip,
  PartyChip,
  type ChainTruthRowSpec,
} from "@/components/shared/chain-truth-event";
import { EventPriceRow, hasPriceRow, type EventCardPrice } from "@/components/shared/event-price-row";
import { EventCellGrid, type EventCells } from "@/components/shared/event-cells";
import {
  EventSheetView,
  SheetSkeleton,
  SheetSwitchSlotContext,
  type EventSheet,
} from "@/components/shared/event-sheet";
import { sentByOther, type SentFacts } from "@/lib/shared/external-actor";
import { ExplainerLeadOnTitleContext } from "@/components/shared/explainer-lead-context";
import { COPY_WAIT_SECONDS, eventCopy, eventCount, type CardRead } from "@/lib/shared/event-copy";
import { useCopiedEvent } from "@/components/shared/event-copy-context";
import type { LearnMoreContent } from "@/components/shared/learn-more-modal";
import { splitFirstSentence } from "@/lib/shared/explainer-prose";
import { fetchAddressKind, type AddressKind } from "@/lib/api/fetch-address-kind";
import { useHolderFacts } from "@/components/shared/holder-facts";
import { MAINNET_CHAIN_ID } from "@/lib/shared/chains";
import { featureOn, type Feature } from "@/lib/shared/feature-off";
import { SpineEndDisc, useEndDiscOf } from "@/components/shared/spine-end-disc";
import { usePageFixture } from "@/components/shared/page-fixture";
import { TryAgain } from "@/components/shared/try-again";

/** The Explanation of an event naming a token whose decimals did not load: its
 *  prose states amounts, so it waits for the chain in full. */
function ExplanationNotLoaded({ tokens }: { tokens: UnreadToken[] }) {
  return (
    <p
      className="text-sm leading-relaxed text-rb-500"
      data-not-loaded=""
      title={tokens.map((t) => t.address).join(", ")}
    >
      {explanationNotLoaded(tokens)}
    </p>
  );
}

/* ── The slots (rails-ops reference/shared-event-card-spec.md §3; ui-jobs 309) ──
 * A family on the shell supplies data and words in these; the shell decides
 * which parts exist and where they sit. */

/** The event the card stands for. The shell builds the card's open-state key
 *  from `family` and `id`, and the menu from `txHash`. */
export interface EventCardEvent {
  id: string;
  /** The key the open state is stored under ("liquity-v2"). */
  family: string;
  txHash?: string;
  blockNumber?: number;
  timestamp: number;
  number?: number;
  /** The last of the card's event numbers, where it draws several logs (one
   *  transaction's): the number reads "7–8". */
  numberLast?: number;
}

/** Who acted, where the owner did not. */
export interface EventCardActor {
  /** The third party who acted (a redeemer, a liquidator, a batch manager, a
   *  caller on the owner's position): the phone caption and the segment's
   *  label say "Redemption by 0x1234…abcd". */
  by?: string;
  /** Whether the owner actioned the event. Unset: unless `by` names another
   *  actor. False draws the spine dotted below the node (a protocol's event,
   *  a queue fill). */
  byOwner?: boolean;
  /** Counterparty of a custody move: the caption reads "Sent to 0x…" or
   *  "Received from 0x…". A receipt draws the spine dotted: the sender
   *  acted. */
  custody?: { dir: "to" | "from"; address: string };
  /** The transaction's sender, the event's caller where its log names one,
   *  and the owner it is judged against: the spine runs dotted where
   *  another account sent it (`sentByOther`, rails-ops ui-jobs 304). */
  sent?: SentFacts;
}

/** The family's ledgers (T2.1): the provider the opened cells read (S129);
 *  `{ off }` where the family has none yet, `{ none }` where the surface has
 *  none by design (row 3.80), each with why. */
export type EventCardLedgers = Feature<{ provider: (children: ReactNode) => ReactNode }>;

/** T3: the explanation's body, and its first bullet, which the shell draws as
 *  the teaser at the top of the open pane; a grouped explanation has none. */
export interface EventCardExplainer {
  body: ReactNode;
  first?: ReactNode;
  /** `first`'s first sentence as plain text, where `first` is a component that draws its own words: the event page
   *  reads it to tell whether the h1 names the head's party. A family whose sentence names the party inside a
   *  component (a Prov) must pass it, or the full tile draws beside a sentence that already names the party. */
  firstText?: string;
  /** Who the event was with, where the explanation does not name them: drawn by
   *  the event view's title. */
  party?: ReactNode;
  grouped?: boolean;
}

/** T1 as drawn by a card standing for several events or none (a run, the
 *  timeline's boundary, the Lifetime flows moment): its words, span and
 *  counts, laid out by the card. */
export interface EventCardHeadRow {
  row: ReactNode;
}

/** The slot every card fills, whatever it stands for. */
interface EventCardSlotsCommon {
  spine: SpineColumnProps;
  /** The phone caption's kind ("Repay", "Rate 3.60%"); empty, the
   *  timeline's word for the event. */
  caption: string;
  actor?: EventCardActor;
  /** T2's grid: the ordered cells, the cells to come while their figures are
   *  read, or the reason the event has none. */
  cells: EventCells;
  /** T2 as a balance sheet (ui-jobs 330): the side panels and the Risk and
   *  Limits pair, drawn in place of `cells` where a family supplies it. Null:
   *  the family draws a sheet whose figures are still on their way, and
   *  `cells` stands (its placeholders) until they land. */
  sheet?: EventSheet | null;
  /** The balances the event's row states, handed to a group's sheet
   *  (`group-sheet.tsx`, `mergeLaneSheet`) where `sheet` waits on a read the
   *  card makes at open. */
  groupLanes?: GroupLane[];
  /** Data attributes on the grid: the state of the read its figures come
   *  from ("data-position-state": "ready"). */
  cellsData?: Record<string, string>;
  ledgers: EventCardLedgers;
  /** T2's price row: the owner-paid gas, the prices the cells value, the
   *  outcome. The row draws where one of them is present. */
  price?: EventCardPrice;
  /** Short lines under the grid (the redeemer, forensics, "not read" notices). */
  notes?: ReactNode;
  explainer: EventCardExplainer;
  /** T4: the Learn-More "?" (a `<LearnMore inline …/>`), at the right end of
   *  the footer (T6, S132); `{ off }` where the card has none yet, `{ none }`
   *  where the surface has none by design (row 3.80), each with why. */
  learnMore: Feature<ReactElement<{ content?: LearnMoreContent }>>;
  /** A full-width strip under T1 (Morpho Base vaults' allocation). */
  band?: ReactNode;
  /** The reads the open card makes for its figures and sentences, for its copy
   *  (Copy for LLM), which waits for them and names one that failed. "out"
   *  before the card opens. */
  reads?: readonly CardRead[];
  /** Run on pointer-over or focus of the row (a prefetch). */
  onIntent?: () => void;
  /** Run while the body is open: a family whose cells need a read starts it
   *  here, so a closed card asks for nothing. */
  onOpen?: () => void;
  /** A hook the shell runs while the body is open, for a family whose cells,
   *  notes or price wait on a read a closed row must not make (Liquity V1's
   *  receipt read): what it returns stands in for those slots, which hold
   *  the closed card's values (the cells `pending`). A sheet may come from it too. */
  useOpened?: () => EventCardOpened;
}

/** An event's card: T1's head row drawn by the shared `ChainTruthRow`. */
interface EventCardSlotsOfEvent {
  event: EventCardEvent;
  head: ChainTruthRowSpec;
}

/** A card standing for several events or none: no event of its own, so no
 *  stored open state and no footer. With no cells, notes or price it has no
 *  body to open. */
interface EventCardSlotsStandIn {
  event?: undefined;
  head: EventCardHeadRow;
}

export type EventCardSlots = EventCardSlotsCommon & (EventCardSlotsOfEvent | EventCardSlotsStandIn);

/** The slots `useOpened` returns once the body opens. */
export type EventCardOpened = Partial<Pick<EventCardSlots, "cells" | "sheet" | "notes" | "price" | "reads">>;

/** What stands under the sheet, or in its place: shown under Overview alone
 *  where Figures has tabs (lib/shared/figure-tabs.ts), and mounted under every
 *  tab, since a group reads its members' sheets from its notes. `unsplit`: the
 *  card has figures and no sheet to draw a part of, so it has no part's tab.
 *  `always`: a card with neither, whose notes are all it has. */
function UnderOverview({ children, unsplit, always }: { children: ReactNode; unsplit?: boolean; always?: boolean }) {
  const tab = useFigureTab();
  useHeldFigures(unsplit ? NO_PARTS : null);
  if (tab == null) return children;
  return (
    <div hidden={tab !== "overview" && !always} data-under-topline={always ? undefined : unsplit ? "alone" : ""}>
      {children}
    </div>
  );
}

const NO_PARTS: readonly FigurePart[] = [];

/** A row with no figures, or prices alone: it has no part's tab, so the last
 *  row's give way. */
function NoParts() {
  useHeldFigures(NO_PARTS);
  return null;
}

/** A card with no figures but its notes: a group while its sheet is read. */
const notesAlone = (sheet: EventSheet | null | undefined, cells: EventCells) => sheet === undefined && "none" in cells;

/** The event's copy once its reads have answered, or as it stands when the
 *  wait is up. */
async function wholeCopy(now: { readonly current: () => { text: string; whole: boolean } }): Promise<string> {
  const until = Date.now() + COPY_WAIT_SECONDS * 1000;
  for (;;) {
    await new Promise((go) => setTimeout(go, 100));
    const { text, whole } = now.current();
    if (whole || Date.now() >= until) return text;
  }
}

/** The slots an opened card states: one it leaves undefined is the closed card's. */
const definedOf = (opened: EventCardOpened | null): EventCardOpened =>
  Object.fromEntries(Object.entries(opened ?? {}).filter(([, v]) => v !== undefined));

/** The body of a card whose slots wait on `useOpened`: mounted with the open
 *  panel, so its read starts when the card opens. */
function OpenedBody({
  slots,
  useOpened,
  breakdown,
  read,
}: {
  slots: EventCardSlots;
  useOpened: () => EventCardOpened;
  breakdown: boolean;
  /** Takes what the opened card draws, for its copy. */
  read: (opened: EventCardOpened) => void;
}) {
  const opened = useOpened();
  useEffect(() => read(opened));
  const price = opened.price ?? slots.price;
  const sheet = opened.sheet !== undefined ? opened.sheet : slots.sheet;
  return (
    <>
      {sheet ? (
        <EventSheetView sheet={sheet} breakdown={breakdown} data={slots.cellsData} />
      ) : sheet === null ? (
        <PendingSheet cells={opened.cells ?? slots.cells} />
      ) : (
        <UnderOverview unsplit always={notesAlone(sheet, opened.cells ?? slots.cells)}>
          <EventCellGrid cells={opened.cells ?? slots.cells} />
        </UnderOverview>
      )}
      <UnderOverview always={notesAlone(sheet, opened.cells ?? slots.cells)}>
        {opened.notes ?? slots.notes}
        {hasPriceRow(price) && <EventPriceRow price={price} />}
      </UnderOverview>
    </>
  );
}

/** A sheet whose figures are on their way: its skeleton, with as many side
 *  panels as the cells name ledgers. Never the cells: the card goes from the
 *  skeleton to the sheet. */
function PendingSheet({ cells }: { cells: EventCells }) {
  const ledgers = "pending" in cells ? cells.pending.filter((c) => c.kind === "ledger").length : 0;
  return <SheetSkeleton sides={ledgers > 0 ? ledgers : 2} />;
}

/** What the shell takes beside the slots: the timeline's and the event
 *  page's. */
interface EventCardFrame {
  avatar?: ReactNode;
  /** A group's closed row. "summary": the head opens the summary card with no
   *  chevron drawn (ui-jobs 250). "words": the head is words and draws no
   *  control; they open as the phone's card (a delegate run). */
  group?: "summary" | "words";
  /** A group's closed row: its ⋮ carries one item, "Show 48 grouped events",
   *  the only way to open the group (ui-jobs 250, third revision). */
  groupMenu?: { title: string; subtitle: string; show: () => void };
  /** Muted register — a collapsed run or folder row reads quieter than the
   *  events it stands for: the whole row (spine flank included) renders at
   *  reduced opacity at rest, returning to full weight on hover, keyboard
   *  focus, and while the detail panel is open. Opacity only — no hue, so the
   *  color grammar is untouched and both themes inherit it. Run/folder rows
   *  ONLY: single event cards always draw at full weight — the custody-move
   *  cards (aToken/spToken/mToken transfers) used to take this register too,
   *  and inside a folder the dimmed rows read as disabled, not as quieter
   *  (Miles, 2026-09-02). */
  muted?: boolean;
  /** A group's whole phone caption ("Redemptions · 1 Oct '25 – 12 Oct '25"),
   *  in place of the kind and the moment. */
  phoneCaption?: ReactNode;
  /** A group's closed row drawn as its members are (group-frame.tsx): its
   *  word, tone and mark, so the spine draws the legs out on the flanks and
   *  T1 leads with the word and the actor's badge, as an event row does.
   *  The group's header then states no word. */
  groupPill?: SpinePill;
  /** A group's count and what it holds ("7 redemptions"): its name on its one
   *  row beside a pane, and over the pane. */
  groupWord?: string;
  /** The caption as spoken ("Redemptions, 1 October 2025 to …"). */
  spokenCaption?: string;
  /** The phone control's full name; unset, the spoken caption and the legs
   *  the column reports. */
  label?: string;
  /** The name a card with no event (a group's summary) builds its DOM ids
   *  from, in place of `useId` (`groupCardKey`). */
  nameKey?: string;
  /** What the number column draws in place of the event's number: the
   *  boundary's count. */
  numberSlot?: ReactNode;
  /** A group's closed row: what its date column states ("12–19 Aug"). */
  columnDate?: ReactNode;
  /** A group's closed row: its members' transactions, for the transaction
   *  column (one hash, or a count). */
  columnTxs?: string[] | null;
  /** A group's closed row whose members' transactions are not read (a served
   *  folder): the count of its events, which it states in their place. */
  columnEvents?: number;
  /** The boundary card's controlled open. */
  detailOpen?: boolean;
  onDetailToggle?: (isOpen: boolean) => void;
}

/** A card's slots as the shell draws them. */
interface EventCardDrawn {
  iconColumn: ReactNode;
  /** The pill's word for T1's line, when the row has one. */
  wordEl: ReactNode;
  header: ReactNode;
  band?: ReactNode;
  detail?: ReactNode;
  price?: EventCardPrice;
  explainer?: ReactNode;
  /** Teaser line at the top of the open explanation: the first bullet. */
  explainerTeaser?: ReactNode;
  /** The footer, and the header's number pill when Display's "Transaction
   *  hashes" is on (ui-jobs 294). */
  txHash?: string;
  learnMore?: ReactNode;
  /** The key the open state is kept under in localStorage (uncontrolled
   *  cards only), restored on reload and back-navigation. */
  persistKey?: string;
  caption?: string;
  by?: string;
  byOwner?: boolean;
  custody?: EventCardActor["custody"];
  sent?: SentFacts;
  /** The head's word as the label column states it: the
   *  phone caption, where that column is hidden, opens on it. */
  pillWord?: string;
  /** The row ends the line with the end bar: an opening or a closing at the
   *  list's end, where nothing can follow. */
  endBar?: boolean;
  /** The row ends the line with the protocol's disc: the
   *  list's last row, on a timeline in a brand hue with the protocol's mark. */
  endDisc?: boolean;
}

export type EventCardProps = EventCardFrame & { slots: EventCardSlots };

/** The slots, as the shell draws them. `breakdown`: the sheet stands with its
 *  carry-forward layer and parameters and no switch (an event's page); else
 *  each opened sheet carries a switch. */
function drawnOf(
  slots: EventCardSlots,
  pageMode: boolean,
  breakdown: boolean,
  timelineRow: boolean,
  /** The protocol whose disc ends the line, where the timeline has one. */
  discOf: string | null,
  /** The row's kind word, which a setting mark takes as its name where the
   *  head states none ("Rate to …"). */
  kindWord: string | undefined,
  /** A group's closed row's word (`groupPill`). */
  groupPill: SpinePill | undefined,
  readOpened: (opened: EventCardOpened) => void,
): EventCardDrawn {
  const { event, actor, explainer } = slots;
  // A stand-in card with nothing under its row (a run with no sums) opens
  // nothing.
  const bodyless = !event && !slots.sheet && "none" in slots.cells && slots.notes == null && !hasPriceRow(slots.price);
  // A timeline row's word is its node; an opening or a closing
  // at the list's end closes the line with the end bar below the row.
  const word = !timelineRow ? null : slots.event ? chainTruthPill(slots.head) : (groupPill ?? null);
  // A row that changes a setting and moves nothing draws its mark in the
  // word's place (decision 0075): a rate or a delegate's join or leave from
  // the spine's icon, or the mark the card names.
  const mark = spineMarkOf(slots.spine);
  const markWords = word?.words || slots.caption || kindWord;
  // A row that also moves a token keeps its word less the setting's part,
  // which the mark names.
  const { markWord } = slots.spine;
  const restWords =
    markWord &&
    markWords
      ?.split(" · ")
      .filter((w) => w !== markWord)
      .join(" · ");
  const pill: SpinePill | null =
    slots.event && timelineRow && mark && markWords
      ? markWord && restWords
        ? { words: restWords, tone: word?.tone ?? "owner", mark, markTip: markWord }
        : { words: markWords, tone: word?.tone ?? "owner", mark }
      : word;
  // On a timeline in the protocol's hue the line's last row, whatever it is,
  // ends on the protocol's disc.
  const endDisc = !!pill && slots.spine.isLast && !!slots.event && discOf != null;
  const endBar =
    !endDisc &&
    !!pill &&
    slots.spine.isLast &&
    !!slots.event &&
    (slots.head.status === "open" || slots.head.status === "close");
  return {
    iconColumn: <SpineColumn {...slots.spine} pill={pill} isLast={slots.spine.isLast && !endBar && !endDisc} />,
    // The word, first on T1's line from 640px.
    wordEl: pill ? (
      <SpineColumn {...slots.spine} pill={pill} wordOnly rowDotted={slots.actor?.byOwner === false} />
    ) : null,
    pillWord: pill?.words,
    endBar,
    endDisc,
    header: slots.event ? (
      <ChainTruthRow
        spec={slots.head}
        timestamp={slots.event.timestamp}
        eventNumber={slots.event.number}
        eventNumberLast={slots.event.numberLast}
        variant={pageMode ? "page" : "row"}
        labelOnNode={!!pill}
      />
    ) : (
      slots.head.row
    ),
    band: slots.band,
    detail: bodyless ? undefined : slots.useOpened ? (
      <OpenedBody slots={slots} useOpened={slots.useOpened} breakdown={breakdown} read={readOpened} />
    ) : (
      <>
        {slots.sheet ? (
          <EventSheetView sheet={slots.sheet} breakdown={breakdown} data={slots.cellsData} />
        ) : slots.sheet === null ? (
          <PendingSheet cells={slots.cells} />
        ) : (
          <UnderOverview unsplit always={notesAlone(slots.sheet, slots.cells)}>
            <EventCellGrid cells={slots.cells} data={slots.cellsData} />
          </UnderOverview>
        )}
        <UnderOverview always={notesAlone(slots.sheet, slots.cells)}>{slots.notes}</UnderOverview>
      </>
    ),
    // A card read on open draws its price row inside `OpenedBody`.
    price: slots.useOpened ? undefined : slots.price,
    explainer: explainer.body,
    explainerTeaser: explainer.grouped ? undefined : explainer.first,
    txHash: event?.txHash,
    learnMore: featureOn(slots.learnMore),
    persistKey: event ? `${event.family}:${event.id}` : undefined,
    // An empty kind leaves the timeline's word for the event.
    caption: slots.caption || undefined,
    by: actor?.by,
    byOwner: actor?.byOwner,
    custody: actor?.custody,
    sent: actor?.sent,
  };
}

/* ── EventCard ───────────────────────────────────────────────────────── */

type CardTab = "explanation" | "figures";
const CARD_TABS: { key: CardTab; label: string }[] = [
  { key: "explanation", label: "Explanation" },
  { key: "figures", label: "Figures" },
];

const keyControlled = (k: AddressKind) => k.kind === "account" || k.kind === "delegated";

/** Whether the owner the sender test judges against is a key-controlled
 *  account, read from its code (one cached request per address) only where
 *  the sender alone decides: no caller, and another address sent the
 *  transaction. The page's holder takes the kind the page came with, unasked.
 *  Undefined until known, which judges nothing. */
function useOwnerIsAccount(sent: SentFacts | undefined): boolean | undefined {
  const owner = sent?.owner?.toLowerCase();
  const asks =
    sent?.ownerIsAccount === undefined &&
    !sent?.caller &&
    !!owner &&
    !!sent?.txFrom &&
    sent.txFrom.toLowerCase() !== owner;
  const chainId = sent?.chainId ?? MAINNET_CHAIN_ID;
  const [kind, setKind] = useState<{ owner: string; account: boolean } | null>(null);
  const fixture = usePageFixture() != null;
  const given = useHolderFacts(owner, chainId);
  useEffect(() => {
    if (!asks || !owner || given) return;
    let live = true;
    fetchAddressKind(owner, chainId, fixture).then((k) => {
      if (live && k) setKind({ owner, account: keyControlled(k) });
    });
    return () => {
      live = false;
    };
  }, [asks, owner, chainId, fixture, given]);
  if (sent?.ownerIsAccount !== undefined) return sent.ownerIsAccount;
  if (given) return asks && given.kind ? keyControlled(given.kind) : undefined;
  return kind && kind.owner === owner ? kind.account : undefined;
}

/** A member of a group whose summary card reads its members' sheets
 *  (`group-sheet.tsx`): it hands up its slots and draws nothing. */
function CollectedEventCard({
  slots,
  collect,
}: {
  slots: EventCardSlots;
  collect: (card: CollectedCard) => () => void;
}) {
  const { event, sheet, price, groupLanes } = slots;
  useEffect(() => {
    if (!event) return;
    return collect({
      id: event.id,
      timestamp: event.timestamp,
      blockNumber: event.blockNumber,
      number: event.number,
      sheet,
      price,
      lanes: groupLanes,
    });
  }, [collect, event, sheet, price, groupLanes]);
  return null;
}

/** The event page's section headings, "Explanation" and "Figures": the sheet's
 *  panel heading (Risk, Limits). */
const PAGE_SECTION_HEADING = `text-sm font-semibold ${INK.heading}`;

const domSafe = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, "_");

/** The least room between the end disc and the foot of the stack above it,
 *  in px, where the stack reaches past the slot. */
const END_SLOT_GAP = 16;

/** A group summary card's `nameKey`: its kind, its span and its count, which
 *  name one group on a page. Safe in a DOM id as it stands. */
export function groupCardKey(kind: string, fromTs: number, toTs: number, count: number): string {
  return domSafe(`${kind}-${fromTs}-${toTs}-${count}`);
}

export function EventCard(props: EventCardProps) {
  const collect = useContext(SheetCollectContext);
  return collect ? <CollectedEventCard slots={props.slots} collect={collect} /> : <EventCardView {...props} />;
}

function EventCardView(props: EventCardProps) {
  const {
    avatar,
    group,
    groupMenu,
    muted,
    phoneCaption,
    groupWord,
    spokenCaption,
    label,
    nameKey,
    numberSlot,
    columnDate,
    columnTxs,
    columnEvents,
    detailOpen: detailOpenProp,
    onDetailToggle,
  } = props;
  // The event page's card (rails-ops TO-DO-ui-jobs 236), where the route's
  // shell provides `EventPageContext`: the shared side column stands in the
  // spine's column, beside the card from 640px and above it below; the
  // header draws no chevron and the body, the explanation and the footer
  // stand open with no toggle. The boundary card's open is controlled.
  const page = useContext(EventPageContext);
  const pageMode = page != null;
  const unreadFlows = useFlowFocus()?.unread;
  // The full breakdown (ui-jobs 330): always on at an event's page, the event
  // page's card or the card a family's event URL pins on its position page;
  // elsewhere the switch above each opened sheet.
  const pathname = usePathname();
  const ownPage = useEventShareHref()?.split("?")[0];
  const breakdown = pageMode || (ownPage != null && pathname === ownPage);
  // The phone's one open card (components/shared/mobile-spine.tsx): null
  // outside a timeline and on a pinned page.
  const phoneOpen = useSpineView();
  const phone = useMediaQuery(PHONE_QUERY);
  const captionCtx = useContext(EventCaptionContext);
  // A timeline row: one DOM at both widths (ui-jobs 304). Under 640px it draws
  // as the spine segment, the T1 row as the caption under the node, and the
  // body opens beneath it.
  const inTimeline = !pageMode && phoneOpen != null && (captionCtx != null || phoneCaption != null);
  // The protocol's disc at the line's oldest end: a timeline
  // row, on a page whose protocol has a brand hue and a mark.
  const endDiscOf = useEndDiscOf();
  const discOf = inTimeline ? endDiscOf : null;
  // A run that is one row, which nothing opens: its words, and the rate it
  // began and ended at.
  const whole = useContext(WholeRunContext);
  const groupEnds = useContext(GroupEndsLineContext) && props.slots.spine.isLast;
  const ownSlots = groupEnds ? { ...props.slots, spine: { ...props.slots.spine, isLast: false } } : props.slots;
  // What the open body last drew, where its figures wait on a read of its own.
  const openedRef = useRef<EventCardOpened | null>(null);
  const readOpened = useCallback((opened: EventCardOpened) => {
    openedRef.current = opened;
  }, []);
  const drawn = drawnOf(
    ownSlots,
    pageMode,
    breakdown,
    inTimeline,
    discOf,
    captionCtx?.kind,
    props.groupPill,
    readOpened,
  );
  const {
    iconColumn,
    wordEl,
    header,
    band,
    detail,
    price,
    explainer: explainerProp,
    explainerTeaser: explainerTeaserProp,
    txHash,
    learnMore,
    persistKey,
    caption,
    by,
    byOwner,
    custody,
    sent,
    pillWord,
    endBar,
    endDisc,
  } = drawn;
  const { ledgers, onIntent, onOpen } = props.slots;
  const scale = useTimelineScale();
  const singleWallet = useSingleWallet();
  // The event page names its wallet in the heading above: no avatar.
  const showAvatar = !singleWallet && !!avatar && !pageMode;
  // The event page's path, for the event menu: null outside a timeline.
  const shareHref = useEventShareHref();

  const [detailOpenInternal, setDetailOpenInternal] = useState(false);

  const isControlled = pageMode || detailOpenProp !== undefined;

  // A warning event's legs, handed from the header to the spine.
  const spineLegs = useSpineLegsState();
  // The date once (ui-jobs 250): the timeline's prefix for this row, set when
  // the row above is on another UTC day; a row opening a day under day marks
  // carries the mark instead.
  const datePrefix = useContext(EventDateContext);
  const dayMark = useContext(EventDayMarkContext);
  const reactId = useId();
  // The card's ids name the event where the card has one (its share path's
  // id, one card per event on a page), so they hold whatever the tree above
  // the card looks like: a useId alone differed between server and client on
  // the timeline and event pages when the page hydrated in pieces. A group's
  // summary card has no event, so it passes `nameKey` (`groupCardKey`) for the
  // same reason (rails-ops TO-DO-ui-jobs 508).
  const shareEventId = eventIdFromShareHref(shareHref);
  const domId = shareEventId ? `evt-${domSafe(shareEventId)}` : nameKey ? `grp-${domSafe(nameKey)}` : reactId;
  const cardId = persistKey ?? domId;
  const hasPanel = detail != null;
  const localOpen = pageMode || (isControlled ? !!detailOpenProp : detailOpenInternal);
  // On a page with a pane the row opens nothing: it is selected, and its body
  // stands in the pane (event-pane.tsx).
  const paneCtx = useEventPane();
  const pane = inTimeline ? paneCtx : null;
  // Read as this card's answer, so a change of row redraws two cards
  // and not the list.
  const selected = useEventPaneState((s) => pane != null && s.card === cardId);
  const paneSlots = useEventPaneState((s) => (selected ? s.slots : null));
  // The open tab under Figures, this card's alone to hear of.
  const figureTab = useEventPaneState((s) => (selected && s.figureParts ? openFigureTab(s) : null));
  // The event's copy: the family's build, else the page's words for the event
  // with what this card draws (components/shared/event-copy-context.tsx).
  const familyCopy = useContext(EventMarkdownContext);
  const copied = useCopiedEvent();
  const copyNow = () => {
    const { sheet, cells, reads } = { ...props.slots, ...definedOf(openedRef.current) };
    return eventCopy(copied!, {
      of: eventCount(pane?.get()),
      url: `${window.location.origin}${shareHref ?? window.location.pathname}`,
      sheet,
      cells,
      reads: reads ?? [],
      learnMore: featureOn(props.slots.learnMore)?.props.content ?? null,
    });
  };
  // As the last render drew it, for a copy that waits on the event's reads.
  const copyNowRef = useRef(copyNow);
  useEffect(() => {
    copyNowRef.current = copyNow;
  });
  const copies =
    familyCopy ??
    (copied && props.slots.event && copied.event.id === props.slots.event.id
      ? {
          // The press makes the reads Figures makes, where they were not made.
          copyOnly: () => {
            pane?.set({ eventSeen: true });
            const now = copyNow();
            return now.whole ? now.text : wholeCopy(copyNowRef);
          },
        }
      : null);
  const showDetail = !pane && (localOpen || (inTimeline && phoneOpen?.openId === cardId));
  const bodyShown = useEventPaneState((s) => pane != null && s.card === cardId && paneShowsBody(s));
  // A pane shut keeps the body it was showing until the row changes.
  const [bodyKept, setBodyKept] = useState(false);
  useEffect(() => {
    if (bodyShown) setBodyKept(true);
    else if (!selected) setBodyKept(false);
  }, [bodyShown, selected]);
  useEffect(() => {
    if (showDetail || bodyShown) onOpen?.();
  }, [showDetail, bodyShown, onOpen]);
  // Beside a pane the reads wait for the row to be selected: a pointer passing
  // over the list asks for nothing.
  const intent = pane ? undefined : onIntent;
  const paneTx = props.groupPill ? null : (txHash ?? null);
  useEffect(() => {
    if (selected) pane?.set({ tx: paneTx });
  }, [selected, pane, paneTx]);

  // ── Receipts scope — the inspector's per-card roster ──────────────────
  // Every <Prov> value inside this card reports into a per-card registry; the
  // page-level inspector reads it to pin receipts at the values (the per-card
  // provenance tab retired in its favour).
  // A card of one event keys its figures event-scoped: a change stated signed
  // in one place and bare in another is one receipt (lib/shared/receipt-key.ts).
  // A card with no event (a run's or a group's summary, a day's moment, a
  // boundary) spans several events and keeps the strict key.
  const registry = useReceiptRegistry({ eventScoped: props.slots.event != null });
  // The card's name on `data-prov-scope`: the event's id, read from its share
  // path; a card outside a timeline falls back to the card's key.
  const scopeId = eventIdFromShareHref(shareHref) ?? cardId;
  // The opened timeline card's tab (ui-jobs 370): each card keeps its own,
  // opening on the Display preference's default and reset to it when the
  // preference changes.
  const { figuresFirst, rowStamp: chosenStamp } = useTimelineDisplay();
  // Beside a pane a row states its number; the strip's line has the rest.
  const rowStamp = pane ? "number" : chosenStamp;
  const [openTab, setOpenTab] = useState<CardTab>(figuresFirst ? "figures" : "explanation");
  useEffect(() => {
    setOpenTab(figuresFirst ? "figures" : "explanation");
  }, [figuresFirst]);
  // The Figures tab's breakdown switch stands at the strip's right end
  // (rails-ops decision 0044): the sheet draws it into this slot.
  const [switchSlot, setSwitchSlot] = useState<HTMLElement | null>(null);

  // Restore persisted open state after mount (SSR-safe — no hydration mismatch:
  // first render is always closed, matching the server, then this opens it).
  // A phone holds one open card and keeps none across loads.
  useEffect(() => {
    if (persistKey && !isControlled && isCardOpen(persistKey) && !(inTimeline && isPhoneViewport())) {
      setDetailOpenInternal(true);
    }
  }, [persistKey, isControlled, inTimeline]);

  const setLocal = useCallback(
    (next: boolean) => {
      if (isControlled) {
        onDetailToggle?.(next);
      } else {
        setDetailOpenInternal(next);
        if (persistKey) setCardOpen(persistKey, next);
      }
    },
    [isControlled, onDetailToggle, persistKey],
  );
  const rowRef = useRef<HTMLDivElement>(null);
  // The end disc's slot is a floor: a stack of node rows reaching past it
  // pushes the disc down to stand a gap under it (`--spine-end-at`,
  // app/globals.css). The phone's caption is left out of the reading: it
  // stands on the cell's foot, which the slot itself moves.
  const endSlot = endDisc && !showDetail;
  useLayoutEffect(() => {
    const row = rowRef.current;
    const cell = row?.querySelector<HTMLElement>(":scope > .spine-cell");
    if (!endSlot || !row || !cell) return;
    const measure = () => {
      const first = cell.querySelector<HTMLElement>("[data-spine-node]");
      if (!first) return;
      const top = first.getBoundingClientRect().top;
      const parts = [...cell.querySelectorAll<HTMLElement>(".spine-grid, .spine-pill-grid, [data-spine-legs]")];
      const foot = Math.max(0, ...parts.map((el) => el.getBoundingClientRect().bottom - top));
      // The slot as drawn: the disc's top with no push set.
      row.style.removeProperty("--spine-end-at");
      const end = row.querySelector<HTMLElement>(":scope > .spine-end-slot");
      const slot = end ? end.getBoundingClientRect().top - top : 0;
      const need = Math.ceil(foot) + END_SLOT_GAP;
      if (need > slot) row.style.setProperty("--spine-end-at", `${need}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(cell);
    return () => {
      ro.disconnect();
      row.style.removeProperty("--spine-end-at");
    };
  }, [endSlot]);
  // The day the row states on the page's chart: the one its mark names, else
  // the event's. Opening the row brings the chart's cursor to it.
  const focus = useFlowFocus();
  const chartDrawn = useFlowFocusState((s) => s.cursor != null);
  const chartTs = isValidElement<FlowDayMarkProps>(dayMark) ? dayMark.props.ts : captionCtx?.ts;
  const focusStore = focus?.model ? focus.store : null;
  // One toggle for every control. On a phone (read at click time) a timeline
  // row opens through the one open id, closing any other, and the tapped
  // segment holds its place on screen.
  const toggleDetail = useCallback(
    (anchor?: HTMLElement | null) => {
      if (pane) {
        pane.seekCard(cardId);
        // Where the pane stands over the timeline, the row opens it.
        pane.set({ open: true });
        return;
      }
      const el = anchor ?? rowRef.current;
      if (!showDetail && inTimeline && focusStore && chartTs != null) cursorToEvent(focusStore, chartTs);
      if (inTimeline && phoneOpen && isPhoneViewport()) {
        if (!showDetail) {
          if (el) phoneOpen.toggle(cardId, el);
          return;
        }
        if (phoneOpen.openId === cardId && el) phoneOpen.toggle(cardId, el);
        if (localOpen) setLocal(false);
        return;
      }
      const next = !showDetail;
      if (!next && phoneOpen?.openId === cardId && el) phoneOpen.toggle(cardId, el);
      if (next || localOpen) setLocal(next);
    },
    [pane, inTimeline, phoneOpen, showDetail, cardId, localOpen, setLocal, focusStore, chartTs],
  );

  // An event naming a token whose decimals did not load (the timeline provides
  // them): the explainer and its teaser give way to one line saying so.
  const unread = useUnreadTokens();
  const teaser = unread ? undefined : explainerTeaserProp;
  const explainer =
    unread && (explainerProp != null || explainerTeaserProp != null) ? (
      <ExplanationNotLoaded tokens={unread} />
    ) : (
      explainerProp
    );
  // The event page's title is the Explanation's first sentence, the teaser
  // (rails-ops decision 0045, "Ruled since"); the pane then opens on the
  // second. A grouped explanation's first bullet is that sentence: the pane
  // leaves it out (`ExplainerLeadOnTitleContext`). A card with no teaser
  // keeps the title the route draws.
  // The title is the teaser's first sentence; a second sentence opens the
  // pane, in the teaser's place.
  const leadGrouped = !!props.slots.explainer.grouped;
  const pageLead = pageMode && !unread && props.slots.explainer.first != null ? props.slots.explainer.first : undefined;
  const pageSplit = pageLead != null ? splitFirstSentence(pageLead) : null;
  const pageSentence = pageSplit?.head;
  // The h1's words as text, for the party beside it: the card's own (`explainer.firstText`), else the sentence's
  // strings.
  const pageSentenceText =
    pageSentence != null ? (props.slots.explainer.firstText ?? plainText(pageSentence)) : undefined;
  const explainerTeaser = pageSplit ? (pageSplit.tail ?? undefined) : teaser;
  const head = props.slots.event ? props.slots.head : undefined;

  const hasDetail = hasPanel;
  // One sentence is a whole explanation: its card gives a teaser and no body.
  const hasExplainer = explainer != null || explainerTeaser != null;
  // The desktop header is the card's control; under 640px a timeline row's
  // control is the segment's button.
  const headerToggles = group !== "words" && !pageMode;
  const showChevron = hasDetail && headerToggles;
  // The phone segment's control: every timeline row with a body to open.
  const phoneToggles = inTimeline && hasDetail;

  /* ── Explanation and Figures (rails-ops TO-DO-ui-jobs 370) ─────────── */
  // The explanation reads before the figures. A timeline card with both shows
  // one at a time under the Explanation | Figures tabs; the event page stands
  // the explanation open above the figures. A card with one of the two shows
  // it alone.
  const explanationNode = hasExplainer ? (
    <PartFault
      part="event explanation"
      tx={txHash}
      on={[cardId, props.slots]}
      fallback={() => <PartFaultLine className="" />}
    >
      {explainerTeaser && (
        <div className="mb-2 flex items-baseline gap-2 text-ink-body">
          <span className="shrink-0">•</span>
          <div className="min-w-0 flex-1 leading-relaxed">{explainerTeaser}</div>
        </div>
      )}
      {explainer}
    </PartFault>
  ) : null;
  // The event page carries Learn more under its h1 (`EventPageAside`); T6
  // draws on the timeline card only.
  const footerNode = txHash && !pageMode ? <EventCardFooter learnMore={learnMore} /> : undefined;
  const hasFigures = hasPanel || hasPriceRow(price);
  const tabbed = !pageMode && hasExplainer && hasFigures;
  const prose = useRef<HTMLDivElement>(null);
  const run = useEventPaneState((s) => (selected && groupWord && s.at && s.at.ts == null ? s.at : null));
  const ts = captionCtx?.ts ?? props.slots.event?.timestamp;
  const when = run ? momentWords(run.from, run.to) : ts != null ? momentWords(ts) : null;
  // The explanation, with the Learn more "?" at its end on a timeline card. The strip and the
  // explanation start on the head's text (its `pl-5`).
  // On the event page an explanation whose one sentence became the h1 leaves
  // the pane empty: the region, heading and all, then draws nothing.
  const explanationRegion = hasExplainer ? (
    <div
      className={`pl-5 pr-4${pageMode ? " [&:has(>[data-explanation-body]:empty)]:hidden" : " pb-1"}`}
      data-anatomy="T3"
      data-prov-exempt=""
    >
      {pageMode && <h2 className={`pt-4 ${PAGE_SECTION_HEADING}`}>{EVENT_PAGE_WORDS.explanation}</h2>}
      <div ref={prose} className={`pb-3 text-sm text-ink-body ${pageMode ? "pt-2" : "pt-4"}`} data-explanation-body="">
        <ExplainerLeadOnTitleContext.Provider value={!!pageSentence && leadGrouped}>
          <InSentence>{explanationNode}</InSentence>
        </ExplainerLeadOnTitleContext.Provider>
      </div>
      <CopyProse
        prose={prose}
        head={() => [pageSentenceText || groupWord || pillWord || captionCtx?.kind, when]}
        className="mb-3 mt-0.5"
      />
      {footerNode}
    </div>
  ) : null;
  const figuresNode = hasFigures ? (
    <PartFault part="event figures" tx={txHash} on={[cardId, props.slots, figureTab]}>
      {pageMode && (
        <h2 className={`px-5 pb-1 pt-4 ${PAGE_SECTION_HEADING}`} data-event-page-figures="">
          {EVENT_PAGE_WORDS.figures}
        </h2>
      )}
      {unreadFlows && (pageMode || (shareEventId != null && unreadFlows.event === shareEventId)) && (
        <p className="px-5 pb-3 pt-1 text-sm text-rb-500" data-event-page-unread="">
          <TryAgain ask={unreadFlows.again}>{unreadFlows.why}</TryAgain>
        </p>
      )}
      {detail}
      {hasPriceRow(price) && (
        <UnderOverview>
          <EventPriceRow price={price} />
        </UnderOverview>
      )}
    </PartFault>
  ) : null;

  // The header's chevron slot (ui-jobs 295), after the action word.
  const headChevron =
    showChevron && group !== "summary" ? (
      <span className="inline-flex items-center self-center" data-anatomy="T5" data-evt-head-chev="">
        <DiscChevron isOpen={showDetail} />
      </span>
    ) : null;
  // The number column (ui-jobs 250): in a timeline card, at both widths, the
  // event's number stands in a column at the row's far left; the
  // header draws no number.
  const numberColumnOn = !pageMode;
  const [num, setNumState] = useState<{ number: number; last?: number } | null>(null);
  const setNum = useCallback(
    (n: { number: number; last?: number } | null) =>
      setNumState((cur) => (cur?.number === n?.number && cur?.last === n?.last ? cur : n)),
    [],
  );
  // The number the timeline gives the row, else the one the header hands up.
  const rowNum = captionCtx?.n != null ? { number: captionCtx.n, last: captionCtx.nLast } : num;
  const numberNode = rowNum ? <PlainNumber number={rowNum.number} last={rowNum.last} /> : null;
  // The row's stamp at its right end, before the ⋮: the number, the date and
  // time, or the transaction, as Display chooses, at both widths. A group's
  // row states its span, or its members' transactions (their events where the
  // transactions are not read). A row with no moment or transaction (the
  // boundary) keeps its number.
  const dateNode = inTimeline ? (columnDate ?? (captionCtx ? <EventDateTime ts={captionCtx.ts} /> : null)) : null;
  // An opened timeline row from 640px states its date whatever Display says.
  const openWide = inTimeline && !phone && showDetail;
  const dateCol = openWide && rowStamp !== "date" ? dateNode : null;
  const txs = columnTxs ?? (txHash ? [txHash] : null);
  const txNode =
    inTimeline && rowStamp === "tx" && txs && txs.length > 0 ? (
      txs.length === 1 ? (
        <TxHashCell txHash={txs[0]} />
      ) : (
        <span className="whitespace-nowrap text-xs text-rb-500" data-prov-exempt="">
          {txs.length.toLocaleString("en-US")} transactions
        </span>
      )
    ) : inTimeline && rowStamp === "tx" && columnEvents != null ? (
      <span className="whitespace-nowrap text-xs text-rb-500" data-prov-exempt="" data-stamp-events="">
        {columnEvents.toLocaleString("en-US")} {columnEvents === 1 ? "event" : "events"}
      </span>
    ) : null;
  const stamp = rowStamp === "date" && dateNode ? "date" : txNode ? "tx" : "number";
  const stampW = { number: "var(--col-num-w)", date: "var(--col-date-w)", tx: "var(--col-tx-w)" }[stamp];
  // "View on chart" in the ⋮, where the page ties its timeline to a chart
  // whose cursor is drawn: the day the row's mark names, else the event's.
  const chart =
    inTimeline && focus?.model && chartDrawn && chartTs != null
      ? {
          day: dayStamp(chartTs),
          view: () => {
            if (pane) {
              toggleDetail();
              pane.set({ tab: "chart" });
              return;
            }
            const go = () => viewOnChart(focus.store, chartTs);
            // On a phone the ⋮ stands in the event drawer, which closes first.
            if (phoneOpen) phoneOpen.close(go);
            else go();
          },
        }
      : undefined;
  // The event menu (⋮) at the right end of the T1 row, at both widths: after
  // the header on desktop, at the caption's right on a phone. Every event row
  // carries Copy transaction hash (ui-jobs 535). A press on it stays with the menu (Escape
  // still reaches the menu's document listener). On the event page the ⋮
  // stands at the card's top right (`EventPageControls`).
  // An open group's head offers the members' "Group 48 events"
  // (`GroupHideContext`) in place of "Show". Beside a pane only a group's row carries a ⋮.
  const headOpen = useContext(GroupHeadOpenContext);
  const rowMenu = whole ? undefined : groupMenu;
  const headMenu =
    !pageMode && (rowMenu || (props.slots.event && !(pane && inTimeline))) ? (
      <span
        className="inline-flex items-center"
        data-event-head-menu=""
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") e.stopPropagation();
        }}
      >
        <EventCardMenu
          chart={chart}
          shareHref={rowMenu ? null : shareHref}
          groupShow={headOpen ? undefined : rowMenu}
          txHash={rowMenu ? null : txHash}
        />
      </span>
    ) : null;

  // ── The phone caption: the T1 row under 640px (mobile decision 16) ─────
  // "Repay · 6 Jun '26 13:31", the date once per day as the desktop row
  // states it; a group passes its caption ("Redemptions", the count's chip,
  // " · 1 Oct '25 – …").
  const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
  const kind = custody
    ? `${custody.dir === "to" ? "Sent to" : "Received from"} ${short(custody.address)}`
    : `${caption ?? captionCtx?.kind ?? ""}${by ? ` by ${short(by)}` : ""}`;
  // A row with a word opens its caption on the label column's word, then
  // who acted if not the owner, then the moment.
  const captionKind = pillWord && !custody ? `${pillWord}${by ? ` by ${short(by)}` : ""}` : kind;
  const capDate = captionCtx
    ? (datePrefix ?? (dayMark ? `${shortDate(captionCtx.ts)} ${shortDateYear(captionCtx.ts)}` : null))
    : null;
  const captionText =
    phoneCaption ??
    (captionCtx ? (
      <>
        {captionKind && (
          <>
            {captionKind} <span data-caption-sep="">&middot;</span>{" "}
          </>
        )}
        <span className="whitespace-nowrap" data-caption-tail="">
          {capDate && <span className="text-foreground">{capDate}</span>}
          {capDate ? " " : ""}
          {formatTimestamp(captionCtx.ts)}
        </span>
      </>
    ) : null);
  const spoken = spokenCaption ?? (captionCtx ? `${kind}, ${formatDate(captionCtx.ts)}` : "");
  // The row's name, the same at both widths: the spoken caption, then the
  // legs the column states under `legsId` ("Repay, 6 June 2026: 7,500 BOLD
  // repaid"); a group passes its whole `label`.
  const labelId = `${domId}-label`;
  const legsId = `${domId}-legs`;
  // The whole row is the card's click target (row-target.ts): from 640px
  // where the header is the control, below it where the segment's button
  // is. Hovering it lights the header (`.evt-row-target` in globals.css).
  const rowTarget = !pageMode && (showChevron || phoneToggles);
  const rowClick = useRowTarget(
    rowTarget
      ? () => ((isPhoneViewport() && inTimeline ? phoneToggles : showChevron) ? toggleDetail() : undefined)
      : null,
  );
  // Not actioned by the owner (another actor named, a receipt from another
  // account, a transaction another account sent, or the card says so): the
  // spine runs dotted below the node (mobile decision 18; ui-jobs 304).
  const ownerIsAccount = useOwnerIsAccount(sent);
  const actedByOwner = byOwner ?? !(by || custody?.dir === "from" || sentByOther(sent && { ...sent, ownerIsAccount }));
  const rowSlot = useMemo(
    () => ({ legsId: inTimeline ? legsId : undefined, target: rowTarget, byOwner: actedByOwner, titled: pane != null }),
    [inTimeline, legsId, rowTarget, actedByOwner, pane],
  );
  // A row whose column states no legs (an icon-only node) draws no legs
  // element, and a name pointing at it ends in an empty slot: it names
  // itself by the caption alone (ui-jobs 620).
  const [legsDrawn, setLegsDrawn] = useState(true);
  useLayoutEffect(() => {
    const drawn = document.getElementById(legsId) != null;
    if (drawn !== legsDrawn) setLegsDrawn(drawn);
  });
  // A caption whose date (`data-caption-tail`) drops to a
  // second line leaves no "·" at the end of the first: the separator
  // (`data-caption-sep`) is hidden in place, keeping its width, so hiding it
  // cannot pull the date back up.
  const captionRef = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = captionRef.current;
    if (!el) return;
    const sync = () => {
      const sep = el.querySelector<HTMLElement>("[data-caption-sep]");
      const tail = el.querySelector<HTMLElement>("[data-caption-tail]");
      if (!sep || !tail) return;
      const broken = tail.getBoundingClientRect().top > sep.getBoundingClientRect().bottom - 1;
      sep.style.visibility = broken ? "hidden" : "";
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  });
  const nameProps = label
    ? { "aria-label": label }
    : { "aria-labelledby": legsDrawn ? `${labelId} ${legsId}` : labelId };
  const panelId = `${domId}-card`;
  // Beside a pane the control says whether its row is the page's place.
  const paneProps = pane
    ? {
        "aria-expanded": undefined,
        "aria-controls": "event-pane-panel",
        "aria-current": selected ? ("true" as const) : undefined,
      }
    : {};

  /* ── Content tiers ──────────────────────────────────────────────── */
  // A timeline row's T1 surface is the desktop header's; under 640px it is the
  // caption on the page's ground. The classes are written out whole: Tailwind
  // generates only the class names it finds in the source.
  const t1 = (
    // The ring: the header of a day's last event flashes after the Lifetime
    // flows cursor through "Sync to chart" or the timeline chip brings it
    // into view (flow-day-mark.tsx).
    <div
      data-anatomy="T1"
      className={`relative overflow-visible rounded-xl ring-0 ring-teal-500/0 [transition:color_150ms,background-color_150ms,box-shadow_2000ms] has-[[data-flow-day-flash]]:ring-2 has-[[data-flow-day-flash]]:ring-teal-500/70 ${
        // A timeline row's opened body is a separate card beside the spine:
        // the head takes no surface.
        inTimeline ? "" : showDetail ? "rounded-b-none bg-raised" : showChevron ? "hover:bg-raised evt-t1-lit" : ""
      }${inTimeline ? " spine-t1" : ""}`}
    >
      <div
        className={`spine-head-pad${inTimeline ? " max-sm:hidden" : ""}${headMenu ? " max-sm:pr-[52px]" : ""}`}
        style={
          {
            "--row-cols-w": `calc(var(--row-tools-w) + ${stampW})`,
            ...(dateCol ? { "--row-date-w": "calc(var(--col-date-w) + var(--col-gap))" } : {}),
          } as CSSProperties
        }
      >
        <div
          className={`${headerToggles ? "group/evt disc-row disc-row-slow cursor-pointer" : ""}`}
          {...(showChevron
            ? {
                ...disclosureProps<HTMLDivElement>(showDetail, panelId, () => toggleDetail(), "role"),
                ...paneProps,
                ...(inTimeline ? nameProps : {}),
              }
            : {})}
        >
          {/* The header places the chevron after its action word
              (`EventHeadChevron`). A header with no slot for the chevron gets
              it at the right end (`.evt-chev-end`, hidden by app/globals.css
              where the header has its own). */}
          <div
            className={`relative flex items-start gap-2${showChevron && group !== "summary" ? " evt-has-chev" : ""}`}
          >
            <div className={`flex-1 min-w-0 ${headMenu ? "" : "pr-5"}${inTimeline ? " flex items-start" : ""}`}>
              {inTimeline && (
                // The row's word, first on T1's line,
                // with the actor's badge; a group's or run's header states
                // its own.
                <span className="flex h-6 shrink-0 items-center gap-1.5 pl-5 mt-4 max-sm:hidden" data-t1-head="">
                  {!pane && wordEl}
                </span>
              )}
              <EventHeadContext.Provider
                value={{
                  // A timeline row draws its chevron after the ⋮.
                  chevron: inTimeline ? null : headChevron,
                  numberColumn: numberColumnOn ? setNum : undefined,
                  columns: inTimeline,
                }}
              >
                {header}
              </EventHeadContext.Provider>
            </div>
            {showChevron && group !== "summary" && !inTimeline && (
              <div
                className="evt-chev-end absolute right-0 top-0 mr-5 mt-[18px] flex items-center gap-1 sm:static"
                data-anatomy="T5"
              >
                <DiscChevron isOpen={showDetail} className="m-1" />
              </div>
            )}
          </div>
          {band}
        </div>
      </div>
      {inTimeline && (
        // The phone timeline states no words: the row is the
        // drawing and its date, the word is the drawer's. The caption stays
        // in the DOM for the row's spoken name.
        <div className="relative hidden justify-center px-7 pb-2.5 pt-1.5" data-spine-caption="">
          {/* The caption wraps rather than clips: the date and time hold
              together and move to a second line whole. */}
          <span
            ref={captionRef}
            aria-hidden
            className={`block max-w-full px-2 text-center text-xs leading-5 ${showDetail ? "text-foreground" : "text-rb-500"}`}
            style={{ backgroundColor: "var(--spine-ground, var(--background))" }}
          >
            {captionText}
          </span>
        </div>
      )}
      {/* An opened row's date, under its stamp, or left of it from 1024px (\`.spine-cols\` in
          app/globals.css); hidden below 640px. */}
      {dateCol && (
        <div className="spine-cols" data-spine-cols="" data-prov-exempt="">
          <span className="spine-col-date" data-spine-col="date" data-prov-exempt="">
            {dateCol}
          </span>
        </div>
      )}
      {/* The ⋮, once: the T1 row's right end on desktop, centred in the
          header row's first line (\`pt-4\`, 24px, the \`evt-meta\` height).
          A phone's timeline row carries none: the whole row opens the
          drawer. */}
      {headMenu && (
        <div
          className={`pointer-events-auto absolute right-4 top-4 flex h-6 items-center${
            inTimeline ? " max-sm:hidden gap-1" : ""
          }`}
          {...(inTimeline ? { "data-row-tools": "", ...(showDetail ? { "data-row-open": "" } : {}) } : {})}
        >
          {headMenu}
          {/* A timeline row's chevron, after the ⋮; the row is
              the click target, so a press on it opens the row. */}
          {inTimeline && !pane && showChevron && group !== "summary" && (
            <span className="inline-flex items-center" data-anatomy="T5" data-evt-head-chev="">
              <DiscChevron isOpen={showDetail} />
            </span>
          )}
        </div>
      )}
    </div>
  );

  // The body — opens and closes instantly (no height animation); mounted
  // only while open. flow-root keeps a first child's top margin inside the
  // panel: let through, it opens a seam of page background under the header.
  // On a phone it is the opened card alone, under the caption.
  const panel = showDetail && (
    <div
      id={panelId}
      role={inTimeline ? "region" : undefined}
      aria-labelledby={inTimeline ? labelId : undefined}
      data-spine-card={inTimeline ? cardId : undefined}
      className={`flow-root ${inTimeline ? "" : "bg-raised"} ${pageMode || inTimeline ? "rounded-xl" : "rounded-b-xl"}`}
      // In a timeline the panel draws no ground: it sits on the
      // timeline's, and its cells take the other surface so they stand off it.
      style={
        inTimeline
          ? ({
              "--event-ground": "var(--spine-ground, var(--background))",
              "--event-cell": "var(--timeline-cell, var(--surface-raised))",
            } as CSSProperties)
          : undefined
      }
      data-anatomy="T2"
      data-card-tab-open={tabbed ? openTab : undefined}
    >
      {inTimeline && band && <div className="sm:hidden">{band}</div>}
      {/* The event page draws no T1: the band opens the card. */}
      {pageMode && band}

      {tabbed && (
        <CardTabStrip
          className="pl-5 pr-4 pt-3"
          idBase={domId}
          tabs={CARD_TABS}
          openTab={openTab}
          onOpenTabChange={(key) => setOpenTab(key as CardTab)}
          // Empty under Explanation; it holds the phone's switch height on
          // both tabs, so the labels stay put across a tab change.
          end={<div ref={setSwitchSlot} className="flex items-center max-sm:min-h-9" />}
        />
      )}
      {tabbed ? (
        <div id={`${domId}-panel`} role="tabpanel" aria-labelledby={`${domId}-tab-${openTab}`}>
          {openTab === "figures" ? (
            <SheetSwitchSlotContext.Provider value={switchSlot}>{figuresNode}</SheetSwitchSlotContext.Provider>
          ) : (
            explanationRegion
          )}
        </div>
      ) : (
        <>
          {explanationRegion}
          {figuresNode}
        </>
      )}
      {/* A card with figures and no explanation keeps the footer under them. */}
      {!hasExplainer && footerNode}
    </div>
  );

  // On a phone the open row's panel and its word and date go into the event
  // drawer (mobile-spine.tsx), so the rows never move.
  const drawer = inTimeline && phone && phoneOpen?.openId === cardId ? phoneOpen.drawer : undefined;
  const drawerTitle =
    phoneCaption ??
    (captionCtx ? (
      <>
        <span className="text-foreground">{pillWord ?? kind}</span>{" "}
        <span className="text-rb-500">
          · {shortDate(captionCtx.ts)} {shortDateYear(captionCtx.ts)} {formatTimestamp(captionCtx.ts)}
        </span>
      </>
    ) : (
      kind
    ));
  const body = !inTimeline
    ? panel
    : showDetail &&
      (drawer !== undefined ? (
        drawer && (
          <>
            {createPortal(panel, drawer.body)}
            {createPortal(drawerTitle, drawer.title)}
            {headMenu && createPortal(headMenu, drawer.menu)}
          </>
        )
      ) : (
        <div className="spine-body max-sm:mt-2">{panel}</div>
      ));

  // The selected row's explanation and its figures, on one card of the pane.
  const inPane = (slot: HTMLElement | null | undefined, node: ReactNode, none: string) =>
    slot &&
    createPortal(
      <div data-prov-scope={scopeId} data-pane-body={cardId}>
        {node ?? <p className="py-6 text-sm text-rb-500">{none}</p>}
      </div>,
      slot,
    );
  const paneTitle = selected && paneSlots?.title && createPortal(groupWord || (pillWord ?? kind), paneSlots.title);
  const { party: unnamedParty } = props.slots.explainer ?? {};
  const paneParty =
    selected &&
    unnamedParty &&
    paneSlots?.party &&
    createPortal(<span data-prov-scope={scopeId}>{unnamedParty}</span>, paneSlots.party);
  const paneCopies =
    selected &&
    copies &&
    paneSlots?.copies &&
    createPortal(
      <ToolsMenu variant="event" label="Event menu" heading="Event" up>
        {(close) => (
          <EventMarkdownContext.Provider value={copies}>
            <EventMarkdownRows close={close} />
          </EventMarkdownContext.Provider>
        )}
      </ToolsMenu>,
      paneSlots.copies,
    );
  const paneBody = selected && paneSlots && (bodyShown || bodyKept) && (
    <>
      {hasExplainer &&
        inPane(
          paneSlots.explanation,
          <EventExplanation key={cardId} when={when} aside={txHash ? learnMore : undefined}>
            {explanationNode}
          </EventExplanation>,
          "",
        )}
      {!hasPanel && <NoParts />}
      {inPane(paneSlots.figures, figuresNode, "This row has no figures.")}
    </>
  );

  const card = (
    <SpineLegsContext.Provider value={spineLegs}>
      <PriceBasisProvider>
        <ProvReceiptsScope registry={registry}>
          {/* data-skel-section feeds the skeleton memory layer (skeleton-size-recorder):
          the first event card stands for the spine's row height. One DOM at
          both widths (`.spine-row` in app/globals.css): from 640px the spine
          column holds 2/5 of the row beside the card; below it, a timeline
          row's column takes the width with the T1 row drawn as the caption
          under its node, and the body opens beneath. */}
          <div
            ref={rowRef}
            data-skel-section="detail-event"
            data-prov-scope={scopeId}
            className={`${
              pageMode
                ? "flex w-full flex-col gap-4 md:flex-row md:items-stretch"
                : `spine-row evt-row${showChevron ? " evt-row-target" : ""}${inTimeline ? " spine-seg" : ""}${showAvatar ? " spine-row-avatar" : ""}${pane ? " pane-row" : ""}`
            } relative ${scale.cardRounded} ${
              muted && !showDetail ? " opacity-60 transition-opacity hover:opacity-100 focus-within:opacity-100" : ""
            }`}
            style={stamp === "number" ? undefined : ({ "--col-stamp-w": stampW } as CSSProperties)}
            {...(pane ? { "data-pane-card": cardId, ...(selected ? { "data-pane-selected": "" } : {}) } : {})}
            {...(rowTarget ? rowClick : {})}
            onPointerEnter={intent}
            onFocus={intent}
          >
            {showAvatar && avatar}
            {page ? (
              // The event page: the shared side column inside the protocol's
              // bar (C20), as tall as the card and its arrows; stacked above
              // the card below md, where the row drops its side padding.
              <div className="w-full shrink-0 md:w-2/5" data-event-page-aside="">
                <CardSidebarFrame narrow className="h-full">
                  <EventPageAside
                    page={page}
                    sentence={pageSentence}
                    beside={
                      pageSentence && (head?.surplus || head?.party?.name) ? (
                        // The h1 states the event; the head's chips stand beside it: the surplus, and the protocol
                        // the event went through ("via CoW").
                        <span className="flex flex-wrap items-center gap-x-3 gap-y-1" data-event-page-beside="">
                          {head?.surplus && <HeadSurplusChip surplus={head.surplus} />}
                          {head?.party?.name && <SentenceParty party={head.party} sentence={pageSentenceText} />}
                        </span>
                      ) : undefined
                    }
                    party={head?.party?.name ? <PartyChip party={head.party} tile /> : undefined}
                    learnMore={learnMore}
                  />
                </CardSidebarFrame>
              </div>
            ) : (
              <div className="spine-cell" data-anatomy="L3">
                {inTimeline && (
                  <span id={labelId} hidden>
                    {spoken}
                  </span>
                )}
                <SpineRowContext.Provider value={rowSlot}>{iconColumn}</SpineRowContext.Provider>
                {phoneToggles && (
                  // Under 640px the segment, its flank values and its caption
                  // are one button, laid over the column; the glyphs under it
                  // take no pointer.
                  <button
                    data-spine-toggle=""
                    {...disclosureProps<HTMLButtonElement>(showDetail, panelId, () => toggleDetail())}
                    {...paneProps}
                    {...nameProps}
                    className="absolute inset-0 z-20 min-h-11 cursor-pointer rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:hidden"
                  />
                )}
              </div>
            )}
            {pane && (
              // Beside a pane the row states its word next to its drawing; a
              // group's and a run's is the one its caption opens on.
              <div
                className="pane-row-title"
                data-anatomy="Z4"
                data-pane-title=""
                {...(whole ? {} : { "data-prov-exempt": "" })}
              >
                {(groupWord ?? whole)
                  ? wholeTitle(groupWord ?? whole!.words, props.slots.spine)
                  : (wordEl ?? phoneCaption ?? kind)}
              </div>
            )}
            <div className={page ? "flex min-w-0 grow flex-col gap-3" : "spine-content"}>
              <EventPageContext.Provider value={null}>
                {page ? (
                  // No T1 on the event page: the h1 states the event. The
                  // ⋮ stands at the card's top right, level with its first
                  // heading; the arrows sit under the card, on the line of
                  // the column's Learn more link.
                  <>
                    <div className="relative" data-event-page-card="">
                      {body}
                      <div className="absolute right-3 top-3 flex h-7 items-center">
                        <EventMarkdownContext.Provider value={copies}>
                          <EventPageControls page={page} />
                        </EventMarkdownContext.Provider>
                      </div>
                    </div>
                    <div className="mt-auto pb-2">
                      <EventPageSteps page={page} />
                    </div>
                  </>
                ) : (
                  <>
                    {t1}
                    {body}
                    {paneTitle}
                    {paneParty}
                    {paneCopies}
                    {paneBody}
                  </>
                )}
              </EventPageContext.Provider>
            </div>
            {endBar && (
              // The line's end: a 24px bar on the spine below the row and
              // any open body, which the line runs beside.
              <div aria-hidden className="spine-end">
                <span data-spine-node="" data-spine-end="" />
              </div>
            )}
            {endDisc && discOf && (
              // On a timeline in the protocol's hue the line ends on the
              // protocol's disc, its mark inside, in the bar's place. With
              // the row closed the disc stands in a fixed slot below the
              // row's first node, whatever the height of the rows under it;
              // an open body puts it back under the body.
              <SpineEndDisc of={discOf} className={`spine-end spine-end-disc${showDetail ? "" : " spine-end-slot"}`} />
            )}
            {/* The row's stamp, before the ⋮: the event's number (or the
                boundary's count), its date and time, or its transaction.
                After the card in the DOM, so the keyboard reaches the header
                first. Beside a pane the strip's line states them. Below 640px it stands at the row's right edge,
                level with the first node, above a node with a linked amount
                (spine-column.tsx, max-sm:z-30), and passes taps through, so a
                tap on that amount opens its link. */}
            {!pageMode && !(pane && inTimeline) && (
              <div
                className={`spine-num absolute z-20 max-sm:z-40 max-sm:pointer-events-none ${inTimeline ? "flex" : "hidden sm:flex"}`}
                data-number-column=""
                data-spine-col={stamp}
              >
                {stamp === "number" ? (
                  (numberSlot ?? numberNode)
                ) : (
                  // The row's number stays readable on the stamp, for the
                  // verifiers.
                  <span data-spine-wide-stamp="" data-event-number={rowNum?.number}>
                    {stamp === "date" ? dateNode : txNode}
                  </span>
                )}
              </div>
            )}
          </div>
        </ProvReceiptsScope>
      </PriceBasisProvider>
    </SpineLegsContext.Provider>
  );
  return ledgers && "provider" in ledgers ? ledgers.provider(card) : card;
}

/** A run's words on its one row, with the rates it began and ended at under
 *  them, where both have a receipt. */
function wholeTitle(words: string, { rateSpan, rateBeforeProv, rateProv }: SpineColumnProps): ReactNode {
  const said = <span data-prov-exempt="">{words}</span>;
  if (!rateSpan || rateSpan[0] <= 0 || !rateBeforeProv || !rateProv) return said;
  return (
    <span>
      {said}
      <span className="block text-xs text-rb-500 tabular-nums" data-run-rates="">
        <Prov info={rateBeforeProv.info} value={rateBeforeProv.value}>
          {rateSpan[0].toFixed(2)}%
        </Prov>{" "}
        →{" "}
        <Prov echo info={rateProv.info} value={rateProv.value}>
          {rateSpan[1].toFixed(2)}%
        </Prov>
      </span>
    </span>
  );
}

/** The text a sentence node holds, where it is strings and elements' children (a card's teaser); components that
 *  draw their own text give none, and the card passes `explainer.firstText` for them. */
function plainText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(plainText).join("");
  if (isValidElement<{ children?: ReactNode }>(node) && typeof node.type !== "function")
    return plainText(node.props.children);
  return "";
}

/** The head's party beside the event page's h1: the full tile, or, where the sentence names the party (from the
 *  sentence's text, so the server's render already has it), its mark alone, the mark hidden from screen readers,
 *  which read the party in the sentence. The chip's receipt stays reachable: no aria-hidden on this wrapper, which
 *  holds a Prov that is a focusable button while the inspector is armed. */
function SentenceParty({
  party,
  sentence,
}: {
  party: NonNullable<ChainTruthRowSpec["party"]>;
  sentence: string | undefined;
}) {
  const named = sentenceNamesParty(sentence, party.name);
  return (
    <span className="inline-flex" data-event-page-party-beside={named ? "mark" : "tile"}>
      <PartyChip party={party} tile markOnly={named} />
    </span>
  );
}
