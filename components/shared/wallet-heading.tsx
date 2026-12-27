"use client";

// The wallet heading (rails-ops decisions/0052, points 1 and 2; ui-jobs 429):
// the heading of the wallet view (W1) and of every position page (H13). The
// facehash at 40px on the page edge, the column of the cards' 40px sidebar
// bar below it (C20, P2.1, P3.1), then the name block: the wallet as the
// page's h1 and, under it, lines the caller fills. The caller's controls take
// the right end.
//
// On a position page (`PositionWalletHeading`; Miles's mock of
// 18 Dec 2026) the wallet group: the facehash on the cards' sidebar column,
// the small address (its menu's trigger) and its kind over the protocol's
// mark and name; under it the position's heading, the page's h1
// (position-heading.tsx). The facehash links to the wallet dashboard. Tools
// takes the right end where the page passes it.
//
// Under the heading every page holds one row (`HeadingRow`, H7; Miles, 25
// Nov 2026, ui-jobs 856), 38px tall whether or not anything stands in it,
// so the heading sits the same distance from the content on every page
// type: Back at its left where the page keeps one, the recency and the
// price strip at its right where the page draws no detail card.
//
// The heading draws before the position loads, with Tools in place, so the
// inspector is reachable on a view that never resolves; the wallet joins it
// when the page knows it (an id-keyed page learns its owner from the read).

