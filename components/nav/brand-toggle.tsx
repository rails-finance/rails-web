"use client";

// The Rails glyph as the chrome's way into the wallet panel (H15.1, ui-jobs
// 1140; Miles, 24 Dec 2026): the brand rail went and its mark became the
// panel's toggle. A small chevron at the glyph's right points the way the
// panel will move, shown while the glyph is hovered or keyboard-focused, and
// faintly at all times on a screen with no hover (`.brand-chevron`,
// app/globals.css), so a touch reader sees it opens something.
//
// It stands at the page's top left at every width: in the phone header bar
// (H2, components/nav/header-bar.tsx) and from md in the column's brand
// corner (components/nav/page-shell.tsx). The panel's top row draws the same
// glyph with the chevron pointing left in the same place, which closes it
// (`BrandClose`); the way home is the panel's Home link beside it.

import { ChevronLeft, ChevronRight } from "lucide-react";

import { CHROME_HOVER } from "@/components/nav/chrome-hover";
import { RailsGlyph } from "@/components/nav/rails-glyph";
import { closeWalletPanel, toggleWalletPanel, useWalletPanelOpen } from "@/components/nav/wallet-panel";

/** The glyph's box and the chevron's, the press area round both. */
const BOX =
  "group relative flex h-[38px] shrink-0 cursor-pointer items-center rounded-lg pl-[5px] pr-1 text-foreground transition-colors focus-ring";
const GLYPH = "h-auto w-[28px]";
const CHEVRON =
  "brand-chevron ml-0.5 size-3.5 shrink-0 text-rb-500 opacity-0 transition-[opacity,transform] duration-150 group-hover:opacity-100 group-focus-visible:opacity-100";

export function BrandToggle({ placement }: { placement: "corner" | "header" }) {
  const open = useWalletPanelOpen();
  return (
    <button
      type="button"
      onClick={(e) => toggleWalletPanel(e.currentTarget)}
      className={`${BOX} ${CHROME_HOVER}`}
      aria-label="Open search and explorers"
      aria-expanded={open}
      aria-keyshortcuts="/ Meta+K"
      data-anatomy="H15.1"
      data-search-launcher={placement}
    >
      <RailsGlyph className={GLYPH} />
      <ChevronRight className={`${CHEVRON} group-hover:translate-x-0.5`} strokeWidth={2.25} aria-hidden="true" />
    </button>
  );
}

/** The panel's close, the glyph with its chevron pointing back. */
export function BrandClose() {
  return (
    <button
      type="button"
      onClick={() => closeWalletPanel()}
      className={`${BOX} ${CHROME_HOVER}`}
      aria-label="Close search and explorers"
      data-wallet-panel-close=""
    >
      <RailsGlyph className={GLYPH} />
      <ChevronLeft className={`${CHEVRON} group-hover:-translate-x-0.5`} strokeWidth={2.25} aria-hidden="true" />
    </button>
  );
}
