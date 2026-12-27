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
import { Share } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { askElsewhere } from "@/components/shared/elsewhere-rows";
import { PositionLinkRow } from "@/components/shared/first-view/menu-rows";
import { usePageFixture } from "@/components/shared/page-fixture";
import { ToolsMenu } from "@/components/shared/tools-menu";
import { HeadingFace, HeadingRow, StackedHeading } from "@/components/shared/wallet-heading";
import { positionsRows } from "@/components/shared/position-heading";
import { WalletMenu } from "@/components/shared/wallet-menu";
import { useWalletTrail } from "@/components/shared/wallet-positions-menu";
import type { WalletCountsPosition } from "@/lib/wallet/summary-counts";
import { withSearchedName } from "@/lib/wallet/searched-name";
import { HEADER_GROUP, HEADING_PROTOCOL, NEW_HEADING, WALLET_ROWS } from "@/lib/shared/ui-grammar";

/** The address with its menu: the wallet's protocols from the page's own read. */
function WalletName({
  address,
  positions,
  ...menu
}: {
  address: string;
  positions: WalletCountsPosition[];
  ensName: string | null;
  searchedName: string | null;
  searchedTag: Promise<string | null> | null;
  view: boolean;
}) {
  const t = useWalletTrail({ wallet: address, page: "wallet", searchedName: menu.searchedName, positions });
  return (
    <WalletMenu wallet={address} heading extraRows={positions.length > 0 ? positionsRows(t) : undefined} {...menu} />
  );
}

export function WalletHeader({
  address,
  ensName,
  searchedName = null,
  searchedTag = null,
  positions = [],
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

/** "4 positions", and how many are open where some have ended. A position with no
 *  lifecycle (Polaris's pETH account) has no status to count. */
export function positionsLine(positions: Pick<WalletCountsPosition, "status" | "noLifecycle">[]): string {
  const n = positions.length;
  const said = `${n.toLocaleString("en-US")} ${n === 1 ? "position" : "positions"}`;
  const open = positions.filter((p) => p.status === "open").length;
  if (open === n || positions.some((p) => p.noLifecycle)) return said;
  return n === 1
    ? `${said} · closed`
    : `${said} · ${open === 0 ? "all closed" : `${open.toLocaleString("en-US")} open`}`;
}

export function WalletProtocolHeader({
  address,
  ensName,
  searchedName,
  searchedTag,
  positions,
  partial,
  protocol,
  counted,
  path,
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
  protocol: { name: string; icon: string | null; mark?: ReactNode };
  /** The protocol's own positions; null where their read failed. */
  counted: Pick<WalletCountsPosition, "status" | "noLifecycle">[] | null;
  /** The page's path and query. */
  path: string;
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
    onAskAgain: router.refresh,
  });
  // The panel's other rows, read once the page has drawn.
  useEffect(() => {
    if (!fixture) void askElsewhere(address);
  }, [address, fixture]);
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
                  <ToolsMenu
                    variant="card"
                    glyph={<Share className="size-3.5" aria-hidden="true" />}
                    label="Share"
                    heading="Share"
                    leading={() => <PositionLinkRow said="page" pagePath={path} />}
                  />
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
