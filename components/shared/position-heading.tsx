"use client";

// A wallet-keyed position page's heading (Miles's mock of 18
// Dec 2026), under the wallet group's address: the protocol's mark and name
// (`ProtocolName`), and the position's heading below the group
// (`PositionTitle`). Sizes and words are `HEADING_PROTOCOL`
// (lib/shared/ui-grammar.ts).
//
// The protocol's name is plain text, with no menu and no link. The
// heading is the position's name, with no status dot, and its share button (the card's
// ⋮, or the first view's) at the line's end. An event page's heading is its
// position's name, linking back to it, from what the page read
// (`PositionOwner.position`); a map page's is the map's title, with
// no share button; a page with no position name draws none. The wallet's other
// protocols (H13.2) are rows of the address menu (`positionsRows`).
//
// The words come from the position card strip's store: a first view's
// (`usePublishProtocolRowWords`), else the first detail card's name and
// mark, else the route's roster entry. The positions come from the
// wallet summary read (`useWalletTrail`), made when the reader reaches for
// the address menu, so nothing on the page waits for it.

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { HEADER_STAGES, HEADING_PROTOCOL, type HeaderStageValues } from "@/lib/shared/ui-grammar";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { Tipped } from "@/components/shared/first-view/first-view";
import { usePositionCardMenu, usePositionCardName, useProtocolRowWords } from "@/components/shared/position-card-strip";
import {
  WalletProtocolRows,
  useWalletTrail,
  type TrailInput,
  type WalletTrail,
} from "@/components/shared/wallet-positions-menu";
import { POSITION_NOUN, protocolForPathname } from "@/lib/shared/protocols";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { positionPathOf, subjectQueryOf } from "@/lib/shared/event-page-href";
import { protocolEntryOf, summaryCrumb } from "@/lib/wallet/position-protocol";
import {
  headingTags,
  type HeadingTag,
  positionCrumb,
  positionName,
  positionSegments,
} from "@/lib/shared/position-name";
import { chainMeta } from "@/lib/shared/chains";
import { PositionTag } from "@/components/shared/position-tag";
import { usePageFixture } from "@/components/shared/page-fixture";
import { PanelGroup } from "@/components/shared/heading-panel";
import { ElsewhereRows } from "@/components/shared/elsewhere-rows";
import { TryAgain } from "@/components/shared/try-again";
import { PageShare } from "@/components/shared/page-share";
import { positionsLine, type TrailPage, type WalletCountsPosition } from "@/lib/wallet/summary-counts";

/** What stands in the protocols' place until they are read, or where they could
 *  not be. */
function PositionsLine({ t }: { t: WalletTrail }) {
  return !t.settled ? (
    <span role="status">Reading the wallet’s positions…</span>
  ) : (
    <TryAgain ask={t.askAgain}>The positions could not be read.</TryAgain>
  );
}

/** What the wallet holds outside those protocols, once their read has answered or
 *  failed: a failure there is its line's to name, and hides none of these. */
const elsewhere = (t: WalletTrail, close: () => void, large: boolean, onOnlyTrades: (only: boolean) => void) =>
  t.settled && (
    <ElsewhereRows
      address={t.address}
      close={close}
      large={large}
      missing={t.unread ? NONE_MISSING : t.partial}
      askMissing={t.askAgain}
      alone={!t.menu && !t.unread}
      nothing={t.nothing}
      onOnlyTrades={onOnlyTrades}
    />
  );

const NONE_MISSING: string[] = [];

/** The heading over the rows: "Trades" once a wallet page's reads have found those and
 *  nothing else. "Positions" for any other wallet, including one whose position is the page
 *  and one whose positions are on a testnet, which the rows leave out. */
