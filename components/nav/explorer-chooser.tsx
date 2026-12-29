"use client";

// The explorer chooser (H4, rails-ops TO-DO-ui-jobs 503): the roster, under
// the search in the wallet panel (H16). Every explorer the site shows, one
// list by label in two columns, no chain tabs and no cut (Miles, 15 Dec 2026,
// ui-jobs 1040; until then a chain's eight most used behind chain tabs, with
// "View all"). A testnet's explorers join it under "Include testnets" (H20),
// each with the testnet badge. The coverage pages are reached from the home
// directory and the site footer, not from here (Miles, 5 Nov 2026).
//
// Under the asset preference (ui-jobs 557) only the explorers that list one of
// the reader's assets stand here, and the note under the roster says what was
// hidden.
//
// Rows are roster-derived (`protocolsForChain`), never hardcoded: a new
// explorer lands here by being added to `lib/shared/protocols`.

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CHAINS } from "@/lib/shared/chains";
import { firstPageHref, launchedChains, protocolForPathname, type ProtocolEntry } from "@/lib/shared/protocols";
import { shownExplorers } from "@/lib/shared/explorer-rank";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { ScopeNote } from "@/components/shared/asset-scope-note";
import { useScopedRoster } from "@/lib/shared/explorer-scope";
import { notifyUrlChanged } from "@/lib/shared/use-url-search-params";
import { useBetaNote } from "@/lib/shared/beta-context";
import { BetaBadge, TestnetBadge } from "@/components/shared/beta-badge";
import { ListLink } from "@/components/shared/list-link";

// Row states (Miles 13 Nov 2026, ui-jobs 661):
//   rest    → text-foreground on a transparent border; hover → the border turns
//             blue-500, NAV_BUTTON's hover, the text unchanged
//   within  → semibold, on any page of the protocol but its first (a position,
//             the markets, the listing filtered); a link to that first page
//   current → muted + semibold, not clickable: the first page as it opens
const ROW_REST = "font-medium text-foreground hover:border-blue-500";
const ROW_WITHIN = "font-semibold text-foreground hover:border-blue-500";
const ROW_CURRENT = "font-semibold text-rb-500 pointer-events-none";

/** One explorer row: icon chip and label, navigating to the listing. */
function ExplorerRow({
  entry,
  current,
  onNavigate,
}: {
  entry: ProtocolEntry;
  /** The reader is on the protocol's first page ("page"), or elsewhere in it. */
  current: "page" | "true" | undefined;
  onNavigate: () => void;
}) {
  const beta = useBetaNote(entry.id);
  const chain = CHAINS[entry.chainId];
  return (
    <ListLink
      href={entry.href}
      data-switcher-explorer=""
      aria-current={current}
      onClick={current === "page" ? undefined : onNavigate}
      className={`flex min-w-0 items-center gap-2.5 rounded-lg border border-transparent px-[7px] py-[11px] text-sm transition-colors focus-ring ${
        current === "page" ? ROW_CURRENT : current ? ROW_WITHIN : ROW_REST
      }`}
    >
      <ProtocolIcon id={entry.id} className="h-5 w-5 shrink-0" />
      {/* The name is never cut: a badge with no room beside it goes under it (ui-jobs 1297). */}
      <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <span className="whitespace-nowrap">{entry.label}</span>
        {beta && <BetaBadge note={beta} placement="chooser" />}
        {chain.testnet && <TestnetBadge chain={chain.name} placement="chooser" />}
      </span>
    </ListLink>
  );
}

/** The panel's section heading (ui-jobs 514): the search's and the chooser's. */
export const PANEL_HEADING = "text-sm font-semibold text-rb-500";

export function ExplorerChooser({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const activeEntry = protocolForPathname(pathname);
  const atFirst = activeEntry != null && pathname === firstPageHref(activeEntry) && search === "";
  // The row's link takes a filtered listing to the plain one on the same page,
  // where the listing reads its address only when told (`useUrlSearchParams`).
  useEffect(() => notifyUrlChanged(), [search]);
  const roster = useScopedRoster();
  const { filtering } = roster;
  const chains = launchedChains()
    .map((c) => c.id)
    .filter((id) => roster.chainListed(id));
  const rows = shownExplorers(chains).filter((p) => !filtering || roster.shows(p.id));

  return (
    <div
      className="pt-8"
      data-anatomy="H4"
      data-explorer-chooser=""
      data-scope-unknown={roster.unknown.map((p) => p.id).join(" ") || undefined}
    >
      <h2 className={`${PANEL_HEADING} mb-3`}>Select a protocol</h2>
      {rows.length > 0 && (
        <nav aria-label="Protocols" {...roster.listProps}>
          <div className="-mx-2 grid grid-cols-2 gap-x-2">
            {rows.map((entry) => (
              <ExplorerRow
                key={entry.id}
                entry={entry}
                current={activeEntry?.id !== entry.id ? undefined : atFirst ? "page" : "true"}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        </nav>
      )}
      <ScopeNote scoped={roster} noun={["explorer", "explorers"]} className="mt-3" />
    </div>
  );
}
