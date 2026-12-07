"use client";

// The explorer chooser (H4, rails-ops TO-DO-ui-jobs 503): the roster, under
// the search in the wallet panel (H16). The chain glyphs across the top
// select a chain, each named by its tooltip and the selected one by a muted
// heading under them; the chain's explorers stand in two columns below, the most
// used first. "View all <n> explorers" is an in-place button that opens the
// chain's other explorers in a block under the most used, in the same rows,
// alphabetical and never merged into the top list; it then reads "Hide other
// explorers" (lib/shared/explorer-rank.ts; ui-jobs 990, replacing the link to
// /protocols of decision 0068 point 7). The block closes on a chain change. Under
// the chooser, a Vaults row (ui-jobs 775) in the explorer rows' shape, one
// for every chain. The coverage pages are reached from the home directory and
// the site footer, not from here (Miles, 5 Nov 2026). It opens on Ethereum, the
// first chain, whatever the page's chain (Miles, 4 Nov 2026).
//
// Under the asset preference (ui-jobs 557) only the explorers that list one of
// the reader's assets stand here, every one of them on its chain, and only the
// chains that have one; Robinhood and the "View all" button step aside, and
// the note under the roster says what was hidden.
//
// Rows are roster-derived (`protocolsForChain`), never hardcoded: a new
// explorer lands here by being added to `lib/shared/protocols`.

import { CHROME_HOVER } from "@/components/nav/chrome-hover";
import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CHAINS, MAINNET_CHAIN_ID, ROBINHOOD_CHAIN_ID, type ChainId } from "@/lib/shared/chains";
import { launchedChains, protocolForPathname, protocolsForChain, type ProtocolEntry } from "@/lib/shared/protocols";
import { chainExplorers } from "@/lib/shared/explorer-rank";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { ChainGlyph } from "@/components/shared/chain-toggle";
import { ROBINHOOD_LABEL, RobinhoodSoon } from "@/components/shared/robinhood-soon";
import { ScopeNote } from "@/components/shared/asset-scope-note";
import { useScopedRoster } from "@/lib/shared/explorer-scope";
import { INPLACE_TEXT } from "@/lib/shared/ui-grammar";

// Row states (Miles 13 Nov 2026, ui-jobs 661):
//   rest    → text-foreground on a transparent border; hover → the border turns
//             blue-500, NAV_BUTTON's hover, the text unchanged
//   current → muted + semibold, not clickable (you can't navigate to here)
const ROW_REST = "font-medium text-foreground hover:border-blue-500";
const ROW_CURRENT = "font-semibold text-rb-500 pointer-events-none";

/** One explorer row: icon chip and label, navigating to the listing. */
function ExplorerRow({
  entry,
  isActive,
  onNavigate,
}: {
  entry: ProtocolEntry;
  isActive: boolean;
  onNavigate: () => void;
}) {
  return (
    <Link
      href={entry.href}
      data-switcher-explorer=""
      aria-current={isActive ? "page" : undefined}
      onClick={isActive ? undefined : onNavigate}
      className={`flex min-w-0 items-center gap-2.5 rounded-lg border border-transparent px-[7px] py-[11px] text-sm transition-colors focus-ring ${
        isActive ? ROW_CURRENT : ROW_REST
      }`}
    >
      <ProtocolIcon id={entry.id} className="h-5 w-5 shrink-0" />
      <span className="truncate">{entry.label}</span>
    </Link>
  );
}

/** The in-place button under the roster: the shared in-place text style. */
const VIEW_ALL = `cursor-pointer text-sm font-medium transition-colors focus-ring ${INPLACE_TEXT}`;

const TAB = "flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg transition-colors focus-ring";
const TAB_ON = "bg-rb-200 dark:bg-rb-700";
const TAB_OFF = CHROME_HOVER;

/** The panel's section heading (ui-jobs 514): the search's and the chooser's. */
export const PANEL_HEADING = "text-sm font-semibold text-rb-500";

