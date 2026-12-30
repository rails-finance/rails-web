"use client";

// The wallet page's heading (W1), drawn by the wallet view (wallet-view.tsx):
// a position page's stacked rows (`StackedHeading`), the wallet's facehash and
// name, then its positions line, which stick one under the other as the page
// scrolls. The name is larger at rest than a position page's address, and takes
// its size as the row sticks (app/globals.css, `[data-wallet-heading]`).
//
// The page of one protocol (`WalletProtocolHeader`; Miles, 27 Dec 2026) draws a
// position page's heading: the address, the protocol, then how many positions the
// wallet holds there in the position's place. The address's panel goes between
// the wallet's protocols.

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { askElsewhere, askPendle } from "@/components/shared/elsewhere-rows";
import { usePageFixture } from "@/components/shared/page-fixture";
import { PageShare } from "@/components/shared/page-share";
import { HeadingFace, HeadingRow, StackedHeading } from "@/components/shared/wallet-heading";
import { positionsRows } from "@/components/shared/position-heading";
import { WalletMenu } from "@/components/shared/wallet-menu";
import { useWalletTrail } from "@/components/shared/wallet-positions-menu";
import { positionsLine, type WalletCountsPosition } from "@/lib/wallet/summary-counts";
import { withSearchedName } from "@/lib/wallet/searched-name";
import { HEADER_GROUP, HEADING_PROTOCOL, NEW_HEADING, WALLET_ROWS } from "@/lib/shared/ui-grammar";

/** The address with its menu: the wallet's protocols from the page's own read. */
function WalletName({
  address,
  positions,
  partial,
  failed,
  nothing,
  holds,
  ...menu
}: {
  address: string;
  positions: WalletCountsPosition[];
  partial?: string[];
  failed?: boolean;
  nothing?: string;
  holds?: boolean;
  ensName: string | null;
  searchedName: string | null;
  searchedTag: Promise<string | null> | null;
  view: boolean;
}) {
  const router = useRouter();
  const t = useWalletTrail({
    wallet: address,
    page: "wallet",
    searchedName: menu.searchedName,
    positions,
    partial,
    failed,
    nothing,
    holds,
    onAskAgain: router.refresh,
  });
  return <WalletMenu wallet={address} heading extraRows={positionsRows(t)} {...menu} />;
}

export function WalletHeader({
  address,
  ensName,
  searchedName = null,
  searchedTag = null,
  positions = [],
  partial,
  failed,
  nothing,
  holds,
  lines,
  end,
  narrowed = false,
}: {
  /** Null for a name that resolves to no address: the heading is the name,
   *  with no address menu. */
  address: string | null;
  ensName: string | null;
  /** The ENS name the reader searched, checked to resolve to `address`. */
  searchedName?: string | null;
  /** The check behind the heading's Searched tag, unawaited: the tag streams
   *  in once it settles (ui-jobs 904). */
  searchedTag?: Promise<string | null> | null;
  /** The wallet's positions, as the page's trail counts them. */
  positions?: WalletCountsPosition[];
  /** The reads those are without. */
  partial?: string[];
  /** Their read failed. */
  failed?: boolean;
  /** What the panel says where the wallet holds nothing, in place of its words. */
  nothing?: string;
  /** The wallet has a position, on a testnet or not. */
  holds?: boolean;
  /** The view is narrowed to one protocol: the facehash and the address
   *  menu's Wallet dashboard open the whole view. */
  narrowed?: boolean;
  lines?: ReactNode;
  end?: ReactNode;
}) {
  return (
    // The view's gap-7 less 12px: the heading stands the position page's
    // distance from the content (its row and 16px).
    <header data-anatomy="W1" className="-mb-3" data-wallet-heading="">
      <StackedHeading>
        <div className={WALLET_ROWS.who} data-heading-who="" data-stack-row="" data-stack-lose="16">
          <span className={WALLET_ROWS.face} data-heading-face="">
            <HeadingFace
              address={address}
              dashboard={narrowed && address ? withSearchedName(`/wallet/${address}`, searchedName) : undefined}
            />
          </span>
          {address ? (
            <WalletName
              address={address}
              positions={positions}
              partial={partial}
              failed={failed}
              nothing={nothing}
              holds={holds}
              ensName={ensName}
              searchedName={searchedName}
              searchedTag={searchedTag}
              view={narrowed}
            />
          ) : (
            <div className="min-w-0">
              <h1 className="truncate">{ensName}</h1>
            </div>
          )}
        </div>
        {lines && (
          <div className={WALLET_ROWS.lines} data-stack-row="" data-wallet-lines="">
            {lines}
          </div>
        )}
      </StackedHeading>
      {/* The row held under the heading on every page (H7): the read's
          recency at its right. */}
      <HeadingRow end={end} />
    </header>
  );
}

