// The browser entry fluid-export.test.mjs bundles: a Fluid position's page
// over a fixture (export-page-mount.tsx).
import { createElement as h } from "react";
import FluidPositionView from "@/app/(app)/ethereum/fluid/[nft]/position-view";
import type { FluidPageFixture } from "@/lib/fluid/position-page-fixture";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { probeCopy } from "./export-page-mount";

probeCopy(({ nft, opening, ...saved }: FluidPageFixture & { nft: string; opening?: TimelineOpeningBalance }) => ({
  path: `/ethereum/fluid/${nft}`,
  params: { nft },
  element: h(FluidPositionView, {
    nftId: nft,
    initialPosition: saved.position,
    initialEvents: saved.events,
    initialCutoffBlock: saved.cutoffBlock,
    initialOpening: opening ?? null,
    fixtureChain: saved.chain,
    fixtureReads: saved.reads,
  }),
}));