import {
  HEADER_GROUP,
  HEADER_STAGES,
  HEADING,
  HEADING_PROTOCOL,
  HOVER_ROW,
  NEW_HEADING,
  type HeaderStage,
} from "@/lib/shared/ui-grammar";
import { FileCode2, KeyRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Facehash } from "@/components/shared/facehash";
import { RevealTip } from "@/components/shared/reveal-tip";
import { WalletPill } from "@/components/shared/wallet-pill";
import { MenuWalletTools, WalletMenu, type WalletMenuItem } from "@/components/shared/wallet-menu";
import { HolderLabelTag } from "@/components/shared/holder-label";
import type { TrailInput } from "@/components/shared/wallet-positions-menu";
import { DockLine, HeaderBand } from "@/components/shared/header-band";
import {
  PositionTitle,
  ProtocolMark,
  ProtocolName,
  TitleWords,
  usePositionHeading,
  type HeadingPosition,
  type PositionHeadingModel,
} from "@/components/shared/position-heading";
import type { SessionProtocol } from "@/lib/shared/sessions";
import { protocolForSession } from "@/lib/shared/protocols";
import { CHAINS, type ChainId } from "@/lib/shared/chains";
import { fetchAddressKind, type AddressKind } from "@/lib/api/fetch-address-kind";
import { ProtocolGlyph, ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { managerProv } from "@/lib/shared/manager-provenance";
import { usePublishHeadingWallet, useRegisterPositionTrail } from "@/components/shared/position-card-strip";
import { withSearchedName } from "@/lib/wallet/searched-name";
import type { TrailPage } from "@/lib/wallet/summary-counts";
import { useHolderFacts } from "@/components/shared/holder-facts";
import { usePageFixture } from "@/components/shared/page-fixture";

/** The facehash at `HEADING.face`'s two sizes, below md and from md. */
function face(address: string, wide: number = HEADING.face.wide, phone: number = HEADING.face.phone) {
  return (
    <>
      <span className="flex md:hidden">
        <Facehash address={address} size={phone} />
      </span>
      <span className="hidden md:flex">
        <Facehash address={address} size={wide} />
      </span>
    </>
  );
}

/** The facehash, linking to the wallet dashboard where given, or its
 *  placeholder while the page has not read the wallet. */
export function HeadingFace({
  address,
  dashboard,
  size,
  phone,
}: {
  address?: string | null;
  dashboard?: string;
  /** From md, px; `HEADING.face.wide` by default. */
  size?: number;
  /** Below md, px; `HEADING.face.phone` by default. */
  phone?: number;
}) {
  // One size at every width: the placeholder takes it.
  const one = size != null && size === (phone ?? HEADING.face.phone) ? size : null;
  return address && dashboard ? (
    <Link
      href={dashboard}
      prefetch={false}
      aria-label="Wallet dashboard"
      title="Wallet dashboard"
      className="flex shrink-0 rounded-[9px] focus-ring max-md:rounded-md"
      data-wallet-facehash-link=""
    >
      {face(address, size, phone)}
    </Link>
  ) : address ? (
    <span className="flex shrink-0">{face(address, size, phone)}</span>
  ) : (
    // The facehash's place at the size it will draw, so nothing moves when the
    // address arrives.
    <span
      className={`block ${one == null ? HEADING.faceBox : ""} shrink-0 rounded-md bg-rb-300/40 md:rounded-[9px] dark:bg-rb-700/40`}
      style={one == null ? undefined : { width: one, height: one }}
      aria-hidden
    />
  );
}

/** The shell both surfaces draw. `title` is the name line (the h1 and what
 *  sits beside it), `lines` the text-xs lines under it, `end` the controls at
 *  the right. */
export function WalletHeading({
  address,
  title,
  lines,
  end,
  dashboard,
  className = "",
  ...data
}: {
  /** The wallet; unset while the page has not read it, which keeps the
   *  facehash's place. */
  address?: string | null;
  /** The wallet dashboard, which the facehash links to; absent on the
   *  dashboard. */
  dashboard?: string;
  title: ReactNode;
  lines?: ReactNode;
  end?: ReactNode;
  className?: string;
} & { [k: `data-${string}`]: string | undefined }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${className}`} {...data}>
      {/* Below md a grid (Miles, 26 Nov 2026, ui-jobs 856): the smaller facehash
          beside the name line, and the lines under both from the column's
          left edge, so the trail takes the whole width. From md the 40px
          facehash beside the name block, the 21px gap putting the block on
          the cards' content edge: the 40px bar, the card's 1px border and
          its 20px padding. */}
      <div
        className={`${HOVER_ROW} grid min-w-0 flex-auto basis-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-2 gap-y-2.5 sm:basis-auto md:flex md:items-start ${HEADING.gap}`}
      >
        <HeadingFace address={address} dashboard={dashboard} />
        {/* From md the name line as tall as the facehash, centred on it
            (Miles, 14 Dec 2026), the lines under both. */}
        <div className="contents md:flex md:min-w-0 md:flex-col">
          <div className="flex min-h-8 min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-rb-500 md:min-h-10">
            {title}
          </div>
          {lines && <div className="col-span-2 flex min-w-0 flex-col gap-0.5">{lines}</div>}
        </div>
      </div>
      {end}
    </div>
  );
}

/** The row under the wallet heading (H7): `start` (Back) at the left,
 *  `end` (the recency and prices) at the right, held at 38px when empty. */
export function HeadingRow({
  start,
  end,
  endFirstOnPhone = false,
}: {
  start?: ReactNode;
  end?: ReactNode;
  /** Below 768px `end` stands at the row's left (the trail's recency). */
  endFirstOnPhone?: boolean;
}) {
  return (
    <div
      className={`mt-2 flex ${HEADING.row} flex-wrap items-center justify-between gap-x-2 gap-y-1`}
      data-anatomy="H7"
      data-heading-row=""
    >
      <div className="flex min-w-0 items-center">{start}</div>
      {end && (
        <div
          className={`ml-auto flex shrink-0 items-center gap-1 sm:gap-2 ${endFirstOnPhone ? "max-md:order-first max-md:ml-0" : ""}`}
        >
          {end}
        </div>
      )}
    </div>
  );
}

/** The Safe kind's mark: Safe's glyph, drawn as the Lucide kind icons are. */
function SafeIcon({ className }: { className?: string }) {
  return <ProtocolGlyph id="safe" className={className} />;
}

/** The glyph and words for what the address is (ui-jobs 232), with a
 *  newcomer's one-line tip. A plain wallet (`account`) has none; a contract
 *  carries its name when it answers one. Where the chain names who runs the
 *  account (ui-jobs 440), the label is the kind's word, a middle dot and the
 *  product ("Safe · DeFi Saver"), and the tip says what the product can do. */
function addressKindWords(
  k: Exclude<AddressKind, { kind: "account" }>,
  /** The chain the contract tip names; Ethereum where the page names none. */
  chainName = "Ethereum",
): {
  Icon: LucideIcon | ComponentType<{ className?: string }>;
  label: string | null;
  tip: string;
} {
  switch (k.kind) {
    case "delegated":
      return {
        Icon: KeyRound,
        label: "Smart account",
        tip: "A wallet someone holds a key to, set up to run extra code when it acts.",
      };
    case "safe":
      return k.manager
        ? {
            Icon: SafeIcon,
            label: `Safe · ${k.manager.name}`,
            tip: `A shared wallet that ${k.manager.name}'s automation can act for.`,
          }
        : { Icon: SafeIcon, label: "Safe", tip: "A shared wallet: several owners sign together before it acts." };
    case "contract": {
      const m = k.manager;
      const closed = m?.closed ? " (closed)" : "";
      if (k.account === "dsa")
        return {
          Icon: FileCode2,
          label: `DSA · ${m?.name ?? "Instadapp"}`,
          tip: "An Instadapp account that its authorities act through.",
        };
      if (k.account === "dpm")
        return {
          Icon: FileCode2,
          label: `DPM · ${m?.name ?? "Summer.fi"}${closed}`,
          tip: m?.closed
            ? `A Summer.fi position account. Summer.fi deactivated its app in ${m.closed.since}; the account and its position stay on chain.`
            : "A Summer.fi position account.",
        };
      if (k.account === "dsproxy")
        return m
          ? {
              Icon: FileCode2,
              label: `DSProxy · ${m.name}`,
              tip: `A proxy account that ${m.name}'s automation can act for.`,
            }
          : { Icon: FileCode2, label: "DSProxy", tip: "A proxy account: a contract its owner acts through." };
      const named = k.name && k.symbol ? `${k.name} (${k.symbol})` : (k.name ?? k.symbol);
      return {
        Icon: FileCode2,
        label: named ?? null,
        tip: named
          ? `A smart contract named ${named}: a program on ${chainName}, not a wallet someone holds a key to.`
          : `A smart contract: a program on ${chainName}, not a wallet someone holds a key to.`,
      };
    }
  }
}

