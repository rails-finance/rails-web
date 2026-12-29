"use client";

// What an open Fluid position's page states above its strip: a live read that
// failed, and a position past its vault's liquidation threshold, with what a
// liquidation could take and the pause Rails does not read in Learn more.

import type { FluidPositionChainResponse } from "@/lib/api/fetch-fluid-position";
import { PositionNotice } from "@/components/shared/position-page/position-notice";
import { Prov } from "@/components/shared/provenance";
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
  if (!owes || !settled) return null;
  if (!chain)
    return (
      <PositionNotice
        caution={[]}
        lines={[
          {
            id: "unread",
            node: "The vault’s figures were not read, so whether the position can be liquidated is not stated here. Reload to try again.",
          },
        ]}
      />
    );
  const past = fluidPastLine(chain);
  if (!past) return null;
  const next = past.full ? (
    <>
      The ratio is past{" "}
      <Setting chain={chain} what="Liquidation max limit" field="liquidationMaxLimit" text={past.max} />, so the vault
      can take the whole position now.
    </>
  ) : (
    <>
      The ratio is past{" "}
      <Setting chain={chain} what="Liquidation threshold" field="liquidationThreshold" text={past.threshold} />, so the
      position can be liquidated now.
    </>
  );
  return <PositionNotice caution={[{ id: "next", node: next }]} lines={[]} pastLine={pastText(chain, past)} />;
}

/** Learn more's words on it: who can act, how much is taken at what penalty,
 *  and the pause Rails does not read. */
const pastText = (chain: FluidPositionChainResponse, past: NonNullable<ReturnType<typeof fluidPastLine>>) => (
  <>
    Anyone can liquidate the position, at a{" "}
    {Setting({ chain, what: "Liquidation penalty", field: "liquidationPenalty", text: past.penalty })} penalty
    {past.full ? (
      "."
    ) : (
      <>
        , until its ratio is back at{" "}
        {Setting({ chain, what: "Liquidation threshold", field: "liquidationThreshold", text: past.threshold })}. Past{" "}
        {Setting({ chain, what: "Liquidation max limit", field: "liquidationMaxLimit", text: past.max })} the vault can
        take all of it.
      </>
    )}{" "}
    {FLUID_PAUSE_WORDS}
  </>
);
