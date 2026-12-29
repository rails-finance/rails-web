"use client";

// SubPageHeader — the one header for every explorer's protocol-level
// sub-page (branch roster, market roster, system state, hub comparison, loan
// book), driven by the roster entry (`lib/shared/protocols.ts`) rather than
// restated per page.
//
// On a section's page the shared `RailHeader` is the whole visible heading: its
// second line names the section, with the page's "?" and the block it was read
// at beside the name, and `title` is the h1 for a screen reader. On the page of
// one market, vault or pool of the section (`item`) the title stands below.
//
// The header carries NO explanatory prose: protocol explanation lives on the
// rail's /info page (About), how-to-read-a-figure lives in the view's own
// receipts and tooltips, and deep mechanics in the "?" LearnMore modal where a
// page has one.

import type { ReactNode } from "react";
import { RailHeader } from "@/components/shared/rail-header";
import { BlockRef } from "@/components/shared/block-ref";
import { LearnMoreWords, type LearnMoreContent } from "@/components/shared/learn-more-modal";
import type { ProtocolEntry } from "@/lib/shared/protocols";

export interface SubPageHeaderProps {
  /** The roster entry this sub-page belongs to — supplies the heading. Look it
   *  up with `protocolForHref`/`protocolForSession` against the page's own
   *  basePath rather than hand-writing it. */
  protocol: ProtocolEntry;
  /** The h1. The heading above it already names the protocol and its chain, so
   *  the title should say neither ("Markets", not "Compound V3 Markets on
   *  Base"). */
  title: string;
  /** The page is about one market, vault or pool: its title is in sight. */
  item?: boolean;
  /** "Learn more" in words, beside the section's name or the title. */
  learnMore?: LearnMoreContent;
  /** The block the page was read at; null or 0 where the read did not answer. */
  block?: number | null;
  /** One line under the heading. */
  note?: ReactNode;
}

export function SubPageHeader({ protocol, title, item = false, learnMore, block, note }: SubPageHeaderProps) {
  const more = learnMore && <LearnMoreWords content={learnMore} />;
  return (
    <header className="mb-6">
      <RailHeader
        session={protocol.session}
        venue="subPage"
        aside={!item && more ? <span className="ml-2 flex">{more}</span> : null}
        stamp={
          block ? (
            <BlockRef
              block={block}
              chainId={protocol.chainId}
              size={12}
              className="ml-2 text-ink-secondary"
              linkClassName="hover:text-foreground"
            />
          ) : null
        }
      />
      {/* The rail header sits OUTSIDE the measured page-header section: the
          loading boundary draws the real header above its blocks, so the
          reserved height must not count it twice. */}
      <div data-skel-section="page-header">
        {item ? (
          <div className="mt-6 flex items-center gap-2">
            <h1 className="text-2xl font-semibold text-foreground">{title}</h1>
            {more}
          </div>
        ) : (
          <h1 className="sr-only">{title}</h1>
        )}
        {note}
      </div>
    </header>
  );
}
