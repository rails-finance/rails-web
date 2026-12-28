// The browser entry dolomite-export.test.mjs bundles: a Dolomite account's page
// over a fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import DolomitePositionView from "@/app/(app)/ethereum/dolomite/[owner]/[accountNumber]/position-view";
import { probeCopy } from "./export-page-mount";

probeCopy(({ owner, accountNumber, ...served }: ComponentProps<typeof DolomitePositionView>) => ({
  path: `/ethereum/dolomite/${owner}/${accountNumber}`,
  params: { owner, accountNumber },
  element: h(DolomitePositionView, { owner, accountNumber, ...served }),
}));
