"use client";

// The Trove's own rows at the head of the position card's ⋮ menu (ui-jobs
// 270, 246): its ID with a copy, its NFT, and a link to its page. They left
// the card's header, where each was a 12px icon.

import { useState } from "react";
import { Bookmark, Copy, Image as ImageIcon, Link2 } from "lucide-react";
import { useSavePosition } from "@/components/shared/saved-items";
import { WalletToolRows } from "@/components/shared/wallet-menu";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { Icon } from "@/components/icons/icon";
import { shortPositionId } from "@/lib/shared/position-name";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { positionLink } from "@/lib/shared/position-link";
import { nftSiteName } from "@/lib/utils/nft-utils";

function useCopied(): [string | null, (key: string, value: string) => void] {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (key: string, value: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    });
  };
  return [copied, copy];
}

export function TroveMenuRows({
  troveId,
  nftUrl,
  pagePath,
}: {
  troveId: string;
  /** The Trove NFT's page: Etherscan's for Liquity V2, a fork's
   *  marketplace page; null where the family does not know its contract. */
  nftUrl: string | null;
  /** The Trove page's path, copied as a full link. */
  pagePath: string;
}) {
  const [copied, copy] = useCopied();
  return (
    <>
      <ToolsMenuItem
        icon={<Icon name={copied === "id" ? "check" : "trove-id"} size={16} />}
        title={`Trove ${shortPositionId(troveId)}`}
        subtitle={copied === "id" ? "Copied" : "Copy the Trove ID"}
        onClick={() => copy("id", troveId)}
      />
      {nftUrl && (
        <ToolsMenuItem
          icon={<ImageIcon size={16} />}
          title="Trove NFT"
          subtitle={`Open it on ${nftSiteName(nftUrl)}`}
          onClick={() => window.open(nftUrl, "_blank", "noopener")}
        />
      )}
      <ToolsMenuItem
        icon={copied === "link" ? <Icon name="check" size={16} /> : <Link2 size={16} className="-rotate-45" />}
        title="Link to this Trove"
        subtitle={copied === "link" ? "Copied" : "Copy the page's address"}
        onClick={() => copy("link", positionLink(pagePath))}
      />
    </>
  );
}

/** The rows of the first view's ⋯ menu (Miles, 15 Dec 2026): the Trove's
 *  status at its head, which the heading no longer marks; on a touch screen
 *  the address's copy and save, which stand beside the heading's address on
 *  hover; the Trove's copy and save; then its NFT and the page's link. */
export function TroveHeadingMenuRows({
  wallet,
  troveId,
  status,
  nftUrl,
  pagePath,
  identityText,
  name,
}: {
  wallet: string | null;
  troveId: string;
  status: "open" | "closed" | "liquidated";
  nftUrl: string | null;
  pagePath: string;
  identityText: () => string;
  name: string;
}) {
  const [copied, copy] = useCopied();
  const touch = useMediaQuery("(hover: none)");
  const { key, saved, toggle } = useSavePosition(identityText, name);
  const divider = <div className="mx-3 my-1 border-t border-rb-300 dark:border-rb-700" />;
  return (
    <>
      <div
        className="flex items-center gap-2 px-3 pb-1.5 pt-2 text-xs text-rb-500"
        data-first-view-menu-status={status}
      >
        <span
          className={`size-2 shrink-0 rounded-full ${status === "open" ? "bg-green-500" : status === "liquidated" ? "bg-red-500" : "bg-rb-500"}`}
          aria-hidden
        />
        <span>{`Trove ${shortPositionId(troveId)} · ${status === "open" ? "Open" : status === "liquidated" ? "Liquidated" : "Closed"}`}</span>
      </div>
      {divider}
      {touch && wallet && (
        <>
          <WalletToolRows wallet={wallet} />
          {divider}
        </>
      )}
      <ToolsMenuItem
        icon={copied === "id" ? <Icon name="check" size={16} /> : <Copy size={16} />}
        title={copied === "id" ? "Copied" : "Copy the Trove ID"}
        subtitle={shortPositionId(troveId)}
        onClick={() => copy("id", troveId)}
      />
      {key && (
        <ToolsMenuItem
          icon={<Bookmark size={16} fill={saved ? "currentColor" : "none"} />}
          title={saved ? "Saved" : "Save this Trove"}
          subtitle={saved ? "Press to remove it from your saved Troves" : "Keep it in your saved Troves"}
          onClick={toggle}
        />
      )}
      {divider}
      {nftUrl && (
        <ToolsMenuItem
          icon={<ImageIcon size={16} />}
          title="Trove NFT"
          subtitle={`Open it on ${nftSiteName(nftUrl)}`}
          onClick={() => window.open(nftUrl, "_blank", "noopener")}
        />
      )}
      <ToolsMenuItem
        icon={copied === "link" ? <Icon name="check" size={16} /> : <Link2 size={16} className="-rotate-45" />}
        title="Link to this Trove"
        subtitle={copied === "link" ? "Copied" : "Copy the page's address"}
        onClick={() => copy("link", positionLink(pagePath))}
      />
    </>
  );
}