function AddressKindLabel({
  wallet,
  chainId,
  chainName,
}: {
  wallet: string;
  chainId: ChainId;
  /** The chain the contract tip names; Ethereum where omitted. */
  chainName?: string;
}) {
  const [read, setRead] = useState<AddressKind | null>(null);
  const registry = useReceiptRegistry();
  const fixture = usePageFixture() != null;
  // The kind the page came with; one it did not have in time stays off.
  const given = useHolderFacts(wallet, chainId);
  useEffect(() => {
    if (given) return;
    let live = true;
    setRead(null);
    fetchAddressKind(wallet, chainId, fixture).then((k) => {
      if (live) setRead(k);
    });
    return () => {
      live = false;
    };
  }, [wallet, chainId, fixture, given]);
  const kind = given ? given.kind : read;
  if (!kind || kind.kind === "account") return null;
  const w = addressKindWords(kind, chainName);
  const manager = kind.kind === "safe" || kind.kind === "contract" ? kind.manager : undefined;
  const info = manager && (kind.kind === "safe" || kind.kind === "contract") ? managerProv(kind, chainId) : null;
  const tip = (
    <RevealTip
      tip={<span className="block w-72 whitespace-normal">{w.tip}</span>}
      label={w.label ? `${w.label}. ${w.tip}` : w.tip}
      focusable
      className="min-w-0 focus-ring rounded-sm"
    >
      <span
        className="flex min-w-0 items-center gap-1"
        data-address-kind={kind.kind}
        data-account-manager={manager?.product}
      >
        <w.Icon className="size-3.5 shrink-0" aria-hidden />
        {w.label && <span className="max-w-[40vw] truncate sm:max-w-xs">{w.label}</span>}
      </span>
    </RevealTip>
  );
  if (!manager) return <span className="flex min-w-0 shrink-[100]">{tip}</span>;
  return (
    // Gives way before the address does (shrink-[100]). The product's mark
    // after the words carries the manager's receipt (anatomy H13), picked
    // while the inspector is armed, as the timeline bar's mark carries the
    // bar's.
    <span className="flex min-w-0 shrink-[100] items-center gap-1">
      {tip}
      {info ? (
        <ProvReceiptsScope registry={registry} bounds={false}>
          <span className="flex shrink-0 rounded-sm" data-account-manager-receipt={manager.product}>
            <Prov info={info} value={manager.name} className="flex shrink-0 items-center">
              <ProtocolIcon
                id={manager.icon}
                className="size-3.5 shrink-0 [&:is(img)]:opacity-80 [&:is(img)]:grayscale"
              />
              <span className="sr-only">{manager.name}</span>
            </Prov>
          </span>
        </ProvReceiptsScope>
      ) : (
        <ProtocolIcon id={manager.icon} className="size-3.5 shrink-0 [&:is(img)]:opacity-80 [&:is(img)]:grayscale" />
      )}
    </span>
  );
}