function useHeadingWord(t: WalletTrail) {
  const [onlyTrades, setOnlyTrades] = useState(false);
  const none = t.page === "wallet" && t.groups.length === 0 && !t.holds;
  const word = none && onlyTrades ? HEADING_PROTOCOL.menuTradesWord : HEADING_PROTOCOL.menuSectionWord;
  return { word, setOnlyTrades };
}

/** The most protocols a column of the panel holds. */
const PANEL_COLUMN = 6;

/** The same protocols leading the heading's panel, larger, in as many columns as
 *  they fill (Miles, 27 Dec 2026). */
function PositionsColumns({ t, close }: { t: WalletTrail; close: () => void }) {
  const { word, setOnlyTrades } = useHeadingWord(t);
  const columns = t.menu ? Math.min(3, Math.ceil(t.groups.length / PANEL_COLUMN)) : 1;
  return (
    <PanelGroup title={word} className={PANEL_SPAN[columns]}>
      {t.menu ? (
        <div
          className={PANEL_FLOW[columns]}
          data-panel-wide={columns === 3 ? "" : undefined}
          data-anatomy="H13.2"
          data-wallet-positions-menu=""
          data-wallet-elsewhere={t.menu.pageCounted ? "others" : "all"}
        >
          <WalletProtocolRows t={t} close={close} large />
        </div>
      ) : t.settled && !t.unread ? null : (
        <div
          className={HEADING_PROTOCOL.menuLine}
          data-anatomy="H13.2"
          data-wallet-positions-line={!t.settled ? "reading" : t.unread ? "unread" : "none"}
        >
          <PositionsLine t={t} />
        </div>
      )}
      {elsewhere(t, close, true, setOnlyTrades)}
    </PanelGroup>
  );
}
const PANEL_SPAN = ["", "", "col-span-2", "col-span-2 xl:col-span-3"];
const PANEL_FLOW = ["", "", "columns-2 gap-x-10", "columns-2 gap-x-10 xl:columns-3"].map(
  (c) => `${c} [&>*]:my-0! [&>*]:break-inside-avoid`,
);

/** The wallet's protocols as address-menu rows (H13.2), headed and ruled
 *  off from the address's rows; one line of words until they are read, and
 *  where there are none. */
function PositionsSection({ t, close }: { t: WalletTrail; close: () => void }) {
  const { word, setOnlyTrades } = useHeadingWord(t);
  if (!t.menu)
    return (
      <section data-anatomy="H13.2" data-wallet-positions-line={!t.settled ? "reading" : t.unread ? "unread" : "none"}>
        <div className={HEADING_PROTOCOL.menuRule} role="separator" />
        <div className={HEADING_PROTOCOL.menuSection} aria-hidden="true">
          {word}
        </div>
        {(!t.settled || t.unread) && (
          <div className={HEADING_PROTOCOL.menuLine}>
            <PositionsLine t={t} />
          </div>
        )}
        {elsewhere(t, close, false, setOnlyTrades)}
      </section>
    );
  return (
    <div
      role="group"
      aria-label={HEADING_PROTOCOL.menuSectionWord}
      data-anatomy="H13.2"
      data-wallet-positions-menu=""
      data-wallet-elsewhere={t.menu.pageCounted ? "others" : "all"}
    >
      <div className={HEADING_PROTOCOL.menuRule} role="separator" />
      <div className={HEADING_PROTOCOL.menuSection} aria-hidden="true">
        {HEADING_PROTOCOL.menuSectionWord}
      </div>
      <WalletProtocolRows t={t} close={close} />
      {elsewhere(t, close, false, setOnlyTrades)}
    </div>
  );
}

/** The wallet's protocols for the address menu: the panel's columns, or the
 *  sheet's section. */
export const positionsRows =
  (t: WalletTrail) =>
  (close: () => void, panel = false) =>
    panel ? <PositionsColumns t={t} close={close} /> : <PositionsSection t={t} close={close} />;

