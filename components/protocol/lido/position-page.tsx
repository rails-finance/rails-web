"use client";

// A Lido stake on the shared position page
// (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md): Lido's parts, from what the page has read.

import type { ReactNode } from "react";
import {
  PositionPage,
  type PositionFlows,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import { LidoReadout } from "@/components/protocol/lido/lido-readout";
import { LidoRequests } from "@/components/protocol/lido/lido-requests";
import { cardExplainer, HISTORY, LIDO_LEARN_MORE } from "@/lib/lido/words";
import { lidoStake } from "@/lib/lido/stake";
import type { LidoStakeRead } from "@/lib/lido/types";
import { ProseExplainer } from "@/lib/shared/explainer-prose";

export function LidoPositionPage({
  r,
  sample,
  heading,
  overview,
  flows,
  timeline,
}: {
  r: LidoStakeRead;
  /** The page draws the made-up sample, which it says. */
  sample: boolean;
  heading: ReactNode;
  overview: ReactNode;
  flows: Pick<PositionFlows, "read" | "timeline" | "over" | "after" | "unread" | "noReload"> | null;
  timeline: PositionTimeline;
}) {
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={
        <>
          {sample && (
            <p
              className="mt-8 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
              role="note"
              data-anatomy="U13.4"
              data-lido-fixture=""
            >
              {HISTORY.fixture}
            </p>
          )}
          {(r.requests.rows.length > 0 || r.requests.count > 0) && <LidoRequests r={r} />}
          <LidoReadout r={r} />
        </>
      }
      focus={null}
      map={{ none: "Not a lending or CDP explorer, so no rail map.", standard: "S280" }}
      activity={{ off: "Lido's oracle reports have no tab yet.", standard: "S87" }}
      flows={
        flows
          ? {
              ...flows,
              explanation: <ProseExplainer items={cardExplainer(lidoStake(r)).flatMap((g) => g.bullets)} />,
              learnMore: LIDO_LEARN_MORE,
              againstHolding: { off: "No against-holding line is stated for this position yet.", standard: "S86" },
            }
          : undefined
      }
      around={null}
      timeline={timeline}
    />
  );
}
