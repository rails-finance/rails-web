"use client";

// The protocol row (ui-jobs 1066): the second row of a wallet-keyed position
// page's heading, under the address. The protocol's mark on the facehash's
// column and as large, the trail in large type ("Aave V3 › Core", or the
// family's market and position segments, the status dot before the last),
// and the ⋯ pill. Its sizes and words are `HEADING_PROTOCOL`
// (lib/shared/ui-grammar.ts).
//
// The protocol's name opens the protocol's positions across chains, its map
// first (H13.5). The pill is the card's ⋮ (or the first view's ⋯) with the
// wallet's protocols after its rows (H13.2); a page with no card menu gets a
// pill holding those alone. An event page and a map page draw a short row:
// the protocol, then "Event" or the map's title, and no pill.
//
// The words come from the position card strip's store: a first view's
// heading (`usePublishProtocolRowWords`), else the first detail card's name,
// status and mark, else the route's roster entry. The positions come from
// the wallet summary read (`useWalletTrail`), made once per page.

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ChevronRight, Ellipsis } from "lucide-react";
import { HEADING_PROTOCOL } from "@/lib/shared/ui-grammar";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { RevealTip } from "@/components/shared/reveal-tip";
import { StatusDot } from "@/components/shared/status-dot";
import { ToolsMenu } from "@/components/shared/tools-menu";
import { Tipped } from "@/components/shared/first-view/first-view";
import {
  ProtocolRowMenuRows,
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
import { protocolEntryOf } from "@/lib/wallet/position-protocol";
import { positionSegments } from "@/lib/shared/position-name";
import { chainMeta } from "@/lib/shared/chains";
import type { TrailPage } from "@/lib/wallet/summary-counts";

/** The wallet's protocols in the pill (H13.2), headed; `after` rules it off
 *  from the rows before it. */
function PositionsSection({ t, close, after }: { t: WalletTrail; close: () => void; after: boolean }) {
  if (!t.menu) return null;
  return (
    <div
      role="group"
      aria-label={HEADING_PROTOCOL.menuSectionWord}
      data-anatomy="H13.2"
      data-wallet-positions-menu=""
      data-wallet-elsewhere={t.menu.pageCounted ? "others" : "all"}
    >
      {after && <div className={HEADING_PROTOCOL.menuRule} role="separator" />}
      <div className={HEADING_PROTOCOL.menuSection} aria-hidden="true">
        {HEADING_PROTOCOL.menuSectionWord}
      </div>
      <WalletProtocolRows t={t} close={close} />
    </div>
  );
}

/** The dot before the last segment, its words in a tip. */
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
        <StatusDot tone={status.tone} />
      </span>
    </RevealTip>
  );
}

export function ProtocolRow({
  wallet,
  page = "position",
  searchedName,
  trail,
}: {
  /** The wallet; null while the page has not read it: the row names the
   *  protocol alone. */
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
  const short = page === "event" || t.mapIsPage;

  // The protocol: the first view's, the card's, the route's, the summary's.
  const icon =
    words?.protocol.icon ??
    card?.mark?.protocolId ??
    entry?.id ??
    (row ? (protocolEntryOf(row.first)?.id ?? row.first.family) : null);
  const label = words?.protocol.label ?? card?.mark?.protocolName ?? entry?.label ?? row?.name ?? null;
  if (!icon || !label) return null;
  const name: ReactNode = words?.protocol.text ?? label;

  // The position's name, the first view's or the card's, read into its
  // segments by one rule (`positionSegments`); the first view's tips ride on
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
  // The segments after the protocol; none where the protocol is the page.
  const segments: ReactNode[] =
    page === "event"
      ? [HEADING_PROTOCOL.eventWord]
      : t.mapIsPage && t.map
        ? [<span data-wallet-trail-map-page="">{t.map.title}</span>]
        : page !== "position" || t.crumb?.current
          ? []
          : pieces.map(tipped);
  const status = short ? null : (words?.status ?? card?.status ?? null);

  const mark = (
    <span role="img" aria-label={label} className="flex shrink-0" data-wallet-trail-mark="">
      <ProtocolIcon id={icon} className={HEADING_PROTOCOL.icon} />
    </span>
  );

  const crumbKey = row?.key;
  const protocolCrumb =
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
          <span className={open ? HEADING_PROTOCOL.crumbOpen : HEADING_PROTOCOL.crumbIdle}>{name}</span>
        )}
      />
    ) : t.crumb && !t.crumb.current ? (
      <Link
        href={t.keep(t.crumb.href)}
        prefetch={false}
        className={HEADING_PROTOCOL.link}
        data-wallet-trail-protocol={crumbKey}
      >
        {name}
      </Link>
    ) : (
      <span aria-current={t.crumb?.current ? "page" : undefined} data-wallet-trail-protocol={crumbKey}>
        {name}
      </span>
    );

  // The pill: the first view's ⋯ or the card's ⋮, each with the wallet's
  // protocols after its rows; else those alone.
  const positions = t.menu ? (close: () => void) => <PositionsSection t={t} close={close} after /> : null;
  const pill = short ? null : words ? (
    words.menu
  ) : cardMenu && card && page === "position" ? (
    cardMenu({ label: `${card.name.noun} menu`, pill: card.name.noun })
  ) : t.menu ? (
    <ToolsMenu
      variant="card"
      glyph={<Ellipsis className="size-4" aria-hidden="true" />}
      label={HEADING_PROTOCOL.menuSectionWord}
      heading={HEADING_PROTOCOL.menuSectionWord}
      hooks={{ "data-protocol-row-positions": "" }}
      leading={(close) => <PositionsSection t={t} close={close} after={false} />}
    />
  ) : null;

  const last = segments.length - 1;
  return (
    <div className={`${HEADING_PROTOCOL.gap} ${HEADING_PROTOCOL.row}`} data-protocol-row="">
      {words?.protocol.tip ? (
        <Tipped tip={words.protocol.tip} label={words.protocol.label}>
          {mark}
        </Tipped>
      ) : (
        mark
      )}
      <div className={HEADING_PROTOCOL.line}>
        <nav aria-label="Breadcrumb" className="min-w-0" data-prov-chrome="" data-wallet-trail="">
          <ol className={HEADING_PROTOCOL.trail}>
            <li className={HEADING_PROTOCOL.segment}>{protocolCrumb}</li>
            {segments.map((s, i) => (
              <li
                key={i}
                className={HEADING_PROTOCOL.segment}
                {...(i === last ? { "data-wallet-trail-position": "" } : {})}
              >
                <ChevronRight
                  className={HEADING_PROTOCOL.chevron}
                  strokeWidth={HEADING_PROTOCOL.chevronStroke}
                  aria-hidden="true"
                />
                {i === last && status && <Dot status={status} />}
                <span className="min-w-0" aria-current={i === last ? "page" : undefined}>
                  {s}
                </span>
              </li>
            ))}
          </ol>
        </nav>
        {pill && (
          <div className="flex shrink-0" data-protocol-row-menu="">
            <ProtocolRowMenuRows.Provider value={words || cardMenu ? positions : null}>
              {pill}
            </ProtocolRowMenuRows.Provider>
          </div>
        )}
      </div>
    </div>
  );
}
