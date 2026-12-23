"use client";

// What an open Fluid position's page states above its strip: a live read that
// failed, and a position past its vault's liquidation threshold, what a
// liquidation could take now and the pause Rails does not read.

import { AlertTriangle } from "lucide-react";
import type { FluidPositionChainResponse } from "@/lib/api/fetch-fluid-position";
import { Prov, ProvReceiptsScope, useReceiptRegistry } from "@/components/shared/provenance";
import { fluidPastLine, FLUID_PAUSE_WORDS } from "@/lib/fluid-base/words";
import { vaultConfigProv } from "@/lib/fluid/live-provenance";
import { serverReadOf } from "@/lib/shared/server-head-read";

/** A vault's setting with its receipt. */
function Setting({
  chain,
  what,
  field,
  text,
}: {
  chain: FluidPositionChainResponse;
  what: string;
  field: "liquidationPenalty" | "liquidationThreshold" | "liquidationMaxLimit";
  text: string;
}) {
  return (
    <Prov info={vaultConfigProv(what, field, chain.vault, undefined, serverReadOf(chain))} value={text}>
      {text}
    </Prov>
  );
}

export function FluidPositionNotice({
  owes,
  chain,
  settled,
}: {
  /** The position is open with a debt. */
  owes: boolean;
  /** The live read; null while it is out and where it failed. */
  chain: FluidPositionChainResponse | null;
  /** The live read has answered or failed. */
  settled: boolean;
}) {
  const registry = useReceiptRegistry();
  if (!owes || !settled) return null;
  if (!chain)
    return (
      <p className="text-sm text-rb-500" data-fluid-notice="unread">
        The vault&rsquo;s figures were not read, so whether the position can be liquidated is not stated here. Reload to
        try again.
      </p>
    );
  const past = fluidPastLine(chain);
  if (!past) return null;
  const penalty = <Setting chain={chain} what="Liquidation penalty" field="liquidationPenalty" text={past.penalty} />;
  const max = <Setting chain={chain} what="Liquidation max limit" field="liquidationMaxLimit" text={past.max} />;
  return (
    <ProvReceiptsScope registry={registry} bounds={false}>
      <div
        className="notice-caution flex items-start gap-2 p-3 text-caution-700 dark:text-caution-400"
        data-fluid-notice="past"
      >
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1 text-sm leading-relaxed">
          <p>
            {past.full ? (
              <>
                The ratio is past {max}, so the vault can take the whole position now, at a {penalty} penalty.
              </>
            ) : (
              <>
                Anyone can liquidate the position now, at a {penalty} penalty, until its ratio is back at{" "}
                <Setting
                  chain={chain}
                  what="Liquidation threshold"
                  field="liquidationThreshold"
                  text={past.threshold}
                />
                . Past {max} the vault can take all of it.
              </>
            )}
          </p>
          <p>{FLUID_PAUSE_WORDS}</p>
        </div>
      </div>
    </ProvReceiptsScope>
  );
}
