"use client";

// The lines under a Frankencoin overview's summary: what a closed position's
// contract still holds or owes, a denial and the forced sale after it, the challenges with the control that lists them, and the
// position a clone was cloned from.

import type { ComponentProps, ReactNode } from "react";
import { FrankencoinChallengeFilter } from "@/components/protocol/frankencoin/frankencoin-challenge-filter";
import type {
  FrankencoinEnding,
  FrankencoinPositionView,
} from "@/components/protocol/frankencoin/frankencoin-position-card";
import { LinkedAddress } from "@/components/shared/linked-address";
import { Prov } from "@/components/shared/provenance";
import type { FrankencoinChainResponse } from "@/lib/api/fetch-frankencoin-position";
import { formatDate } from "@/lib/date";
import type { FrankencoinChallengeTally } from "@/lib/frankencoin/challenges";
import { FRANKENCOIN_FIRST_VIEW as W } from "@/lib/frankencoin/first-view-words";
import { liveCollateralProv, liveMintedProv } from "@/lib/frankencoin/live-provenance";
import { positionNodes } from "@/lib/frankencoin/position-nodes";
import { formatHeadlineAmount } from "@/lib/shared/format-compact";
import { formatUnitsExact } from "@/lib/utils/format";

// check:prov reads this.
const PROV_EXEMPT =
  "the overview's note: it draws inside FirstViewWithReceipts (components/shared/first-view/card-extras.tsx), which holds the receipts scope its figures draw in";

/** The note, or null where no line applies. */
export function frankencoinNote({
  v,
  chain,
  ended,
  ending,
  parent,
  count,
  tally,
  running,
  tl,
}: {
  v: FrankencoinPositionView;
  chain: FrankencoinChainResponse | null;
  /** The overview is an ended position's, which says a denial by its outcome. */
  ended: boolean;
  ending: FrankencoinEnding | null;
  /** The position a clone was cloned from. */
  parent: string | null;
  /** How many challenges, and how they ended where the whole history says. */
  count: number | null;
  tally: FrankencoinChallengeTally | null;
  /** Whether the live read finds one running; null while it is out. */
  running: boolean | null;
  tl: ComponentProps<typeof FrankencoinChallengeFilter>["tl"];
}): ReactNode {
  const deniedAt = ending?.deniedAt ?? null;
  const forcedAt = ending?.forcedAt ?? null;
  const lines: { id: string; node: ReactNode }[] = [];
  // Collateral a sale left behind, or sent to the contract since: the overview's
  // figures are an ended position's highest ones.
  if (chain?.isClosed && (chain.collateral ?? 0) > 0)
    lines.push({
      id: "closed-holds",
      node: positionNodes("closed_holds", {
        collateral: (
          <Prov
            info={liveCollateralProv(v.collateralSymbol, v.position, v.readBy)}
            value={
              chain.collateralRaw != null
                ? formatUnitsExact(chain.collateralRaw, chain.collateralDecimals ?? 0)
                : undefined
            }
            symbol={v.collateralSymbol}
          >
            {formatHeadlineAmount(chain.collateral ?? 0, v.collateralSymbol)} {v.collateralSymbol}
          </Prov>
        ),
      }),
    });
  if (chain?.isClosed && (chain.minted ?? 0) > 0)
    lines.push({
      id: "closed-owes",
      node: positionNodes("closed_owes", {
        debt: (
          <Prov
            info={liveMintedProv(v.position, v.readBy)}
            value={chain.mintedRaw != null ? formatUnitsExact(chain.mintedRaw, 18) : undefined}
            symbol="ZCHF"
          >
            {formatHeadlineAmount(chain.minted ?? 0, "ZCHF")} ZCHF
          </Prov>
        ),
      }),
    });
  if (v.status === "denied" && !ended)
    lines.push({
      id: "denied",
      node: deniedAt != null ? positionNodes("denied", { date: formatDate(deniedAt) }) : positionNodes("disabled"),
    });
  if (v.status === "denied" && forcedAt != null)
    lines.push({ id: "denied-sold", node: positionNodes("denied_sold", { date: formatDate(forcedAt) }) });
  if (count != null && count > 0)
    lines.push({
      id: "challenges",
      node: (
        <>
          {W.challenged(
            // The live read can be ahead of the rows: it says whether one runs.
            tally
              ? { ...tally, running: running === false ? 0 : tally.running }
              : { count, averted: 0, sold: 0, running: 0 },
            tally?.last ? formatDate(tally.last) : null,
            ended,
          )}{" "}
          <FrankencoinChallengeFilter tl={tl} position={v.position} />
        </>
      ),
    });
  if (parent)
    lines.push({
      id: "clone",
      // The family's original is the live read's.
      node: !chain?.original
        ? positionNodes("clone_parent", { parent: <LinkedAddress address={parent} /> })
        : chain.original !== parent
          ? positionNodes("clone_deep", {
              parent: <LinkedAddress address={parent} />,
              original: <LinkedAddress address={chain.original} />,
            })
          : positionNodes("clone", { original: <LinkedAddress address={parent} /> }),
    });
  if (lines.length === 0) return null;
  return (
    <div className="space-y-1 text-sm text-ink-body" data-frankencoin-note="">
      {lines.map((l) => (
        <p key={l.id} data-frankencoin-note-line={l.id}>
          {l.node}
        </p>
      ))}
    </div>
  );
}
