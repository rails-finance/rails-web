"use client";

// The terms in force on a Frankencoin position, a bullet of the Lifetime flows
// text: what a mint pays, the reserve share it sets aside, and how long a
// challenge's phases run. The expiry is a figure of the overview. The words are
// content/frankencoin/event-prose.yaml's `position_words`.

import { Fragment, type ReactNode } from "react";
import { Prov } from "@/components/shared/provenance";
import { ExplainBullet } from "@/components/shared/explain-groups";
import { ppmToPct } from "@/lib/frankencoin/asset-catalog";
import {
  liveChallengePeriodProv,
  liveInterestProv,
  liveMintFeeProv,
  liveReserveShareProv,
} from "@/lib/frankencoin/live-provenance";
import { positionNodes } from "@/lib/frankencoin/position-nodes";
import { frankencoinChargedTerm } from "@/lib/frankencoin/use-event-read";
import { serverReadOf } from "@/lib/shared/server-head-read";
import { fmtFcPct, phaseText } from "@/lib/frankencoin/figures";
import type { FrankencoinChainResponse } from "@/lib/api/fetch-frankencoin-position";

// check:prov reads this.
const PROV_EXEMPT =
  "the Lifetime flows Explanation: it draws inside the panel's how-to-read (components/shared/lifetime-flows-panel.tsx)";

/** The position's terms now: what a mint pays, the reserve share it sets
 *  aside, and how long a challenge's phases run. */
export function FrankencoinTerms({ chain }: { chain: FrankencoinChainResponse }) {
  const now = Date.now() / 1000;
  const by = serverReadOf(chain);
  const out: ReactNode[] = [];
  if (!chain.expired && !chain.mintingDisabledForGood && chain.annualInterestPPM != null) {
    const yearly = ppmToPct(chain.annualInterestPPM);
    const rate = <Prov info={liveInterestProv(chain.hub, chain.position, by)}>{yearly.toFixed(2)}%</Prov>;
    const from = chain.start != null ? Math.max(now, chain.start) : now;
    const term =
      chain.expiration != null && chain.expiration > from
        ? frankencoinChargedTerm(chain.hub, chain.expiration, from)
        : null;
    const fee = term ? (
      <Prov info={liveMintFeeProv(chain.hub, yearly, term.days, chain.position, by)}>
        {Math.min(100, yearly * (term.days / 365)).toFixed(2)}%
      </Prov>
    ) : null;
    out.push(
      fee == null
        ? positionNodes("rate_only", { rate })
        : chain.hub === "v1"
          ? positionNodes("rate_v1", { rate, fee })
          : positionNodes("rate", { rate, fee }),
    );
    if (chain.reserveContributionPPM != null && chain.reserveContributionPPM > 0)
      out.push(
        positionNodes("reserve_share", {
          share: (
            <Prov info={liveReserveShareProv(chain.position, by)}>
              {fmtFcPct(chain.reserveContributionPPM / 1_000_000)}
            </Prov>
          ),
        }),
      );
  }
  if (!chain.expired && chain.challengePeriod != null && chain.challengePeriod > 0)
    out.push(
      positionNodes("challenge_phases", {
        phase: <Prov info={liveChallengePeriodProv(chain.position, by)}>{phaseText(chain.challengePeriod)}</Prov>,
      }),
    );
  if (out.length === 0) return null;
  return (
    <ExplainBullet data-frankencoin-terms="">
      {out.map((node, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          {node}
        </Fragment>
      ))}
    </ExplainBullet>
  );
}