/** What the heading draws below the group. */
type Title =
  | {
      kind: "position";
      text: ReactNode;
      /** The words as plain text, for the docked line: a tip's button there
       *  would drop whole at the cut. */
      said: string;
      menu: ReactNode;
    }
  | { kind: "event"; text: ReactNode; href: string }
  | { kind: "map"; text: string }
  | { kind: "wallet"; text: string; menu: ReactNode }
  /** A protocol's page: its name, and the read time after it. */
  /** A protocol's page: the section it is in. The page draws its h1. */
  | { kind: "page"; text: string; menu: ReactNode }
  | null;

/** The position an event page belongs to, from what the page has read: its
 *  market, and its noun and id where they are not the explorer's noun and
 *  the wallet's address. */
export type HeadingPosition =
  | { market?: string | null; noun?: string; id?: string | number | bigint; term?: string | null }
  | "reading"
  | null;

/** A position's tags in its heading, as the listing draws them (Miles, 27 Dec
 *  2026): the row's 13px text, down to the listing's 11px as the heading sticks. An
 *  ID is its short form on a phone, the longer one from 768px, the whole on hover.
 *  `tip` wraps a tag's words in what explains them; `linked`, a link's hover. */
function HeadingTags({
  tags,
  linked = false,
  tip = (_, words) => words,
}: {
  tags: HeadingTag[];
  linked?: boolean;
  tip?: (tag: HeadingTag, words: ReactNode) => ReactNode;
}) {
  return (
    <span className="flex min-h-6 min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
      {tags.map((t, i) => (
        <PositionTag
          key={t.part}
          size="text-[length:calc(13px-2px*var(--stack-met,0))] leading-4"
          className={`min-w-0 [overflow-wrap:anywhere] ${linked ? "transition-colors group-hover/position:bg-rb-300 dark:group-hover/position:bg-white/15" : ""}`}
          title={t.full}
          data-heading-tag={t.part}
        >
          {(i > 0 || t.said) && <span className="sr-only">{`${i > 0 ? " · " : ""}${t.said ? `${t.said} ` : ""}`}</span>}
          {tip(
            t,
            t.wide ? (
              <>
                <span className="md:hidden">{t.text}</span>
                <span className="max-md:hidden" data-heading-id="">
                  {t.wide}
                </span>
              </>
            ) : (
              t.text
            ),
          )}
        </PositionTag>
      ))}
    </span>
  );
}

/** An event page's heading: its position's name, as the position's own page
 *  names it, linking back there. */
function eventTitle(
  position: Exclude<HeadingPosition, "reading" | null>,
  p: { wallet: string; session?: SessionProtocol; chainName?: string; pathname: string; search: string },
): Title {
  const name = positionName({
    market: position.market,
    noun: position.noun ?? (p.session ? POSITION_NOUN[p.session] : "Position"),
    id: position.id ?? p.wallet,
    term: position.term,
  });
  const query = subjectQueryOf(p.search);
  const tags = headingTags(name, p.wallet, p.session);
  return {
    kind: "event",
    text: tags ? <HeadingTags tags={tags} linked /> : positionCrumb(name, p.wallet, p.chainName),
    href: `${positionPathOf(p.pathname)}${query ? `?${query}` : ""}`,
  };
}

/** What a wallet's page in one protocol says it holds there: the positions the
 *  page lists, null where the read failed or left some out, and the page's path. */
export interface HeldHere {
  positions: readonly Pick<WalletCountsPosition, "status" | "noLifecycle">[] | null;
  path: string;
}

