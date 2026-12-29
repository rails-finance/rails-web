// The browser entry spark-export.test.mjs bundles: a SparkLend account's page
// over a fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import SparkPositionDetail from "@/app/(app)/ethereum/spark/[wallet]/position-view";
import type { PageFixture } from "@/components/shared/page-fixture";
import { probeCopy } from "./export-page-mount";

type Saved = ComponentProps<typeof SparkPositionDetail> & Pick<PageFixture, "positionStates">;
probeCopy(({ wallet, positionStates, ...served }: Saved) => ({
  path: `/ethereum/spark/${wallet}`,
  params: { wallet },
  positionStates,
  element: h(SparkPositionDetail, { wallet, ...served }),
}));
