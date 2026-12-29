"use client";

// The heading of a protocol's page (ui-jobs 1285): the position page's
// (`NewPositionHeading`) with no wallet row. The protocol's mark, name and
// chain lead, and under them stand the open section's name and the read time.
// A press on the name opens the heading's panel (heading-panel.tsx) at every
// width, holding the protocol's pages (rail-sections.ts) and its other chains. With one page there is no panel:
// the name links to it.

import Link from "next/link";
import { useRef, type MouseEvent, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";
import type { SessionProtocol } from "@/lib/shared/sessions";
import type { ExplorerChain, ProtocolEntry } from "@/lib/shared/protocols";
import type { Section } from "@/lib/shared/rail-sections";
import { CHAINS } from "@/lib/shared/chains";
import { ChainGlyph } from "@/components/shared/chain-toggle";
import { PositionTag } from "@/components/shared/position-tag";
import { LifecycleLine } from "@/components/shared/lifecycle-line";
import { NewPositionHeading } from "@/components/shared/wallet-heading";
import { PANEL_ROW_LINK, rowSize } from "@/components/shared/wallet-positions-menu";
import {
  HEADING_OPENER,
  HEADING_SHEET_QUERY,
  HeadingPanelMenu,
  PanelGroup,
  useBackCloses,
  useHeadingPanels,
} from "@/components/shared/heading-panel";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { CTRL_GHOST } from "@/lib/shared/ui-grammar";

const PANEL = "pages";
const ROW = `${PANEL_ROW_LINK} ${rowSize(true)} focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500`;
/** The read time's look on the section's line. */
export const HEADING_STAMP = `${CTRL_GHOST} ml-2 h-6 gap-1.5 rounded-sm tabular-nums text-ink-secondary hover:text-foreground focus-ring`;

function PagesMenu({ label, sections, chains }: { label: string; sections: Section[]; chains: ExplorerChain[] }) {
  const panels = useHeadingPanels();
  const open = panels?.open === PANEL;
  const phone = useMediaQuery(HEADING_SHEET_QUERY);
  // A row's page takes the place of the panel's history entry.
  const leaving = useRef(false);
  useBackCloses(open && phone, () => panels?.close(), leaving);
  const go = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    leaving.current = phone;
    panels?.close();
  };
  const row = (r: { key: string; href: string; name: string; current: boolean; icon?: ReactNode; chain?: string }) => (
    <Link
      key={r.key}
      href={r.href}
      replace={open && phone}
      role="menuitem"
      aria-current={r.current ? "page" : undefined}
      onClick={go}
      className={ROW}
      data-sections-chain={r.chain}
    >
      {r.icon}
      <span className="min-w-0">{r.name}</span>
      {r.current && <Check className="size-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />}
    </Link>
  );
  const pages = sections.map((s) => row({ key: s.href, href: s.href, name: s.name, current: s.current }));
  const elsewhere = chains.map((c) =>
    row({
      key: `${c.chainId}`,
      href: c.href,
      name: CHAINS[c.chainId].name,
      current: c.current,
      icon: <ChainGlyph chainId={c.chainId} className="size-5 shrink-0" />,
      chain: CHAINS[c.chainId].slug,
    }),
  );
  return (
    <nav aria-label="Explorer sections" className="flex min-w-0">
      <button
        type="button"
        {...HEADING_OPENER}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => panels?.toggle(PANEL, e.currentTarget, e.detail === 0)}
        // Its press area takes in the mark before it.
        className="relative flex min-w-0 cursor-pointer items-center gap-x-2.5 rounded-md text-left focus-ring after:absolute after:-inset-y-1 after:-left-[42px] after:right-0 after:content-['']"
        data-sections-trigger=""
        data-anatomy="H5"
      >
        {label}
        <ChevronDown
          className={`size-5 shrink-0 text-ink-secondary transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
        <span className="sr-only">: its pages</span>
      </button>
      {/* The links are in the page while the panel is shut. */}
      {!open && (
        <span hidden data-sections-menu="">
          {pages}
          {elsewhere}
        </span>
      )}
      {open && (
        <HeadingPanelMenu
          label={`${label}'s pages`}
          columns="max-md:grid-cols-1 font-normal tracking-normal"
          data-sections-menu=""
        >
          <PanelGroup title="Pages" alone={chains.length < 2}>
            {pages}
          </PanelGroup>
          {chains.length > 1 && <PanelGroup title="Chains">{elsewhere}</PanelGroup>}
        </HeadingPanelMenu>
      )}
    </nav>
  );
}

export function ProtocolPageHeading({
  session,
  entry,
  sections,
  chains,
  stamp,
  aside,
}: {
  session: SessionProtocol;
  entry: ProtocolEntry;
  sections: Section[];
  chains: ExplorerChain[];
  /** The read time, and the "?" before it. */
  stamp: ReactNode;
  aside?: ReactNode;
}) {
  const chain = CHAINS[entry.chainId];
  const current = sections.find((s) => s.current)?.name;
  return (
    <div data-anatomy="H3" data-protocol-heading="">
      <NewPositionHeading
        stays
        session={session}
        page="listing"
        h={{
          icon: entry.id,
          label: entry.label,
          tip: null,
          crumbKey: "",
          reserve: false,
          name: (
            <span className="flex min-w-0 items-center gap-x-2.5" data-rail-identity={entry.id}>
              {sections.length > 1 ? (
                <PagesMenu label={entry.label} sections={sections} chains={chains} />
              ) : (
                <Link href={entry.href} className="min-w-0 rounded-md focus-ring">
                  {entry.label}
                </Link>
              )}
              <span
                role="img"
                aria-label={chain.name}
                title={chain.name}
                className="flex shrink-0 text-ink-secondary"
                data-chain-label={chain.slug}
                data-anatomy="H3.2"
              >
                <ChainGlyph chainId={chain.id} className="size-5" />
              </span>
            </span>
          ),
          // A page of no section has the read time and the marks alone.
          title:
            current || stamp || aside || chain.testnet
              ? {
                  kind: "page",
                  text: current ?? "",
                  menu: (
                    <>
                      {chain.testnet && (
                        <PositionTag
                          size="text-[length:calc(13px-2px*var(--stack-met,0))] leading-4"
                          className="ml-2"
                          data-testnet-pill=""
                          data-anatomy="H3.1"
                        >
                          Testnet
                        </PositionTag>
                      )}
                      {aside}
                      {stamp}
                    </>
                  ),
                }
              : null,
        }}
      />
      <LifecycleLine id={entry.id} className="mt-2" />
    </div>
  );
}