export interface PositionOwner {
  /** The wallet; null or undefined while the page has not read it. */
  wallet: string | null | undefined;
  /** True while a page that reads its owner on the client waits for that
   *  read: the positions line shows a bar until it settles. */
  pending?: boolean;
  /** False on a page whose card will not publish the position's name (a
   *  refused or failed read): the heading holds no empty line for it. */
  titleReserve?: boolean;
  /** The page's chain, which a contract's tip names ("a program on Base"); the tip says Ethereum
   *  where omitted. */
  chain?: ChainId;
  ensName?: string | null;
  /** The ENS name the reader searched, which the page checked resolves to
   *  `wallet` (`?ens=`, lib/wallet/searched-name.ts; ui-jobs 892). */
  searchedName?: string | null;
  /** Where a pill (a vault, or a page passing `href`) filters its listing to
   *  this wallet. Defaults to the page's session; null leaves the label
   *  unlinked. The address menu opens the wallet view and ignores it. */
  filterProtocol?: SessionProtocol | null;
  /** The bookmark on the address; false draws none. */
  bookmark?: boolean;
  vault?: { name: string; href: string; kind?: string } | null;
  href?: string;
  hrefLabel?: string;
  /** Drawn before the address ("last holder" on a closed Trove that changed hands). */
  prefix?: ReactNode;
  /** Wraps the address, for a page whose holder carries a receipt (Polaris). */
  wrap?: (pill: ReactNode) => ReactNode;
  /** Drawn after the address (Alchemix's "V2 history →"). */
  extra?: ReactNode;
  /** The explorer's own rows in the address menu, after its own (H13.6):
   *  Polaris's pETH account (ui-jobs 865). With them a page that passes
   *  `href` draws the menu, and carries that link as one of these rows. */
  menuItems?: WalletMenuItem[];
  /** The family's inputs to the position heading: its positions where the
   *  summary does not count its chain, and its protocol's map (ui-jobs 944). */
  trail?: TrailInput;
  /** The position, as an event page's heading names it and links back to it
   *  ("Core"; position-heading.tsx): `"reading"` while the page reads its
   *  market, null where the page has no position to name. Omitted, the name
   *  is the wallet summary's, which the page then reads as it opens. */
  position?: HeadingPosition;
}

/** The position heading on position and event pages (Miles's mock, 26 Dec 2026;
 *  `NEW_HEADING`): the wallet row ("who"): the facehash, the address with its
 *  menu, its kind; then "what": the protocol's mark and name as the title and
 *  the position's name beneath it, its ⋯ at the line's end. The facehash, the
 *  protocol's mark and the position line share one left edge, the figures'.
 *  The wallet row scrolls away with the site header (the marker before it
 *  ends the site header's run there); protocol and position dock as one line
 *  (`DockLine`). On a position page the h1 names both; on an event page the
 *  position line links back to the position and the event's title is the
 *  h1. */
