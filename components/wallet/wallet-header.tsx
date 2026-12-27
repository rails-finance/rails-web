"use client";

// The wallet page's heading (W1), drawn by the wallet view (wallet-view.tsx):
// a position page's stacked rows (`StackedHeading`), the wallet's facehash and
// name, then its positions line, which stick one under the other as the page
// scrolls. The name is larger at rest than a position page's address, and takes
// its size as the row sticks (app/globals.css, `[data-wallet-heading]`). The
// dashboard is the trail's root, and a narrowed view's parent is in its
// positions menu.

import type { ReactNode } from "react";
import { HeadingFace, HeadingRow, StackedHeading } from "@/components/shared/wallet-heading";
import { positionsRows } from "@/components/shared/position-heading";
import { WalletMenu } from "@/components/shared/wallet-menu";
import { useWalletTrail } from "@/components/shared/wallet-positions-menu";
import type { WalletCountsPosition } from "@/lib/wallet/summary-counts";
import { withSearchedName } from "@/lib/wallet/searched-name";
import { WALLET_ROWS } from "@/lib/shared/ui-grammar";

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
