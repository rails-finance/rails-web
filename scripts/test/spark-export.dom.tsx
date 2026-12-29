// The browser entry spark-export.test.mjs bundles: a SparkLend account's page
// over a fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import SparkPositionDetail from "@/app/(app)/ethereum/spark/[wallet]/position-view";
import { probeCopy } from "./export-page-mount";

probeCopy(({ wallet, ...served }: ComponentProps<typeof SparkPositionDetail>) => ({
  path: `/ethereum/spark/${wallet}`,
  params: { wallet },
  element: h(SparkPositionDetail, { wallet, ...served }),
}));
