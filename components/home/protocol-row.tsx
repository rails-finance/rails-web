"use client";

import { LifecycleTileTag } from "@/components/shared/lifecycle-line";
import Link from "next/link";
import { FOOT_LINK } from "@/lib/shared/ui-grammar";

import { protocolIconSrc, type ProtocolEntry } from "@/lib/shared/protocols";
import { shownExplorers } from "@/lib/shared/explorer-rank";
import { CHAINS } from "@/lib/shared/chains";
import { ProtocolGlyph, hasProtocolGlyph } from "@/components/icons/protocol-glyphs";
import { ScopeNote } from "@/components/shared/asset-scope-note";
import { launchedChains } from "@/lib/shared/protocols";
import { useScopedRoster } from "@/lib/shared/explorer-scope";
import { HistoryTag } from "@/components/shared/history-tag";
import { useBetaNote } from "@/lib/shared/beta-context";
import { BetaBadge, TestnetBadge } from "@/components/shared/beta-badge";

// Two across on a phone, three from sm, six from xl: room for the longest
// names (Miles, 6 Nov 2026). Fixed widths in a flex-wrap row, so full rows
// pack as a grid and a short last row starts at the left edge. Widths are the
// row's column count minus its gaps (gap-2 = 0.5rem, (N-1) gaps per row).
const TILE_WIDTH = "w-[calc((100%-0.5rem)/2)] sm:w-[calc((100%-1rem)/3)] xl:w-[calc((100%-2.5rem)/6)]";

/** One directory tile: mark, name, and under the name the history or lifecycle
 *  tag and the beta badge (ui-jobs 1036), inside the mark's 2rem so a tagged
 *  tile keeps the row height (decisions 0061 and 0063). */
function DirectoryTile({ entry: p }: { entry: ProtocolEntry }) {
  const beta = useBetaNote(p.id);
  const chain = CHAINS[p.chainId];
  const testnet = chain.testnet === true;
  const tag = p.lifecycle ? <LifecycleTileTag id={p.id} /> : p.history ? <HistoryTag id={p.id} tip="title" /> : null;
  return (
    <Link
      href={p.href}
      className={`flex items-center justify-center gap-2.5 rounded-lg border border-transparent bg-rb-50 px-2 py-3 transition-colors hover:border-blue-500 dark:bg-rb-850 ${TILE_WIDTH}`}
    >
      {hasProtocolGlyph(p.id) ? (
        <ProtocolGlyph id={p.id} className="h-8 w-8 shrink-0" />
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={protocolIconSrc(p.id)} alt="" className="h-8 w-8 shrink-0" style={{ borderRadius: "20%" }} />
      )}
      {tag || beta || testnet ? (
        <span className="flex min-w-0 flex-col items-start">
          <span className="text-sm font-semibold leading-4 whitespace-nowrap">{p.label}</span>
          <span className="flex items-center gap-1">
            {tag}
            {beta && <BetaBadge note={beta} placement="directory" />}
            {testnet && <TestnetBadge chain={chain.name} placement="directory" />}
          </span>
        </span>
      ) : (
        <span className="text-sm font-semibold whitespace-nowrap">{p.label}</span>
      )}
    </Link>
  );
}

/**
 * Protocol row — the home explorer directory (S5): every explorer the site
 * shows, one list by label, no chain tabs and no cut (Miles, 15 Dec 2026,
 * ui-jobs 1040). A testnet's explorers join it under "Include testnets" (H20),
 * each with the testnet badge; the chains come through `roster.chainListed`,
 * which reads that switch. Mark beside name on a quiet tile (rb-50, rb-850 in
 * dark), a blue border on hover; on the page's left edge, as the sections
 * under it (Miles, 5 Nov 2026).
 *
 * Under the asset preference (ui-jobs 557) the tiles are the explorers that
 * list one of the reader's assets, and the note under them says what was
 * hidden.
 */
export function ProtocolRow() {
  const roster = useScopedRoster();
  const { filtering } = roster;
  const chains = launchedChains()
    .map((c) => c.id)
    .filter((id) => roster.chainListed(id));
  const protocols = shownExplorers(chains).filter((p) => !filtering || roster.shows(p.id));
  const none = protocols.length === 0;

  return (
    <div className="w-full max-w-7xl mx-auto px-4">
      {none ? null : (
        <div
          className="flex flex-wrap gap-2"
          data-home-tiles=""
          {...roster.listProps}
          data-scope-unknown={roster.unknown.map((p) => p.id).join(" ") || undefined}
        >
          {protocols.map((p) => (
            <DirectoryTile key={p.id} entry={p} />
          ))}
        </div>
      )}
      {/* Under the tiles: the scope note, if any, and the coverage link at the
          right, in the link blue. */}
      <div className="-mx-2 mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2" {...roster.listProps}>
        <ScopeNote scoped={roster} noun={["explorer", "explorers"]} className="px-2 py-1" />
        {!none && (
          <Link
            href="/coverage/ethereum"
            className={`ml-auto shrink-0 text-sm font-medium ${FOOT_LINK}`}
            data-home-coverage=""
          >
            See detailed coverage
          </Link>
        )}
      </div>
    </div>
  );
}
