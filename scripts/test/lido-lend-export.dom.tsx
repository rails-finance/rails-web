// The browser entry lido-lend-export.test.mjs bundles: a Lido Lend position's
// page over a fixture (export-page-mount.tsx).
import { createElement as h } from "react";
import LidoLendPositionView from "@/app/(app)/ethereum/lido-lend/[positionId]/position-view";
import { lidoLendMarket, splitLidoLendPositionId } from "@/lib/lido-lend/deployment";
import type { LidoLendPageFixture } from "@/lib/lido-lend/position-page-fixture";
import { lidoLendPageParts } from "@/lib/lido-lend/rows";
import { probeCopy } from "./export-page-mount";

probeCopy(({ positionId, positions, timeline, head, prices }: LidoLendPageFixture & { positionId: string }) => {
  const { market, account } = splitLidoLendPositionId(positionId);
  return {
    path: `/ethereum/lido-lend/${positionId}`,
    params: { positionId },
    element: h(LidoLendPositionView, {
      data: {
        market: lidoLendMarket(market)!,
        account,
        ...lidoLendPageParts(account, positions, timeline),
        fixtures: false,
      },
      fixtureLive: head,
      fixturePrices: prices,
    }),
  };
});
