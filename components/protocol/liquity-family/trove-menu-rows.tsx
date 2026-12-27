"use client";

// The Trove's own rows at the head of the position card's ⋮ menu (ui-jobs
// 270, 246): its ID with a copy, its NFT, and a link to its page. They left
// the card's header, where each was a 12px icon.

import { Image as ImageIcon, Link2 } from "lucide-react";
import { FirstViewMenuRows, useCopied } from "@/components/shared/first-view/menu-rows";
import { Icon } from "@/components/icons/icon";
import { shortPositionId } from "@/lib/shared/position-name";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { positionLink } from "@/lib/shared/position-link";
import { nftSiteName } from "@/lib/utils/nft-utils";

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
          opensPage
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

/** The rows of the first view's share menu (`FirstViewMenuRows`): the Trove's
 *  status, ID and save, its NFT, and the page's link. */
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
  return (
    <FirstViewMenuRows
      noun="Trove"
      status={{
        key: status,
        word: status === "open" ? "Open" : status === "liquidated" ? "Liquidated" : "Closed",
        tone: status === "open" ? "live" : status === "liquidated" ? "danger" : "muted",
      }}
      wallet={wallet}
      id={{ full: troveId, short: shortPositionId(troveId) }}
      pagePath={pagePath}
      identityText={identityText}
      name={name}
    >
      {nftUrl && (
        <ToolsMenuItem
          icon={<ImageIcon size={16} />}
          title="Trove NFT"
          subtitle={`Open it on ${nftSiteName(nftUrl)}`}
          opensPage
          onClick={() => window.open(nftUrl, "_blank", "noopener")}
        />
      )}
    </FirstViewMenuRows>
  );
}
