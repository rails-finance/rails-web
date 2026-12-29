"use client";

// MakerDAO timeline run-collapse — consecutive `grab` rows (Dog/Cat
// liquidations) collapse into one expandable run row via ChainTruthTimeline's
// runs seam. A vault bitten in slices during one price move collects several
// grabs back to back; owner frobs always stand as their own rows.
// Module scope matters: ChainTruthTimeline memoises its rows on this array's
// identity, so a fresh one per render would recompute every row.

import { isMakerDAOEvent } from "@/lib/shared/types/event-shape";
import type { TimelineRunSpec } from "@/components/shared/chain-truth-timeline";
import { TimelineRunCard, type RunAggregate } from "@/components/shared/timeline-run-card";
import { renderRunFolders } from "@/lib/shared/run-folders";
import { sumBySymbol, type RunSum } from "@/lib/shared/run-aggregates";
import { DAI_META } from "@/lib/makerdao/asset-catalog";
import type { FolderRegisterEntry, ServedFolder, ServedFolderRegister } from "@/lib/shared/timeline-folder";
import { OWNER_RUN_KIND, ownerRunEntry } from "@/lib/shared/owner-run-folders";

export const MAKERDAO_LIQUIDATION_RUNS: TimelineRunSpec[] = [
  {
    match: (e) => isMakerDAOEvent(e) && e.context.data.eventType === "grab",
    render: (run, meta) =>
      renderRunFolders(run, meta, (events, folder) => {
        const grabs = events.filter(isMakerDAOEvent);
        // `dink` is the collateral taken (signed, human). `dart` is NORMALISED
        // debt — DAI only once multiplied by the Vat rate at the block, which
        // the row carries as `rateAtBlock` when the filler has priced it. The
        // DAI leg is summed only when EVERY member carries the rate; a partial
        // sum would understate the write-down, so it is withheld instead.
        const seized = sumBySymbol(
          grabs.map((e) => ({
            symbol: e.context.data.collateralSymbol,
            amount: e.context.data.dink,
          })),
        );
        const haveRate = grabs.every((e) => e.context.data.rateAtBlock != null);
        const cleared = haveRate
          ? sumBySymbol(
              grabs.map((e) => ({
                symbol: DAI_META.symbol,
                // The row's product of the two, as its sheet states it.
                amount:
                  e.context.data.debtChange ??
                  (e.context.data.dart
                    ? Number(e.context.data.dart) * (Number(e.context.data.rateAtBlock) / 1e27)
                    : null),
              })),
            )
          : new Map<string, RunSum>();
        const aggregates: RunAggregate[] = [
          ...[...cleared].map(([symbol, sum]) => ({ verb: "Cleared", ...sum, symbol, provWhat: "Debt written down" })),
          ...[...seized].map(([symbol, sum]) => ({ verb: "Seized", ...sum, symbol, provWhat: "Collateral seized" })),
        ];
        const count = events.length;
        return (
          <TimelineRunCard
            key={folder.key}
            count={count}
            memberNoun="liquidation"
            tone="critical"
            kindWord="Liquidations"
            aggregates={aggregates}
            folder
            firstTimestamp={events[0].timestamp}
            lastTimestamp={events[events.length - 1].timestamp}
            isLast={folder.isLast}
          >
            {folder.children}
          </TimelineRunCard>
        );
      }),
  },
];

// ── Folders the INDEX served ────────────────────────────────────────────────
//
// The vault page reads its history as ROWS (decision 0019's evening
// amendment): rails-server transcribes the spec above as the `liquidation`
// kind and adds the owner run (decision 0021, 2026-09-24) as `owner_run`, in
// `api/src/services/makerdao-timeline-folders.ts`. This register is how those
// two kinds draw; the spec above stays for the flat answer (`?folders=0`).

const LIQUIDATION_FOLDER: FolderRegisterEntry = {
  memberNoun: "liquidation",
  tone: "critical",
  kindWord: "Liquidations",
};

/** One member of an owner run, by the page's name for it (`makerActionName`). A
 *  frob that moves both sides is a vault adjustment; the header's two sums say
 *  which way each side went. */
const ownerRunNoun = (name: string): string =>
  name === "Deposit"
    ? "deposit"
    : name === "Withdraw"
      ? "withdrawal"
      : name.startsWith("Generate ")
        ? "debt draw"
        : name.startsWith("Repay ") && name !== "Repay & Withdraw"
          ? "repayment"
          : "vault adjustment";

export const MAKERDAO_FOLDER_REGISTER: ServedFolderRegister = (folder: ServedFolder): FolderRegisterEntry =>
  folder.kind === OWNER_RUN_KIND ? ownerRunEntry(folder, ownerRunNoun) : LIQUIDATION_FOLDER;
