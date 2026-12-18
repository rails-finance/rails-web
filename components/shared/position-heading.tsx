"use client";

// A wallet-keyed position page's heading (ui-jobs 1066, Miles's mock of 18
// Dec 2026), under the wallet group's address: the protocol's mark and name
// (`ProtocolName`), and the position's heading below the group
// (`PositionTitle`). Sizes and words are `HEADING_PROTOCOL`
// (lib/shared/ui-grammar.ts).
//
// The protocol's name opens the protocol's positions across chains, its map
// first (H13.5), its chevron shown on hover and focus alone. The heading is
// the position's name, its status dot before it and its ⋯ (the card's ⋮, or
// the first view's ⋯) at the line's end. An event page's heading is its
// position's name, linking back to it; a map page's is the map's title, with
// no ⋯; a page with no position name draws none. The wallet's other
// protocols (H13.2) are rows of the address menu (`positionsRows`).
//
// The words come from the position card strip's store: a first view's
// (`usePublishProtocolRowWords`), else the first detail card's name, status
// and mark, else the route's roster entry. The positions come from the
// wallet summary read (`useWalletTrail`), made once per page.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { HEADER_FADE, HEADER_STAGES, HEADING_PROTOCOL, type HeaderStageValues } from "@/lib/shared/ui-grammar";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { RevealTip } from "@/components/shared/reveal-tip";
import { StatusDot } from "@/components/shared/status-dot";
import { ToolsMenu } from "@/components/shared/tools-menu";
import { Tipped } from "@/components/shared/first-view/first-view";
import {
  usePositionCardMenu,
  usePositionCardName,
  useProtocolRowWords,
  type TrailStatus,
} from "@/components/shared/position-card-strip";
import {
  ProtocolPositionRows,
  WalletProtocolRows,
  useWalletTrail,
  type TrailInput,
  type WalletTrail,
} from "@/components/shared/wallet-positions-menu";
import { protocolForPathname } from "@/lib/shared/protocols";
import { protocolEntryOf, summaryCrumb } from "@/lib/wallet/position-protocol";
import { positionSegments } from "@/lib/shared/position-name";
import { chainMeta } from "@/lib/shared/chains";
import type { TrailPage } from "@/lib/wallet/summary-counts";

/** The wallet's protocols as address-menu rows (H13.2), headed and ruled
 *  off from the address's rows. */
function PositionsSection({ t, close }: { t: WalletTrail; close: () => void }) {
  if (!t.menu) return null;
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
    </div>
  );
}

/** The dot before the heading, its words in a tip. */
function Dot({ status }: { status: TrailStatus }) {
  const tip = status.tip ? `${status.word}. ${status.tip}` : status.word;
  return (
    <RevealTip
      tip={<span className="block max-w-72 whitespace-normal">{tip}</span>}
      label={tip}
      focusable
      className="flex shrink-0 rounded-sm focus-ring"
    >
      <span className={HEADING_PROTOCOL.dot} data-status-word={tip} data-wallet-trail-status={status.tone}>
        <StatusDot tone={status.tone} size={HEADING_PROTOCOL.dotSize} />
      </span>
    </RevealTip>
  );
}

/** What the heading draws below the group. */
type Title =
  | { kind: "position"; text: ReactNode; status: TrailStatus | null; menu: ReactNode }
  | { kind: "event"; text: string; href: string }
  | { kind: "map"; text: string }
  | null;

/** The heading's model: the protocol, its menus and the title. */
export function usePositionHeading({
  wallet,
  page = "position",
  searchedName,
  trail,
}: {
  /** The wallet; null while the page has not read it: the protocol alone. */
  wallet: string | null | undefined;
  page?: TrailPage;
  searchedName?: string | null;
  trail?: TrailInput;
}) {
  const pathname = usePathname();
  const words = useProtocolRowWords();
  const card = usePositionCardName();
  const cardMenu = usePositionCardMenu();
  const t = useWalletTrail({ wallet: wallet ?? "", page, searchedName, trail });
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
  const tipped = (s: string, i: number): ReactNode =>
    words?.market && named?.market === s ? (
      <Tipped tip={words.market.tip} label={words.market.label}>
        {s}
      </Tipped>
    ) : words?.id && i === pieces.length - 1 && named && s.endsWith(named.id) ? (
      <Tipped tip={words.id.tip} label={words.id.label}>
        {s}
      </Tipped>
    ) : (
      s
    );

  const title: Title =
    page === "event"
      ? t.eventPosition?.href
        ? { kind: "event", text: summaryCrumb(t.eventPosition, t.address), href: t.eventPosition.href }
        : null
      : t.mapIsPage && t.map
        ? { kind: "map", text: t.map.title }
        : page === "position" && !t.crumb?.current && pieces.length > 0
          ? {
              kind: "position",
              text: pieces.map((s, i) => (
                <Fragment key={i}>
                  {i > 0 && HEADING_PROTOCOL.join}
                  {tipped(s, i)}
                </Fragment>
              )),
              status: words?.status ?? card?.status ?? null,
              menu: words
                ? words.menu
                : cardMenu && card
                  ? cardMenu({ label: `${card.name.noun} menu`, pill: card.name.noun })
                  : null,
            }
          : null;

  return {
    t,
    icon,
    label,
    name: (words?.protocol.text ?? label) as ReactNode,
    tip: words?.protocol.tip ? { tip: words.protocol.tip, label: words.protocol.label } : null,
    title,
    /** The wallet's other protocols, for the address menu. */
    positionsRows: t.menu ? (close: () => void) => <PositionsSection t={t} close={close} /> : null,
  };
}

