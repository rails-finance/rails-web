// The browser entry frankencoin-export.test.mjs bundles: a Frankencoin
// position's page over a fixture (export-page-mount.tsx).
import { createElement as h } from "react";
import FrankencoinPositionView from "@/app/(app)/ethereum/frankencoin/[position]/position-view";
import type { FrankencoinPageFixture } from "@/lib/frankencoin/position-page-fixture";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { probeCopy } from "./export-page-mount";

type Saved = FrankencoinPageFixture & { contract: string; opening?: TimelineOpeningBalance };

probeCopy(({ contract, position, events, cutoffBlock, opening, chain, reads }: Saved) => ({
  path: `/ethereum/frankencoin/${contract}`,
  params: { position: contract },
  element: h(FrankencoinPositionView, {
    position: contract,
    initialSummary: position,
    initialEvents: events,
    initialCutoffBlock: cutoffBlock ?? null,
    initialOpening: opening ?? null,
    fixtureChain: chain,
    fixtureReads: reads,
  }),
}));
