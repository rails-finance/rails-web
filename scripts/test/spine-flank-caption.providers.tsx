// The timeline row the flank-caption cases render in: imported by
// spine-flank-caption.render.mjs from a .tsx file so the context is the same
// module instance the spine reads (an .mjs import of mobile-spine loads a
// second copy under tsx). `InTimeline` is the phone spine view and the row caption a
// timeline provides, so an event card draws as a timeline row (its spoken
// legs too).
import type { ReactNode } from "react";
import { EventCaptionContext, SpineRowContext, SpineViewProvider } from "@/components/shared/mobile-spine";
import { UnreadTokensProvider } from "@/components/shared/unread-tokens-context";
import type { UnreadToken } from "@/lib/shared/types/event-shape";

export const InRow = ({ children }: { children: ReactNode }) => (
  <SpineRowContext.Provider value={{ legsId: "row-legs", target: false, byOwner: true }}>
    {children}
  </SpineRowContext.Provider>
);

export const InTimeline = ({ children }: { children: ReactNode }) => (
  <SpineViewProvider>
    <EventCaptionContext.Provider value={{ kind: "Event", ts: 1730000000 }}>{children}</EventCaptionContext.Provider>
  </SpineViewProvider>
);

/** A row with these tokens' decimals not read. */
export const InUnreadRow = ({ tokens, children }: { tokens: UnreadToken[] | undefined; children: ReactNode }) => (
  <InRow>
    <UnreadTokensProvider tokens={tokens}>{children}</UnreadTokensProvider>
  </InRow>
);
