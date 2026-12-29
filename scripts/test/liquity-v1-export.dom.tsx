// The browser entry liquity-v1-export.test.mjs bundles: a Liquity V1 Trove's
// page over a fixture (export-page-mount.tsx).
import { createElement as h } from "react";
import { LiquityV1PositionPage } from "@/components/protocol/liquity-v1/position-page";
import type { LiquityV1TroveSeed } from "@/hooks/useLiquityV1Trove";
import { probeCopy } from "./export-page-mount";

type Saved = {
  wallet: string;
  summaries: LiquityV1TroveSeed["initialSummaries"];
  events: LiquityV1TroveSeed["initialEvents"];
  chain: LiquityV1TroveSeed["initialChain"];
  reads: LiquityV1TroveSeed["initialReads"];
  opening?: LiquityV1TroveSeed["initialOpening"];
  cutoffBlock?: number;
  epoch?: string;
};

probeCopy(({ wallet, summaries, events, chain, reads, opening, cutoffBlock, epoch }: Saved) => ({
  path: `/ethereum/liquity-v1/${wallet}`,
  params: { wallet },
  element: h(LiquityV1PositionPage, {
    wallet,
    epochParam: epoch ?? null,
    initialSummaries: summaries,
    initialEvents: events,
    initialCutoffBlock: cutoffBlock ?? null,
    initialOpening: opening ?? null,
    initialChain: chain,
    initialReads: reads,
  }),
}));
