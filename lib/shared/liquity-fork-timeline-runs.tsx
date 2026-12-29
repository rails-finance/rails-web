// Timeline run specs shared by the Liquity V2 fork explorers (Ebisu,
// Asymmetry, Basedollar) — the ChainTruthTimeline `runs` seam, keyed by the
// fork's own event guard and debt symbol so the three trove pages carry one
// definition instead of three verbatim copies.
//
// The flat answer (`?folders=0`) collapses redemptions here. A batch manager's
// rate changes reach the fork timelines as rows since server mig 342 (one per
// member Trove, the Liquity V2 batch_manager rule); the index groups three or
// more back to back as the `batch_rate` folder, the V2 delegate-adjust run, and
// the register below draws it.

import type { BaseActivityEvent } from "@/lib/shared/types/event-shape";
import type { TimelineRunSpec } from "@/components/shared/chain-truth-timeline";
import { RedemptionRunCard } from "@/components/shared/redemption-run-card";
import { renderRunFolders, runMemo } from "@/lib/shared/run-folders";
import { forkRedemptionRunSums } from "@/lib/shared/liquity-fork-ops";
import { forkFolderLegNote, forkRunDebtNote } from "@/lib/shared/liquity-fork-provenance";
import type { FolderRegisterEntry, ServedFolder, ServedFolderRegister } from "@/lib/shared/timeline-folder";
import { OWNER_RUN_KIND, ownerRunEntry } from "@/lib/shared/owner-run-folders";
import { DelegateRunRatePill, delegateRunRateProv } from "@/components/protocol/liquity/delegate-adjust-run-card";
import { troveWords } from "@/lib/liquity/event-templates";

/** The slice of a fork event's context the run needs — identical across the
 *  three fork contexts (EbisuContext / AsymmetryContext / BasedollarContext). */
interface ForkRunContext {
  eventType: string;
  collDelta: string;
  debtDelta: string;
  collateralSymbol: string;
  operation?: { debtFromOperation: string; collFromRedist: string };
}

type ForkRunEvent = BaseActivityEvent & { context: { data: ForkRunContext } };

/** Consecutive redemption touches collapse into one expandable run row — the
 *  V2 trove treatment. A heavily redeemed fork trove sitting low in its
 *  branch's redemption queue collects redemptions back to back (one showed
 *  328); owner actions and liquidations always stand as their own rows.
 *  Call at module scope so the timeline's row memo keeps a stable id. */
export function liquityForkTimelineRuns<E extends ForkRunEvent>(opts: {
  is: (e: BaseActivityEvent) => e is E;
  debtSymbol: string;
}): TimelineRunSpec[] {
  const { is, debtSymbol } = opts;
  // Each redemption's collateral and debt are what its act moved
  // (TroveOperation): collateral is the net change less a pending
  // redistribution the same touch applied, and debt leaves out the interest
  // accrued between touches; a member with no TroveOperation counts its net
  // change, and the debt receipt says how many did. The folder sums
  // magnitudes. A trove page is one branch, so the collateral symbol is
  // constant across the run. Made once per call, so `runMemo` adds a run's
  // members once.
  const redemptionSums = (events: readonly BaseActivityEvent[]) => forkRedemptionRunSums(events, is);
  return [
    {
      match: (e) => is(e) && e.context.data.eventType === "redeemCollateral",
      // One act per call, as the index counts it (decision 0039).
      actKeyOf: (e) => e.id,
      render: (run, meta) =>
        renderRunFolders(run, meta, (events, folder) => {
          const { totalColl, totalDebt, collSym, debtNetCount } = runMemo(events, redemptionSums);
          return (
            <RedemptionRunCard
              key={folder.key}
              count={events.length}
              totalColl={totalColl}
              totalDebt={totalDebt}
              debtNote={forkRunDebtNote(debtNetCount)}
              collateralSymbol={collSym}
              debtSymbol={debtSymbol}
              firstTimestamp={events[0].timestamp}
              lastTimestamp={events[events.length - 1].timestamp}
              isLast={folder.isLast}
            >
              {folder.children}
            </RedemptionRunCard>
          );
        }),
    },
  ];
}

// ── Folders the INDEX served ────────────────────────────────────────────────
//
// The three fork trove pages read their history as ROWS (decision 0019's
// evening amendment): rails-server transcribes the spec above as the
// `redemption` kind and adds the owner run (decision 0021, 2026-09-24) as
// `owner_run`, in `api/src/services/liquity-fork-timeline-folders.ts`. This
// register is how those two kinds draw; the spec above stays for the flat
// answer (`?folders=0`).

/** The redemption card's register (`RedemptionRunCard`), for a served folder.
 *  The debt-cleared pair carries the note the client-built run's does, from
 *  the index's count of members with no TroveOperation; a server that sends
 *  no count gives the pair no note. */
const REDEMPTION_FOLDER: FolderRegisterEntry = {
  memberNoun: "redemption",
  tone: "caution",
  kindWord: "Redemptions",
  legNote: forkFolderLegNote,
};

/** One member of an owner run, by the action it repeats. */
const OWNER_RUN_NOUN: Record<string, string> = {
  adjustTrove: "adjustment",
  adjustTrove_noChange: "unchanged adjustment",
  adjustTroveInterestRate: "rate change",
};

/** The mark of a run whose rows move no asset, as each of its rows draws it. */
const OWNER_RUN_ICON: Record<string, FolderRegisterEntry["spineIcon"]> = {
  adjustTrove_noChange: "no-change",
  adjustTroveInterestRate: "rate-change",
};

/** A batch manager's rate or fee changes (server mig 342), the V2 delegate
 *  run's register: the pink percent mark its folder wears. Its one leg is the
 *  premature-adjustment fees the Trove carried. */
const BATCH_RATE_FOLDER: FolderRegisterEntry = {
  memberNoun: "batch rate change",
  tone: "neutral",
  // Its members move nothing and draw the no-change glyph; the closed row
  // draws it too.
  spineIcon: "no-change",
  byOwner: false,
};

/** A `batch_rate` folder states its rate as the V2 delegate run's does, from
 *  the index's `rate` (rails-ops decision 0039, rule 6): "Adjusted" in the
 *  header, the rate move as a muted line in the opened card. A folder served
 *  without one draws the register alone. */
function batchRateEntry(folder: ServedFolder): FolderRegisterEntry {
  const r = folder.rate;
  if (r?.first == null || r.last == null) return BATCH_RATE_FOLDER;
  const span: [number, number] = [folder.firstAt, folder.lastAt];
  return {
    ...BATCH_RATE_FOLDER,
    kindWord: troveWords("run_adjusted"),
    sheetLead: (
      <DelegateRunRatePill
        rates={{ fromRate: r.first, toRate: r.last, lowRate: r.low ?? undefined, highRate: r.high ?? undefined }}
        prov={(which) => delegateRunRateProv(which, span, folder.count)}
        plain
      />
    ),
  };
}

export const LIQUITY_FORK_FOLDER_REGISTER: ServedFolderRegister = (folder: ServedFolder): FolderRegisterEntry =>
  folder.kind === OWNER_RUN_KIND
    ? {
        ...ownerRunEntry(folder, (a) => OWNER_RUN_NOUN[a] ?? "event"),
        spineIcon: folder.shape?.length ? undefined : OWNER_RUN_ICON[folder.counts[0]?.key ?? ""],
      }
    : folder.kind === "batch_rate"
      ? batchRateEntry(folder)
      : REDEMPTION_FOLDER;
