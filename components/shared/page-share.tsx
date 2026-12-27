"use client";

// The share button beside a wallet page's count of positions, in the place a
// position's menu takes on its own page: one row, the link to the page.

import { Share } from "lucide-react";
import { PositionLinkRow } from "@/components/shared/first-view/menu-rows";
import { ToolsMenu } from "@/components/shared/tools-menu";

export function PageShare({ path }: { path: string }) {
  return (
    <ToolsMenu
      variant="card"
      glyph={<Share className="size-3.5" aria-hidden="true" />}
      label="Share"
      heading="Share"
      leading={() => <PositionLinkRow said="page" pagePath={path} />}
    />
  );
}
