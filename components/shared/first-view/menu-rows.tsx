"use client";

// The rows of the first view's share menu (Miles, 15 Dec 2026):
// the position's status at its head, which the heading does not mark; on a
// touch screen the address's copy and save, which stand beside the
// heading's address on hover; the position's ID copy and its save; then the
// family's own rows (the Trove's NFT) and the page's link. The card's
// exports follow, from `DetailMenu`.

import { useState, type ReactNode } from "react";
import { Bookmark, Copy, Link2 } from "lucide-react";
import { useSavePosition } from "@/components/shared/saved-items";
import { WalletToolRows } from "@/components/shared/wallet-menu";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { Icon } from "@/components/icons/icon";
import { ToolsMenuItem } from "@/components/shared/tools-menu";
import { positionLink } from "@/lib/shared/position-link";
import { TONE } from "@/lib/shared/ui-grammar";
import { FIRST_VIEW_NAMED_UNITS } from "@/components/shared/first-view/slots";

/** The status header's dot: green live, red forced out, grey ended. */
export type FirstViewMenuTone = "live" | "danger" | "muted";

const DOT: Record<FirstViewMenuTone, string> = {
  live: TONE.positive.dot,
  danger: TONE.danger.dot,
  muted: TONE.muted.dot,
};

/** A copy that says "Copied" for a moment. */
export function useCopied(): [string | null, (key: string, value: string) => void] {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (key: string, value: string) => {
    void navigator.clipboard.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    });
  };
  return [copied, copy];
}

/** The row that copies a position page's address. */
export function PositionLinkRow({ said = "position", pagePath }: { said?: string; pagePath: string }) {
  const [copied, copy] = useCopied();
  return (
    <ToolsMenuItem
      icon={copied === "link" ? <Icon name="check" size={16} /> : <Link2 size={16} className="-rotate-45" />}
      title={`Link to this ${said}`}
      subtitle={copied === "link" ? "Copied" : "Copy the page's address"}
      onClick={() => copy("link", positionLink(pagePath))}
    />
  );
}

export function FirstViewMenuDivider() {
  return <div className="mx-3 my-1 border-t border-rb-300 dark:border-rb-700" />;
}

export function FirstViewMenuRows({
  noun,
  status,
  wallet,
  id,
  pagePath,
  identityText,
  name,
  children,
}: {
  /** The family's unit, capitalised as a heading has it ("Trove",
   *  "Position"). The rows use it lower-cased where it is not a name. */
  noun: string;
  /** `key` is the header's `data-first-view-menu-status`. */
  status: { key: string; word: string; tone: FirstViewMenuTone };
  wallet: string | null;
  /** The position's ID, whole and short; null where the family has none
   *  (an account is its address). */
  id: { full: string; short: string } | null;
  /** The page's path, copied as a full link. */
  pagePath: string;
  identityText: () => string;
  name: string;
  /** The family's rows before the link (the Trove's NFT). */
  children?: ReactNode;
}) {
  const [copied, copy] = useCopied();
  const touch = useMediaQuery("(hover: none)");
  const { key, saved, toggle } = useSavePosition(identityText, name);
  // A name ("Trove") keeps its capital in a sentence; a common noun drops it.
  const said = FIRST_VIEW_NAMED_UNITS.has(noun) ? noun : noun.toLowerCase();
  return (
    <>
      <div
        className="flex items-center gap-2 px-3 pb-1.5 pt-2 text-xs text-rb-500"
        data-first-view-menu-status={status.key}
      >
        <span className={`size-2 shrink-0 rounded-full ${DOT[status.tone]}`} aria-hidden />
        <span>{`${noun}${id ? ` ${id.short}` : ""} · ${status.word}`}</span>
      </div>
      <FirstViewMenuDivider />
      {touch && wallet && (
        <>
          <WalletToolRows wallet={wallet} />
          <FirstViewMenuDivider />
        </>
      )}
      {id && (
        <ToolsMenuItem
          icon={copied === "id" ? <Icon name="check" size={16} /> : <Copy size={16} />}
          title={copied === "id" ? "Copied" : `Copy the ${said} ID`}
          subtitle={id.short}
          onClick={() => copy("id", id.full)}
        />
      )}
      {key && (
        <ToolsMenuItem
          icon={<Bookmark size={16} fill={saved ? "currentColor" : "none"} />}
          group="save"
          title={saved ? "Saved" : `Save this ${said}`}
          subtitle={saved ? `Press to remove it from your saved ${said}s` : `Keep it in your saved ${said}s`}
          onClick={toggle}
        />
      )}
      <FirstViewMenuDivider />
      {children}
      <PositionLinkRow said={said} pagePath={pagePath} />
    </>
  );
}
