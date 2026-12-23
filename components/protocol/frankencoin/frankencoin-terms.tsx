"use client";

// The terms in force on a Frankencoin position, over the Lifetime flows
// Explanation: what a mint pays, the reserve share it sets aside, how a
// challenge runs, and the expiry with the sale after it. The words are
// content/frankencoin/event-prose.yaml's `position_words`.

import { Fragment, type ReactNode } from "react";
import { Prov } from "@/components/shared/provenance";
import { formatDate } from "@/lib/date";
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
 *  aside, how a challenge runs, and the expiry with the sale after it. */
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
      positionNodes("challenge_sale"),
      positionNodes("challenge_sale_two"),
      ...(chain.hub === "v1" ? [positionNodes("challenge_phase_v1")] : []),
    );
  if (!chain.expired && chain.expiration != null && chain.expiration > now) {
    const expiry = formatDate(chain.expiration);
    const days = Math.round((chain.expiration - now) / 86400).toLocaleString("en-US");
    out.push(
      chain.hub === "v1" ? positionNodes("expires_v1", { expiry, days }) : positionNodes("expires", { expiry, days }),
    );
  }
  if (out.length === 0) return null;
  return (
    <p data-frankencoin-terms="">
      {out.map((node, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          {node}
        </Fragment>
      ))}
    </p>
  );
}
