// The browser entry verify-pickable-opens.mjs bundles: a Liquity V1 Stability
// Pool deposit's or LQTY stake's page over a fixture (export-page-mount.tsx).
import { createElement as h } from "react";
import DepositView from "@/app/(app)/ethereum/liquity-v1/stability-pool/[wallet]/deposit-view";
import StakeView from "@/app/(app)/ethereum/liquity-v1/staking/[wallet]/stake-view";
import type { PoolPageFixture } from "@/lib/liquity-v1/pool-page-fixture";
import { liquityV1DepositHref } from "@/lib/liquity-v1/sp-routes";
import { liquityV1StakeHref } from "@/lib/liquity-v1/staking-routes";
import { probeCopy } from "./export-page-mount";

type Saved =
  | { kind: "deposit"; fixture: PoolPageFixture<"deposit"> }
  | { kind: "stake"; fixture: PoolPageFixture<"stake"> };

probeCopy((saved: Saved) => {
  const { wallet, capturedAt: nowSec } = saved.fixture;
  const params = { wallet };
  return saved.kind === "deposit"
    ? {
        path: liquityV1DepositHref(wallet),
        params,
        element: h(DepositView, { depositor: wallet, initial: saved.fixture.timeline, nowSec, fixture: saved.fixture }),
      }
    : {
        path: liquityV1StakeHref(wallet),
        params,
        element: h(StakeView, { staker: wallet, initial: saved.fixture.timeline, nowSec, fixture: saved.fixture }),
      };
});
