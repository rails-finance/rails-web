"use client";

// The Trove's own rows at the head of the position card's ⋮ menu (ui-jobs
// 270, 246): its ID with a copy, its NFT, and a link to its page. They left
// the card's header, where each was a 12px icon.

import { useState } from "react";
import { Check, Copy, Image as ImageIcon, Link2 } from "lucide-react";
import { SavePositionButton } from "@/components/shared/saved-items";
import { CTRL_GHOST, CTRL_OFF, HOVER_TOOLS } from "@/lib/shared/ui-grammar";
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

/** The first view's share menu row (Miles, 14 Dec 2026): the page's link.
 *  The ID and the NFT stand beside the Trove's ID (`TroveIdTools`). */
export function TroveLinkRow({ pagePath }: { pagePath: string }) {
  const [copied, copy] = useCopied();
  return (
    <ToolsMenuItem
      icon={copied === "link" ? <Icon name="check" size={16} /> : <Link2 size={16} className="-rotate-45" />}
      title="Link to this Trove"
      subtitle={copied === "link" ? "Copied" : "Copy the page's address"}
      onClick={() => copy("link", positionLink(pagePath))}
    />
  );
}

const ID_TOOL = `${CTRL_GHOST} ${CTRL_OFF} relative size-8 rounded-md focus-ring`;

/** Beside the Trove's ID on the first view (Miles, 14 Dec 2026): copy the
 *  ID, save the Trove, and its NFT on Etherscan. */
export function TroveIdTools({
  troveId,
  nftUrl,
  identityText,
  name,
}: {
  troveId: string;
  nftUrl: string | null;
  identityText: () => string;
  name: string;
}) {
  const [copied, copy] = useCopied();
  const copyLabel = copied === "id" ? "Copied" : "Copy the Trove ID";
  return (
    <span className={`flex items-center gap-0.5 ${HOVER_TOOLS}`} data-first-view-id-tools="">
      <button
        type="button"
        onClick={() => copy("id", troveId)}
        aria-label={copyLabel}
        title={copyLabel}
        className={ID_TOOL}
      >
        {copied === "id" ? (
          <Check className="size-4" aria-hidden="true" />
        ) : (
          <Copy className="size-4" aria-hidden="true" />
        )}
      </button>
      <SavePositionButton identityText={identityText} name={name} noun="Trove" className={ID_TOOL} />
      {nftUrl && (
        <a
          href={nftUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="The Trove NFT on Etherscan"
          title="The Trove NFT on Etherscan"
          className={ID_TOOL}
          data-first-view-nft=""
        >
          <ImageIcon className="size-4" aria-hidden="true" />
        </a>
      )}
    </span>
  );
}
