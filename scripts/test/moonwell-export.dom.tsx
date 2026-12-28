// The browser entry moonwell-export.test.mjs bundles: an Ethereum Moonwell
// account's page over a fixture (export-page-mount.tsx).
import { createElement as h } from "react";
import MoonwellPositionView from "@/app/(app)/ethereum/moonwell/[wallet]/position-view";
import type { MoonwellPageFixture } from "@/lib/moonwell/position-page-fixture";
import type { TimelineOpeningBalance } from "@/lib/shared/timeline-opening-balance";
import { probeCopy } from "./export-page-mount";

probeCopy(({ wallet, tail }: { wallet: string; tail: MoonwellPageFixture & { opening?: TimelineOpeningBalance } }) => ({
  path: `/ethereum/moonwell/${wallet}`,
  params: { wallet },
  element: h(MoonwellPositionView, {
    wallet,
    initialPosition: tail.position,
    initialEvents: tail.events,
    initialCutoffBlock: tail.cutoffBlock,
    initialOpening: tail.opening ?? null,
    fixtureChain: tail.chain,
    fixturePrices: tail.prices,
  }),
}));
