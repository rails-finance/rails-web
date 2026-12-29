// The browser entry aave-v3-export.test.mjs bundles: an Ethereum Aave V3
// account's page over a fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import AaveV3PositionDetail from "@/app/(app)/ethereum/aave-v3/[wallet]/position-view";
import type { PageFixture } from "@/components/shared/page-fixture";
import { probeCopy } from "./export-page-mount";

type Saved = ComponentProps<typeof AaveV3PositionDetail> & Pick<PageFixture, "positionStates">;
probeCopy(({ wallet, positionStates, ...served }: Saved) => ({
  path: `/ethereum/aave-v3/${wallet}`,
  params: { wallet },
  positionStates,
  element: h(AaveV3PositionDetail, { wallet, ...served }),
}));
