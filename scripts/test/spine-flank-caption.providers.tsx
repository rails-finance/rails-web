// The timeline row the flank-caption cases render in: imported by
// spine-flank-caption.render.mjs from a .tsx file so the context is the same
// module instance the spine reads (an .mjs import of mobile-spine loads a
// second copy under tsx). `InTimeline` is the phone spine view and the row caption a
// timeline provides, so an event card draws as a timeline row (its spoken
// legs too).
import type { ReactNode } from "react";
import { EventCaptionContext, SpineRowContext, SpineViewProvider } from "@/components/shared/mobile-spine";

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