/** The heading's model: the protocol, its menus and the title. */
export function usePositionHeading({
  wallet,
  page = "position",
  searchedName,
  trail,
  titleReserve = true,
  position,
  session,
  held,
}: {
  /** The wallet; null while the page has not read it: the protocol alone. */
  wallet: string | null | undefined;
  page?: TrailPage;
  searchedName?: string | null;
  trail?: TrailInput;
  /** False where no card will publish the name: no line is held for it. */
  titleReserve?: boolean;
  position?: HeadingPosition;
  session?: SessionProtocol;
  held?: HeldHere | null;
}) {
  const pathname = usePathname();
  const search = useSearchParams()?.toString() ?? "";
  const words = useProtocolRowWords();
  const card = usePositionCardName();
  const cardMenu = usePositionCardMenu();
  // An event page that hands no position takes its heading from the summary.
  const fromSummary = page === "event" && position === undefined;
  const sample = usePageFixture();
  const t = useWalletTrail({ wallet: wallet ?? "", page, searchedName, trail, onAsk: !fromSummary });
  const entry = protocolForPathname(pathname);
  const row = t.crumb?.row ?? null;

  // The protocol: the first view's, the card's, the route's, the summary's.
  const icon =
    words?.protocol.icon ??
    card?.mark?.protocolId ??
    entry?.id ??
    (row ? (protocolEntryOf(row.first)?.id ?? row.first.family) : null);
  const label = words?.protocol.label ?? card?.mark?.protocolName ?? entry?.label ?? row?.name ?? null;

  // The position's name, the first view's or the card's, read into its
  // pieces by one rule (`positionSegments`); the first view's tips ride on
  // the market and the ID.
  const named = words ? words.name : card?.name;
  const chainName = words ? (entry ? chainMeta(entry.chainId).name : undefined) : card?.chainName;
  const pieces = named && wallet ? positionSegments(named, wallet, chainName) : [];
  const tags = named && wallet ? headingTags(named, wallet, session ?? entry?.id) : null;
  const tipped = (tag: HeadingTag, shown: ReactNode): ReactNode => {
    if (tag.part === "market")
      return words?.market ? (
        <Tipped tip={words.market.tip} label={words.market.label}>
          {shown}
        </Tipped>
      ) : (
        shown
      );
    if (tag.part === "term") return shown;
    const tip = words?.id?.tip;
    const full = named?.full;
    return words?.id || full ? (
      // A press gives the whole id with the tip's words.
      <Tipped
        tip={full && !(typeof tip === "string" && tip.includes(full)) ? [tip, full].filter(Boolean).join(" ") : tip}
        label={words?.id?.label ?? named!.noun}
      >
        {shown}
      </Tipped>
    ) : (
      shown
    );
  };

  const title: Title =
    page === "event" && position !== undefined
      ? position && position !== "reading" && wallet
        ? eventTitle(position, {
            wallet,
            session,
            chainName: entry ? chainMeta(entry.chainId).name : undefined,
            pathname: pathname ?? "",
            search,
          })
        : null
      : page === "event"
        ? t.eventPosition?.href
          ? { kind: "event", text: summaryCrumb(t.eventPosition, t.address), href: t.eventPosition.href }
          : null
        : t.mapIsPage && t.map
          ? { kind: "map", text: t.map.title }
          : page === "position" && pieces.length > 0
            ? {
                kind: "position",
                said: pieces.join(HEADING_PROTOCOL.join),
                text: tags ? <HeadingTags tags={tags} tip={tipped} /> : pieces.join(HEADING_PROTOCOL.join),
                menu: words
                  ? words.menu
                  : cardMenu && card
                    ? cardMenu({ label: `${card.name.noun} menu`, pill: card.name.noun })
                    : null,
              }
            : page === "wallet" && held?.positions?.length
              ? { kind: "wallet", text: positionsLine(held.positions), menu: <PageShare path={held.path} /> }
              : null;

  return {
    t,
    icon,
    label,
    name: (words?.protocol.text ?? label) as ReactNode,
    tip: words?.protocol.tip ? { tip: words.protocol.tip, label: words.protocol.label } : null,
    title,
    /** A position page whose name the card publishes after hydration: the
     *  heading's line is held until it arrives. */
    reserve:
      titleReserve &&
      title === null &&
      !!wallet &&
      (page === "event" ? position === "reading" : page === "position" && !(t.mapIsPage && t.map)),
    /** The wallet's other protocols, for the address menu. */
    positionsRows: sample && !sample.walletCounts ? null : positionsRows(t),
  };
}

