// An explorer's beta badge (app-anatomy H25; rails-ops TO-DO-ui-jobs 1036): the
// site pill's outlined look on one explorer, shown while its coverage cells
// hold a gap. The hover text names what is missing. A label, as the site pill
// is: no button role, no tab stop.

import { BETA_PILL } from "@/components/nav/beta-pill";

export function BetaBadge({ note, placement }: { note: string; placement: "chooser" | "directory" | "heading" }) {
  return (
    <span className={`shrink-0 ${BETA_PILL}`} title={note} data-beta-badge={placement} data-anatomy="H25">
      Beta
    </span>
  );
}
