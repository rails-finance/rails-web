"use client";

// The explorer roster on a /start step (G4; rails-ops ui-jobs 478): the
// explorers grouped by chain as the explorer chooser (H4) groups them. In "find" mode
// (the protocol's site is down) each explorer opens with its wallet search
// focused: a listing through `?find=1`, a front door (N5) the same way.
// Under the asset preference (ui-jobs 557) only the explorers that list one of
// the reader's assets stand, under the chains that have one; the note over the
// groups says what was hidden.

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ProtocolIcon } from "@/components/icons/protocol-glyphs";
import { ChainGlyph } from "@/components/shared/chain-toggle";
import { launchedChains, protocolsForChain, type ProtocolEntry } from "@/lib/shared/protocols";
import type { RosterKey } from "@/lib/start/tree";
import { ScopeNote } from "@/components/shared/asset-scope-note";
import { useScopedRoster } from "@/lib/shared/explorer-scope";

/** The query that puts the cursor in a listing's or front door's search. */
export const FIND_PARAM = "find";

/** Explorers with no position listing whose route is a front door with the
 *  wallet search (N5): CoW, whose wallet page lists its trades. */
const WALLET_DOORS: ReadonlySet<string> = new Set(["cow"]);

function hrefFor(entry: ProtocolEntry, mode: RosterKey): string {
  if (mode === "browse") return entry.href;
  // An explorer with no position listing opens on its own route, which has no
  // wallet search (a vault-native roster, a pool listing), unless that route is
  // a wallet front door.
  if (entry.positionListing === false && !WALLET_DOORS.has(entry.id)) return entry.href;
  return `${entry.href}?${FIND_PARAM}=1`;
}

export function ExplorerPicker({ mode }: { mode: RosterKey }) {
  const roster = useScopedRoster({ allChains: true });
  const groups = launchedChains()
    .map((chain) => ({ chain, entries: protocolsForChain(chain.id).filter((p) => roster.shows(p.id)) }))
    .filter((g) => g.entries.length > 0);

  return (
    <div data-anatomy="G4" data-start-roster={mode}>
      <ScopeNote scoped={roster} noun={["explorer", "explorers"]} className="mb-4" />
      <div className="flex flex-col gap-6" {...roster.listProps}>
        {groups.map(({ chain, entries }) => (
          <section key={chain.id} aria-label={chain.name}>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-medium text-rb-500">
              <ChainGlyph chainId={chain.id} className="h-4 w-4" />
              {chain.name}
            </h3>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {entries.map((entry) => (
                <li key={entry.id}>
                  <Link
                    href={hrefFor(entry, mode)}
                    data-start-explorer={entry.id}
                    className="flex items-center gap-2.5 rounded-lg border border-rb-200 bg-raised px-3 py-2.5 text-sm text-foreground transition-colors duration-150 hover:border-blue-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-rb-600"
                  >
                    <ProtocolIcon id={entry.id} className="h-5 w-5 shrink-0" />
                    <span className="truncate">{entry.label}</span>
                    <ArrowRight
                      className="ml-auto h-4 w-4 shrink-0 text-blue-600 dark:text-[var(--text-link)]"
                      aria-hidden="true"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
