"use client";

// The notice on a Trove whose rate delegate is, or will be, no longer
// maintained: the position card's and the overview's. Drawn only on a
// deployment that announced a wind-down (`delegateDeprecationAnnouncement`).

import { AlertTriangle } from "lucide-react";
import type { LiquityFamilyId, LiquityTroveBatch } from "@/components/protocol/liquity-family/types";
import { formatMonthDayYear } from "@/lib/date";
import { LIQUITY_FORK_CARD_CONFIGS } from "@/lib/shared/liquity-fork-card-config";

// The shared card renders inside Link-wrapped rows on
// listing/umbrella pages, so an inner <a> would nest anchors (invalid HTML,
// React hydration error). Render the announcement as a focusable span that
// opens the URL via click/keypress and stops propagation so the card's outer
// Link doesn't fire.
function AnnouncementLink({ url }: { url: string }) {
  const open = () => {
    if (typeof window !== "undefined") {
      window.open(url, "_blank", "noopener");
    }
  };
  return (
    <span
      role="link"
      tabIndex={0}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        open();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          open();
        }
      }}
      className="underline hover:no-underline cursor-pointer"
    >
      Official announcement
    </span>
  );
}

export function DelegateDeprecationNotice({
  protocol,
  batch,
}: {
  protocol: LiquityFamilyId;
  batch: Pick<LiquityTroveBatch, "managerName" | "deprecation">;
}) {
  const url = LIQUITY_FORK_CARD_CONFIGS[protocol].delegateDeprecationAnnouncement;
  if (!batch.deprecation || !url) return null;
  return (
    <div className="notice-caution flex items-start gap-2 p-3 mb-2 text-sm text-caution-700 dark:text-caution-400">
      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
      <p>
        {batch.deprecation.isPast ? (
          <>
            The {batch.managerName} delegate is no longer maintained and has been removed from the frontend. This
            position should be moved to a new delegate. <AnnouncementLink url={url} />
          </>
        ) : (
          <>
            The {batch.managerName} delegate will no longer be maintained after{" "}
            {formatMonthDayYear(batch.deprecation.deprecatedDate + "T00:00:00Z")}. This position should be moved to a
            new delegate before this date. <AnnouncementLink url={url} />
          </>
        )}
      </p>
    </div>
  );
}