export function WalletProtocolHeader({
  address,
  ensName,
  searchedName,
  searchedTag,
  positions,
  partial,
  failed,
  nothing,
  holds,
  protocol,
  counted,
  path,
  asks = false,
  note,
  end,
}: {
  address: string;
  ensName: string | null;
  searchedName: string | null;
  searchedTag: Promise<string | null> | null;
  /** The wallet's positions in every protocol, as the page's trail counts them. */
  positions: WalletCountsPosition[];
  /** The reads those are without. */
  partial?: string[];
  /** Their read failed. */
  failed?: boolean;
  /** What the panel says where it lists no position, in place of its words. */
  nothing?: string;
  /** The wallet has a position, on a testnet or not. */
  holds?: boolean;
  protocol: { name: string; icon: string | null; mark?: ReactNode };
  /** The protocol's own positions; null where their read failed. */
  counted: Pick<WalletCountsPosition, "status" | "noLifecycle">[] | null;
  /** The page's path and query. */
  path: string;
  /** The link names an explorer that only the panel's other rows cover. */
  asks?: boolean;
  note?: ReactNode;
  end?: ReactNode;
}) {
  const router = useRouter();
  const fixture = usePageFixture() != null;
  const t = useWalletTrail({
    wallet: address,
    page: "wallet",
    search: path.slice(path.indexOf("?")),
    searchedName,
    positions,
    partial,
    failed,
    nothing,
    holds,
    onAskAgain: router.refresh,
  });
  // The panel reads its other rows as it opens. They are read once the page has
  // drawn where they are what the reader came for: the link names one of their
  // explorers, or the read found no position in any protocol. Pendle's is read here
  // in the second case alone.
  const none = counted != null && positions.length === 0 && !partial?.length;
  useEffect(() => {
    if (fixture || !(asks || none)) return;
    void askElsewhere(address);
    if (none) void askPendle(address);
  }, [address, fixture, asks, none]);
  const line = counted && counted.length > 0 ? positionsLine(counted) : null;
  const ProtocolTag = line ? "div" : "h1";
  return (
    <header data-anatomy="W1" className="-mb-3">
      <div className={HEADER_GROUP} data-position-wallet-row="" data-wallet-protocol-heading="">
        <StackedHeading>
          <div className={NEW_HEADING.who} data-heading-who="" data-stack-row="">
            <span className="flex size-6 shrink-0 items-center" data-heading-face="">
              <HeadingFace address={address} size={NEW_HEADING.face} phone={NEW_HEADING.face} />
            </span>
            <div className={HEADING_PROTOCOL.addressLine}>
              <WalletMenu
                wallet={address}
                ensName={ensName}
                searchedName={searchedName}
                searchedTag={searchedTag}
                view={false}
                extraRows={positionsRows(t)}
              />
            </div>
          </div>
          <div className={NEW_HEADING.what} data-heading-what="">
            <ProtocolTag className={NEW_HEADING.protocol} data-stack-row="" data-protocol-line="">
              {protocol.mark ?? (
                <span role="img" aria-label={protocol.name} className="flex shrink-0" data-wallet-trail-mark="">
                  <ProtocolIcon id={protocol.icon ?? ""} className={NEW_HEADING.icon} />
                </span>
              )}
              <span className={NEW_HEADING.words} data-wallet-trail-protocol={t.crumb?.row.key ?? ""}>
                {protocol.name}
              </span>
            </ProtocolTag>
            {line && (
              <div className={NEW_HEADING.position} data-stack-row="" data-position-heading="wallet">
                <h1 className={NEW_HEADING.words} data-wallet-count={counted!.length}>
                  <span className="sr-only">{`${protocol.name}: `}</span>
                  {line}
                </h1>
                <div className="flex h-6 shrink-0 items-center" data-position-heading-menu="">
                  <PageShare path={path} />
                </div>
              </div>
            )}
          </div>
        </StackedHeading>
      </div>
      <HeadingRow start={note} end={end} />
    </header>
  );
}
