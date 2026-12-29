// The browser entry makerdao-export.test.mjs bundles: a Maker vault's page over
// a fixture (export-page-mount.tsx).
import { createElement as h } from "react";
import MakerVaultDetailView from "@/app/(app)/ethereum/makerdao/[vault]/position-view";
import { MakerFixtureReadsProvider } from "@/lib/makerdao/fixture-reads";
import type { MakerPageFixture } from "@/lib/makerdao/position-page-fixture";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { probeCopy } from "./export-page-mount";

type Saved = MakerPageFixture & { vault: string; opening?: TimelineOpeningBalance; cutoffBlock?: number };

probeCopy(({ vault, summary, chain, events, reads, opening, cutoffBlock }: Saved) => ({
  path: `/ethereum/makerdao/${vault}`,
  params: { vault },
  element: h(
    MakerFixtureReadsProvider,
    { value: reads, children: null },
    h(MakerVaultDetailView, {
      vault,
      initialSummary: summary,
      initialChain: chain,
      initialEvents: events,
      initialCutoffBlock: cutoffBlock ?? null,
      initialOpening: opening ?? null,
      initialGrouped: null,
    }),
  ),
}));
