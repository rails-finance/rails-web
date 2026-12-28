// The browser entry morpho-export.test.mjs bundles: an Ethereum Morpho
// position's page over a fixture (export-page-mount.tsx).
import { createElement as h, type ComponentProps } from "react";
import MorphoPositionView from "@/app/(app)/ethereum/morpho/[positionId]/position-view";
import { probeCopy } from "./export-page-mount";

probeCopy(({ positionId, ...served }: ComponentProps<typeof MorphoPositionView>) => ({
  path: `/ethereum/morpho/${positionId}`,
  params: { positionId },
  element: h(MorphoPositionView, { positionId, ...served }),
}));