export type PositionHeadingModel = ReturnType<typeof usePositionHeading>;

/** What the heading's rows draw. */
export type HeadingLines = Pick<PositionHeadingModel, "icon" | "label" | "name" | "tip" | "reserve"> & {
  title: Title;
  /** The protocol's row in the wallet's summary. */
  crumbKey: string;
};

/** The protocol's mark, its tip where the first view gives one. */
export function ProtocolMark({ h, className }: { h: Pick<HeadingLines, "icon" | "label" | "tip">; className: string }) {
  if (!h.icon || !h.label) return null;
  const mark = (
    <span role="img" aria-label={h.label} className="flex shrink-0" data-wallet-trail-mark="">
      <ProtocolIcon id={h.icon} className={className} />
    </span>
  );
  return h.tip ? (
    <Tipped tip={h.tip.tip} label={h.tip.label}>
      {mark}
    </Tipped>
  ) : (
    mark
  );
}

/** The position's words, as the heading draws them: its pieces, a map's
 *  title, or an event's position linking back to it. */
export function TitleWords({ title, linkClass }: { title: NonNullable<Title>; linkClass: string }) {
  return title.kind === "event" ? (
    <Link href={title.href} prefetch={false} className={linkClass}>
      {title.text}
    </Link>
  ) : title.kind === "map" ? (
    <span data-wallet-trail-map-page="">{title.text}</span>
  ) : (
    <>{title.text}</>
  );
}

/** The protocol line under the address: its mark and its name. The page's
 *  h1 where the page has no position name (`asTitle`). */
export function ProtocolName({ h, asTitle }: { h: PositionHeadingModel; asTitle: boolean }) {
  const { t, icon, label, name } = h;
  if (!icon || !label) return null;
  const row = t.crumb?.row ?? null;
  // The protocol's name is plain text: no menu and no link (Miles, 18 Dec
  // 2026; the wallet page and the profile's favourites list its positions).
  const crumb = (
    <span aria-current={t.crumb?.current ? "page" : undefined} data-wallet-trail-protocol={row?.key ?? ""}>
      {name}
    </span>
  );
  const Tag = asTitle ? "h1" : "div";
  return (
    <Tag className={HEADING_PROTOCOL.protocol} data-protocol-line="">
      <ProtocolMark h={h} className={HEADING_PROTOCOL.icon} />
      {crumb}
    </Tag>
  );
}

/** The position's heading under the group: the page's h1, its share button at the end
 *  and no status dot (Miles, 18 Dec 2026). One element in every stage: from
 *  md it scrolls up and docks on a line under the group (header-band.tsx).
 *  An event page's links to its position and is no h1: the event's title
 *  is. */
export function PositionTitle({
  h,
  stage = HEADER_STAGES.full,
}: {
  h: PositionHeadingModel;
  stage?: HeaderStageValues;
}) {
  const title = h.title;
  if (!title)
    return h.reserve ? (
      <div
        className={`${stage.titleGap} ${HEADING_PROTOCOL.titleReserve}`.trim()}
        aria-hidden="true"
        data-position-heading-reserve=""
      />
    ) : null;
  const Tag = title.kind === "event" ? "div" : "h1";
  return (
    <div className={`${stage.titleGap} ${HEADING_PROTOCOL.titleLine}`.trim()} data-position-heading={title.kind}>
      <Tag className={HEADING_PROTOCOL.title} data-wallet-trail-position="">
        <TitleWords title={title} linkClass={HEADING_PROTOCOL.titleLink} />
      </Tag>
      {title.kind === "position" && title.menu && (
        <div className="flex shrink-0" data-position-heading-menu="">
          {title.menu}
        </div>
      )}
    </div>
  );
}
