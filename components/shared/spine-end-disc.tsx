"use client";

// The protocol's disc, its mark inside, where a timeline in the protocol's hue
// ends its line: under the list's last row (event-card.tsx), or under the last
// pill of a group that is it (group-frame.tsx).

import { ProtocolGlyph, hasProtocolGlyph } from "@/components/icons/protocol-glyphs";
import { useSpineView } from "@/components/shared/mobile-spine";
import { usePositionCardIdentity } from "@/components/shared/position-card-edge";
import { SPINE_DISC } from "@/lib/shared/spine-metrics";

/** The protocol whose disc ends the line: in a timeline, on a page whose
 *  protocol has a brand hue and a mark. */
export function useEndDiscOf(): string | null {
  const inTimeline = useSpineView() != null;
  const identity = usePositionCardIdentity();
  return inTimeline && identity && identity.hue != null && hasProtocolGlyph(identity.protocol.id)
    ? identity.protocol.id
    : null;
}

export function SpineEndDisc({ of, className }: { of: string; className: string }) {
  return (
    <div aria-hidden data-anatomy="L3.5" className={className}>
      <span className="spine-disc" data-spine-node="" data-spine-end="" data-spine-end-disc={of}>
        <ProtocolGlyph id={of} style={{ width: SPINE_DISC, height: SPINE_DISC }} />
      </span>
    </div>
  );
}
