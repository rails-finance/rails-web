"use client";

// The position page of a lending or CDP family that has no more than the
// shared parts (components/shared/position-page/position-page.tsx; rails-ops
// architecture/position-page.md). It answers once for what none of them draws
// yet, and draws one event at the event's address. A family's file hands it
// what the page read, its cards and its flows. A family that draws one of the
// parts answered here (Liquity V2's redemptions, its rate cooldown) hands
// `PositionPage` its parts instead.

import type { ReactNode } from "react";
import {
  PositionEventPage,
  PositionPage,
  type PositionFlows,
  type PositionParts,
  type PositionTimeline,
} from "@/components/shared/position-page/position-page";
import type { Feature } from "@/lib/shared/feature-off";
import { FIGURE_PARTS } from "@/lib/shared/figure-tabs";

/** What the page hands its family's file, which passes it on unread. */
export interface LendingPageServed
  extends Pick<
    PositionTimeline,
    | "tl"
    | "closed"
    | "countDetail"
    | "notice"
    | "countNote"
    | "tooLong"
    | "notes"
    | "liveNotes"
    | "liveNotesPending"
    | "segments"
    | "placed"
    | "readFolderMembers"
    | "emptyLabel"
    | "retryHistory"
    | "pinnedRead"
  > {
  heading: ReactNode;
  /** The overview, or the position's slot while its read is out. */
  overview: ReactNode;
  /** The page is one event's: its card alone. */
  onEventPage: boolean;
}

export interface LendingPositionPageProps
  extends LendingPageServed,
    Omit<PositionTimeline, keyof LendingPageServed | "liveWindow" | "loadOlder">,
    Pick<PositionParts, "focus"> {
  /** The parts the family's sheets state, every one where it says nothing;
   *  null for a family whose figures are not a sheet. */
  figureTabs?: PositionParts["figureTabs"] | null;
  /** What the position's state means for its holder now; null where the family
   *  states nothing. */
  positionNotice: ReactNode;
  /** Undefined until the position is read. */
  flows: Feature<PositionFlows | undefined>;
  /** The contexts the family's cards read. */
  around?: PositionParts["around"];
}

export function LendingPositionPage({
  heading,
  overview,
  positionNotice,
  onEventPage,
  flows,
  focus,
  around = null,
  figureTabs = FIGURE_PARTS,
  ...family
}: LendingPositionPageProps) {
  const timeline: PositionTimeline = {
    liveWindow: { off: "No live row is built for this family's head yet.", standard: "S106" },
    loadOlder: { off: "No read of the events past the cut is offered here yet.", standard: "S109" },
    ...family,
  };
  if (onEventPage) return <PositionEventPage heading={heading} timeline={timeline} around={around} focus={focus} />;
  return (
    <PositionPage
      heading={heading}
      overview={overview}
      notice={positionNotice}
      flows={flows}
      map={{ off: "The position's map is not drawn on this page yet.", standard: "S280" }}
      activity={{ none: "Nothing the whole market does has a tab for this family.", standard: "S87" }}
      timeline={timeline}
      figureTabs={figureTabs ?? undefined}
      around={around}
      focus={focus}
    />
  );
}

/** The Explanation's words on the flows, in the pane's muted text. */
export function FlowsText({ children }: { children: ReactNode }) {
  return <div className="space-y-2 text-sm text-rb-500">{children}</div>;
}