export function ExplorerChooser({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const activeEntry = protocolForPathname(pathname);
  const roster = useScopedRoster();
  const { filtering } = roster;
  const chains = launchedChains().filter((c) => roster.chainListed(c.id));

  const [selectedId, setSelectedId] = useState<ChainId>(MAINNET_CHAIN_ID);
  // Robinhood: a chain with no explorers yet; selecting it shows the
  // coming-soon line in place of the roster.
  const [robinhood, setRobinhood] = useState(false);
  // The chain whose other explorers are open, if any; a chain change resets it.
  const [openFor, setOpenFor] = useState<ChainId | null>(null);
  const selectChain = (id: ChainId) => {
    setSelectedId(id);
    setRobinhood(false);
    setOpenFor(null);
  };

  const chain = chains.find((c) => c.id === selectedId) ?? chains[0] ?? CHAINS[MAINNET_CHAIN_ID];
  const { featured, all } = chainExplorers(chain.id);
  const rows = filtering ? all.filter((p) => roster.shows(p.id)) : featured;
  const others = filtering ? [] : all.filter((p) => !featured.some((f) => f.id === p.id));
  const showOthers = openFor === chain.id && others.length > 0;
  const onRobinhood = robinhood && !filtering;
  const name = onRobinhood ? ROBINHOOD_LABEL : chain.name;
  const none = filtering && chains.length === 0;

  return (
    <div
      className="pt-8"
      data-anatomy="H4"
      data-explorer-chooser=""
      data-scope-unknown={roster.unknown.map((p) => p.id).join(" ") || undefined}
    >
      <h2 className={`${PANEL_HEADING} mb-3`}>Choose a chain, select a protocol</h2>
      <div className="flex items-center gap-1">
        <div role="tablist" aria-label="Blockchain" className="-ml-2 flex items-center gap-1" data-switcher-tabs="">
          {chains.map((c) => {
            const selected = !onRobinhood && c.id === chain.id;
            const count = protocolsForChain(c.id).filter((p) => roster.shows(p.id)).length;
            return (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-label={c.name}
                title={`${c.name} · ${count} explorer${count === 1 ? "" : "s"}`}
                onClick={() => selectChain(c.id)}
                data-chain-tab={c.slug}
                data-chain-count={count}
                className={`${TAB} ${selected ? TAB_ON : TAB_OFF}`}
              >
                <ChainGlyph chainId={c.id} className="h-5 w-5" />
              </button>
            );
          })}
          {!filtering && (
            <button
              type="button"
              role="tab"
              aria-selected={robinhood}
              aria-label={ROBINHOOD_LABEL}
              title={ROBINHOOD_LABEL}
              onClick={() => setRobinhood(true)}
              data-switcher-robinhood=""
              className={`${TAB} ${robinhood ? TAB_ON : TAB_OFF}`}
            >
              <ChainGlyph chainId={ROBINHOOD_CHAIN_ID} className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>
      {/* The selected chain's name, a muted heading over its explorers
          (Miles, 5 Nov 2026). */}
      {!none && (
        <p className="mt-7 truncate text-sm font-semibold text-rb-500" data-chooser-chain-name="">
          {name}
        </p>
      )}

      {none ? null : onRobinhood ? (
        <p role="tabpanel" aria-label={ROBINHOOD_LABEL} className="pt-3 text-sm leading-relaxed text-rb-500">
          <RobinhoodSoon />
        </p>
      ) : (
        <nav role="tabpanel" aria-label={chain.name} className="pt-2" {...roster.listProps}>
          <div className="-mx-2 grid grid-cols-2 gap-x-2">
            {rows.map((entry) => (
              <ExplorerRow
                key={entry.id}
                entry={entry}
                isActive={activeEntry?.id === entry.id}
                onNavigate={onNavigate}
              />
            ))}
          </div>
          {/* The other explorers, alphabetical, in a block under the most used. */}
          {showOthers && (
            <div className="-mx-2 grid grid-cols-2 gap-x-2" data-chooser-others="">
              {others.map((entry) => (
                <ExplorerRow
                  key={entry.id}
                  entry={entry}
                  isActive={activeEntry?.id === entry.id}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          )}
          {others.length > 0 && (
            <button
              type="button"
              onClick={() => setOpenFor(showOthers ? null : chain.id)}
              aria-expanded={showOthers}
              className={`-mx-2 mt-3 inline-flex rounded-sm px-2 py-1 ${VIEW_ALL}`}
              data-chooser-view-all=""
            >
              {showOthers ? "Hide other explorers" : `View all ${all.length} explorers`}
            </button>
          )}
        </nav>
      )}
      <ScopeNote scoped={roster} noun={["explorer", "explorers"]} className="mt-3" />
    </div>
  );
}