function NewPositionHeading({
  h,
  session,
  page,
  face,
  address,
  end,
}: {
  h: PositionHeadingModel;
  /** The page's explorer, named on the protocol line (`data-heading-protocol`). */
  session?: SessionProtocol;
  page: TrailPage;
  face: ReactNode;
  address: ReactNode;
  end: ReactNode;
}) {
  const watch = useRef<HTMLDivElement>(null);
  // Docked, the line's ⋯ is the one reached; the position line's, scrolled
  // away, leaves the Tab order and the screen reader's reach.
  const [isDocked, setDocked] = useState(false);
  // Focus on one ⋯, or in the menu it holds open, moves to the other ⋯ when
  // its line goes.
  const lineMenu = useRef<HTMLDivElement>(null);
  const dockMenu = useRef<HTMLSpanElement>(null);
  const carry = useRef(false);
  const onDock = useCallback((on: boolean) => {
    const from = on ? lineMenu.current : dockMenu.current;
    // A menu draws in a portal: its open trigger (`aria-expanded`) stands
    // for the focus inside it.
    carry.current = !!from && (from.contains(document.activeElement) || !!from.querySelector('[aria-expanded="true"]'));
    setDocked(on);
  }, []);
  useLayoutEffect(() => {
    if (!carry.current) return;
    carry.current = false;
    (isDocked ? dockMenu : lineMenu).current?.querySelector("button")?.focus({ preventScroll: true });
  }, [isDocked]);
  const title = h.title;
  const hasProtocol = !!h.icon && !!h.label;
  // The h1 is the position line, naming the protocol for a screen reader;
  // the protocol line where the page has no position name.
  const protocolIsH1 = page !== "event" && !title && hasProtocol;
  const ProtocolTag = protocolIsH1 ? "h1" : "div";
  const PositionTag = title && title.kind !== "event" ? "h1" : "div";
  const docked = (
    <div className={NEW_HEADING.dock}>
      <ProtocolMark h={h} className={NEW_HEADING.dockIcon} />
      <span className="flex min-w-0 items-baseline whitespace-pre">
        {hasProtocol && <span className={NEW_HEADING.dockProtocol}>{h.label}</span>}
        {title && (
          <span className={NEW_HEADING.dockPosition} data-dock-words="">
            {hasProtocol && NEW_HEADING.dockJoin}
            {title.kind === "position" ? title.said : <TitleWords title={title} linkClass={NEW_HEADING.positionLink} />}
          </span>
        )}
      </span>
      {title?.kind === "position" && title.menu && (
        <span ref={dockMenu} className="flex shrink-0">
          {title.menu}
        </span>
      )}
    </div>
  );
  return (
    <>
      <div aria-hidden="true" className={NEW_HEADING.lift} data-sticky-head="" />
      <div className={NEW_HEADING.who} data-heading-who="">
        {face}
        {address}
        {end}
      </div>
      <div ref={watch} className={NEW_HEADING.what} data-heading-what="">
        {hasProtocol && (
          <ProtocolTag className={NEW_HEADING.protocol} data-protocol-line="" data-heading-protocol={session}>
            <ProtocolMark h={h} className={NEW_HEADING.icon} />
            <span className={NEW_HEADING.words} data-wallet-trail-protocol={h.t.crumb?.row?.key ?? ""}>
              {h.name}
            </span>
          </ProtocolTag>
        )}
        {title ? (
          <div className={NEW_HEADING.position} data-position-heading={title.kind}>
            <PositionTag className={NEW_HEADING.words} data-wallet-trail-position="">
              {PositionTag === "h1" && h.label && <span className="sr-only">{`${h.label}: `}</span>}
              <TitleWords title={title} linkClass={NEW_HEADING.positionLink} />
            </PositionTag>
            {title.kind === "position" && title.menu && (
              <div
                ref={lineMenu}
                className="flex h-7 shrink-0 items-center"
                inert={isDocked}
                data-position-heading-menu=""
              >
                {title.menu}
              </div>
            )}
          </div>
        ) : h.reserve ? (
          <div className={NEW_HEADING.reserve} aria-hidden="true" data-position-heading-reserve="" />
        ) : null}
      </div>
      <DockLine watch={watch} height={NEW_HEADING.dockPx} onDock={onDock}>
        {docked}
      </DockLine>
    </>
  );
}

