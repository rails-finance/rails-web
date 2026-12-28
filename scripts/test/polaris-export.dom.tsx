// The browser entry polaris-export-copy.test.mjs bundles: a Polaris position's
// page over a fixture (export-page-mount.tsx).
import { createElement as h } from "react";
import { PolarisDeploymentProvider } from "@/components/protocol/polaris/polaris-deployment";
import { PolarisPositionPage } from "@/components/protocol/polaris/position-page";
import type { PolarisCdpSeed } from "@/hooks/usePolarisCdp";
import { POLARIS_2026_08 } from "@/lib/polaris/deployments";
import { polarisPositionHref } from "@/lib/polaris/routes";
import { probeCopy } from "./export-page-mount";

probeCopy((seed: PolarisCdpSeed) => ({
  path: polarisPositionHref(POLARIS_2026_08, seed.market, seed.cdpId),
  params: { market: seed.market, id: seed.cdpId },
  element: h(PolarisDeploymentProvider, {
    apiId: POLARIS_2026_08.apiId,
    children: h(PolarisPositionPage, seed),
  }),
}));