export type PositionHeadingModel = ReturnType<typeof usePositionHeading>;

/** The protocol's mark, its tip where the first view gives one. */
export function ProtocolMark({ h, className }: { h: PositionHeadingModel; className: string }) {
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
function TitleWords({ title, linkClass }: { title: NonNullable<Title>; linkClass: string }) {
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

/** The protocol line under the address: its mark (unless the stage stands
 *  it under the facehash) and its name, then the position's small dot,
 *  words and ⋯, shown from stage 2 and drawn hidden before it
 *  (`HEADER_STAGES`). The page's h1 where the large heading is not shown
 *  (`asTitle`). */
export function ProtocolName({
  h,
  asTitle,
  stage = HEADER_STAGES.full,
}: {
  h: PositionHeadingModel;
  asTitle: boolean;
  stage?: HeaderStageValues;
}) {
  const { t, icon, label, name } = h;
  if (!icon || !label) return null;
  const row = t.crumb?.row ?? null;
  const crumb =
    t.protocolMenu && row ? (
      <ToolsMenu
        variant="crumb"
        triggerClass={HEADING_PROTOCOL.crumb}
        label={`${row.name} positions`}
        heading={`${row.name} positions`}
        current={t.crumb?.current}
        hooks={{
          "data-anatomy": "H13.5",
          "data-wallet-trail-protocol": row.key,
          "data-wallet-protocol-menu": "",
        }}
        leading={(close) => <ProtocolPositionRows t={t} close={close} />}
        trigger={(open) => (
          <>
            <span className={open ? HEADING_PROTOCOL.crumbOpen : HEADING_PROTOCOL.crumbIdle}>{name}</span>
            <ChevronDown className={HEADING_PROTOCOL.chevron} aria-hidden="true" />
          </>
        )}
      />
    ) : t.crumb && !t.crumb.current ? (
      <Link
        href={t.keep(t.crumb.href)}
        prefetch={false}
        className={HEADING_PROTOCOL.link}
        data-wallet-trail-protocol={row?.key ?? ""}
      >
        {name}
      </Link>
    ) : (
      <span aria-current={t.crumb?.current ? "page" : undefined} data-wallet-trail-protocol={row?.key ?? ""}>
        {name}
      </span>
    );
  const title = h.title;
  const shown = stage.small === "shown";
  const fade = HEADER_FADE[stage.small];
  const Tag = asTitle ? "h1" : "div";
  return (
    <Tag className={stage.line} data-protocol-line="">
      {stage.mark === "line" && <ProtocolMark h={h} className={stage.icon} />}
      {crumb}
      {title && (
        <span
          className={`flex min-w-0 items-center gap-x-2 ${fade}`}
          aria-hidden={shown ? undefined : true}
          data-position-words={stage.small}
          data-wallet-trail-position={shown ? "" : undefined}
        >
          {title.kind === "position" && title.status && <Dot status={title.status} />}
          <TitleWords title={title} linkClass={HEADING_PROTOCOL.titleLink} />
        </span>
      )}
      {title?.kind === "position" && title.menu && (
        <span
          className={`flex shrink-0 ${fade}`}
          aria-hidden={shown ? undefined : true}
          data-position-heading-menu={shown ? "" : undefined}
        >
          {title.menu}
        </span>
      )}
    </Tag>
  );
}

/** The position's large heading under the group: the page's h1 while it is
 *  shown, the status dot before it and the ⋯ at its end; hidden from stage
 *  2, gone from stage 3. An event page's links to its position and is no
 *  h1: the event's title is. */
export function PositionTitle({
  h,
  stage = HEADER_STAGES.full,
}: {
  h: PositionHeadingModel;
  stage?: HeaderStageValues;
}) {
  const title = h.title;
  if (!title) return null;
  const shown = stage.large === "shown";
  const Tag = title.kind === "event" || !shown ? "div" : "h1";
  return (
    <div
      className={`${stage.titleGap} ${HEADING_PROTOCOL.titleLine} ${HEADER_FADE[stage.large]}`.trim()}
      aria-hidden={shown ? undefined : true}
      data-position-heading={title.kind}
    >
      <Tag className={HEADING_PROTOCOL.title} data-wallet-trail-position={shown ? "" : undefined}>
        {title.kind === "position" && title.status && <Dot status={title.status} />}
        <TitleWords title={title} linkClass={HEADING_PROTOCOL.titleLink} />
      </Tag>
      {title.kind === "position" && title.menu && (
        <div className="flex shrink-0" data-position-heading-menu={shown ? "" : undefined}>
          {title.menu}
        </div>
      )}
    </div>
  );
}