export function PositionWalletHeading({
  owner,
  session,
  tools,
  page = "position",
  className,
  stage = "full",
}: {
  owner: PositionOwner;
  /** The fixed header's stage (`HEADER_STAGES`); `full` by default. */
  stage?: HeaderStage;
  /** What the page is, for the position heading. */
  page?: TrailPage;
  className?: string;
  /** The page's explorer: the chain of the address kind, and the default for
   *  the listing link. Absent on a page no explorer owns (ui-jobs 765): the
   *  chain is `owner.chain` and the label links nowhere by default. */
  session?: SessionProtocol;
  /** The Tools menu with the page's export shapes; absent or false for none
   *  (a page whose card carries the menu, ui-jobs 270). */
  tools?: ReactNode;
}) {
  const filterProtocol = owner.filterProtocol === null ? undefined : (owner.filterProtocol ?? session);
  const bookmark = owner.bookmark !== false;
  const chainId = (session ? protocolForSession(session)?.chainId : undefined) ?? owner.chain;
  // A wallet is its address menu (ui-jobs 271); a vault or a page that links
  // the address elsewhere (PWN's other side) keeps the pill.
  const plain = !owner.vault && (!owner.href || (owner.menuItems?.length ?? 0) > 0);
  // The address draws its menu at every width; the card's ⋮ or the first
  // view's ⋯ carries its copy and save on a touch screen as well.
  usePublishHeadingWallet(owner.wallet, bookmark);
  const menuWallet = useMemo(
    () => (owner.wallet ? { wallet: owner.wallet, bookmark } : null),
    [owner.wallet, bookmark],
  );
  // The position heading names the position on a position page: the card
  // leaves its name, its pill and its ⋮ to it.
  useRegisterPositionTrail(page === "position" && !!owner.wallet);
  const h = usePositionHeading({
    wallet: owner.wallet,
    page,
    searchedName: owner.searchedName,
    trail: owner.trail,
    titleReserve: owner.titleReserve,
    position: owner.position,
    session,
  });
  const pill = owner.wallet ? (
    plain ? (
      <WalletMenu
        wallet={owner.wallet}
        ensName={owner.ensName ?? null}
        searchedName={owner.searchedName}
        bookmark={bookmark}
        compact
        items={owner.menuItems}
        extraRows={h.positionsRows ?? undefined}
        onReach={h.t.ask}
      />
    ) : (
      <WalletPill
        wallet={owner.wallet}
        ensName={owner.ensName ?? null}
        filterProtocol={filterProtocol}
        bookmark={bookmark}
        vault={owner.vault}
        href={owner.href}
        hrefLabel={owner.hrefLabel}
        bare
      />
    )
  ) : null;
  const v = HEADER_STAGES[stage];
  const face = (
    <HeadingFace
      address={owner.wallet}
      dashboard={
        owner.wallet ? withSearchedName(`/wallet/${owner.wallet.toLowerCase()}`, owner.searchedName) : undefined
      }
      size={HEADING.face.wide}
    />
  );
  const address = (
    <div className={HEADING_PROTOCOL.addressLine}>
      {pill && owner.prefix}
      {pill && (owner.wrap ? owner.wrap(pill) : pill)}
      {owner.wallet && chainId != null && (
        <AddressKindLabel
          wallet={owner.wallet}
          chainId={chainId}
          chainName={owner.chain != null ? CHAINS[owner.chain].name : undefined}
        />
      )}
      {owner.wallet && <HolderLabelTag wallet={owner.wallet} chainId={chainId} className="" />}
      {owner.extra}
    </div>
  );
  // The page's h1 where no position name is drawn; an event page's is the
  // event's title.
  const line = <ProtocolName h={h} asTitle={page !== "event" && !h.title} />;
  const end = tools && (
    <span className="ml-auto flex min-h-7 shrink-0 items-center">
      <MenuWalletTools.Provider value={menuWallet}>{tools}</MenuWalletTools.Provider>
    </span>
  );
  // Position and event pages draw the heading (ui-jobs 1193); a wallet page
  // keeps the wallet group and its trail.
  if (page !== "wallet")
    return (
      <div className={`${HEADER_GROUP} ${className ?? ""}`.trim()} data-anatomy="H13" data-position-wallet-row="">
        <NewPositionHeading
          h={h}
          session={session}
          page={page}
          face={
            <HeadingFace
              address={owner.wallet}
              dashboard={
                owner.wallet ? withSearchedName(`/wallet/${owner.wallet.toLowerCase()}`, owner.searchedName) : undefined
              }
              size={NEW_HEADING.face}
              phone={NEW_HEADING.face}
            />
          }
          address={address}
          end={end}
        />
      </div>
    );
  return (
    <div
      className={`${HEADER_GROUP} ${className ?? ""}`.trim()}
      style={v.holdGroup ? (HEADING.groupVars as CSSProperties) : undefined}
      data-anatomy="H13"
      data-position-wallet-row=""
    >
      {/* The wallet group (Miles's mock, 18 Dec 2026): the facehash on the
          cards' sidebar column, the address over the protocol, both lines
          centred on it, in every stage (`HEADER_STAGES`). */}
      {/* The band holds the group and the position's heading, which docks
          under it as the page scrolls (Miles, 22 Dec 2026). */}
      <HeaderBand stage={stage}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5" data-header-stage={stage}>
          <div className={`${HEADING_PROTOCOL.group} ${v.holdGroup ? HEADING.groupBox : ""}`}>
            {face}
            <div className={HEADING_PROTOCOL.lines}>
              {address}
              {line}
            </div>
          </div>
          {end}
        </div>
        <PositionTitle h={h} stage={v} />
      </HeaderBand>
    </div>
  );
}
